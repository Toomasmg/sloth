//! «celular» (`feat:celular:*`). Es del núcleo porque vive de sus terminales, agentes, permisos y ajustes; la función
//! entera está en `sloth_core::features::celular::principal`. Acá va lo que toca la app y el SO: el contexto sobre el
//! núcleo, las interfaces de red de Windows, los íconos y xterm.js de la página del celu.
use super::Nucleo;
use crate::handlers_estado::{alta_de_espacio, arrancar_terminal, baja_de_espacio};
use serde_json::{json, Value};
use sloth_core::codex_limites::{limites_de_cuenta, LecturaLimitesCodex};
use sloth_core::daemon_protocolo::SpawnSpec;
use sloth_core::features::celular::contexto::{ContextoCelular, CuentaInfo, FotoTerminal};
use sloth_core::features::celular::core::{AgenteEstado, EspacioEntrada, InterfazRed, LimitesLeidos, PedidoPendiente};
use sloth_core::features::celular::principal::{Celular, Opciones};
use sloth_core::features::celular::servidor::Decision;
use sloth_core::features::celular::sesion::{plan_sesion, PlanSesion};
use sloth_core::features::celular::tipos::CelularVista;
use sloth_core::features::chat::principal::SesionChat;
use sloth_core::features::permissions::Eleccion;
use sloth_core::usage::UsoCuenta;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Weak};

pub use sloth_core::features::celular::principal::NOMBRE;

/// La sesión del chat, que es de otra función (`handlers/chat.rs`): el canal remoto publica por ella.
pub type SesionDelChat = Arc<dyn Fn() -> Option<SesionChat> + Send + Sync>;

/// El dictado de la PC, que también es de otra función (`handlers/dictado.rs`): un WAV a texto.
pub type Transcriptor = Arc<dyn Fn(&[u8]) -> Result<String, String> + Send + Sync>;

const ICONO_192: &[u8] = include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"), "/../src/celu-web/iconos/icono-192.png"));
const ICONO_512: &[u8] = include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"), "/../src/celu-web/iconos/icono-512.png"));
const ICONO_MASCARA: &[u8] = include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"), "/../src/celu-web/iconos/icono-maskable-512.png"));
// Como el `?raw` de Vite en celular-xterm.ts: viaja dentro del ejecutable, no hace falta node_modules instalado.
const XTERM_JS: &str = include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/../node_modules/@xterm/xterm/lib/xterm.js"));
const XTERM_CSS: &str = include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/../node_modules/@xterm/xterm/css/xterm.css"));

struct Contexto {
    n: Weak<Nucleo>,
    sesion: SesionDelChat,
    transcriptor: Transcriptor,
}

impl Contexto {
    fn n(&self) -> Option<Arc<Nucleo>> {
        self.n.upgrade()
    }
}

fn texto(v: &Value, k: &str) -> String {
    v.get(k).and_then(Value::as_str).unwrap_or_default().to_string()
}

impl ContextoCelular for Contexto {
    fn log(&self, t: &str) {
        sloth_core::logger_global::info(NOMBRE, t);
    }

    fn emitir_cambio(&self, vista: &CelularVista) {
        self.emitir("changed", serde_json::to_value(vista).unwrap_or(Value::Null));
    }

    fn emitir(&self, evento: &str, datos: Value) {
        if let Some(n) = self.n() {
            n.ui(&format!("feat:{NOMBRE}:{evento}"), &[datos]);
        }
    }

    fn cuentas(&self) -> Vec<CuentaInfo> {
        let Some(n) = self.n() else { return vec![] };
        let cuentas = n.store().accounts().to_vec();
        cuentas
            .iter()
            .map(|a| CuentaInfo {
                id: texto(a, "id"),
                label: texto(a, "label"),
                config_dir: texto(a, "configDir"),
                limites_por_statusline: sloth_core::proveedores::capacidades_de(a).is_some_and(|c| c.statusline),
                agente: sloth_core::proveedores::agente_de(a).into(),
            })
            .collect()
    }

