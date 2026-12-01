//! Lo que las pruebas e2e le piden a la app de Tauri, solo con `SLOTH_E2E=1` (ver
//! `e2e/sloth.ts`). Los diálogos de la bandeja están en `handlers/tray.rs`.
use crate::handlers::arg;
use crate::router::Router;
use serde_json::{json, Value};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager};

pub fn activas() -> bool {
    std::env::var_os("SLOTH_E2E").is_some()
}

/// Lo que los e2e le piden a WebView2 (`--remote-debugging-port`, `SLOTH_E2E_WEBVIEW_ARGS`): se lo pasa la app, porque
/// WebView2 no siempre lee `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` (el de los runners de GitHub la ignoraba).
pub fn args_de_webview() -> Option<String> {
    if !activas() {
        return None;
    }
    std::env::var("SLOTH_E2E_WEBVIEW_ARGS").ok().filter(|s| !s.trim().is_empty())
}

/// Con el espía puesto, los enlaces que la app mandaría al navegador se anotan acá y no se abren.
static ENLACES: Mutex<Option<Vec<String>>> = Mutex::new(None);

/// `true` si la prueba espía los enlaces: el de `url` quedó anotado y no hay que abrirlo.
pub fn anotar_enlace(url: &str) -> bool {
    let mut g = ENLACES.lock().unwrap_or_else(|e| e.into_inner());
    match g.as_mut() {
        Some(v) => {
            v.push(url.to_string());
            true
        }
        None => false,
    }
}

fn numero(a: &[Value], i: usize, si_no: f64) -> f64 {
    arg(a, i).as_f64().unwrap_or(si_no)
}

fn ventana(app: &AppHandle) -> Result<tauri::WebviewWindow, String> {
    app.get_webview_window("main").ok_or_else(|| "no hay ventana".to_string())
}

pub fn registrar(router: &mut Router, app: AppHandle) {
    let a = app.clone();
    router.registrar("e2e:ventana:estado", move |_| {
        let w = a.get_webview_window("main");
        Ok(json!({ "count": usize::from(w.is_some()), "visible": w.is_some_and(|w| w.is_visible().unwrap_or(false)) }))
    });
    let a = app.clone();
    // El navegador de las pruebas va con escala 1 forzada: un pixel de la página es un pixel físico.
    router.registrar("e2e:ventana:tamano", move |args| {
        let w = ventana(&a)?;
        let _ = w.unmaximize();
        w.set_size(tauri::PhysicalSize::new(numero(&args, 0, 1280.0) as u32, numero(&args, 1, 800.0) as u32)).map_err(|e| e.to_string())?;
        Ok(Value::Null)
    });
    let a = app.clone();
    // Como tocar la X: pasa por `CloseRequested` y decide la bandeja.
    router.registrar("e2e:ventana:cerrar", move |_| ventana(&a)?.close().map(|_| Value::Null).map_err(|e| e.to_string()));
    let a = app.clone();
    // El celu simulado: una ventana con tamaño de teléfono que abre la URL del QR. La app nunca abre otras.
    router.registrar("e2e:ventana:abrir", move |args| {
        static CONTADOR: AtomicU32 = AtomicU32::new(0);
        let url: tauri::Url = arg(&args, 0).as_str().ok_or("Falta la URL.")?.parse().map_err(|e: <tauri::Url as std::str::FromStr>::Err| e.to_string())?;
        let n = CONTADOR.fetch_add(1, Ordering::Relaxed);
        tauri::WebviewWindowBuilder::new(&a, format!("e2e-{n}"), tauri::WebviewUrl::External(url))
            .inner_size(numero(&args, 1, 390.0), numero(&args, 2, 780.0))
            .build()
            .map(|_| Value::Null)
            .map_err(|e| e.to_string())
    });
    let a = app.clone();
    router.registrar("e2e:ui:enviar", move |args| {
        let canal = arg(&args, 0).as_str().ok_or("Falta el canal.")?.to_string();
        a.emit(crate::plataforma::EVENTO_UI, json!({ "channel": canal, "args": args.get(1..).unwrap_or_default() })).map(|_| Value::Null).map_err(|e| e.to_string())
    });
    let a = app.clone();
    router.registrar("e2e:salir", move |args| {
        a.exit(arg(&args, 0).as_i64().unwrap_or(0) as i32);
        Ok(Value::Null)
    });
    router.registrar("e2e:enlaces:espiar", |_| {
        *ENLACES.lock().unwrap_or_else(|e| e.into_inner()) = Some(vec![]);
        Ok(Value::Null)
    });
    router.registrar("e2e:enlaces:abiertos", |_| Ok(json!(ENLACES.lock().unwrap_or_else(|e| e.into_inner()).clone().unwrap_or_default())));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sin_espia_los_enlaces_se_abren_y_con_espia_se_anotan_sin_abrirse() {
        assert!(!anotar_enlace("https://a.com"));
        *ENLACES.lock().unwrap() = Some(vec![]);
        assert!(anotar_enlace("https://b.com"));
        assert_eq!(ENLACES.lock().unwrap().take(), Some(vec!["https://b.com".to_string()]));
    }
}
