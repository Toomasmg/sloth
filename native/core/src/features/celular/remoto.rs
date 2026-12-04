//! El celu fuera de casa: publica el mismo `EstadoCelular` que el Wi-Fi, cifrado, en `celu:<userId>` del Supabase del
//! chat, y solo mientras un celu manda `hola`. Nunca manda nada que no salga del proveedor. Equivale a
//! `celular-remoto.ts`. Un hilo es dueño del canal: cada segundo revisa la sesión y publica si toca, y entre vuelta y
//! vuelta atiende lo que llega del socket.
use super::ahora_ms;
use super::remoto_core::{abrir, celu_activo, clave_celu, debe_publicar, estado_para_remoto, huella, sellar, topic_celu, validar_decision, validar_hola, Clave, Evento, Nonces, RitmoEntrada};
use super::servidor::{Decision, ProveedorDeEstado};
use super::tipos::EstadoRemoto;
use crate::features::chat::datos::{Canales, Fabrica};
use crate::features::chat::postgrest::Supabase;
use crate::features::chat::principal::SesionChat;
use crate::features::chat::realtime::{Canal, EstadoCanal, EventoRealtime};
use serde_json::{json, Value};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{Receiver, RecvTimeoutError};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

const REINTENTO_MS: i64 = 30_000;
const LOG_HOLA_MS: i64 = 60_000;
/// Cuánto como mucho tarda en enterarse de que lo pararon.
const REVISAR_PARAR: Duration = Duration::from_millis(100);
pub const ERROR_CANAL: &str = "No pude conectar con el canal del celu. ¿Corriste la migración 0006_celu_remoto.sql?";
pub const APROBAR_APAGADO: &str = "Aprobar desde fuera de casa está apagado en Sloth.";

#[derive(Debug, Clone, PartialEq)]
pub struct CambioRemoto {
    pub estado: EstadoRemoto,
    pub celu_activo: bool,
    pub error: Option<String>,
}

pub type Leer<T> = Arc<dyn Fn() -> T + Send + Sync>;

pub struct OpcionesRemota {
    pub proveedor: Arc<dyn ProveedorDeEstado>,
    pub sesion: Leer<Option<SesionChat>>,
    pub secreto: Leer<String>,
    /// Las dos llaves: «Aprobar desde el celu» y «Aprobar desde fuera de casa».
    pub puede_aprobar: Leer<bool>,
    pub al_cambiar: Arc<dyn Fn(CambioRemoto) + Send + Sync>,
    pub log: Arc<dyn Fn(&str) + Send + Sync>,
    /// Abre el socket de Realtime de una sesión.
    pub fabrica: Fabrica,
    pub tick_ms: u64,
}

struct Abierto {
    canales: Arc<dyn Canales>,
    eventos: Receiver<EventoRealtime>,
    sb: Arc<Supabase>,
    user_id: String,
    secreto: String,
    topic: String,
    clave: Option<Clave>,
    /// El último JWT que tiene el socket: si el chat lo renueva, se le pasa el nuevo.
    token: Option<String>,
}

struct Bucle {
    o: OpcionesRemota,
    canal: Option<Abierto>,
    estado: EstadoRemoto,
    error: Option<String>,
    reintentar_en: i64,
    ultimo_hola: Option<i64>,
    hola_nuevo: bool,
    ultimo_envio: Option<i64>,
    ultima_huella: Option<String>,
    n: u64,
    avisado: Option<CambioRemoto>,
    ultimo_log_hola: i64,
    nonces: Nonces,
}

fn iv_aleatorio() -> [u8; 12] {
    let mut iv = [0u8; 12];
    getrandom::getrandom(&mut iv).expect("el sistema operativo da bytes al azar");
    iv
}

impl Bucle {
    fn nuevo(o: OpcionesRemota) -> Self {
        Bucle { o, canal: None, estado: EstadoRemoto::Apagado, error: None, reintentar_en: 0, ultimo_hola: None, hola_nuevo: false, ultimo_envio: None, ultima_huella: None, n: 0, avisado: None, ultimo_log_hola: 0, nonces: Nonces::default() }
    }