    fn espacios(&self) -> Vec<EspacioEntrada> {
        let Some(n) = self.n() else { return vec![] };
        let espacios = n.store().workspaces().to_vec();
        espacios.iter().map(|w| EspacioEntrada { id: texto(w, "id"), name: texto(w, "name"), account_id: texto(w, "accountId") }).collect()
    }

    fn nombre_espacio(&self, id: &str) -> Option<String> {
        self.n()?.espacio(id).map(|w| texto(&w, "name"))
    }

    fn agentes(&self) -> HashMap<String, AgenteEstado> {
        let Some(n) = self.n() else { return HashMap::new() };
        let Value::Object(o) = n.agentes_json() else { return HashMap::new() };
        o.into_iter()
            .map(|(ws, a)| (ws, AgenteEstado { state: texto(&a, "state"), detail: a.get("detail").and_then(Value::as_str).map(String::from), at: a.get("at").and_then(Value::as_f64).unwrap_or(0.0) as i64 }))
            .collect()
    }

    fn uso_reciente(&self) -> HashMap<String, UsoCuenta> {
        self.n().map(|n| n.uso.lock().unwrap_or_else(|e| e.into_inner()).ultimo().clone()).unwrap_or_default()
    }

    fn escanear_uso(&self) -> Result<HashMap<String, UsoCuenta>, String> {
        let n = self.n().ok_or("Sloth se está cerrando.")?;
        let cuentas = sloth_core::usage::cuentas_de_uso(n.store().accounts());
        let ahora = super::arranque::ahora_ms();
        let mut u = n.uso.lock().unwrap_or_else(|e| e.into_inner());
        Ok(u.escanear(&cuentas, ahora as i64, crate::handlers::comun::desfase_local_min(ahora)).clone())
    }

    fn limites_del_agente(&self, cuenta: &str) -> Option<LimitesLeidos> {
        let n = self.n()?;
        let c = n.cuenta(cuenta);
        // Sin esperar: el celu consulta seguido y la lectura de Codex puede tardar hasta 10 s; muestra lo último leído.
        match limites_de_cuenta(&n.limites, c.as_ref(), false, &|p| n.cuentas.exe_de(p)) {
            LecturaLimitesCodex::Datos { limites } => Some(LimitesLeidos { cinco_horas: limites.cinco_horas, semana: limites.semana, at: Some(limites.at) }),
            _ => None,
        }
    }

    fn pedidos_pendientes(&self) -> Vec<PedidoPendiente> {
        let Some(t) = self.n().and_then(|n| n.terminales_si_hay()) else { return vec![] };
        t.permisos()
            .into_iter()
            .map(|r| PedidoPendiente { id: r.id, ws: r.ws, tool: r.tool, input: r.input.as_object().cloned().unwrap_or_default(), at: r.at as i64, expires_at: r.expires_at as i64 })
            .collect()
    }

    fn responder_permiso(&self, id: &str, decision: Decision) -> Result<(), String> {
        let n = self.n().ok_or("Sloth se está cerrando.")?;
        n.permisos.decidir(&n, id, if decision == Decision::Allow { Eleccion::Allow } else { Eleccion::Deny }, None)
    }

    fn terminal_viva(&self, id: &str) -> bool {
        self.n().is_some_and(|n| !n.es_ajena(id) && n.backend().is_ok_and(|t| t.esta_corriendo(id)))
    }

    fn foto_terminal(&self, id: &str) -> Result<FotoTerminal, String> {
        let n = self.n().ok_or("Sloth se está cerrando.")?;
        if n.es_ajena(id) {
            return Err("Esa terminal es de otro perfil.".into());
        }
        let vacio = SpawnSpec { file: String::new(), args: vec![], cwd: String::new(), env: Default::default(), cols: 80, rows: 24 };
        let r = n.backend()?.start(id, vacio)?;
        Ok(FotoTerminal { chunks: r.chunks, hasta: r.up_to })
    }

    fn escribir_pty(&self, id: &str, texto: &str) {
        if let Some(n) = self.n() {
            n.escribir(id, texto);
        }
    }

