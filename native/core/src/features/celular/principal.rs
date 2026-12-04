//! El cuerpo de la función «celular» (`celular.ts`): la configuración, el servidor del Wi-Fi (y por Tailscale), el canal
//! remoto por el chat, los avisos por ntfy, quién entró y qué hizo, las terminales vistas desde el celu y los canales
//! `feat:celular:*`. Lo que toca la app o el SO entra por `ContextoCelular`. Los timers de `celular.ts` (aviso diferido,
//! celus conectados, pedidos de entrada que vencen, visores sin uso y revisar la IP) son plazos de un solo hilo.
use super::acceso::{para_vista, permisos_de, sin_vencidos, usar, CeluGuardado, Entradas, ResultadoPedir, MAX_CELUS};
use super::actividad::{Actividad, Quien};
use super::adjuntos::{audio_valido, foto_valida, guardar_foto, limpiar_dictado, Subida, TipoAdjunto};
use super::ahora_ms;
use super::ajuste::{Ajustes, Dueno};
use super::config::{ArchivoCelular, Config, Sorteado};
use super::contexto::{ContextoCelular, DICTADO_OCUPADO};
use super::core::{
    armar_estado, carpetas_para_celu, clave_valida_json, cuerpo_ntfy, debe_avisar, elegir_ip, enlace_aviso, https_tailscale, ip_tailscale, leer_limites, pedido_para_celu, puerto_valido, puertos_a_probar, resumen_permiso, servidor_ntfy, tema_valido, texto_aviso, texto_aviso_privado,
    token_ntfy_tras, token_ntfy_valido, CuentaEntrada, DePermisos, Entrada, OrigenesAviso, TextoAviso, TipoAviso, LIMITES_ARCHIVO, TEMA_MIN, VENTANA_AVISOS_MS,
};
use super::escrituras::Escrituras;
use super::espera::{Esperas, Inicio, MotivoEspera};
use super::limite::Limite;
use super::remoto::{CambioRemoto, FuenteRemota, OpcionesRemota};
use super::remoto_core::{enlace_celu, Emparejamiento, CELU_WEB_URL};
use super::sello::{codificar, iv_aleatorio, Repetidos};
use super::servidor::{cupo_de_sesiones, Decision, ErrorTerminal, FuenteWifi, OpcionesWifi, ProveedorDeEstado};
use super::terminal_core::{debe_esperar, nuevo_visor, poner_foto, salida_desde, sin_automaticas, sin_salida, sumar_salida, vencidos, PedidoTerminal, RespuestaTerminal, Salida, Tam, Visor, MAX_DATOS_PESO, VISOR_VENCE_MS};
use super::tipos::{CelularVista, EstadoRemoto, NivelCelu, NtfyVista, RemotoVista, TailscaleVista, TipoEventoCelu};
use crate::avisos::Avisos;
use crate::daemon_protocolo::{HookEventPayload, PtyChunk};
use crate::features::chat::datos::{fabrica_realtime, Fabrica};
use crate::features::chat::http::{Http, HttpUreq, Pedido};
use crate::features::permissions::tipo_de;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Condvar, Mutex, MutexGuard, Weak};
use std::time::Duration;

pub const NOMBRE: &str = "celular";

const LOCAL: &str = "127.0.0.1";
const AVISO_DIFERIDO_MS: i64 = 1000;
const VIGIA_MS: i64 = 5000;
const VENCER_VISORES_MS: i64 = 10_000;
const NTFY_MS: u64 = 8000;
const VALOR_INVALIDO: &str = "Valor inválido.";
const TERMINAL_APAGADA: &str = "La terminal desde el celu está apagada en Sloth.";
const SIN_PERMISO_DE_TERMINAL: &str = "Este celu no tiene permiso para abrir las terminales. En la PC, panel «Celular», podés dárselo.";
const DEMASIADOS: &str = "Esta PC ya tiene demasiados celus con acceso.";

/// Lo que cambia en las pruebas: la red de ntfy, el socket del canal remoto y los ritmos.
pub struct Opciones {
    pub carpeta_features: PathBuf,
    pub http: Arc<dyn Http>,
    /// `None`: el socket de Realtime de verdad, con el token de la sesión del chat.
    pub fabrica: Option<Fabrica>,
    pub revisar_ip_ms: i64,
    pub tick_remoto_ms: u64,
}

impl Opciones {
    pub fn nuevas(carpeta_features: PathBuf) -> Self {
        Opciones { carpeta_features, http: Arc::new(HttpUreq), fabrica: None, revisar_ip_ms: 15_000, tick_remoto_ms: 1000 }
    }
}

fn al_azar(n: usize) -> Vec<u8> {
    let mut b = vec![0u8; n];
    getrandom::getrandom(&mut b).expect("el sistema operativo da bytes al azar");
    b
}

fn nuevo_token() -> String {
    codificar(&al_azar(32))
}

fn nuevo_tema() -> String {
    format!("sloth-{}", hex::encode(al_azar(12)))
}

fn bloquear<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

struct Estado {
    cfg: Config,
    fuente: Option<Arc<FuenteWifi>>,
    /// Por Tailscale: la IP 100.x (directo, http) y 127.0.0.1 (lo que `tailscale serve` pasa a HTTPS). Mismo proveedor y mismas claves.
    extras: Vec<(String, Arc<FuenteWifi>)>,
    ts_servida: Option<String>,
    /// La IP de Tailscale con la que se probó abrir, haya abierto o no: si falla, no se reintenta cada 15 s tirando lo del Wi-Fi.
    ts_intentada: Option<String>,
    ts_error: Option<String>,
    ip_servida: Option<String>,
    ip_cambio: bool,
    error: Option<String>,
    error_de_puerto: bool,
    remota: Option<Arc<FuenteRemota>>,
    /// Cada canal remoto nuevo tiene su número: lo que avisa uno viejo no pisa al actual.
    remota_gen: u64,
    remoto_estado: EstadoRemoto,
    remoto_error: Option<String>,
    celu_activo: bool,
    conectados_antes: usize,
}

impl Estado {
    fn con_https_local(&self) -> bool {
        self.extras.iter().any(|(h, _)| h == LOCAL)
    }
}

/// Cuándo toca cada cosa (ms desde 1970). El hilo del reloj duerme hasta el próximo.
#[derive(Default)]
struct Plazos {
    avisar: Option<i64>,
    vigia: Option<i64>,
    entradas: Option<i64>,
    vencer: Option<i64>,
    revisar_ip: Option<i64>,
    parar: bool,
    corriendo: bool,
}

struct Interno {
    ctx: Arc<dyn ContextoCelular>,
    http: Arc<dyn Http>,
    fabrica: Fabrica,
    revisar_ip_ms: i64,
    tick_remoto_ms: u64,
    archivo: Mutex<ArchivoCelular<'static>>,
    e: Mutex<Estado>,
    actividad: Mutex<Actividad>,
    entradas: Mutex<Entradas>,
    visores: Mutex<HashMap<String, Visor>>,
    /// La PTY se cambia con este cerrojo tomado: así un redimensionado de la PC y un pedido del celu no se cruzan.
    ajustes: Mutex<Ajustes>,
    esperas: Esperas,
    escrituras: Escrituras,
    repetidos: Arc<Repetidos>,
    limite_sesiones: Arc<Limite>,
    /// Un audio del celu a la vez: whisper ocupa la PC.
    transcribiendo: AtomicBool,
    /// Una apertura a la vez: dos juntas podrían elegir el mismo nombre o arrancar dos veces el mismo espacio.
    abriendo: AtomicBool,
    enviados: Mutex<HashMap<String, i64>>,
    /// Abrir y cerrar los servidores no se pisa entre dos pedidos de la UI.
    aplicando: Mutex<()>,
    plazos: Mutex<Plazos>,
    despertar: Condvar,
    yo: Weak<Interno>,
}

/// La función «celular» en marcha.
pub struct Celular {
    i: Arc<Interno>,
}

/// Lo que ve cada servidor (Wi-Fi, Tailscale, remoto). Débil: los servidores no mantienen viva la función.
struct Proveedor(Weak<Interno>);