    fn log(&self, m: &str) {
        (self.o.log)(m)
    }

    fn avisar(&mut self) {
        let ahora = CambioRemoto { estado: self.estado, celu_activo: celu_activo(self.ultimo_hola, ahora_ms()), error: self.error.clone() };
        if self.avisado.as_ref() == Some(&ahora) {
            return;
        }
        self.avisado = Some(ahora.clone());
        (self.o.al_cambiar)(ahora);
    }

    fn fijar(&mut self, e: EstadoRemoto, error: Option<&str>) {
        self.estado = e;
        self.error = error.map(String::from);
        self.avisar();
    }

    fn cerrar(&mut self) {
        if let Some(c) = self.canal.take() {
            c.canales.cerrar();
        }
        self.ultimo_hola = None;
        self.hola_nuevo = false;
        self.ultimo_envio = None;
        self.ultima_huella = None;
    }

    fn abrir_canal(&mut self, s: &SesionChat, secreto: &str) {
        let topic = topic_celu(&s.user_id);
        let clave = clave_celu(secreto, &s.user_id).map_err(|e| self.log(&format!("celu remoto: no se pudo armar la clave: {e}"))).ok();
        let (canales, eventos) = (self.o.fabrica)(&s.sb);
        canales.unir(Canal::privado(&topic));
        self.canal = Some(Abierto { canales, eventos, sb: s.sb.clone(), user_id: s.user_id.clone(), secreto: secreto.into(), topic, clave, token: s.auth.token_de_acceso() });
        self.fijar(EstadoRemoto::Conectando, None);
    }

    fn mandar(&self, evento: Evento, dato: &Value) -> bool {
        let Some(c) = &self.canal else { return false };
        let Some(clave) = &c.clave else { return false };
        let sobre = match sellar(clave, &c.topic, evento, dato, &iv_aleatorio()) {
            Ok(s) => s,
            Err(e) => {
                self.log(&format!("celu remoto: no se pudo sellar {}: {e}", evento.como_texto()));
                return false;
            }
        };
        let ok = c.canales.mandar(&c.topic, evento.como_texto(), sobre);
        if !ok {
            self.log(&format!("celu remoto: no se pudo mandar {}", evento.como_texto()));
        }
        ok
    }

    fn abrir_sobre(&self, evento: Evento, payload: &Value) -> Option<Value> {
        let c = self.canal.as_ref()?;
        abrir(c.clave.as_ref()?, &c.topic, evento, payload)
    }

    fn al_hola(&mut self, payload: &Value) {
        let ahora = ahora_ms();
        if self.abrir_sobre(Evento::Hola, payload).and_then(|d| validar_hola(&d, ahora)).is_none() {
            // Un celu con el código viejo o con el reloj corrido manda uno cada 30 s: basta con un aviso por minuto.
            if ahora - self.ultimo_log_hola >= LOG_HOLA_MS {
                self.ultimo_log_hola = ahora;
                self.log("celu remoto: hola inválido (¿código viejo o reloj del celu corrido?), se descarta");
            }
            return;
        }
        self.ultimo_hola = Some(ahora);
        self.hola_nuevo = true;
    }

    fn al_decision(&mut self, payload: &Value) {
        let Some(d) = self.abrir_sobre(Evento::Decision, payload).and_then(|d| validar_decision(&d, ahora_ms())) else {
            return self.log("celu remoto: decisión inválida, se descarta");
        };
        if !self.nonces.usar(&d.nonce) {
            return self.log("celu remoto: decisión repetida, se descarta");
        }
        let res = if !(self.o.puede_aprobar)() {
            json!({ "id": d.id, "ok": false, "error": APROBAR_APAGADO })
        } else {
            match self.o.proveedor.decidir(&d.id, if d.permitir { Decision::Allow } else { Decision::Deny }, None) {
                Ok(()) => json!({ "id": d.id, "ok": true }),
                Err(e) => json!({ "id": d.id, "ok": false, "error": e }),
            }
        };
        self.mandar(Evento::Resultado, &res);
    }

