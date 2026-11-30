//! La página del celu: HTML, CSS y JS sin dependencias, servidos por la PC. Son archivos estáticos en `pagina/`, que
//! también publica `scripts/build-celu-web.mjs` en GitHub Pages. Acostado es el visor; parado, la lista completa. Todo lo que viene de la PC
//! se pone con `textContent`: los nombres de los espacios son datos del usuario.
use serde_json::json;
use std::sync::LazyLock;

pub const PAGINA_HTML: &str = include_str!("pagina/index.html");
pub const PAGINA_CSS: &str = include_str!("pagina/app.css");
/// El sello (AES, HMAC y base64url en JS puro: la página es http y no tiene `crypto.subtle`).
pub const SELLO_JS: &str = include_str!("pagina/sello.js");
const APP_JS: &str = include_str!("pagina/app.js");

/// `SELLO_JS + '\n' + app`.
pub static PAGINA_JS: LazyLock<String> = LazyLock::new(|| format!("{SELLO_JS}\n{APP_JS}"));

/// Lo que pide el navegador para instalarla como app (por HTTPS).
pub fn manifiesto() -> String {
    json!({
        "name": "Sloth",
        "short_name": "Sloth",
        "description": "Cómo van tus sesiones de Claude, desde el celu.",
        "start_url": "/",
        "scope": "/",
        "display": "fullscreen",
        "orientation": "any",
        "background_color": "#08090B",
        "theme_color": "#08090B",
        "icons": [
            { "src": "/icono.png", "sizes": "192x192", "type": "image/png", "purpose": "any" },
            { "src": "/icono-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any" },
            { "src": "/icono-maskable.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
        ]
    })
    .to_string()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Value;

    fn fixtures() -> Value {
        serde_json::from_str(include_str!("fixtures/ts.json")).unwrap()
    }

    #[test]
    fn el_manifiesto_es_el_mismo_json_que_el_de_la_version_typescript() {
        assert_eq!(manifiesto(), fixtures()["pagina"]["manifiesto"].as_str().unwrap());
    }

    #[test]
    fn la_pagina_no_pide_nada_de_afuera_ni_lleva_claves() {
        assert!(!PAGINA_HTML.contains("href=\"http"));
        assert!(!PAGINA_HTML.contains("src=\"http"));
        assert!(PAGINA_JS.contains("slothSello"));
        assert!(PAGINA_JS.starts_with("(function () {"));
    }

    #[test]
    fn los_archivos_no_perdieron_los_saltos_de_linea_en_el_checkout() {
        for (n, t) in [("html", PAGINA_HTML), ("css", PAGINA_CSS), ("sello.js", SELLO_JS), ("app.js", APP_JS)] {
            assert!(!t.contains('\r'), "{n} tiene CRLF: el .gitattributes de esta carpeta tiene que dejarlos como están");
        }
    }
}