impl Celular {
    /// Lee (y si hace falta reescribe) `celular.json`. No abre nada hasta `arrancar`.
    pub fn nuevo(ctx: Arc<dyn ContextoCelular>, o: Opciones) -> Celular {
        let sorteado = Sorteado { clave: nuevo_token(), tema: nuevo_tema(), secreto: nuevo_token() };
        let (archivo, cfg, guardar_ya) = ArchivoCelular::abrir(&o.carpeta_features.join("celular.json"), Avisos::global(), ahora_ms(), &sorteado);
        let fabrica = o.fabrica.unwrap_or_else(|| {
            let c = ctx.clone();
            fabrica_realtime(Arc::new(move || c.sesion_chat().and_then(|s| s.auth.token_de_acceso())))
        });
        let i = Arc::new_cyclic(|yo| Interno {
            ctx,
            http: o.http,
            fabrica,
            revisar_ip_ms: o.revisar_ip_ms,
            tick_remoto_ms: o.tick_remoto_ms,
            archivo: Mutex::new(archivo),
            e: Mutex::new(Estado {
                cfg,
                fuente: None,
                extras: Vec::new(),
                ts_servida: None,
                ts_intentada: None,
                ts_error: None,
                ip_servida: None,
                ip_cambio: false,
                error: None,
                error_de_puerto: false,
                remota: None,
                remota_gen: 0,
                remoto_estado: EstadoRemoto::Apagado,
                remoto_error: None,
                celu_activo: false,
                conectados_antes: 0,
            }),
            actividad: Mutex::default(),
            entradas: Mutex::default(),
            visores: Mutex::default(),
            ajustes: Mutex::default(),
            esperas: Esperas::default(),
            escrituras: Escrituras::default(),
            repetidos: Arc::default(),
            limite_sesiones: Arc::new(cupo_de_sesiones()),
            transcribiendo: AtomicBool::new(false),
            abriendo: AtomicBool::new(false),
            enviados: Mutex::default(),
            aplicando: Mutex::new(()),
            plazos: Mutex::default(),
            despertar: Condvar::new(),
            yo: yo.clone(),
        });
        if guardar_ya {
            i.guardar();
        }
        Celular { i }
    }

    /// Abre lo que quedó prendido (el canal remoto, independiente del Wi-Fi, y el servidor) y arranca el reloj.
    pub fn arrancar(&self) {
        self.i.arrancar_reloj();
        self.i.iniciar_remota();
        self.i.aplicar();
    }

    /// Al salir: cierra los servidores, el canal remoto y el reloj.
    pub fn detener(&self) {
        // Antes de devolver los anchos: un pedido que siga en vuelo ya no puede achicar nada sin reloj que lo devuelva.
        bloquear(&self.i.plazos).parar = true;
        self.i.soltar_visores(None);
        self.i.despertar.notify_all();
        self.i.detener_servidores();
        self.i.detener_remota();
    }

    pub fn vista(&self) -> CelularVista {
        self.i.vista()
    }

    /// Lo que ven los servidores: sirve para probar la función sin abrir puertos.
    pub fn proveedor(&self) -> Arc<dyn ProveedorDeEstado> {
        Arc::new(Proveedor(self.i.yo.clone()))
    }

    pub fn encender(&self, on: &Value) -> Result<CelularVista, String> {
        let on = on.as_bool().ok_or(VALOR_INVALIDO)?;
        {
            let mut e = self.i.e();
            e.cfg.encendido = on;
            e.ip_cambio = false;
        }
        if !on {
            self.i.soltar_visores(None);
        }
        self.i.guardar();
        Ok(self.i.aplicar_y_apagar_si_no_abre())
    }

    pub fn puerto(&self, p: &Value) -> Result<CelularVista, String> {
        let p = puerto_valido(Some(p)).ok_or("El puerto tiene que ser un número entre 1024 y 65535.")?;
        self.i.e().cfg.puerto = p;
        self.i.guardar();
        Ok(self.i.aplicar_y_apagar_si_no_abre())
    }

    pub fn tailscale(&self, on: &Value) -> Result<CelularVista, String> {
        let on = on.as_bool().ok_or(VALOR_INVALIDO)?;
        self.i.e().cfg.tailscale.encendido = on;
        self.i.guardar();
        self.i.ctx.log(if on { "celular: también por Tailscale" } else { "celular: Tailscale apagado" });
        Ok(self.i.aplicar())
    }

    pub fn tailscale_https(&self, url: &Value) -> Result<CelularVista, String> {
        let https = if url.as_str() == Some("") { None } else { Some(https_tailscale(url).ok_or("Tiene que ser la dirección que da Tailscale: https://<tu-pc>.<tu-tailnet>.ts.net")?) };
        self.i.e().cfg.tailscale.https = https;
        self.i.guardar();
        Ok(self.i.avisar_y_ver())
    }

    pub fn regenerar(&self) -> CelularVista {
        bloquear(&self.i.actividad).olvidar_celus();
        bloquear(&self.i.entradas).olvidar();
        {
            let mut e = self.i.e();
            e.conectados_antes = 0;
            e.cfg.clave = nuevo_token();
            e.cfg.celus.clear();
        }
        self.i.soltar_visores(None);
        self.i.guardar();
        self.i.ctx.log("clave regenerada: los celus anteriores quedan afuera");
        self.i.avisar_y_ver()
    }

    /// «Dejar entrar» o «No» a un celu que escaneó el QR.
    pub fn entrar(&self, p: &Value) -> Result<CelularVista, String> {
        let (Some(id), Some(si)) = (p.get("id").and_then(Value::as_str), p.get("si").and_then(Value::as_bool)) else { return Err(VALOR_INVALIDO.into()) };
        let ahora = ahora_ms();
        // El tope se mira antes de responder: si no, el celu leería «listo» sin haber quedado en la lista.
        if si && self.i.e().cfg.celus.len() >= MAX_CELUS {
            return Err(format!("{DEMASIADOS} Sacá alguno primero."));
        }
        let r = bloquear(&self.i.entradas).responder(id, si, ahora).ok_or("Ese pedido ya venció o se respondió. Que escaneen el QR de nuevo.")?;
        if si {
            let id = hex::encode(al_azar(6));
            self.i.e().cfg.celus.push(CeluGuardado { id: id.clone(), nombre: r.nombre.clone(), clave: r.clave, nivel: NivelCelu::Controlar, creado: ahora, ultimo: ahora });
            self.i.guardar();
            bloquear(&self.i.actividad).anotar(&Quien { ip: r.ip.clone(), ua: r.ua, celu: Some(id) }, TipoEventoCelu::Entro, "", ahora);
            self.i.ctx.log(&format!("celu nuevo con acceso: {} {}", r.nombre, r.ip));
        }
        self.i.programar_entradas();
        Ok(self.i.avisar_y_ver())
    }

    pub fn nivel(&self, p: &Value) -> Result<CelularVista, String> {
        let (Some(id), Some(nivel)) = (p.get("id").and_then(Value::as_str), p.get("nivel").and_then(Value::as_str).and_then(NivelCelu::desde_texto)) else { return Err(VALOR_INVALIDO.into()) };
        {
            let mut e = self.i.e();
            let c = e.cfg.celus.iter_mut().find(|c| c.id == id).ok_or("Ese celu ya no tiene acceso.")?;
            c.nivel = nivel;
        }
        if nivel != NivelCelu::Controlar {
            self.i.devolver_ancho_de(id);
        }
        self.i.guardar();
        Ok(self.i.avisar_y_ver())
    }

    pub fn sacar(&self, id: &Value) -> Result<CelularVista, String> {
        let id = id.as_str().ok_or(VALOR_INVALIDO)?;
        {
            let mut e = self.i.e();
            let antes = e.cfg.celus.len();
            e.cfg.celus.retain(|c| c.id != id);
            if e.cfg.celus.len() == antes {
                return Err("Ese celu ya no tiene acceso.".into());
            }
        }
        self.i.devolver_ancho_de(id);
        self.i.guardar();
        self.i.ctx.log("celu sacado desde la PC");
        Ok(self.i.avisar_y_ver())
    }