    fn atender(&mut self, ev: EventoRealtime) {
        let Some(topic) = self.canal.as_ref().map(|c| c.topic.clone()) else { return };
        match ev {
            EventoRealtime::Estado { canal, estado } if canal == topic => match estado {
                EstadoCanal::Subscribed => self.fijar(EstadoRemoto::Listo, None),
                EstadoCanal::ChannelError | EstadoCanal::TimedOut => {
                    self.reintentar_en = ahora_ms() + REINTENTO_MS;
                    self.fijar(EstadoRemoto::Error, Some(ERROR_CANAL));
                }
                EstadoCanal::Closed => {}
            },
            EventoRealtime::Broadcast { canal, evento, payload } if canal == topic => match evento.as_str() {
                "hola" => self.al_hola(&payload),
                "decision" => self.al_decision(&payload),
                _ => {}
            },
            _ => {}
        }
    }

    fn publicar(&mut self) {
        let ahora = ahora_ms();
        let ritmo = |cambio| RitmoEntrada { ahora, ultimo_hola: self.ultimo_hola, ultimo_envio: self.ultimo_envio, cambio, hola_nuevo: self.hola_nuevo };
        // Si ni con un cambio tocaría publicar, no hace falta leer el estado (escanea el uso de cada cuenta).
        if !debe_publicar(&ritmo(true)) {
            return;
        }
        let e = self.o.proveedor.estado(None);
        let h = huella(&e);
        if !debe_publicar(&ritmo(self.ultima_huella.as_deref() != Some(h.as_str()))) {
            return;
        }
        self.hola_nuevo = false;
        self.n += 1;
        let estado = estado_para_remoto(e, (self.o.puede_aprobar)());
        let dato = json!({ "estado": estado, "n": self.n });
        if self.mandar(Evento::Estado, &dato) {
            self.ultimo_envio = Some(ahora);
            self.ultima_huella = Some(h);
        }
    }

    fn tick(&mut self) {
        let secreto = (self.o.secreto)();
        match (self.o.sesion)() {
            None => {
                self.cerrar();
                self.fijar(EstadoRemoto::SinChat, None);
            }
            Some(s) => {
                let otro = self.canal.as_ref().is_none_or(|c| !Arc::ptr_eq(&c.sb, &s.sb) || c.user_id != s.user_id || c.secreto != secreto);
                if otro || (self.estado == EstadoRemoto::Error && ahora_ms() >= self.reintentar_en) {
                    self.cerrar();
                    self.abrir_canal(&s, &secreto);
                } else if let Some(c) = self.canal.as_mut() {
                    // El token del chat se renueva solo: el socket tiene que seguir con el vigente.
                    let token = s.auth.token_de_acceso();
                    if token.is_some() && token != c.token {
                        c.token = token;
                        c.canales.renovar_token();
                    }
                }
            }
        }
        if self.canal.is_some() && self.estado == EstadoRemoto::Listo {
            self.publicar();
        }
        self.avisar();
    }

    /// Lo que llegó del socket, hasta `hasta` o hasta que lo paren.
    fn atender_hasta(&mut self, hasta: Instant, parar: &AtomicBool) {
        while !parar.load(Ordering::SeqCst) {
            let resto = hasta.saturating_duration_since(Instant::now());
            if resto.is_zero() {
                return;
            }
            let espera = resto.min(REVISAR_PARAR);
            let ev = match self.canal.as_ref().map(|c| c.eventos.recv_timeout(espera)) {
                Some(Ok(ev)) => ev,
                Some(Err(RecvTimeoutError::Timeout)) => continue,
                Some(Err(RecvTimeoutError::Disconnected)) | None => {
                    std::thread::sleep(espera);
                    continue;
                }
            };
            self.atender(ev);
        }
    }
}

/// El canal remoto en marcha. Al soltarlo o detenerlo, cierra el socket.
pub struct FuenteRemota {
    parar: Arc<AtomicBool>,
    hilo: Mutex<Option<JoinHandle<()>>>,
}

