mod enlace;
mod guardado;
mod version;

use std::{net::TcpStream, time::Duration};
use tauri::{AppHandle, Manager, WebviewWindow};
use tauri_plugin_opener::OpenerExt;
use url::Url;

const ESPERA: Duration = Duration::from_secs(4);
const INICIO: &str = "http://tauri.localhost/";

fn carpeta(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    app.path().app_data_dir().map_err(|e| format!("No pude abrir la carpeta de la app: {e}"))
}

#[tauri::command]
fn pc(app: AppHandle) -> Result<Option<String>, String> {
    Ok(guardado::leer(&carpeta(&app)?).and_then(|g| enlace::validar(&g).ok()).map(|u| enlace::etiqueta(&u)))
}

/// La app apaga los avisos antes de cambiar de PC: el servicio seguiría consultando con la dirección y la clave de antes.
#[tauri::command]
fn es_otra(app: AppHandle, texto: String) -> Result<bool, String> {
    let url = enlace::validar(&texto)?;
    Ok(guardado::leer(&carpeta(&app)?).as_deref() != Some(url.as_str()))
}

#[tauri::command]
async fn vincular(app: AppHandle, ventana: WebviewWindow, texto: String) -> Result<(), String> {
    let url = enlace::validar(&texto)?;
    guardado::escribir(&carpeta(&app)?, url.as_str()).map_err(|e| format!("No pude guardar la PC: {e}"))?;
    ir(ventana, url).await
}

#[tauri::command]
async fn abrir(app: AppHandle, ventana: WebviewWindow) -> Result<(), String> {
    let guardado = guardado::leer(&carpeta(&app)?).ok_or("No hay ninguna PC vinculada.")?;
    ir(ventana, enlace::validar(&guardado)?).await
}

/// Se prueba la conexión antes de navegar: si no, queda la página de error de Android y no se vuelve solo.
async fn ir(ventana: WebviewWindow, url: Url) -> Result<(), String> {
    if url.scheme() == "http" {
        let destino = url.socket_addrs(|| None).map_err(|e| e.to_string())?;
        let llego = tauri::async_runtime::spawn_blocking(move || destino.iter().any(|d| TcpStream::connect_timeout(d, ESPERA).is_ok()))
            .await
            .map_err(|e| e.to_string())?;
        if !llego {
            return Err("No llego a tu PC. Fijate que Sloth esté abierto, con «Celular» prendido, y el celu en el mismo Wi-Fi.".into());
        }
    }
    ventana.navigate(url).map_err(|e| e.to_string())
}

#[tauri::command]
fn olvidar(app: AppHandle) -> Result<(), String> {
    guardado::borrar(&carpeta(&app)?).map_err(|e| format!("No pude olvidar la PC: {e}"))
}

#[tauri::command]
fn hay_nueva(app: AppHandle, releases: String) -> Option<version::Nueva> {
    version::nueva(&app.package_info().version.to_string(), &releases)
}

#[tauri::command]
fn descargar(app: AppHandle, url: String) -> Result<(), String> {
    if !version::es_descarga(&url) {
        return Err("Esa descarga no es de Sloth.".into());
    }
    app.opener().open_url(url, None::<&str>).map_err(|e| format!("No pude abrir la descarga: {e}"))
}

#[tauri::command]
fn salir(app: AppHandle) {
    app.exit(0);
}

/// La página de la PC no tiene permisos de Tauri: para cerrar la sesión navega a una dirección que la app ataja.
/// Lo peor que puede hacer una página con esto es desvincular el celu.
fn salida() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri::plugin::Builder::new("salida")
        .on_navigation(|webview, url| {
            if !enlace::es_salida(url) {
                return true;
            }
            let webview = webview.clone();
            tauri::async_runtime::spawn(async move {
                // Si no se pudo borrar, la pantalla de inicio sigue mostrando la PC y se puede reintentar desde ahí.
                let _ = olvidar(webview.app_handle().clone());
                if let Ok(inicio) = Url::parse(INICIO) {
                    let _ = webview.navigate(inicio);
                }
            });
            false
        })
        .build()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default().plugin(salida()).plugin(tauri_plugin_opener::init());
    #[cfg(mobile)]
    let app = app.plugin(tauri_plugin_barcode_scanner::init());
    app.invoke_handler(tauri::generate_handler![pc, es_otra, vincular, abrir, olvidar, salir, hay_nueva, descargar])
        .run(tauri::generate_context!())
        .expect("no pude arrancar la app");
}