    pub fn terminal(&self, on: &Value) -> Result<CelularVista, String> {
        let on = on.as_bool().ok_or(VALOR_INVALIDO)?;
        self.i.e().cfg.terminal = on;
        if !on {
            self.i.soltar_visores(None);
        }
        self.i.guardar();
        self.i.ctx.log(&format!("terminal desde el celu {}", if on { "prendida" } else { "apagada" }));
        Ok(self.i.avisar_y_ver())
    }

    pub fn aprobar(&self, on: &Value) -> Result<CelularVista, String> {
        let on = on.as_bool().ok_or(VALOR_INVALIDO)?;
        {
            let mut e = self.i.e();
            e.cfg.aprobar = on;
            if !on {
                e.cfg.remoto.aprobar = false;
            }
        }
        self.i.guardar();
        Ok(self.i.avisar_y_ver())
    }

    pub fn ntfy(&self, p: &Value) -> Result<CelularVista, String> {
        let o = p.as_object().cloned().unwrap_or_default();
        let bool_o_nada = |k: &str| -> Result<Option<bool>, String> {
            match o.get(k) {
                None => Ok(None),
                Some(v) => v.as_bool().map(Some).ok_or_else(|| VALOR_INVALIDO.to_string()),
            }
        };
        let encendido = bool_o_nada("encendido")?;
        let privado = bool_o_nada("privado")?;
        let tema = match o.get("tema") {
            None => None,
            Some(t) => Some(t.as_str().filter(|t| tema_valido(t)).ok_or_else(|| format!("El tema va de {TEMA_MIN} a 64 caracteres: letras, números, guion o guion bajo."))?.to_string()),
        };
        let generar = match o.get("generarTema") {
            None => false,
            Some(Value::Bool(true)) => true,
            Some(_) => return Err(VALOR_INVALIDO.into()),
        };
        let mut e = self.i.e();
        let srv = match o.get("servidor") {
            None => e.cfg.ntfy.servidor.clone(),
            Some(s) => servidor_ntfy(Some(s)).ok_or("El servidor tiene que ser una dirección https:// sin usuario, parámetros ni #.")?,
        };
        let token = match o.get("token") {
            None => None,
            Some(Value::Null) => Some(None),
            Some(t) => Some(Some(t.as_str().filter(|t| token_ntfy_valido(t)).ok_or("El token solo puede llevar letras, números, punto, guion y guion bajo (hasta 200).")?)),
        };
        let n = &mut e.cfg.ntfy;
        let cambia_tema = generar || tema.as_ref().is_some_and(|t| *t != n.tema);
        n.token = token_ntfy_tras(&n.servidor, n.token.as_deref(), &srv, token);
        n.tema_renovado = !cambia_tema && encendido != Some(true) && n.tema_renovado;
        n.encendido = encendido.unwrap_or(n.encendido);
        n.tema = if generar { nuevo_tema() } else { tema.unwrap_or_else(|| n.tema.clone()) };
        n.servidor = srv;
        n.privado = privado.unwrap_or(n.privado);
        drop(e);
        self.i.guardar();
        Ok(self.i.avisar_y_ver())
    }

    pub fn remoto(&self, p: &Value) -> Result<CelularVista, String> {
        let bool_o_nada = |k: &str| -> Result<Option<bool>, String> {
            match p.get(k) {
                None => Ok(None),
                Some(v) => v.as_bool().map(Some).ok_or_else(|| VALOR_INVALIDO.to_string()),
            }
        };
        let encendido = bool_o_nada("encendido")?;
        let aprobar = bool_o_nada("aprobar")?;
        let cambia = {
            let mut e = self.i.e();
            if aprobar == Some(true) && !e.cfg.aprobar {
                return Err("Primero prendé “Aprobar desde el celu”.".into());
            }
            let r = &mut e.cfg.remoto;
            let cambia = encendido.is_some_and(|x| x != r.encendido);
            r.encendido = encendido.unwrap_or(r.encendido);
            r.aprobar = aprobar.unwrap_or(r.aprobar);
            cambia
        };
        self.i.guardar();
        if cambia {
            self.i.iniciar_remota();
        }
        Ok(self.i.avisar_y_ver())
    }

    /// Con la clave nueva la PC deja de publicar con la vieja y no abre decisiones selladas con ella. El secreto no frena
    /// una sesión de GitHub robada: para eso se cierran las sesiones de los otros dispositivos.
    pub fn remoto_regenerar(&self, p: &Value) -> Result<CelularVista, String> {
        let cerrar_otras = match p.get("cerrarOtras") {
            None => false,
            Some(v) => v.as_bool().ok_or(VALOR_INVALIDO)?,
        };
        let anterior = {
            let mut e = self.i.e();
            std::mem::replace(&mut e.cfg.remoto.secreto, nuevo_token())
        };
        if let Err(err) = self.i.guardar_o_error() {
            self.i.e().cfg.remoto.secreto = anterior;
            return Err(format!("No se pudo guardar el código nuevo: {err}"));
        }
        self.i.ctx.log("secreto remoto regenerado: los celus anteriores quedan afuera");
        self.i.iniciar_remota();
        let v = self.i.avisar_y_ver();
        if !cerrar_otras {
            return Ok(v);
        }
        let s = self.i.ctx.sesion_chat().ok_or("El código es nuevo, pero sin sesión en el chat no pude cerrar las sesiones de los otros dispositivos.")?;
        s.auth.cerrar_otras().map_err(|e| format!("El código es nuevo, pero no pude cerrar las sesiones de los otros dispositivos: {e}"))?;
        self.i.ctx.log("sesiones del chat de los otros dispositivos cerradas");
        Ok(v)
    }

    pub fn probar_ntfy(&self) -> Result<(), String> {
        self.i.mandar_ntfy(TipoAviso::Termino, "", None, true)
    }

    pub fn visto_ip(&self) {
        self.i.e().ip_cambio = false;
        self.i.avisar();
    }

    /// Salida nueva de una terminal: el visor del celu la guarda y el pedido de mirar que esperaba contesta.
    pub fn al_salida(&self, id: &str, chunks: &[PtyChunk]) {
        let mut visores = bloquear(&self.i.visores);
        let Some(v) = visores.get_mut(id) else { return };
        sumar_salida(v, chunks);
        drop(visores);
        self.i.esperas.avisar(id);
    }

    pub fn al_cierre(&self, id: &str) {
        bloquear(&self.i.ajustes).olvidar(id);
        self.i.esperas.avisar(id);
    }

    /// La PC cambia el tamaño de una terminal: manda ella. `aplicar` corre con el cerrojo de los anchos prestados, para
    /// que un pedido del celu no se cuele entre el cambio y el olvido.
    pub fn al_redimensionar_la_pc(&self, id: &str, aplicar: impl FnOnce()) {
        let habia = {
            let mut ajustes = bloquear(&self.i.ajustes);
            aplicar();
            ajustes.pc_mando(id)
        };
        if habia {
            self.i.esperas.avisar(id);
        }
    }

    /// «Terminó» y «te necesita» por ntfy (el pedido de permiso tiene su propio aviso).
    pub fn al_hook(&self, p: &HookEventPayload) {
        if p.en_fondo.is_some_and(|n| n > 0) {
            return;
        }
        match (p.event.as_str(), p.notification_type.as_deref()) {
            ("Stop", _) => self.i.ntfy_en_fondo(TipoAviso::Termino, &p.ws, None),
            ("Notification", t) if t != Some("permission_prompt") => self.i.ntfy_en_fondo(TipoAviso::TeNecesita, &p.ws, p.message.clone()),
            _ => {}
        }
    }

    /// Un pedido de permiso que espera a la persona: el aviso no lleva el comando ni la ruta.
    pub fn al_permiso(&self, ws: &str, tool: &str) {
        self.i.ntfy_en_fondo(TipoAviso::Permiso, ws, Some(resumen_permiso(tipo_de(tool).texto()).into()));
    }
}

