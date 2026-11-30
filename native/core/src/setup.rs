//! Setup compartido: enlaza o copia tu `~/.claude` dentro de la carpeta de cada cuenta.
use crate::enlace::{crear_enlace_carpeta, es_enlace_a, es_enlace_roto, quitar_enlace};
use crate::persistencia::{escribir_atomico_si, escribir_json_atomico};
use crate::respaldo::{respaldar_antes_de_reemplazar, respaldar_una_vez};
use serde_json::{Map, Value};
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};

/// Carpetas que se comparten con un junction: lo que cambies en ~/.claude se ve al instante en todas las cuentas.
pub const CARPETAS_COMPARTIDAS: [&str; 6] = ["skills", "agents", "commands", "hooks", "plugins", "output-styles"];
/// Archivos que se copian en cada sincronización.
pub const ARCHIVOS_COPIADOS: [&str; 3] = ["CLAUDE.md", "statusline-command.sh", "statusline.py"];

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct SetupSyncReport {
    pub linked: Vec<String>,
    pub copied: Vec<String>,
    pub mcp_servers: Vec<String>,
    pub skipped: Vec<String>,
}

pub struct CuentaSetup<'a> {
    pub config_dir: &'a Path,
    /// `None` cuenta como compartir: solo un `false` explícito lo apaga.
    pub share_setup: Option<bool>,
}

impl CuentaSetup<'_> {
    fn comparte(&self) -> bool {
        self.share_setup != Some(false)
    }
}

/// Tu setup de siempre.
pub fn dir_claude_usuario(home: &Path) -> PathBuf {
    home.join(".claude")
}

fn json_claude_usuario(home: &Path) -> PathBuf {
    home.join(".claude.json")
}

fn leer_objeto_json(ruta: &Path) -> Option<Map<String, Value>> {
    let texto = String::from_utf8(fs::read(ruta).ok()?).ok()?;
    match serde_json::from_str::<Value>(texto.strip_prefix('\u{feff}').unwrap_or(&texto)).ok()? {
        Value::Object(m) => Some(m),
        _ => None,
    }
}

/// settings.json base para la cuenta: el tuyo si comparte setup; si no, el propio de la cuenta.
pub fn base_settings_para(cuenta: &CuentaSetup, home: &Path) -> Option<Map<String, Value>> {
    if !cuenta.comparte() {
        return None;
    }
    Some(leer_objeto_json(&dir_claude_usuario(home).join("settings.json")).unwrap_or_default())
}

/// Por qué no se pudo leer el settings.json de la cuenta: un error de disco (puede ser pasajero) no es lo mismo que un
/// archivo que no es un objeto JSON.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SettingsIlegible {
    Io,
    Formato,
}

/// `Ok(None)` si la cuenta no tiene settings.json.
pub fn leer_settings_cuenta(config_dir: &Path) -> Result<Option<Map<String, Value>>, SettingsIlegible> {
    interpretar_settings_cuenta(fs::read(config_dir.join("settings.json")))
}