    fn tam_pty(&self, id: &str) -> Option<(u32, u32)> {
        self.n()?.tam_pc.lock().unwrap_or_else(|e| e.into_inner()).get(id).copied()
    }

    fn redimensionar_pty(&self, id: &str, cols: u32, rows: u32) {
        if let Some(n) = self.n() {
            n.redimensionar(id, cols, rows, false);
        }
    }

    fn transcribir(&self, wav: &[u8]) -> Result<String, String> {
        (self.transcriptor)(wav)
    }

    fn carpeta_adjuntos(&self) -> Option<PathBuf> {
        Some(self.n()?.arranque.perfil.join("features").join("celu-adjuntos"))
    }

    fn abrir_sesion(&self, cuenta: &str, espacio: &str) -> Result<(String, String), String> {
        let n = self.n().ok_or("Sloth se está cerrando.")?;
        let abierta = abrir_sesion(&n, cuenta, espacio);
        // Recargar y no «open-pane»: la PC se entera sin que le cambien lo que está mirando.
        n.ui("ui:command", &[json!({ "type": "reload" })]);
        abierta
    }

    fn interfaces_de_red(&self) -> Vec<(String, Vec<InterfazRed>)> {
        interfaces_de_red()
    }

    fn leer_icono(&self, archivo: Option<&str>) -> Option<Vec<u8>> {
        let png = match archivo.unwrap_or("icono-192.png") {
            "icono-192.png" => ICONO_192,
            "icono-512.png" => ICONO_512,
            "icono-maskable-512.png" => ICONO_MASCARA,
            _ => return None,
        };
        Some(png.to_vec())
    }

    fn xterm(&self) -> Option<(String, String)> {
        Some((XTERM_JS.into(), XTERM_CSS.into()))
    }

    fn ventana_enfocada(&self) -> bool {
        self.n().is_some_and(|n| n.ventana_con_foco())
    }

    fn no_molestar(&self) -> bool {
        self.n().is_some_and(|n| sloth_core::settings_model::avisos_silenciados(&n.ajustes(), crate::handlers::comun::minutos_del_dia_local()))
    }

    fn sesion_chat(&self) -> Option<SesionChat> {
        (self.sesion)()
    }
}

pub(crate) fn abrir_sesion(n: &Nucleo, cuenta: &str, espacio: &str) -> Result<(String, String), String> {
    let origen = n.espacio(espacio).ok_or("Ese espacio ya no existe.")?;
    // Antes de mirar si es ajena: recién con el daemon conectado se sabe.
    let terminales = n.backend()?;
    if n.es_ajena(espacio) {
        return Err("Esa terminal es de otro perfil.".into());
    }
    let nombres: Vec<String> = n.store().workspaces().iter().map(|w| texto(w, "name")).collect();
    match plan_sesion(&origen, cuenta, terminales.esta_corriendo(espacio), &nombres) {
        PlanSesion::Arrancar => {
            arrancar(n, espacio)?;
            Ok((espacio.to_string(), texto(&origen, "name")))
        }
        PlanSesion::Crear(input) => {
            let nuevo = alta_de_espacio(n, &input)?;
            let id = texto(&nuevo, "id");
            if let Err(e) = arrancar(n, &id) {
                if let Err(x) = baja_de_espacio(n, &json!(id)) {
                    sloth_core::logger_global::aviso(NOMBRE, &format!("no se pudo sacar el espacio que no arrancó: {x}"));
                }
                return Err(e);
            }
            Ok((id, texto(&nuevo, "name")))
        }
    }
}

/// Un panel ya abierto en la PC no vuelve a mandar su tamaño: la terminal nace con el último que anotó.
pub(crate) fn arrancar(n: &Nucleo, id: &str) -> Result<(), String> {
    let (cols, rows) = n.tam_pc.lock().unwrap_or_else(|x| x.into_inner()).get(id).copied().unwrap_or((80, 24));
    arrancar_terminal(n, &json!(id), &json!(cols), &json!(rows)).map(drop)
}