impl FuenteRemota {
    /// La primera vuelta es en el acto (así la vista ya dice «sin chat» o «conectando»); las demás, en su hilo.
    pub fn iniciar(o: OpcionesRemota) -> FuenteRemota {
        let tick = Duration::from_millis(o.tick_ms.max(1));
        let mut b = Bucle::nuevo(o);
        b.tick();
        let parar = Arc::new(AtomicBool::new(false));
        let p = parar.clone();
        let hilo = std::thread::spawn(move || {
            while !p.load(Ordering::SeqCst) {
                b.atender_hasta(Instant::now() + tick, &p);
                if !p.load(Ordering::SeqCst) {
                    b.tick();
                }
            }
            b.cerrar();
        });
        FuenteRemota { parar, hilo: Mutex::new(Some(hilo)) }
    }

    pub fn detener(&self) {
        self.parar.store(true, Ordering::SeqCst);
        if let Some(h) = self.hilo.lock().unwrap_or_else(|e| e.into_inner()).take() {
            let _ = h.join();
        }
    }
}

impl Drop for FuenteRemota {
    fn drop(&mut self) {
        self.detener();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::features::celular::actividad::Quien;
    use crate::features::celular::pruebas::clave_de;
    use crate::features::celular::remoto_core::topic_celu;
    use crate::features::celular::servidor::ErrorTerminal;
    use crate::features::celular::terminal_core::{PedidoTerminal, RespuestaTerminal};
    use crate::features::celular::tipos::EstadoCelular;
    use crate::features::chat::gotrue::Auth;
    use crate::features::chat::http::pruebas::HttpFalso;
    use crate::features::chat::sesion::pruebas::{carpeta, AlmacenFalso};
    use crate::features::chat::sesion::Sesion;
    use std::sync::mpsc::{channel, Sender};

    const USUARIO: &str = "0b9c1d2e-3f40-4a5b-8c6d-7e8f90a1b2c3";

    #[derive(Default)]
    struct CanalesFalsos {
        unidos: Mutex<Vec<String>>,
        mandados: Mutex<Vec<(String, String, Value)>>,
        cerrado: AtomicBool,
    }

    impl Canales for CanalesFalsos {
        fn unir(&self, c: Canal) {
            assert!(c.privado);
            self.unidos.lock().unwrap().push(c.nombre);
        }
        fn salir(&self, _: &str) {}
        fn renovar_token(&self) {}
        fn mandar(&self, canal: &str, evento: &str, payload: Value) -> bool {
            self.mandados.lock().unwrap().push((canal.into(), evento.into(), payload));
            true
        }
        fn cerrar(&self) {
            self.cerrado.store(true, Ordering::SeqCst);
        }
    }

    #[derive(Default)]
    struct ProveedorFalso {
        decididos: Mutex<Vec<(String, Decision)>>,
        lecturas: Mutex<usize>,
    }

    impl ProveedorDeEstado for ProveedorFalso {
        fn estado(&self, quien: Option<&Quien>) -> EstadoCelular {
            assert!(quien.is_none());
            *self.lecturas.lock().unwrap() += 1;
            EstadoCelular { ahora: ahora_ms(), aprobar: true, terminal: true, terminal_en_wifi: None, adjuntos: None, abre: None, carpetas: None, cuentas: vec![], sesiones: vec![], pedidos: vec![] }
        }
        fn decidir(&self, id: &str, decision: Decision, _: Option<&Quien>) -> Result<(), String> {
            if id == "vencido" {
                return Err("Ese permiso ya no está pendiente.".into());
            }
            self.decididos.lock().unwrap().push((id.into(), decision));
            Ok(())
        }
        fn puede_aprobar(&self, _: Option<&Quien>) -> bool {
            true
        }
        fn clave(&self) -> String {
            clave_de(1)
        }
        fn icono(&self, _: Option<&str>) -> Option<Vec<u8>> {
            None
        }
        fn terminal(&self, _: &PedidoTerminal, _: &dyn Fn() -> bool, _: Option<&Quien>) -> Result<RespuestaTerminal, ErrorTerminal> {
            unreachable!("la terminal no se abre desde afuera")
        }
        fn xterm(&self) -> Option<(String, String)> {
            None
        }
    }

    fn sesion_chat(n: &str) -> SesionChat {
        let http = HttpFalso::nuevo(|_| unreachable!("sin red"));
        let ses = Arc::new(Sesion::abrir(&carpeta(n).join("s.bin"), Arc::new(AlmacenFalso(true)), |_| {}));
        ses.set_item("sb-abc-auth-token", &json!({"access_token": "jwt", "refresh_token": "r", "expires_at": 9_999_999_999i64}).to_string());
        let auth = Arc::new(Auth::nuevo(http.clone(), "https://abc.supabase.co", "anon", ses, || 0));
        let sb = Arc::new(Supabase::nuevo(http, "https://abc.supabase.co", "anon", auth.clone(), "sloth"));
        SesionChat { sb, auth, user_id: USUARIO.into(), supabase_url: "https://abc.supabase.co".into(), anon_key: "anon".into() }
    }

    struct Prueba {
        fuente: FuenteRemota,
        canales: Arc<CanalesFalsos>,
        eventos: Sender<EventoRealtime>,
        cambios: Arc<Mutex<Vec<CambioRemoto>>>,
        proveedor: Arc<ProveedorFalso>,
        aprobar: Arc<AtomicBool>,
        clave: Clave,
        topic: String,
    }

    fn armar(n: &str, con_sesion: bool) -> Prueba {
        let canales = Arc::new(CanalesFalsos::default());
        let (tx, rx) = channel();
        let rx = Mutex::new(Some(rx));
        let c = canales.clone();
        let fabrica: Fabrica = Arc::new(move |_| (c.clone() as Arc<dyn Canales>, rx.lock().unwrap().take().expect("un solo socket")));
        let cambios: Arc<Mutex<Vec<CambioRemoto>>> = Arc::default();
        let anotar = cambios.clone();
        let proveedor = Arc::new(ProveedorFalso::default());
        let aprobar = Arc::new(AtomicBool::new(true));
        let a = aprobar.clone();
        let s = sesion_chat(n);
        let secreto = clave_de(7);
        let sec = secreto.clone();
        let fuente = FuenteRemota::iniciar(OpcionesRemota {
            proveedor: proveedor.clone(),
            sesion: Arc::new(move || con_sesion.then(|| s.clone())),
            secreto: Arc::new(move || sec.clone()),
            puede_aprobar: Arc::new(move || a.load(Ordering::SeqCst)),
            al_cambiar: Arc::new(move |c| anotar.lock().unwrap().push(c)),
            log: Arc::new(|_| {}),
            fabrica,
            tick_ms: 30,
        });
        Prueba { fuente, canales, eventos: tx, cambios, proveedor, aprobar, clave: clave_celu(&secreto, USUARIO).unwrap(), topic: topic_celu(USUARIO) }
    }

    fn esperar(que: &str, f: impl Fn() -> bool) {
        let hasta = Instant::now() + Duration::from_secs(5);
        while !f() {
            assert!(Instant::now() < hasta, "no pasó: {que}");
            std::thread::sleep(Duration::from_millis(10));
        }
    }

    impl Prueba {
        fn ultimo(&self) -> Option<CambioRemoto> {
            self.cambios.lock().unwrap().last().cloned()
        }
        fn mandar(&self, evento: Evento, dato: Value) {
            let payload = sellar(&self.clave, &self.topic, evento, &dato, &iv_aleatorio()).unwrap();
            self.eventos.send(EventoRealtime::Broadcast { canal: self.topic.clone(), evento: evento.como_texto().into(), payload }).unwrap();
        }
        fn mandados(&self, evento: &str) -> Vec<Value> {
            self.canales.mandados.lock().unwrap().iter().filter(|(_, e, _)| e == evento).map(|(_, _, p)| abrir(&self.clave, &self.topic, if evento == "estado" { Evento::Estado } else { Evento::Resultado }, p).unwrap()).collect()
        }
    }

    #[test]
    fn sin_sesion_del_chat_queda_sin_chat_y_no_abre_nada() {
        let p = armar("remoto-sin", false);
        assert_eq!(p.ultimo().map(|c| c.estado), Some(EstadoRemoto::SinChat), "la primera vuelta es en el acto");
        assert!(p.canales.unidos.lock().unwrap().is_empty());
        p.fuente.detener();
    }

    #[test]
    fn publica_solo_con_un_celu_mirando_y_responde_las_decisiones_selladas() {
        let p = armar("remoto-con", true);
        assert_eq!(p.ultimo().map(|c| c.estado), Some(EstadoRemoto::Conectando));
        assert_eq!(*p.canales.unidos.lock().unwrap(), [p.topic.clone()]);
        p.eventos.send(EventoRealtime::Estado { canal: p.topic.clone(), estado: EstadoCanal::Subscribed }).unwrap();
        esperar("listo", || p.ultimo().is_some_and(|c| c.estado == EstadoRemoto::Listo));
        std::thread::sleep(Duration::from_millis(100));
        assert_eq!(*p.proveedor.lecturas.lock().unwrap(), 0, "sin hola no se lee el estado");

        p.mandar(Evento::Hola, json!({ "at": ahora_ms() }));
        esperar("el estado publicado", || !p.mandados("estado").is_empty());
        let e = &p.mandados("estado")[0];
        assert_eq!((e["n"].clone(), e["estado"]["terminal"].clone(), e["estado"]["terminalEnWifi"].clone(), e["estado"]["aprobar"].clone()), (json!(1), json!(false), json!(true), json!(true)));
        esperar("celu activo", || p.ultimo().is_some_and(|c| c.celu_activo));

        p.mandar(Evento::Decision, json!({ "id": "p1", "decision": "allow", "at": ahora_ms(), "nonce": "n".repeat(16) }));
        p.mandar(Evento::Decision, json!({ "id": "p1", "decision": "deny", "at": ahora_ms(), "nonce": "n".repeat(16) }));
        p.mandar(Evento::Decision, json!({ "id": "vencido", "decision": "deny", "at": ahora_ms(), "nonce": "m".repeat(16) }));
        esperar("dos resultados", || p.mandados("resultado").len() == 2);
        assert_eq!(p.mandados("resultado"), [json!({ "id": "p1", "ok": true }), json!({ "id": "vencido", "ok": false, "error": "Ese permiso ya no está pendiente." })]);
        assert_eq!(*p.proveedor.decididos.lock().unwrap(), [("p1".to_string(), Decision::Allow)], "la repetida no se aplica");

        p.aprobar.store(false, Ordering::SeqCst);
        p.mandar(Evento::Decision, json!({ "id": "p2", "decision": "allow", "at": ahora_ms(), "nonce": "o".repeat(16) }));
        esperar("tres resultados", || p.mandados("resultado").len() == 3);
        assert_eq!(p.mandados("resultado")[2]["error"], APROBAR_APAGADO);

        // Un sobre sellado con otra clave no cuenta.
        let ajeno = sellar(&clave_celu(&clave_de(8), USUARIO).unwrap(), &p.topic, Evento::Decision, &json!({ "id": "p3", "decision": "allow", "at": ahora_ms(), "nonce": "q".repeat(16) }), &iv_aleatorio()).unwrap();
        p.eventos.send(EventoRealtime::Broadcast { canal: p.topic.clone(), evento: "decision".into(), payload: ajeno }).unwrap();
        std::thread::sleep(Duration::from_millis(100));
        assert_eq!(p.mandados("resultado").len(), 3);

        p.fuente.detener();
        assert!(p.canales.cerrado.load(Ordering::SeqCst), "al detener se cierra el socket");
    }

    #[test]
    fn si_el_canal_falla_avisa_el_error_de_la_migracion() {
        let p = armar("remoto-error", true);
        p.eventos.send(EventoRealtime::Estado { canal: p.topic.clone(), estado: EstadoCanal::ChannelError }).unwrap();
        esperar("error", || p.ultimo().is_some_and(|c| c.estado == EstadoRemoto::Error && c.error.as_deref() == Some(ERROR_CANAL)));
        p.fuente.detener();
    }
}
