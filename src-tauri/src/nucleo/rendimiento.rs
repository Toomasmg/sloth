//! «Rendimiento», como src/main/features/rendimiento.ts: pone un tope de RAM y de núcleos a las terminales (y a todo lo
//! que corre en ellas) con un Job Object de Windows, y cambia de perfil al enchufar o desenchufar la notebook. Es del
//! núcleo porque vive de sus ajustes, del daemon y de la energía; las decisiones y el script están en
//! `sloth_core::features::rendimiento`. En Tauri siempre hay daemon: entra al Job y sus terminales nuevas lo heredan,
//! así que no hace falta sumarlas al abrir cada una (lo que Electron hace sin daemon).
use super::arranque::ahora_ms;
use serde_json::Value;
use sloth_core::features::proceso::Ejecutor;
use sloth_core::features::rendimiento::{
    argumentos_powershell, entorno_job, limites_de, nombre_job, perfil_vigente, resultado_del_script, resumen_aplicado, ruta_powershell, sin_limites, Aplicado, EstadoRendimiento, Limites, PedidoJob,
    RendimientoSettings,
};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex, MutexGuard, RwLock, Weak};
use std::time::{Duration, Instant};

pub const NOMBRE: &str = "rendimiento";

/// Al arrastrar los controles llegan muchos cambios seguidos: se aplica cuando el valor queda quieto.
const QUIETO: Duration = Duration::from_millis(700);
const PLAZO_DEL_SCRIPT: Duration = Duration::from_secs(30);

/// Lo que la pieza necesita del núcleo. En las pruebas, uno simulado.
pub trait Contexto: Send + Sync {
    /// `settings.rendimiento` tal como está ahora.
    fn ajustes_de_rendimiento(&self) -> Value;
    /// El daemon (se conecta si hace falta): es el dueño del Job.
    fn pid_del_daemon(&self) -> Result<u32, String>;
    fn emitir(&self, estado: &EstadoRendimiento);
}

enum Pedido {
    Aplicar { forzar: bool, listo: Option<Sender<()>> },
    AjusteCambiado,
}

struct Interno {
    estado: EstadoRendimiento,
    /// Dueño y límites de lo último que quedó aplicado: si no cambiaron, no se vuelve a correr el script.
    ultima_clave: Option<(u32, Limites)>,
    ultimo_ajuste: Value,
}

pub struct Rendimiento {
    interno: Mutex<Interno>,
    ejecutor: RwLock<Arc<dyn Ejecutor>>,
    ctx: Weak<dyn Contexto>,
    /// Las pasadas van de a una, en el orden en que se pidieron, en un hilo propio: el script puede tardar segundos.
    cola: Sender<Pedido>,
}

impl Rendimiento {
    /// `ajuste`: `settings.rendimiento` al arrancar, para no aplicar de nuevo si un cambio de ajustes no lo toca.
    pub fn nuevo(ctx: Weak<dyn Contexto>, ejecutor: Arc<dyn Ejecutor>, estado: EstadoRendimiento, ajuste: Value) -> Arc<Rendimiento> {
        let (tx, rx) = mpsc::channel();
        let r = Arc::new(Rendimiento { interno: Mutex::new(Interno { estado, ultima_clave: None, ultimo_ajuste: ajuste }), ejecutor: RwLock::new(ejecutor), ctx, cola: tx });
        let yo = Arc::downgrade(&r);
        std::thread::spawn(move || atender(yo, rx));
        r
    }

    #[cfg(test)]
    pub fn usar_ejecutor(&self, e: Arc<dyn Ejecutor>) {
        *self.ejecutor.write().unwrap_or_else(|e| e.into_inner()) = e;
    }

    fn interno(&self) -> MutexGuard<'_, Interno> {
        self.interno.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn estado(&self) -> EstadoRendimiento {
        self.interno().estado.clone()
    }

    fn soportado(&self) -> bool {
        self.interno().estado.soportado
    }

    fn publicar(&self, ctx: &dyn Contexto, cambio: impl FnOnce(&mut EstadoRendimiento)) {
        let estado = {
            let mut i = self.interno();
            cambio(&mut i.estado);
            i.estado.clone()
        };
        ctx.emitir(&estado);
    }