impl Interno {
    fn e(&self) -> MutexGuard<'_, Estado> {
        bloquear(&self.e)
    }

    fn proveedor(&self) -> Arc<dyn ProveedorDeEstado> {
        Arc::new(Proveedor(self.yo.clone()))
    }

    fn guardar_o_error(&self) -> Result<(), String> {
        let cfg = self.e().cfg.clone();
        bloquear(&self.archivo).guardar(&cfg)
    }

    fn guardar(&self) {
        if let Err(e) = self.guardar_o_error() {
            self.ctx.log(&format!("no se pudo guardar la configuración: {e}"));
        }
    }

    fn redes(&self) -> Vec<(String, Vec<super::core::InterfazRed>)> {
        self.ctx.interfaces_de_red()
    }

    fn ip_actual(&self) -> Option<String> {
        elegir_ip(&self.redes())
    }

    fn ip_ts(&self) -> Option<String> {
        ip_tailscale(&self.redes())
    }

    fn vista_remota(&self, e: &Estado) -> RemotoVista {
        let r = &e.cfg.remoto;
        let s = if r.encendido { self.ctx.sesion_chat() } else { None };
        RemotoVista {
            encendido: r.encendido,
            aprobar: r.aprobar,
            estado: if r.encendido { e.remoto_estado } else { EstadoRemoto::Apagado },
            enlace: s.map(|s| enlace_celu(&Emparejamiento { u: s.supabase_url, k: s.anon_key, s: r.secreto.clone(), id: s.user_id }, None)),
            celu_activo: e.celu_activo,
            error: e.remoto_error.clone(),
        }
    }

    fn vista(&self) -> CelularVista {
        let ahora = ahora_ms();
        let (celus, actividad) = {
            let a = bloquear(&self.actividad);
            (a.conectados(ahora), a.eventos().into_iter().take(30).collect())
        };
        let entradas = bloquear(&self.entradas).pendientes(ahora);
        let e = self.e();
        let c = &e.cfg;
        let escuchando = e.fuente.is_some();
        let ip = e.ip_servida.clone().or_else(|| self.ip_actual());
        let enlace = match (&e.fuente, &e.ip_servida) {
            (Some(_), Some(ip)) => Some(format!("http://{ip}:{}/#k={}", c.puerto, c.clave)),
            _ => None,
        };
        let tailscale = TailscaleVista {
            encendido: c.tailscale.encendido,
            ip: e.ts_servida.clone().or_else(|| self.ip_ts()),
            enlace: e.ts_servida.as_ref().map(|ip| format!("http://{ip}:{}/#k={}", c.puerto, c.clave)),
            https: c.tailscale.https.clone(),
            enlace_https: c.tailscale.https.as_ref().filter(|_| e.con_https_local()).map(|h| format!("{h}/#k={}", c.clave)),
            error: e.ts_error.clone(),
        };
        CelularVista {
            encendido: c.encendido,
            escuchando,
            ip,
            puerto: c.puerto,
            enlace,
            aprobar: c.aprobar,
            terminal: c.terminal,
            ntfy: NtfyVista { encendido: c.ntfy.encendido, tema: c.ntfy.tema.clone(), servidor: c.ntfy.servidor.clone(), con_token: c.ntfy.token.is_some(), privado: c.ntfy.privado, tema_renovado: c.ntfy.tema_renovado.then_some(true) },
            error: e.error.clone(),
            ip_cambio: e.ip_cambio,
            remoto: self.vista_remota(&e),
            celus,
            actividad,
            con_acceso: para_vista(&c.celus),
            entradas,
            tailscale,
        }
    }

    fn avisar(&self) {
        self.ctx.emitir_cambio(&self.vista());
    }

    fn avisar_y_ver(&self) -> CelularVista {
        let v = self.vista();
        self.ctx.emitir_cambio(&v);
        v
    }

    fn plazo(&self, f: impl FnOnce(&mut Plazos)) {
        f(&mut bloquear(&self.plazos));
        self.despertar.notify_all();
    }

    fn avisar_pronto(&self) {
        self.plazo(|p| {
            p.avisar.get_or_insert(ahora_ms() + AVISO_DIFERIDO_MS);
        });
    }

    fn revisar_conectados(&self) {
        let n = bloquear(&self.actividad).conectados(ahora_ms()).len();
        let cambio = {
            let mut e = self.e();
            std::mem::replace(&mut e.conectados_antes, n) != n
        };
        if cambio {
            self.avisar_pronto();
        }
        self.plazo(|p| {
            if n == 0 {
                p.vigia = None;
            } else {
                p.vigia.get_or_insert(ahora_ms() + VIGIA_MS);
            }
        });
    }

    fn programar_entradas(&self) {
        let ahora = ahora_ms();
        let prox = bloquear(&self.entradas).proximo_vence(ahora);
        self.plazo(|p| p.entradas = prox.map(|ms| ahora + ms + 50));
    }

    fn programar_revision(&self) {
        let encendido = self.e().cfg.encendido;
        let cada = self.revisar_ip_ms;
        self.plazo(|p| p.revisar_ip = encendido.then(|| ahora_ms() + cada));
    }

    /// Le devuelve a la PC el ancho de esas terminales (de todas con `None`).
    fn devolver_ancho(&self, ids: Option<Vec<String>>) {
        let mut ajustes = bloquear(&self.ajustes);
        for id in ids.unwrap_or_else(|| ajustes.ids()) {
            if let Some((cols, rows)) = ajustes.soltar(&id, self.ctx.tam_pty(&id)) {
                self.ctx.redimensionar_pty(&id, cols, rows);
                self.esperas.avisar(&id);
            }
        }
    }

    fn devolver_ancho_de(&self, celu: &str) {
        let suyas = bloquear(&self.ajustes).de_celu(celu);
        self.devolver_ancho(Some(suyas));
    }

    fn prestar_ancho(&self, p: &PedidoTerminal, cols: u32, quien: Option<&Quien>) {
        let mut ajustes = bloquear(&self.ajustes);
        // Se vuelve a mirar con el cerrojo tomado: si en el medio le sacaron la terminal o Sloth se está cerrando, no se achica.
        let puede = self.permisos(quien).1;
        let cerrando = bloquear(&self.plazos).parar;
        if !puede || cerrando {
            return;
        }
        let Some(pc) = self.ctx.tam_pty(&p.id) else { return };
        let dueno = Dueno { sesion: p.sesion.clone(), celu: quien.and_then(|q| q.celu.clone()) };
        if let Some((cols, rows)) = ajustes.pedir(&p.id, dueno, cols, pc, ahora_ms()) {
            self.ctx.redimensionar_pty(&p.id, cols, rows);
        }
        drop(ajustes);
        self.programar_vencer();
    }

    fn vencer(&self, ahora: i64) {
        let fuera = vencidos(&bloquear(&self.visores), ahora, VISOR_VENCE_MS);
        self.soltar_visores(Some(fuera));
        // La página que pidió el ancho puede haberse ido con otro celu todavía mirando la misma terminal.
        let sin_dueno = bloquear(&self.ajustes).vencidos(ahora, VISOR_VENCE_MS);
        self.devolver_ancho(Some(sin_dueno));
        let quedan = !bloquear(&self.visores).is_empty();
        if quedan || !bloquear(&self.ajustes).vacio() {
            self.programar_vencer();
        }
    }

    fn soltar_visores(&self, ids: Option<Vec<String>>) {
        let todas = ids.is_none();
        self.devolver_ancho(ids.clone());
        let mut visores = bloquear(&self.visores);
        for id in ids.unwrap_or_else(|| visores.keys().cloned().collect()) {
            visores.remove(&id);
            self.esperas.soltar(&id);
        }
        let vacio = visores.is_empty();
        drop(visores);
        if todas {
            self.esperas.soltar_todas();
        }
        if vacio && bloquear(&self.ajustes).vacio() {
            self.plazo(|p| p.vencer = None);
        }
    }

    fn programar_vencer(&self) {
        self.plazo(|p| {
            p.vencer.get_or_insert(ahora_ms() + VENCER_VISORES_MS);
        });
    }

    fn arrancar_reloj(&self) {
        {
            let mut p = bloquear(&self.plazos);
            if p.corriendo {
                return;
            }
            p.corriendo = true;
        }
        let yo = self.yo.clone();
        std::thread::spawn(move || loop {
            let Some(i) = yo.upgrade() else { return };
            let ahora = ahora_ms();
            let vence = |x: &mut Option<i64>| x.take_if(|t| *t <= ahora).is_some();
            let (avisar, vigia, entradas, vencer, revisar) = {
                let mut p = bloquear(&i.plazos);
                if p.parar {
                    return;
                }
                let tocan = (vence(&mut p.avisar), vence(&mut p.vigia), vence(&mut p.entradas), vence(&mut p.vencer), vence(&mut p.revisar_ip));
                if tocan == (false, false, false, false, false) {
                    let prox = [p.avisar, p.vigia, p.entradas, p.vencer, p.revisar_ip].into_iter().flatten().min();
                    // Sin nada que esperar igual se despierta de vez en cuando: así suelta la función si se la deja de usar.
                    let espera = prox.map_or(500, |t| (t - ahora).clamp(1, 500));
                    let _ = i.despertar.wait_timeout(p, Duration::from_millis(espera as u64));
                    continue;
                }
                tocan
            };
            if avisar {
                i.avisar();
            }
            if vigia {
                i.revisar_conectados();
            }
            if entradas {
                i.avisar();
                i.programar_entradas();
            }
            if vencer {
                i.vencer(ahora_ms());
            }
            if revisar {
                i.revisar_ip();
                i.programar_revision();
            }
        });
    }

    fn detener_servidores(&self) {
        let (f, otras) = {
            let mut e = self.e();
            e.ip_servida = None;
            e.ts_servida = None;
            e.ts_intentada = None;
            (e.fuente.take(), std::mem::take(&mut e.extras))
        };
        self.esperas.soltar_todas();
        if let Some(f) = f {
            f.detener();
        }
        for (_, f) in otras {
            f.detener();
        }
    }

    fn abrir_fuente(&self, host: &str, puerto: u16, local: bool) -> std::io::Result<Arc<FuenteWifi>> {
        let log = self.ctx.clone();
        let mut o = OpcionesWifi::nuevas(host, puerto, self.proveedor());
        o.repetidos = Some(self.repetidos.clone());
        o.limite_sesiones = Some(self.limite_sesiones.clone());
        o.log = Some(Arc::new(move |m: &str| log.log(m)));
        // Por 127.0.0.1 entran todos los celus que usan la dirección https: más conexiones, y en el panel se ven como «Tailscale (HTTPS)».
        if local {
            o.max_conexiones_por_ip = Some(64);
            o.etiqueta = Some("Tailscale (HTTPS)".into());
        }
        let f = Arc::new(FuenteWifi::nueva(o));
        f.iniciar()?;
        Ok(f)
    }

    /// Que Tailscale no abra no apaga lo del Wi-Fi: el error queda en su sección.
    fn iniciar_tailscale(&self) {
        let (encendido, puerto) = {
            let mut e = self.e();
            e.ts_error = None;
            (e.cfg.tailscale.encendido && e.fuente.is_some(), e.cfg.puerto)
        };
        if !encendido {
            return;
        }
        let ip = self.ip_ts();
        self.e().ts_intentada = ip.clone();
        let hosts: Vec<&str> = ip.as_deref().into_iter().chain([LOCAL]).collect();
        for host in hosts {
            match self.abrir_fuente(host, puerto, host == LOCAL) {
                Ok(f) => {
                    let mut e = self.e();
                    e.extras.push((host.to_string(), f));
                    if Some(host) == ip.as_deref() {
                        e.ts_servida = ip.clone();
                    }
                }
                Err(err) => self.e().ts_error = Some(format!("No pude abrir {host}:{puerto}: {err}")),
            }
        }
        if ip.is_none() {
            self.e().ts_error = Some("No encontré Tailscale conectado en esta PC. Abrilo e iniciá sesión (en la PC y en el celu, con la misma cuenta).".into());
        }
    }

    fn iniciar(&self) {
        self.detener_servidores();
        let (encendido, puerto) = {
            let mut e = self.e();
            e.error = None;
            e.error_de_puerto = false;
            (e.cfg.encendido, e.cfg.puerto)
        };
        if !encendido {
            return;
        }
        let Some(ip) = self.ip_actual() else {
            self.e().error = Some("No encontré la red de casa. Conectá la PC al Wi-Fi (o por cable al mismo router que el celu).".into());
            return;
        };
        use std::io::ErrorKind;
        let mut abierto = (puerto, self.abrir_fuente(&ip, puerto, false));
        for otro in puertos_a_probar(puerto).into_iter().skip(1) {
            if !matches!(&abierto.1, Err(e) if matches!(e.kind(), ErrorKind::AddrInUse | ErrorKind::PermissionDenied)) {
                break;
            }
            abierto = (otro, self.abrir_fuente(&ip, otro, false));
        }
        match abierto.1 {
            Ok(f) => {
                {
                    let mut e = self.e();
                    e.fuente = Some(f);
                    e.ip_servida = Some(ip);
                    e.cfg.puerto = abierto.0;
                }
                if abierto.0 != puerto {
                    self.ctx.log(&format!("el puerto {puerto} estaba ocupado: se usa el {}", abierto.0));
                    self.guardar();
                }
                self.iniciar_tailscale();
            }
            Err(err) => {
                let mut e = self.e();
                e.error_de_puerto = matches!(err.kind(), ErrorKind::AddrInUse | ErrorKind::PermissionDenied);
                e.error = Some(match err.kind() {
                    ErrorKind::AddrInUse => format!("El puerto {puerto} ya lo usa otro programa. Elegí otro."),
                    ErrorKind::PermissionDenied => format!("Windows no deja usar el puerto {puerto}. Elegí otro."),
                    _ => format!("No pude abrir el servidor: {err}"),
                });
            }
        }
    }

    /// Si la PC cambió de IP (otra red, el router le dio otra), se reabre en la nueva y se avisa: el QR viejo ya no sirve.
    fn revisar_ip(&self) {
        let _g = bloquear(&self.aplicando);
        let (encendido, ts, servida, con_fuente, intentada) = {
            let e = self.e();
            (e.cfg.encendido, e.cfg.tailscale.encendido, e.ip_servida.clone(), e.fuente.is_some(), e.ts_intentada.clone())
        };
        if !encendido {
            return;
        }
        let ip = self.ip_actual();
        let ts_cambio = ts && con_fuente && self.ip_ts() != intentada;
        if ip == servida && (con_fuente || ip.is_none()) && !ts_cambio {
            return;
        }
        self.iniciar();
        let ahora = self.e().ip_servida.clone();
        if let (Some(antes), Some(ahora)) = (servida, ahora) {
            if antes != ahora {
                self.e().ip_cambio = true;
                self.ctx.emitir("ip-cambio", json!({ "antes": antes, "ahora": ahora }));
            }
        }
        self.avisar();
    }

    fn aplicar(&self) -> CelularVista {
        let _g = bloquear(&self.aplicando);
        self.iniciar();
        self.programar_revision();
        self.avisar_y_ver()
    }

    /// Si el usuario prendió o cambió el puerto y no se pudo abrir, no queda «encendido» reintentando a ciegas.
    fn aplicar_y_apagar_si_no_abre(&self) -> CelularVista {
        let v = self.aplicar();
        {
            let mut e = self.e();
            if !(e.cfg.encendido && e.fuente.is_none() && e.error_de_puerto) {
                return v;
            }
            e.cfg.encendido = false;
        }
        self.guardar();
        self.programar_revision();
        self.avisar_y_ver()
    }

    fn detener_remota(&self) {
        let f = {
            let mut e = self.e();
            e.remota_gen += 1;
            e.remoto_estado = EstadoRemoto::Apagado;
            e.remoto_error = None;
            e.celu_activo = false;
            e.remota.take()
        };
        if let Some(f) = f {
            f.detener();
        }
    }

    /// Independiente del Wi-Fi: anda aunque el servidor de casa esté apagado.
    fn iniciar_remota(&self) {
        let _g = bloquear(&self.aplicando);
        self.detener_remota();
        let gen = {
            let e = self.e();
            if !e.cfg.remoto.encendido {
                return;
            }
            e.remota_gen
        };
        let (yo1, yo2, yo3) = (self.yo.clone(), self.yo.clone(), self.yo.clone());
        let ctx = self.ctx.clone();
        let log = self.ctx.clone();
        let f = FuenteRemota::iniciar(OpcionesRemota {
            proveedor: self.proveedor(),
            sesion: Arc::new(move || ctx.sesion_chat()),
            secreto: Arc::new(move || yo1.upgrade().map(|i| i.e().cfg.remoto.secreto.clone()).unwrap_or_default()),
            puede_aprobar: Arc::new(move || yo2.upgrade().is_some_and(|i| i.e().cfg.aprobar && i.e().cfg.remoto.aprobar)),
            al_cambiar: Arc::new(move |c: CambioRemoto| {
                let Some(i) = yo3.upgrade() else { return };
                {
                    let mut e = i.e();
                    if e.remota_gen != gen {
                        return;
                    }
                    e.remoto_estado = c.estado;
                    e.remoto_error = c.error;
                    e.celu_activo = c.celu_activo;
                }
                i.avisar();
            }),
            log: Arc::new(move |m: &str| log.log(m)),
            fabrica: self.fabrica.clone(),
            tick_ms: self.tick_remoto_ms,
        });
        let f = Arc::new(f);
        let mut e = self.e();
        if e.remota_gen == gen {
            e.remota = Some(f);
        } else {
            drop(e);
            f.detener();
        }
    }

    fn mandar_ntfy(&self, tipo: TipoAviso, ws_id: &str, detalle: Option<&str>, prueba: bool) -> Result<(), String> {
        let (n, wifi, remoto, https) = {
            let e = self.e();
            let c = &e.cfg;
            let wifi = e.fuente.as_ref().and(e.ip_servida.clone()).map(|ip| (ip, c.puerto));
            let https = c.tailscale.https.clone().filter(|_| c.tailscale.encendido && e.con_https_local());
            (c.ntfy.clone(), wifi, c.remoto.encendido, https)
        };
        if !prueba && (!n.encendido || self.ctx.no_molestar()) {
            return Ok(());
        }
        if !tema_valido(&n.tema) {
            return Err("El tema de ntfy no es válido.".into());
        }
        // Con Sloth en primer plano el aviso ya se ve en la PC: el celu es para cuando estás en otra cosa.
        if !prueba && self.ctx.ventana_enfocada() {
            return Ok(());
        }
        let texto = if prueba {
            TextoAviso { titulo: "Sloth".into(), cuerpo: "Así te van a llegar los avisos.".into() }
        } else {
            let Some(ws) = self.ctx.espacios().into_iter().find(|w| w.id == ws_id) else { return Ok(()) };
            if !debe_avisar(&mut bloquear(&self.enviados), &format!("{ws_id}:{tipo:?}"), ahora_ms(), VENTANA_AVISOS_MS) {
                return Ok(());
            }
            if n.privado {
                texto_aviso_privado(tipo)
            } else {
                let agente = self.ctx.cuentas().into_iter().find(|c| c.id == ws.account_id).map_or_else(|| "Claude".to_string(), |c| c.agente);
                texto_aviso(tipo, &ws.name, detalle, &agente)
            }
        };
        let abrir = enlace_aviso(&OrigenesAviso { wifi: wifi.as_ref().map(|(ip, p)| (ip.as_str(), *p)), remoto: remoto.then_some(CELU_WEB_URL), https: https.as_deref(), privado: n.privado });
        let mut pedido = Pedido::nuevo("POST", &n.servidor).con_cabecera("content-type", "application/json").con_timeout(NTFY_MS);
        if let Some(t) = &n.token {
            pedido = pedido.con_cabecera("authorization", &format!("Bearer {t}"));
        }
        let pedido = pedido.con_cuerpo(cuerpo_ntfy(&n.tema, tipo, &texto, abrir.as_deref()).to_string().into_bytes());
        let r = self.http.pedir(&pedido).map_err(|e| e.to_string())?;
        if !r.ok() {
            return Err(format!("ntfy respondió {}.", r.estado));
        }
        Ok(())
    }

    fn ntfy_en_fondo(&self, tipo: TipoAviso, ws: &str, detalle: Option<String>) {
        if !self.e().cfg.ntfy.encendido {
            return;
        }
        let (yo, ws) = (self.yo.clone(), ws.to_string());
        std::thread::spawn(move || {
            let Some(i) = yo.upgrade() else { return };
            if let Err(e) = i.mandar_ntfy(tipo, &ws, detalle.as_deref(), false) {
                i.ctx.log(&format!("ntfy: {e}"));
            }
        });
    }

    fn celu_de(&self, e: &Estado, quien: Option<&Quien>) -> Option<CeluGuardado> {
        let id = quien?.celu.as_deref()?;
        e.cfg.celus.iter().find(|c| c.id == id).cloned()
    }

    /// Sin `quien` (la fuente remota, que tiene su propia llave) valen solo los interruptores.
    fn permisos(&self, quien: Option<&Quien>) -> (bool, bool) {
        let e = self.e();
        let (aprobar, terminal) = (e.cfg.aprobar, e.cfg.terminal);
        match quien {
            None => (aprobar, terminal),
            Some(_) => self.celu_de(&e, quien).map_or((false, false), |c| permisos_de(c.nivel, aprobar, terminal)),
        }
    }

    fn anotar_celu(&self, quien: Option<&Quien>, tipo: TipoEventoCelu, ws: &str) {
        let Some(q) = quien else { return };
        let nombre = self.ctx.nombre_espacio(ws).unwrap_or_else(|| "un espacio".into());
        if bloquear(&self.actividad).anotar(q, tipo, &nombre, ahora_ms()) {
            self.avisar_pronto();
        }
    }

    fn limites(&self, cuentas: &[super::contexto::CuentaInfo]) -> HashMap<String, super::core::LimitesLeidos> {
        let ahora = ahora_ms();
        cuentas
            .iter()
            .map(|a| {
                // El archivo de límites lo escribe la statusline de Claude: otro agente no lo tiene y no se lo busca.
                let l = if a.limites_por_statusline {
                    leer_limites(std::fs::read_to_string(PathBuf::from(&a.config_dir).join(LIMITES_ARCHIVO)).ok().as_deref(), ahora)
                } else {
                    self.ctx.limites_del_agente(&a.id).unwrap_or_else(|| leer_limites(None, ahora))
                };
                (a.id.clone(), l)
            })
            .collect()
    }

    fn entrar_celu(&self, cuerpo: &Value, quien: &Quien) -> (u16, Value) {
        let clave = cuerpo.get("clave");
        let qr = self.e().cfg.clave.clone();
        let Some(clave) = clave.filter(|c| clave_valida_json(Some(c))).and_then(Value::as_str).filter(|c| *c != qr) else { return (400, json!({ "error": "Pedido inválido." })) };
        // Un celu que ya tenía acceso y volvió a escanear el QR sigue con su clave: no se suma otro a la lista.
        let n = {
            let e = self.e();
            if e.cfg.celus.iter().any(|c| c.clave == clave) {
                return (200, json!({ "estado": "listo" }));
            }
            e.cfg.celus.len()
        };
        let ahora = ahora_ms();
        if cuerpo.get("consultar") == Some(&Value::Bool(true)) {
            return (200, json!({ "estado": bloquear(&self.entradas).estado(clave, ahora).como_texto() }));
        }
        if n >= MAX_CELUS {
            return (403, json!({ "error": format!("{DEMASIADOS} Sacá alguno en el panel «Celular».") }));
        }
        let r = bloquear(&self.entradas).pedir(clave, quien, ahora);
        let codigo = match r {
            ResultadoPedir::Error(e) => return (409, json!({ "error": e })),
            ResultadoPedir::Codigo(c) => c,
        };
        self.ctx.log(&format!("un celu pide entrar: {}", quien.ip));
        self.programar_entradas();
        self.avisar();
        (200, json!({ "codigo": codigo, "estado": "esperando" }))
    }

    fn respuesta(&self, p: &PedidoTerminal, con_visor: bool, viva: bool, salida: Salida) -> RespuestaTerminal {
        let mut ajustes = bloquear(&self.ajustes);
        let tamano = ajustes.tamano(&p.id, p.sesion.as_deref(), self.ctx.tam_pty(&p.id));
        RespuestaTerminal::de(salida, viva && con_visor, tamano)
    }

    fn usado(&self, id: &str) -> bool {
        bloquear(&self.visores).get_mut(id).map(|v| v.usado_en = ahora_ms()).is_some()
    }

    fn acceso_a_terminal(&self, id: &str, quien: Option<&Quien>) -> Result<(), ErrorTerminal> {
        if !self.e().cfg.terminal {
            return error(403, TERMINAL_APAGADA);
        }
        if !self.permisos(quien).1 {
            return error(403, SIN_PERMISO_DE_TERMINAL);
        }
        if self.ctx.nombre_espacio(id).is_none() {
            return error(404, "Ese espacio ya no está en la PC.");
        }
        Ok(())
    }

    /// Un adjunto pide lo mismo que escribir en esa terminal, abierta, y además la clave de un celu: sin ella no hay a
    /// quién medirle el permiso.
    fn puede_adjuntar(&self, id: &str, quien: Option<&Quien>) -> Result<(), ErrorTerminal> {
        if !quien.is_some_and(|q| q.celu.is_some()) {
            return error(403, "Solo un celu con acceso puede mandar adjuntos.");
        }
        self.acceso_a_terminal(id, quien)?;
        if !self.ctx.terminal_viva(id) {
            return error(409, "Esa sesión no está abierta.");
        }
        Ok(())
    }

    fn subir(&self, s: &Subida, quien: Option<&Quien>) -> Result<Value, ErrorTerminal> {
        self.puede_adjuntar(&s.id, quien)?;
        let respuesta = match s.tipo {
            TipoAdjunto::Audio => self.dictar(s, quien)?,
            TipoAdjunto::Foto => self.recibir_foto(s.bytes)?,
        };
        self.anotar_celu(quien, TipoEventoCelu::Adjunto, &s.id);
        Ok(respuesta)
    }

    fn dictar(&self, s: &Subida, quien: Option<&Quien>) -> Result<Value, ErrorTerminal> {
        if !audio_valido(s.bytes) {
            return error(400, "Ese audio no sirve.");
        }
        let Some(_turno) = Turno::tomar(&self.transcribiendo) else { return error(429, "La PC está transcribiendo otro audio.") };
        let texto = self.ctx.transcribir(s.bytes).map_err(|e| ErrorTerminal { status: if e == DICTADO_OCUPADO { 429 } else { 409 }, error: e })?;
        // Transcribir tarda: mientras tanto pudieron sacar el celu, apagar la terminal o cerrarse la sesión.
        self.puede_adjuntar(&s.id, quien)?;
        let texto = limpiar_dictado(&texto);
        if texto.is_empty() {
            return error(409, "No se escuchó nada.");
        }
        Ok(json!({ "texto": texto }))
    }

    fn recibir_foto(&self, bytes: &[u8]) -> Result<Value, ErrorTerminal> {
        if !foto_valida(bytes) {
            return error(400, "Esa foto no sirve.");
        }
        let nombre = format!("{}.jpg", hex::encode(iv_aleatorio()));
        let guardada = self.ctx.carpeta_adjuntos().ok_or_else(|| "no hay dónde".to_string()).and_then(|dir| guardar_foto(&dir, &nombre, bytes).map_err(|e| e.to_string()));
        match guardada {
            Ok(ruta) => Ok(json!({ "ruta": ruta.to_string_lossy() })),
            Err(e) => {
                self.ctx.log(&format!("no se pudo guardar la foto del celu: {e}"));
                error(409, "La PC no pudo guardar la foto.")
            }
        }
    }

    /// Arrancar un proceso pide lo mismo que escribir en una terminal y, además, la clave de un celu.
    fn abrir_sesion(&self, cuenta: &str, espacio: &str, quien: Option<&Quien>) -> Result<Value, ErrorTerminal> {
        if !quien.is_some_and(|q| q.celu.is_some()) {
            return error(403, "Solo un celu con acceso puede abrir sesiones.");
        }
        self.acceso_a_terminal(espacio, quien)?;
        if !self.ctx.cuentas().iter().any(|c| c.id == cuenta) {
            return error(404, "Esa cuenta ya no está en la PC.");
        }
        let Some(_turno) = Turno::tomar(&self.abriendo) else { return error(429, "La PC está abriendo otra sesión.") };
        let (id, nombre) = self.ctx.abrir_sesion(cuenta, espacio).or_else(|e| {
            self.ctx.log(&format!("no se pudo abrir una sesión desde el celu: {e}"));
            error(409, "La PC no pudo abrir la sesión. Fijate en la PC.")
        })?;
        self.anotar_celu(quien, TipoEventoCelu::Sesion, &id);
        Ok(json!({ "id": id, "nombre": nombre }))
    }

    fn terminal(&self, p: &PedidoTerminal, cancelada: &dyn Fn() -> bool, quien: Option<&Quien>) -> Result<RespuestaTerminal, ErrorTerminal> {
        self.acceso_a_terminal(&p.id, quien)?;
        if p.desde == -1 && !p.solo_escribir {
            self.anotar_celu(quien, TipoEventoCelu::Abrio, &p.id);
        }
        let viva = self.ctx.terminal_viva(&p.id);
        let nuevo = viva && {
            let mut visores = bloquear(&self.visores);
            !visores.contains_key(&p.id) && visores.insert(p.id.clone(), nuevo_visor(ahora_ms())).is_none()
        };
        if nuevo {
            self.programar_vencer();
            // Lo que llega en vivo mientras se pide la foto queda en el visor y la foto no lo pisa.
            match self.ctx.foto_terminal(&p.id) {
                Ok(f) => {
                    if let Some(v) = bloquear(&self.visores).get_mut(&p.id) {
                        poner_foto(v, &f.chunks, f.hasta);
                    }
                }
                Err(_) => {
                    bloquear(&self.visores).remove(&p.id);
                }
            }
        }
        let hay = self.usado(&p.id);
        bloquear(&self.ajustes).usar(&p.id, p.sesion.as_deref(), ahora_ms());
        // Un reintento (la respuesta se perdió) trae el mismo número: lo que ya se escribió no se escribe dos veces.
        let nueva = |clave: &str| match (&p.sesion, p.n) {
            (Some(s), Some(n)) => self.escrituras.nueva(clave, s, n as i64, ahora_ms()),
            _ => true,
        };
        if let Some(tam) = &p.tam {
            // El ancho lleva su propia numeración: un pedido atrasado no pisa uno posterior ni hace descartar lo tipeado.
            if nueva(&format!("{}~ancho", p.id)) {
                match tam {
                    Tam::Pc => self.devolver_ancho(Some(vec![p.id.clone()])),
                    Tam::Dim { cols, .. } if hay && viva => self.prestar_ancho(p, *cols, quien),
                    Tam::Dim { .. } => {}
                }
            }
        }
        if p.escribir.is_some() && nueva(&p.id) && hay && viva {
            // Lo que el xterm del celu contesta solo (posición, foco, mouse) no es entrada del usuario.
            let texto = p.escribir.as_deref().map(sin_automaticas).unwrap_or_default();
            if !texto.is_empty() {
                self.ctx.escribir_pty(&p.id, &texto);
                self.anotar_celu(quien, TipoEventoCelu::Escribio, &p.id);
            }
        }
        if p.solo_escribir {
            return Ok(self.respuesta(p, hay, viva, sin_salida(p)));
        }
        let salida = match bloquear(&self.visores).get(&p.id) {
            Some(v) => salida_desde(v, p.desde, MAX_DATOS_PESO),
            None => Salida { reinicio: p.desde != -1, datos: String::new(), hasta: 0, mas: false },
        };
        if !(hay && debe_esperar(p, salida.reinicio, &salida.datos, viva)) {
            return Ok(self.respuesta(p, hay, viva, salida));
        }
        let motivo = match self.esperas.abrir(&p.id, p.espera.unwrap_or(0) as f64, p.sesion.as_deref().unwrap_or(""), cancelada()) {
            Inicio::SinCupo => return error(429, "La PC tiene demasiadas terminales abiertas desde el celu."),
            Inicio::Resuelta(m) => m,
            Inicio::Abierta(t) => {
                self.usado(&p.id);
                self.esperas.bloquear(t, cancelada)
            }
        };
        // Mientras esperaba pudo apagarse la terminal del celu o soltarse el visor: se vuelve a mirar todo, nada de lo de antes vale.
        if !self.e().cfg.terminal {
            return error(403, TERMINAL_APAGADA);
        }
        let sigue = self.ctx.terminal_viva(&p.id);
        let actual = self.usado(&p.id);
        if !actual || matches!(motivo, MotivoEspera::Soltada | MotivoEspera::Cancelada) {
            return Ok(self.respuesta(p, actual, sigue, sin_salida(p)));
        }
        let salida = bloquear(&self.visores).get(&p.id).map(|v| salida_desde(v, p.desde, MAX_DATOS_PESO)).unwrap_or_else(|| sin_salida(p));
        Ok(self.respuesta(p, true, sigue, salida))
    }
}