/// Lo mismo a partir de una lectura ya hecha: quien después reemplaza el archivo compara contra esos mismos bytes.
pub fn interpretar_settings_cuenta(lectura: std::io::Result<Vec<u8>>) -> Result<Option<Map<String, Value>>, SettingsIlegible> {
    let crudo = match lectura {
        Ok(c) => c,
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(None),
        Err(_) => return Err(SettingsIlegible::Io),
    };
    let texto = String::from_utf8(crudo).map_err(|_| SettingsIlegible::Formato)?;
    match serde_json::from_str::<Value>(texto.strip_prefix('\u{feff}').unwrap_or(&texto)) {
        Ok(Value::Object(m)) => Ok(Some(m)),
        _ => Err(SettingsIlegible::Formato),
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct BaseMezclada {
    pub base: Map<String, Value>,
    /// Ajustes de la cuenta que tu settings.json no tiene y no se conservan (`permissions.<sub>` para los de permisos).
    pub descartadas: Vec<String>,
}

const LISTAS_DE_PERMISOS: [&str; 4] = ["allow", "deny", "ask", "additionalDirectories"];

/// De lo hecho dentro de la cuenta solo se conserva la unión de las listas de permisos («Always allow» y similares):
/// agregan reglas pero no cambian el modo, el entorno ni quién ejecuta qué. Todo lo demás sale de tu settings.json, así
/// que sacar algo de `~/.claude` lo saca también de las cuentas.
pub fn mezclar_base_con_cuenta(base: &Map<String, Value>, cuenta: &Map<String, Value>) -> BaseMezclada {
    let mut mezcla = base.clone();
    if let Some(Value::Object(de_cuenta)) = cuenta.get("permissions") {
        for lista in LISTAS_DE_PERMISOS {
            if let Some(Value::Array(extra)) = de_cuenta.get(lista) {
                unir_lista(&mut mezcla, lista, extra);
            }
        }
    }
    let descartadas = ajustes_descartados(base, cuenta);
    BaseMezclada { base: mezcla, descartadas }
}

fn unir_lista(mezcla: &mut Map<String, Value>, lista: &str, extra: &[Value]) {
    let nuevas: Vec<&str> = extra.iter().filter_map(Value::as_str).filter(|s| !s.is_empty()).collect();
    if nuevas.is_empty() {
        return;
    }
    let permisos = match mezcla.entry("permissions").or_insert_with(|| Value::Object(Map::new())) {
        Value::Object(p) => p,
        _ => return,
    };
    let destino = match permisos.entry(lista).or_insert_with(|| Value::Array(Vec::new())) {
        Value::Array(l) => l,
        _ => return,
    };
    for s in nuevas {
        if !destino.iter().any(|e| e.as_str() == Some(s)) {
            destino.push(Value::String(s.into()));
        }
    }
}

/// `hooks` y `statusLine` no se anotan: la cuenta siempre tiene los de Sloth y los arma `instalar_en`.
fn ajustes_descartados(base: &Map<String, Value>, cuenta: &Map<String, Value>) -> Vec<String> {
    let mut fuera = Vec::new();
    for (clave, valor) in cuenta {
        if clave == "hooks" || clave == "statusLine" {
            continue;
        }
        if clave != "permissions" {
            if !base.contains_key(clave) {
                fuera.push(clave.clone());
            }
            continue;
        }
        match valor {
            Value::Object(subs) => {
                let de_base = base.get(clave).and_then(Value::as_object);
                let conservada = |s: &str| LISTAS_DE_PERMISOS.contains(&s) || de_base.is_some_and(|p| p.contains_key(s));
                fuera.extend(subs.keys().filter(|s| !conservada(s)).map(|s| format!("permissions.{s}")));
            }
            _ if !base.contains_key(clave) => fuera.push(clave.clone()),
            _ => {}
        }
    }
    fuera
}

#[derive(Debug, Clone, PartialEq)]
pub struct BaseDeCuenta {
    /// `None`: no tocar el settings.json de la cuenta (no se pudo leer) y dejar que `instalar_en` decida.
    pub base: Option<Map<String, Value>>,
    pub descartadas: Vec<String>,
    /// El settings.json de la cuenta no era un objeto JSON y se reemplaza por la base.
    pub roto: bool,
}

pub fn base_de_cuenta(base: Map<String, Value>, lectura: Result<Option<Map<String, Value>>, SettingsIlegible>) -> BaseDeCuenta {
    match lectura {
        Ok(Some(cuenta)) => {
            let m = mezclar_base_con_cuenta(&base, &cuenta);
            BaseDeCuenta { base: Some(m.base), descartadas: m.descartadas, roto: false }
        }
        Ok(None) => BaseDeCuenta { base: Some(base), descartadas: Vec::new(), roto: false },
        Err(SettingsIlegible::Formato) => BaseDeCuenta { base: Some(base), descartadas: Vec::new(), roto: true },
        Err(SettingsIlegible::Io) => BaseDeCuenta { base: None, descartadas: Vec::new(), roto: false },
    }
}

const MAX_CLAVES_EN_AVISO: usize = 8;
const MAX_LARGO_DE_CLAVE: usize = 40;

/// Para mostrar después de que `instalar_en` reescribió el archivo y dejó `settings.json.sloth-prev`. Solo nombres de
/// claves, cortados: salen de un archivo editable.
pub fn aviso_de_base(nombre: &str, b: &BaseDeCuenta) -> Option<String> {
    if b.roto {
        return Some(format!("El settings.json de la cuenta «{nombre}» no se entendía y lo reemplacé por el de ~/.claude; el anterior quedó en settings.json.sloth-prev."));
    }
    if b.descartadas.is_empty() {
        return None;
    }
    let mut claves: Vec<String> = b.descartadas.iter().take(MAX_CLAVES_EN_AVISO).map(|c| c.chars().take(MAX_LARGO_DE_CLAVE).collect()).collect();
    if b.descartadas.len() > MAX_CLAVES_EN_AVISO {
        claves.push(format!("y {} más", b.descartadas.len() - MAX_CLAVES_EN_AVISO));
    }
    Some(format!("En la cuenta «{nombre}» había ajustes que no están en tu ~/.claude ({}): no se conservaron; quedaron en settings.json.sloth-prev.", claves.join(", ")))
}

fn sincronizar_carpetas(origen: &Path, destino: &Path, reporte: &mut SetupSyncReport) {
    for nombre in CARPETAS_COMPARTIDAS {
        let desde = origen.join(nombre);
        let hasta = destino.join(nombre);
        if !desde.exists() {
            continue;
        }
        if es_enlace_a(&hasta, &desde) {
            reporte.linked.push(nombre.into());
            continue;
        }
        if hasta.exists() || es_enlace_roto(&hasta) {
            reporte.skipped.push(format!("{nombre} (la cuenta ya tiene la suya)"));
            continue;
        }
        match crear_enlace_carpeta(&desde, &hasta) {
            Ok(()) => reporte.linked.push(nombre.into()),
            Err(e) => reporte.skipped.push(format!("{nombre} ({e})")),
        }
    }
}

fn copiar_archivos(origen: &Path, destino: &Path, reporte: &mut SetupSyncReport) {
    for nombre in ARCHIVOS_COPIADOS {
        let desde = origen.join(nombre);
        if !desde.exists() {
            continue;
        }
        match copiar_si_difiere(&desde, &destino.join(nombre)) {
            Ok(()) => reporte.copied.push(nombre.into()),
            Err(e) => reporte.skipped.push(format!("{nombre} ({e})")),
        }
    }
}

/// La copia de la cuenta se pudo editar desde ahí (con /memory, por ejemplo): antes de reemplazarla, la primera versión
/// queda en `.sloth-bak` y la última en `.sloth-prev`. Si ya es igual no se toca.
fn copiar_si_difiere(desde: &Path, hasta: &Path) -> std::io::Result<()> {
    let nuevo = fs::read(desde)?;
    match fs::read(hasta) {
        Ok(actual) if actual == nuevo => return Ok(()),
        Ok(_) => {
            respaldar_una_vez(hasta)?;
            respaldar_antes_de_reemplazar(hasta, &nuevo)?;
        }
        Err(e) if e.kind() == ErrorKind::NotFound => {}
        Err(e) => return Err(e),
    }
    escribir_atomico_si(hasta, &nuevo, || Ok(true)).map(|_| ())
}

/// Los MCP de usuario viven en ~/.claude.json: se agregan a la cuenta los que le falten, sin pisar los suyos.
fn sincronizar_mcp(usuario: &Map<String, Value>, config_dir: &Path, reporte: &mut SetupSyncReport) {
    let archivo = config_dir.join(".claude.json");
    let Some(mut cuenta) = (if archivo.exists() { leer_objeto_json(&archivo) } else { Some(Map::new()) }) else {
        reporte.skipped.push("MCP (.claude.json de la cuenta ilegible)".into());
        return;
    };
    let actuales = match cuenta.get("mcpServers") {
        None | Some(Value::Null) => Map::new(),
        Some(Value::Object(m)) => m.clone(),
        // Algo que no es un objeto: se prefiere no tocarlo a pisar lo que la cuenta tenga ahí.
        Some(_) => {
            reporte.skipped.push("MCP (.claude.json de la cuenta ilegible)".into());
            return;
        }
    };
    let faltan: Vec<(String, Value)> = usuario.iter().filter(|(k, _)| !actuales.contains_key(*k)).map(|(k, v)| (k.clone(), v.clone())).collect();
    let hay_nuevos = !faltan.is_empty();
    let mut todos = actuales;
    todos.extend(faltan);
    let nombres: Vec<String> = todos.keys().cloned().collect();
    if hay_nuevos {
        cuenta.insert("mcpServers".into(), Value::Object(todos));
        match escribir_json_atomico(&archivo, &Value::Object(cuenta)) {
            Ok(true) => {}
            Ok(false) => {
                reporte.skipped.push("MCP (.claude.json de la cuenta es de solo lectura)".into());
                return;
            }
            Err(e) => {
                reporte.skipped.push(format!("MCP ({e})"));
                return;
            }
        }
    }
    reporte.mcp_servers = nombres;
}

/// Enlaza o copia tu setup dentro de la carpeta de la cuenta. No toca el login ni nada que la cuenta ya tenga como
/// carpeta propia. `permitir_escritura_mcp` debe ser false si Claude está corriendo con esta cuenta: él también escribe ese archivo.
pub fn sincronizar_setup_compartido(cuenta: &CuentaSetup, home: &Path, permitir_escritura_mcp: bool) -> SetupSyncReport {
    let mut reporte = SetupSyncReport::default();
    let origen = dir_claude_usuario(home);
    if !cuenta.comparte() || !origen.exists() || !cuenta.config_dir.exists() {
        return reporte;
    }
    sincronizar_carpetas(&origen, cuenta.config_dir, &mut reporte);
    copiar_archivos(&origen, cuenta.config_dir, &mut reporte);
    let Some(Value::Object(mcp_usuario)) = leer_objeto_json(&json_claude_usuario(home)).and_then(|mut m| m.remove("mcpServers")) else {
        return reporte;
    };
    if permitir_escritura_mcp {
        sincronizar_mcp(&mcp_usuario, cuenta.config_dir, &mut reporte);
    } else {
        reporte.skipped.push("MCP (Claude está abierto con esta cuenta; se sincroniza al próximo arranque)".into());
    }
    reporte
}

/// Deshace lo que comparte Sloth: quita los junctions hacia ~/.claude. Los MCP agregados quedan.
pub fn dejar_de_compartir(cuenta: &CuentaSetup, home: &Path) -> std::io::Result<()> {
    let origen = dir_claude_usuario(home);
    for nombre in CARPETAS_COMPARTIDAS {
        let enlace = cuenta.config_dir.join(nombre);
        if es_enlace_a(&enlace, &origen.join(nombre)) {
            quitar_enlace(&enlace)?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests;
