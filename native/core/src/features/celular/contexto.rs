//! Lo que la función «celular» necesita de la app y del sistema: las cuentas y espacios del store, los agentes, los
//! permisos pendientes, las terminales del daemon, la ventana, las interfaces de red, los avisos a la UI y la sesión del
//! chat. Equivale a lo que `celular.ts` sacaba de `FeatureContext`. Lo implementa la cáscara (Tauri); `funcion.rs` lo usa.
use super::core::{AgenteEstado, EspacioEntrada, InterfazRed, LimitesLeidos, PedidoPendiente};
use super::servidor::Decision;
use super::tipos::CelularVista;
use crate::daemon_protocolo::PtyChunk;
use crate::features::chat::principal::SesionChat;
use crate::usage::UsoCuenta;
use serde_json::Value;
use std::collections::HashMap;
use std::path::PathBuf;

/// Con este error de `transcribir`, el celu recibe un 429: no es el audio, hay que probar en un rato.
pub const DICTADO_OCUPADO: &str = "La PC está dictando: probá en un momento.";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CuentaInfo {
    pub id: String,
    pub label: String,
    /// Carpeta de configuración de la cuenta: ahí deja la statusline `sloth-limites.json`.
    pub config_dir: String,
    /// Si su agente deja los límites en un archivo (Claude); si no (Codex), se leen del propio agente.
    pub limites_por_statusline: bool,
    /// Cómo se llama el agente en los avisos («Claude», «Codex»).
    pub agente: String,
}

/// La foto del buffer de una terminal: lo que ya pasó y hasta qué seq.
#[derive(Debug, Clone, PartialEq)]
pub struct FotoTerminal {
    pub chunks: Vec<PtyChunk>,
    pub hasta: u64,
}

pub trait ContextoCelular: Send + Sync {
    fn log(&self, texto: &str);
    /// Avisa a la UI que cambió la vista del panel «Celular» (`changed`).
    fn emitir_cambio(&self, vista: &CelularVista);
    /// Otros avisos a la UI: `celu-nuevo` e `ip-cambio`.
    fn emitir(&self, evento: &str, datos: Value);

    fn cuentas(&self) -> Vec<CuentaInfo>;
    fn espacios(&self) -> Vec<EspacioEntrada>;
    fn nombre_espacio(&self, id: &str) -> Option<String>;
    fn agentes(&self) -> HashMap<String, AgenteEstado>;
    /// El último escaneo de uso por cuenta (se vuelve a leer con `escanear_uso`).
    fn uso_reciente(&self) -> HashMap<String, UsoCuenta>;
    fn escanear_uso(&self) -> Result<HashMap<String, UsoCuenta>, String>;
    /// Los límites de una cuenta cuyo agente no los deja en la statusline (Codex): lo último leído, sin esperar.
    fn limites_del_agente(&self, cuenta: &str) -> Option<LimitesLeidos>;

    fn pedidos_pendientes(&self) -> Vec<PedidoPendiente>;
    /// Responde un permiso pendiente como si se hubiera tocado el botón en la PC. Error si ya no está pendiente.
    fn responder_permiso(&self, id: &str, decision: Decision) -> Result<(), String>;

    fn terminal_viva(&self, id: &str) -> bool;
    /// Corriendo, devuelve el buffer sin arrancar nada: si justo se cerró, falla en vez de abrir otra shell.
    fn foto_terminal(&self, id: &str) -> Result<FotoTerminal, String>;
    /// Escribe en la terminal de un espacio. Lo que llega del celu ya pasó por `sin_automaticas` y por la validación del pedido.
    fn escribir_pty(&self, id: &str, texto: &str);
    fn tam_pty(&self, id: &str) -> Option<(u32, u32)>;
    /// Cambia el tamaño de la PTY sin tocar el que recuerda la PC (`tam_pty`).
    fn redimensionar_pty(&self, id: &str, cols: u32, rows: u32);

    /// El texto de un WAV que ya pasó `adjuntos::audio_valido`, con el dictado de la PC. El error se le muestra al celu.
    fn transcribir(&self, _wav: &[u8]) -> Result<String, String> {
        Err("Esta PC no puede dictar.".into())
    }
    /// Dónde quedan las fotos que manda el celu.
    fn carpeta_adjuntos(&self) -> Option<PathBuf> {
        None
    }
    /// Arranca el espacio `espacio` con la cuenta `cuenta`, o crea otro en su misma carpeta: `(id, nombre)` del que quedó
    /// abierto. El error es para el registro de la PC (puede traer rutas), no para el celu.
    fn abrir_sesion(&self, _cuenta: &str, _espacio: &str) -> Result<(String, String), String> {
        Err("Esta PC no abre sesiones desde el celu.".into())
    }

    fn interfaces_de_red(&self) -> Vec<(String, Vec<InterfazRed>)>;
    /// Los PNG de la página: sin archivo, el de 192 px.
    fn leer_icono(&self, archivo: Option<&str>) -> Option<Vec<u8>>;
    /// xterm.js y su css, empaquetados con la app: `(js, css)`.
    fn xterm(&self) -> Option<(String, String)>;

    fn ventana_enfocada(&self) -> bool;
    fn no_molestar(&self) -> bool;

    /// La sesión del chat: «Celular desde cualquier red» publica por su Supabase con su token (un solo dueño del refresh
    /// token). Se lee en cada uso porque cambia sin aviso (login, logout, otra config).
    fn sesion_chat(&self) -> Option<SesionChat>;
}