fn error<T>(status: u16, texto: &str) -> Result<T, ErrorTerminal> {
    Err(ErrorTerminal { status, error: texto.into() })
}

struct Turno<'a>(&'a AtomicBool);

impl<'a> Turno<'a> {
    fn tomar(ocupado: &'a AtomicBool) -> Option<Self> {
        (!ocupado.swap(true, Ordering::SeqCst)).then(|| Turno(ocupado))
    }
}

impl Drop for Turno<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::SeqCst);
    }
}

impl ProveedorDeEstado for Proveedor {
    fn estado(&self, quien: Option<&Quien>) -> super::tipos::EstadoCelular {
        let Some(i) = self.0.upgrade() else { return armar_estado(&vacio(), &DePermisos) };
        let ahora = ahora_ms();
        let usado = {
            let mut e = i.e();
            let id = quien.and_then(|q| q.celu.clone());
            id.and_then(|id| e.cfg.celus.iter_mut().find(|c| c.id == id)).is_some_and(|c| usar(c, ahora))
        };
        if usado {
            i.guardar();
        }
        if let Some(q) = quien {
            let nuevo = bloquear(&i.actividad).visto(q, ahora);
            if nuevo {
                let dispositivo = bloquear(&i.actividad).conectados(ahora).into_iter().find(|x| x.ip == q.ip).map(|c| c.dispositivo);
                i.ctx.log(&format!("celu conectado: {} {}", dispositivo.as_deref().unwrap_or("?"), q.ip));
                i.ctx.emitir("celu-nuevo", json!({ "dispositivo": dispositivo.as_deref().unwrap_or("Un celu"), "ip": q.ip }));
                i.avisar_pronto();
            }
            i.revisar_conectados();
        }
        let cuentas = i.ctx.cuentas();
        let uso = i.ctx.escanear_uso().unwrap_or_else(|e| {
            i.ctx.log(&format!("no se pudo leer el uso: {e}"));
            i.ctx.uso_reciente()
        });
        let (aprobar, terminal) = i.permisos(quien);
        let entrada = Entrada {
            ahora,
            aprobar,
            terminal,
            cuentas: cuentas.iter().map(|c| CuentaEntrada { id: c.id.clone(), label: c.label.clone() }).collect(),
            espacios: i.ctx.espacios(),
            agentes: i.ctx.agentes(),
            uso,
            limites: i.limites(&cuentas),
            pedidos: i.ctx.pedidos_pendientes(),
        };
        let mut estado = armar_estado(&entrada, &DePermisos);
        let celu_con_terminal = (terminal && quien.is_some_and(|q| q.celu.is_some())).then_some(true);
        estado.adjuntos = celu_con_terminal;
        estado.abre = celu_con_terminal;
        estado.carpetas = celu_con_terminal.map(|_| carpetas_para_celu(&entrada.espacios));
        estado
    }