    /// Encola una pasada sin esperarla (cambio de energía, daemon nuevo o relanzado).
    pub fn aplicar(&self, forzar: bool) {
        let _ = self.cola.send(Pedido::Aplicar { forzar, listo: None });
    }

    /// Encola una pasada y espera a que termine (con las anteriores): «Volver a aplicar» de la UI.
    pub fn aplicar_y_esperar(&self, forzar: bool) -> EstadoRendimiento {
        let (tx, rx) = mpsc::channel();
        if self.cola.send(Pedido::Aplicar { forzar, listo: Some(tx) }).is_ok() {
            let _ = rx.recv();
        }
        self.estado()
    }

    pub fn al_cambiar_ajustes(&self, rendimiento: Option<&Value>) {
        let ahora = rendimiento.cloned().unwrap_or(Value::Null);
        {
            let mut i = self.interno();
            if !i.estado.soportado || i.ultimo_ajuste == ahora {
                return;
            }
            i.ultimo_ajuste = ahora;
        }
        let _ = self.cola.send(Pedido::AjusteCambiado);
    }

    pub fn al_cambiar_energia(&self, en_bateria: bool) {
        {
            let i = self.interno();
            if !i.estado.soportado || i.estado.en_bateria == en_bateria {
                return;
            }
        }
        if let Some(ctx) = self.ctx.upgrade() {
            self.publicar(&*ctx, |e| e.en_bateria = en_bateria);
        }
        self.aplicar(false);
    }

    fn pasada(&self, ctx: &dyn Contexto, forzar: bool) {
        if !self.soportado() {
            return;
        }
        let dueno = match ctx.pid_del_daemon() {
            Ok(p) => p,
            Err(e) => return sloth_core::logger_global::error(NOMBRE, e),
        };
        let ajustes = RendimientoSettings::desde_json(&ctx.ajustes_de_rendimiento());
        let (limites, nucleos_totales) = {
            let i = self.interno();
            let limites = limites_de(perfil_vigente(&ajustes, i.estado.en_bateria), i.estado.ram_total_mb, i.estado.nucleos_totales);
            // Sin límites y sin nada aplicado: no hace falta crear un Job vacío (ni siquiera al forzar).
            if i.estado.aplicado.is_none() && sin_limites(&limites, i.estado.nucleos_totales) {
                return;
            }
            if !forzar && i.ultima_clave.as_ref() == Some(&(dueno, limites.clone())) {
                return;
            }
            (limites, i.estado.nucleos_totales)
        };
        self.publicar(ctx, |e| e.aplicando = true);
        let pedido = PedidoJob { nombre: nombre_job(dueno as u64), raiz: dueno as f64, incluir_raiz: true, excluir: String::new(), limites: limites.clone(), dueno: dueno as f64 };
        let ejecutor = self.ejecutor.read().unwrap_or_else(|e| e.into_inner()).clone();
        let resultado = entorno_job(&pedido).and_then(|entorno| {
            let powershell = ruta_powershell(std::env::var("SystemRoot").ok().as_deref());
            resultado_del_script(&ejecutor.ejecutar_con_entorno(&powershell, &argumentos_powershell(), &entorno, PLAZO_DEL_SCRIPT))
        });
        match resultado {
            Ok(salida) => {
                self.interno().ultima_clave = Some((dueno, limites.clone()));
                sloth_core::logger_global::info(NOMBRE, &resumen_aplicado(&limites, nucleos_totales, &salida));
                let aplicado = Aplicado { limites, procesos: salida.procesos, en: ahora_ms() as f64 };
                self.publicar(ctx, |e| {
                    e.aplicando = false;
                    e.error = None;
                    e.aplicado = Some(aplicado);
                });
            }
            Err(msg) => {
                sloth_core::logger_global::aviso(NOMBRE, &format!("no se pudo aplicar: {msg}"));
                self.publicar(ctx, |e| {
                    e.aplicando = false;
                    e.error = Some(msg);
                });
            }
        }
    }
}