/// Arma la función (lee `celular.json`) y en otro hilo abre lo que quedó prendido.
pub fn armar(n: &Arc<Nucleo>, sesion: SesionDelChat, transcriptor: Transcriptor) -> Celular {
    let ctx = Arc::new(Contexto { n: Arc::downgrade(n), sesion, transcriptor });
    Celular::nuevo(ctx, Opciones::nuevas(n.arranque.perfil.join("features")))
}

/// Las interfaces como las da `os.networkInterfaces()` de Node: el nombre amigable («Wi-Fi», «vEthernet (WSL)»), solo las
/// que están conectadas, en el orden del sistema.
#[cfg(windows)]
pub fn interfaces_de_red() -> Vec<(String, Vec<InterfazRed>)> {
    use std::net::{Ipv4Addr, Ipv6Addr};
    use windows_sys::Win32::Foundation::{ERROR_BUFFER_OVERFLOW, NO_ERROR};
    use windows_sys::Win32::NetworkManagement::IpHelper::{GetAdaptersAddresses, GAA_FLAG_SKIP_ANYCAST, GAA_FLAG_SKIP_DNS_SERVER, GAA_FLAG_SKIP_MULTICAST, IP_ADAPTER_ADDRESSES_LH};
    use windows_sys::Win32::Networking::WinSock::{AF_INET, AF_INET6, AF_UNSPEC, SOCKADDR_IN, SOCKADDR_IN6};
    const OPER_UP: i32 = 1;
    const LOOPBACK: u32 = 24;

    let mut tam: u32 = 16 * 1024;
    let mut buf: Vec<u64>;
    let mut intentos = 0;
    loop {
        buf = vec![0u64; (tam as usize).div_ceil(8)];
        // SAFETY: el búfer tiene `tam` bytes alineados a 8 y Windows escribe ahí las estructuras enlazadas.
        let r = unsafe { GetAdaptersAddresses(AF_UNSPEC as u32, GAA_FLAG_SKIP_ANYCAST | GAA_FLAG_SKIP_MULTICAST | GAA_FLAG_SKIP_DNS_SERVER, std::ptr::null(), buf.as_mut_ptr().cast(), &mut tam) };
        intentos += 1;
        match r {
            NO_ERROR => break,
            ERROR_BUFFER_OVERFLOW if intentos < 4 => continue,
            _ => return vec![],
        }
    }
    let mut out = Vec::new();
    let mut p = buf.as_ptr() as *const IP_ADAPTER_ADDRESSES_LH;
    // SAFETY: la lista enlazada vive en `buf`, que sigue vivo mientras se recorre; los punteros los dejó Windows.
    unsafe {
        while !p.is_null() {
            let a = &*p;
            p = a.Next;
            if a.OperStatus != OPER_UP || a.FirstUnicastAddress.is_null() || a.FriendlyName.is_null() {
                continue;
            }
            let largo = (0..).take_while(|&i| *a.FriendlyName.add(i) != 0).count();
            let nombre = String::from_utf16_lossy(std::slice::from_raw_parts(a.FriendlyName, largo));
            let interna = a.IfType == LOOPBACK;
            let mut lista = Vec::new();
            let mut u = a.FirstUnicastAddress;
            while !u.is_null() {
                let sa = (*u).Address.lpSockaddr;
                u = (*u).Next;
                if sa.is_null() {
                    continue;
                }
                match (*sa).sa_family {
                    AF_INET => {
                        let ip = Ipv4Addr::from((*(sa as *const SOCKADDR_IN)).sin_addr.S_un.S_addr.to_ne_bytes());
                        lista.push(InterfazRed { address: ip.to_string(), v4: true, internal: interna });
                    }
                    AF_INET6 => {
                        let ip = Ipv6Addr::from((*(sa as *const SOCKADDR_IN6)).sin6_addr.u.Byte);
                        lista.push(InterfazRed { address: ip.to_string(), v4: false, internal: interna });
                    }
                    _ => {}
                }
            }
            out.push((nombre, lista));
        }
    }
    out
}

#[cfg(not(windows))]
pub fn interfaces_de_red() -> Vec<(String, Vec<InterfazRed>)> {
    Vec::new()
}
