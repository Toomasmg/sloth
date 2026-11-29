//! Dónde están los archivos que trae la app: los recursos del instalador o, en desarrollo, la carpeta del proyecto.
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

fn raiz_del_proyecto() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).parent().map(PathBuf::from).unwrap_or_default()
}

/// Windows devuelve rutas con prefijo `\?\` que varias herramientas no esperan.
fn sin_prefijo(p: PathBuf) -> PathBuf {
    let t = p.to_string_lossy();
    let prefijo = format!("{0}{0}?{0}", '\\');
    t.strip_prefix(prefijo.as_str()).map(PathBuf::from).unwrap_or(p)
}

/// Carpeta de la app (la de los recursos instalados o la del proyecto en desarrollo) y si es la instalada, como
/// `app.isPackaged`. En desarrollo `SLOTH_FORCE_PACKAGED` hace de cuenta que está instalada.
pub fn raiz_de_la_app(app: &AppHandle) -> (PathBuf, bool) {
    let recursos = app.path().resource_dir().ok().map(sin_prefijo);
    let instalado = recursos.filter(|r| r.join("daemon").join("sloth-daemon.exe").exists());
    let forzar = std::env::var_os("SLOTH_FORCE_PACKAGED").is_some();
    match instalado.filter(|_| !cfg!(debug_assertions) || forzar) {
        Some(r) => (r, true),
        None => (std::env::var("SLOTH_APP_PATH").map(PathBuf::from).unwrap_or_else(|_| raiz_del_proyecto()), false),
    }
}

/// Un ejecutable de `native/` que trae la app: en los recursos del instalador (`daemon/`) o, en desarrollo, en `out/daemon`.
pub fn exe_de_la_app(app: &AppHandle, nombre: &str) -> PathBuf {
    match raiz_de_la_app(app) {
        (r, true) => r.join("daemon").join(nombre),
        (r, false) => r.join("out").join("daemon").join(nombre),
    }
}
