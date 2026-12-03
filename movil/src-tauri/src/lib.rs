mod enlace;
mod guardado;

use std::{net::TcpStream, time::Duration};
use tauri::{AppHandle, Manager, WebviewWindow};
use url::Url;

const ESPERA: Duration = Duration::from_secs(4);

fn carpeta(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    app.path().app_data_dir().map_err(|e| format!("No pude abrir la carpeta de la app: {e}"))
}

#[tauri::command]
fn pc(app: AppHandle) -> Result<Option<String>, String> {
    Ok(guardado::leer(&carpeta(&app)?).and_then(|g| enlace::validar(&g).ok()).map(|u| enlace::etiqueta(&u)))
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default();
    #[cfg(mobile)]
    let app = app.plugin(tauri_plugin_barcode_scanner::init());
    app.invoke_handler(tauri::generate_handler![pc, vincular, abrir, olvidar])
        .run(tauri::generate_context!())
        .expect("no pude arrancar la app");
}
