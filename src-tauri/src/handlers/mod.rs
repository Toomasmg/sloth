//! Handlers de Rust del router: un archivo por función, con su nombre en `NOMBRE`. Las listas de abajo sirven para que el
//! diagnóstico las muestre y el test de `canales.rs` sepa a qué función pertenece cada canal.
use crate::entorno::Entorno;
use crate::router::{Respuesta, Router};
use serde::Serialize;
use serde_json::Value;
use std::sync::Arc;

pub mod avisos;
pub mod celular;
pub mod chat;
pub mod comun;
pub mod costo;
pub mod diagnostico;
pub mod dictado;
pub mod export_import;
pub mod git;
pub mod help;
pub mod history;
pub mod move_account;
pub mod onboarding;
pub mod perfiles;
pub mod permissions;
pub mod prs;
pub mod rendimiento;
pub mod report;
pub mod sleep;
pub mod team;
pub mod team_config;
pub mod templates;
pub mod tickets;
pub mod tray;
pub mod updater;
pub mod worktrees;

static NULO: Value = Value::Null;

/// El argumento `i` del pedido de la UI, o `null` si no vino: los argumentos llegan sin validar.
pub fn arg(args: &[Value], i: usize) -> &Value {
    args.get(i).unwrap_or(&NULO)
}

pub fn a_json<T: Serialize>(r: Result<T, String>) -> Respuesta {
    r.and_then(|v| serde_json::to_value(v).map_err(|e| e.to_string()))
}

/// Las funciones que atienden los handlers.
pub const FUNCIONES_EN_RUST: &[&str] = &[git::NOMBRE, help::NOMBRE, report::NOMBRE, team_config::NOMBRE, prs::NOMBRE, chat::NOMBRE, history::NOMBRE, templates::NOMBRE, worktrees::NOMBRE, dictado::NOMBRE, export_import::NOMBRE, onboarding::NOMBRE, tickets::NOMBRE, team::NOMBRE, tray::NOMBRE, updater::NOMBRE, avisos::NOMBRE];

/// Las que atiende el núcleo porque viven de su estado (`handlers_estado.rs`, `diagnostico.rs`, `sleep.rs`,
/// `permissions.rs`, `move_account.rs`, `costo.rs`, `rendimiento.rs`, `perfiles.rs` y `celular.rs`).
pub const FUNCIONES_DEL_NUCLEO: &[&str] = &[crate::handlers_estado::NOMBRE_SETTINGS, diagnostico::NOMBRE, sleep::NOMBRE, permissions::NOMBRE, move_account::NOMBRE, rendimiento::NOMBRE, perfiles::NOMBRE, celular::NOMBRE, costo::NOMBRE];

/// Todas las funciones que atiende Rust: las de los handlers y las del núcleo.
pub fn nombres_en_rust() -> impl Iterator<Item = &'static str> {
    FUNCIONES_EN_RUST.iter().chain(FUNCIONES_DEL_NUCLEO).copied()
}

/// Las funciones registradas que se enteran de lo que pasa en el núcleo, y las que usa «celular»: la sesión del chat y
/// el dictado.
pub struct Registradas {
    pub hooks: Vec<Arc<dyn AlHook>>,
    pub chat: Arc<chat::Chat>,
    pub dictado: Arc<dictado::Dictado>,
}

pub fn registrar_todo(router: &mut Router, entorno: &Arc<Entorno>) -> Registradas {
    help::registrar(router, entorno.clone());
    report::registrar(router, entorno.clone());
    team_config::registrar(router, entorno.clone());
    history::registrar(router, entorno.clone());
    templates::registrar(router, entorno.clone());
    worktrees::registrar(router, entorno.clone());
    let dictado = dictado::registrar(router, entorno.clone());
    export_import::registrar(router, entorno.clone());
    onboarding::registrar(router, entorno.clone());
    avisos::registrar(router, entorno.clone());
    // Equipo arma su vista con lo que Tickets tiene en memoria: van juntas.
    let t = tickets::registrar(router, entorno.clone());
    team::registrar(router, entorno.clone(), t.clone());
    let chat = chat::registrar(router, entorno.clone());
    let hooks = vec![git::registrar(router, entorno.clone()), prs::registrar(router, entorno.clone()), chat.clone() as Arc<dyn AlHook>, t as Arc<dyn AlHook>];
    Registradas { hooks, chat, dictado }
}

/// Los hooks de Claude que el núcleo (dueño de la conexión con el daemon) les pasa a las funciones de Rust.
pub trait AlHook: Send + Sync {
    fn al_hook(&self, evento: &str, ws: Option<&str>);

    /// La ventana principal tomó el foco (prs refresca si su vista está abierta).
    fn al_enfocar(&self) {}

    /// Lo que pasa con cuentas y terminales, que son del núcleo: `cuentaPreparada` y `cuentaBorrada` (con la cuenta) y
    /// `terminalCerrada`.
    fn al_evento(&self, _evento: &str, _datos: &Value) {}

    /// Pasó un evento hacia la UI (`agent:status`, `permission:new`...).
    fn al_evento_ui(&self, _canal: &str) {}

    /// Al salir de la app, antes de resolver el celular y las terminales.
    fn al_salir(&self) {}

    /// Al salir de la app, con las terminales ya resueltas: lo último que corre el núcleo. Es para lo que puede terminar el
    /// proceso (el instalador de una actualización). `reiniciando` es un cambio de perfil, que vuelve a abrir la app.
    fn al_salir_final(&self, _reiniciando: bool) {}

    /// El perfil quedó cargado (al arrancar, antes de que la UI pida nada): una función que la UI carga una sola vez al
    /// abrir le manda su estado.
    fn al_perfil(&self) {}
}
