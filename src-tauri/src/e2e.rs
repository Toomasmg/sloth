//! Lo que las pruebas e2e le piden a la app de Tauri, solo con `SLOTH_E2E=1`: lo que en Electron hacían con
//! `app.evaluate` en el main (ver `e2e/sloth.ts`). Los diálogos de la bandeja están en `handlers/tray.rs`.
use crate::router::Router;
use serde_json::{json, Value};
use std::sync::Mutex;

pub fn activas() -> bool {
    std::env::var_os("SLOTH_E2E").is_some()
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

pub fn registrar(router: &mut Router) {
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