    fn decidir(&self, id: &str, decision: Decision, quien: Option<&Quien>) -> Result<(), String> {
        let i = self.0.upgrade().ok_or("Sloth se está cerrando.")?;
        if !i.e().cfg.aprobar {
            return Err("Aprobar desde el celu está apagado en Sloth.".into());
        }
        if !i.permisos(quien).0 {
            return Err("Este celu solo puede mirar. En la PC, panel «Celular», podés darle permiso para aprobar.".into());
        }
        let pedido = i.ctx.pedidos_pendientes().into_iter().find(|p| p.id == id);
        // Una página vieja no sabe de `cortado`: la PC no acepta aprobar algo que el celu no pudo mostrar entero.
        if decision == Decision::Allow && pedido.as_ref().is_some_and(|p| pedido_para_celu(&p.tool, &p.input, &DePermisos).cortado.is_some()) {
            return Err("Es demasiado largo para verlo entero en el celu: respondelo en la PC.".into());
        }
        i.ctx.responder_permiso(id, decision)?;
        let permitido = decision == Decision::Allow;
        if let Some(p) = pedido {
            i.anotar_celu(quien, if permitido { TipoEventoCelu::Aprobo } else { TipoEventoCelu::Rechazo }, &p.ws);
        }
        i.ctx.log(&format!("permiso {} desde el celu", if permitido { "aprobado" } else { "rechazado" }));
        Ok(())
    }