/// El hilo de la cola. Termina cuando el núcleo suelta la pieza (se cierra el canal).
fn atender(yo: Weak<Rendimiento>, pedidos: Receiver<Pedido>) {
    let mut ajuste_quieto_en: Option<Instant> = None;
    loop {
        let pedido = match ajuste_quieto_en {
            Some(t) => match pedidos.recv_timeout(t.saturating_duration_since(Instant::now())) {
                Ok(p) => Some(p),
                Err(RecvTimeoutError::Timeout) => None,
                Err(RecvTimeoutError::Disconnected) => return,
            },
            None => match pedidos.recv() {
                Ok(p) => Some(p),
                Err(_) => return,
            },
        };
        let (forzar, listo) = match pedido {
            Some(Pedido::AjusteCambiado) => {
                ajuste_quieto_en = Some(Instant::now() + QUIETO);
                continue;
            }
            Some(Pedido::Aplicar { forzar, listo }) => (forzar, listo),
            None => {
                ajuste_quieto_en = None;
                (false, None)
            }
        };
        let Some(r) = yo.upgrade() else { return };
        if let Some(ctx) = r.ctx.upgrade() {
            r.pasada(&*ctx, forzar);
        }
        if let Some(l) = listo {
            let _ = l.send(());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use sloth_core::features::proceso::Salida;
    use std::collections::BTreeMap;
    use std::path::Path;
    use std::sync::atomic::{AtomicUsize, Ordering};

    struct Ctx {
        ajustes: Mutex<Value>,
        pid: Mutex<Result<u32, String>>,
        emitidos: Mutex<Vec<EstadoRendimiento>>,
    }

    impl Contexto for Ctx {
        fn ajustes_de_rendimiento(&self) -> Value {
            self.ajustes.lock().unwrap().clone()
        }
        fn pid_del_daemon(&self) -> Result<u32, String> {
            self.pid.lock().unwrap().clone()
        }
        fn emitir(&self, estado: &EstadoRendimiento) {
            self.emitidos.lock().unwrap().push(estado.clone());
        }
    }

    /// Nunca corre PowerShell: anota el pedido y contesta lo que se le diga.
    struct Script {
        llamadas: Mutex<Vec<(String, Vec<String>, BTreeMap<String, String>)>>,
        salida: Mutex<Salida>,
        demora: Duration,
        corriendo: AtomicUsize,
        max_a_la_vez: AtomicUsize,
    }

    impl Script {
        fn nuevo(demora: Duration) -> Arc<Script> {
            Arc::new(Script { llamadas: Mutex::default(), salida: Mutex::new(Salida::ok("{\"procesos\":2,\"vistos\":3}")), demora, corriendo: AtomicUsize::new(0), max_a_la_vez: AtomicUsize::new(0) })
        }
        fn veces(&self) -> usize {
            self.llamadas.lock().unwrap().len()
        }
        fn ultimo_entorno(&self) -> BTreeMap<String, String> {
            self.llamadas.lock().unwrap().last().unwrap().2.clone()
        }
    }

    impl Ejecutor for Script {
        fn ejecutar(&self, _: &str, _: &[String], _: Option<&Path>, _: Duration) -> Salida {
            unreachable!("el script necesita su entorno")
        }
        fn ejecutar_con_entorno(&self, cmd: &str, args: &[String], entorno: &BTreeMap<String, String>, _: Duration) -> Salida {
            let ahora = self.corriendo.fetch_add(1, Ordering::SeqCst) + 1;
            self.max_a_la_vez.fetch_max(ahora, Ordering::SeqCst);
            std::thread::sleep(self.demora);
            self.llamadas.lock().unwrap().push((cmd.to_string(), args.to_vec(), entorno.clone()));
            self.corriendo.fetch_sub(1, Ordering::SeqCst);
            self.salida.lock().unwrap().clone()
        }
    }

    fn ajustes(nucleos: u64, bateria_nucleos: u64, distinta: bool) -> Value {
        json!({ "enchufada": { "ramMB": 0, "nucleos": nucleos }, "bateria": { "ramMB": 0, "nucleos": bateria_nucleos }, "bateriaDistinta": distinta })
    }

    fn estado_inicial(soportado: bool) -> EstadoRendimiento {
        EstadoRendimiento { soportado, en_bateria: false, ram_total_mb: 16_000, nucleos_totales: 8, aplicado: None, error: None, aplicando: false }
    }

    fn armar(soportado: bool, demora: Duration) -> (Arc<Ctx>, Arc<Script>, Arc<Rendimiento>) {
        let ctx = Arc::new(Ctx { ajustes: Mutex::new(ajustes(0, 0, false)), pid: Mutex::new(Ok(4242)), emitidos: Mutex::default() });
        let script = Script::nuevo(demora);
        let debil: Weak<dyn Contexto> = Arc::downgrade(&ctx) as Weak<dyn Contexto>;
        let r = Rendimiento::nuevo(debil, script.clone(), estado_inicial(soportado), ajustes(0, 0, false));
        (ctx, script, r)
    }

    fn esperar(cond: impl Fn() -> bool) -> bool {
        let limite = Instant::now() + Duration::from_secs(5);
        while !cond() && Instant::now() < limite {
            std::thread::sleep(Duration::from_millis(20));
        }
        cond()
    }

    #[test]
    fn sin_limites_y_sin_nada_aplicado_no_crea_un_job_ni_al_forzar() {
        let (ctx, script, r) = armar(true, Duration::ZERO);
        r.aplicar_y_esperar(false);
        let e = r.aplicar_y_esperar(true);
        assert_eq!(script.veces(), 0);
        assert!(e.aplicado.is_none());
        assert!(ctx.emitidos.lock().unwrap().is_empty());
    }

    #[test]
    fn con_limite_el_daemon_entra_al_job_y_no_se_repite_si_nada_cambio() {
        let (ctx, script, r) = armar(true, Duration::ZERO);
        *ctx.ajustes.lock().unwrap() = ajustes(2, 0, false);
        let e = r.aplicar_y_esperar(false);
        assert_eq!(script.veces(), 1);
        let (cmd, args, entorno) = script.llamadas.lock().unwrap()[0].clone();
        assert!(cmd.ends_with("\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"), "{cmd}");
        assert_eq!(args, argumentos_powershell());
        assert_eq!(entorno["SLOTH_JOB_NOMBRE"], "Local\\Sloth-Rendimiento-4242");
        assert_eq!((entorno["SLOTH_JOB_RAIZ"].as_str(), entorno["SLOTH_JOB_DUENO"].as_str()), ("4242", "4242"));
        assert_eq!((entorno["SLOTH_JOB_INCLUIR_RAIZ"].as_str(), entorno["SLOTH_JOB_EXCLUIR"].as_str()), ("1", ""));
        assert_eq!(entorno["SLOTH_JOB_AFINIDAD"], "3");
        let aplicado = e.aplicado.clone().unwrap();
        assert_eq!((aplicado.limites.nucleos, aplicado.procesos), (2, 2.0));
        assert!(!e.aplicando && e.error.is_none());
        let emitidos = ctx.emitidos.lock().unwrap().clone();
        assert_eq!(emitidos.iter().map(|e| e.aplicando).collect::<Vec<_>>(), [true, false], "primero «aplicando» y después el resultado");

        r.aplicar_y_esperar(false);
        assert_eq!(script.veces(), 1, "mismo dueño y mismos límites: no se vuelve a correr");
        r.aplicar_y_esperar(true);
        assert_eq!(script.veces(), 2, "«Volver a aplicar» fuerza");
        *ctx.pid.lock().unwrap() = Ok(5000);
        r.aplicar_y_esperar(false);
        assert_eq!(script.veces(), 3, "un daemon relanzado necesita su propio Job");
        assert_eq!(script.ultimo_entorno()["SLOTH_JOB_RAIZ"], "5000");

        // Sacar el límite con algo aplicado: vuelve la máscara completa para devolverles los núcleos.
        *ctx.ajustes.lock().unwrap() = ajustes(0, 0, false);
        let e = r.aplicar_y_esperar(false);
        assert_eq!(script.ultimo_entorno()["SLOTH_JOB_AFINIDAD"], "255");
        assert_eq!(e.aplicado.unwrap().limites.nucleos, 8);
    }

    #[test]
    fn si_el_script_falla_se_ve_el_error_y_la_proxima_pasada_reintenta() {
        let (ctx, script, r) = armar(true, Duration::ZERO);
        *ctx.ajustes.lock().unwrap() = ajustes(1, 0, false);
        *script.salida.lock().unwrap() = Salida::error(1, "Acceso denegado.\r\nEn línea 2");
        let e = r.aplicar_y_esperar(false);
        assert_eq!((e.error.as_deref(), e.aplicando, e.aplicado.is_none()), (Some("Acceso denegado."), false, true));
        *script.salida.lock().unwrap() = Salida::ok("{\"procesos\":1,\"vistos\":1}");
        let e = r.aplicar_y_esperar(false);
        assert_eq!(script.veces(), 2);
        assert!(e.error.is_none() && e.aplicado.is_some());
    }

    #[test]
    fn sin_daemon_no_corre_ni_avisa_y_la_cola_sigue() {
        let (ctx, script, r) = armar(true, Duration::ZERO);
        *ctx.ajustes.lock().unwrap() = ajustes(1, 0, false);
        *ctx.pid.lock().unwrap() = Err("no se pudo lanzar el daemon".into());
        r.aplicar_y_esperar(true);
        assert_eq!(script.veces(), 0);
        assert!(ctx.emitidos.lock().unwrap().is_empty());
        *ctx.pid.lock().unwrap() = Ok(7);
        assert!(r.aplicar_y_esperar(false).aplicado.is_some());
    }

    #[test]
    fn los_cambios_de_ajustes_seguidos_se_aplican_una_vez_cuando_quedan_quietos() {
        let (ctx, script, r) = armar(true, Duration::ZERO);
        for n in [4, 3, 2] {
            *ctx.ajustes.lock().unwrap() = ajustes(n, 0, false);
            r.al_cambiar_ajustes(Some(&ajustes(n, 0, false)));
            std::thread::sleep(Duration::from_millis(100));
        }
        assert_eq!(script.veces(), 0, "todavía se está moviendo");
        assert!(esperar(|| script.veces() == 1));
        assert_eq!(script.ultimo_entorno()["SLOTH_JOB_AFINIDAD"], "3");
        r.al_cambiar_ajustes(Some(&ajustes(2, 0, false)));
        std::thread::sleep(QUIETO + Duration::from_millis(300));
        assert_eq!(script.veces(), 1, "el mismo valor no vuelve a aplicar");
    }

    #[test]
    fn al_desenchufar_usa_el_perfil_de_bateria_y_lo_avisa() {
        let (ctx, script, r) = armar(true, Duration::ZERO);
        *ctx.ajustes.lock().unwrap() = ajustes(4, 1, true);
        r.aplicar_y_esperar(false);
        r.al_cambiar_energia(false);
        r.al_cambiar_energia(true);
        let e = r.aplicar_y_esperar(false);
        assert!(e.en_bateria);
        assert_eq!(script.veces(), 2);
        assert_eq!(script.ultimo_entorno()["SLOTH_JOB_AFINIDAD"], "1");
        assert!(ctx.emitidos.lock().unwrap().iter().any(|e| e.en_bateria && !e.aplicando && e.aplicado.as_ref().is_some_and(|a| a.limites.nucleos == 4)), "se avisa la energía antes de aplicar");
    }

    #[test]
    fn las_pasadas_van_de_a_una_y_en_orden() {
        let (ctx, script, r) = armar(true, Duration::from_millis(80));
        *ctx.ajustes.lock().unwrap() = ajustes(1, 0, false);
        let hilos: Vec<_> = (0..4)
            .map(|_| {
                let r = r.clone();
                std::thread::spawn(move || r.aplicar_y_esperar(true))
            })
            .collect();
        for h in hilos {
            assert!(h.join().unwrap().aplicado.is_some(), "cada uno vuelve con su pasada ya hecha");
        }
        assert_eq!(script.veces(), 4);
        assert_eq!(script.max_a_la_vez.load(Ordering::SeqCst), 1);
    }

    #[test]
    fn sin_job_objects_no_hace_nada() {
        let (ctx, script, r) = armar(false, Duration::ZERO);
        *ctx.ajustes.lock().unwrap() = ajustes(1, 0, false);
        r.al_cambiar_ajustes(Some(&ajustes(1, 0, false)));
        r.al_cambiar_energia(true);
        let e = r.aplicar_y_esperar(true);
        assert_eq!(script.veces(), 0);
        assert!(!e.en_bateria && ctx.emitidos.lock().unwrap().is_empty());
    }
}