    fn puede_aprobar(&self, quien: Option<&Quien>) -> bool {
        self.0.upgrade().is_some_and(|i| i.permisos(quien).0)
    }

    fn clave(&self) -> String {
        self.0.upgrade().map(|i| i.e().cfg.clave.clone()).unwrap_or_default()
    }

    fn celus(&self) -> Vec<(String, String)> {
        let Some(i) = self.0.upgrade() else { return vec![] };
        let podados = {
            let mut e = i.e();
            let vivos = sin_vencidos(&e.cfg.celus, ahora_ms());
            let podados = vivos.len() != e.cfg.celus.len();
            e.cfg.celus = vivos;
            podados
        };
        if podados {
            i.guardar();
            i.avisar_pronto();
        }
        let lista = i.e().cfg.celus.iter().map(|c| (c.id.clone(), c.clave.clone())).collect();
        lista
    }

    fn admite_entrar(&self) -> bool {
        true
    }

    fn entrar(&self, cuerpo: &Value, quien: &Quien) -> (u16, Value) {
        match self.0.upgrade() {
            Some(i) => i.entrar_celu(cuerpo, quien),
            None => (400, json!({ "error": "Pedido inválido." })),
        }
    }

    fn icono(&self, archivo: Option<&str>) -> Option<Vec<u8>> {
        self.0.upgrade()?.ctx.leer_icono(archivo)
    }

    fn terminal(&self, p: &PedidoTerminal, cancelada: &dyn Fn() -> bool, quien: Option<&Quien>) -> Result<RespuestaTerminal, ErrorTerminal> {
        let i = self.0.upgrade().ok_or_else(|| ErrorTerminal { status: 403, error: TERMINAL_APAGADA.into() })?;
        i.terminal(p, cancelada, quien)
    }

    fn xterm(&self) -> Option<(String, String)> {
        self.0.upgrade()?.ctx.xterm()
    }

    fn admite_subida(&self) -> bool {
        self.0.upgrade().is_some_and(|i| i.e().cfg.terminal)
    }

    fn subir(&self, s: &Subida, quien: Option<&Quien>) -> Result<Value, ErrorTerminal> {
        let i = self.0.upgrade().ok_or_else(|| ErrorTerminal { status: 403, error: TERMINAL_APAGADA.into() })?;
        i.subir(s, quien)
    }

    fn abrir_sesion(&self, cuenta: &str, espacio: &str, quien: Option<&Quien>) -> Result<Value, ErrorTerminal> {
        let i = self.0.upgrade().ok_or_else(|| ErrorTerminal { status: 403, error: TERMINAL_APAGADA.into() })?;
        i.abrir_sesion(cuenta, espacio, quien)
    }
}

fn vacio() -> Entrada {
    Entrada { ahora: ahora_ms(), aprobar: false, terminal: false, cuentas: vec![], espacios: vec![], agentes: HashMap::new(), uso: HashMap::new(), limites: HashMap::new(), pedidos: vec![] }
}

#[cfg(test)]
#[path = "principal_pruebas.rs"]
mod tests;
