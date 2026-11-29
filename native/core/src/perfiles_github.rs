//! «Traer de GitHub» de un perfil: lo que contesta `gh api user` y la foto. Equivale a src/main/perfiles-github.ts más
//! el tope de bytes de `bajarAvatar` (src/main/features/perfiles.ts).
use crate::perfiles_core::{login_gh_valido, nombre_perfil_valido};
use crate::perfiles_fs::MAX_BYTES_FOTO;
use serde_json::Value;
use std::io::Read;
use url::Url;

pub const HOST_AVATAR: &str = "avatars.githubusercontent.com";
const MAX_URL: usize = 300;
const MAX_STDOUT: usize = 8 * 1024;
pub const PESA_DEMASIADO: &str = "La foto de GitHub pesa demasiado.";

#[derive(Debug, Clone, PartialEq)]
pub struct IdentidadGh {
    pub login: String,
    pub nombre: Option<String>,
    pub avatar_url: String,
}

/// Largo como lo mide JavaScript (`length`, en unidades UTF-16).
fn largo_js(s: &str) -> usize {
    s.encode_utf16().count()
}

/// Agrega el tamaño pedido a una URL de avatar ya validada, como `searchParams.set('s', px)`.
pub fn url_avatar_con_tamano(avatar_url: &str, px: u32) -> String {
    let Ok(mut u) = Url::parse(avatar_url) else { return avatar_url.to_string() };
    let mut pares: Vec<(String, String)> = Vec::new();
    let mut puesto = false;
    for (k, v) in u.query_pairs() {
        if k == "s" {
            if !puesto {
                pares.push(("s".into(), px.to_string()));
                puesto = true;
            }
        } else {
            pares.push((k.into_owned(), v.into_owned()));
        }
    }
    if !puesto {
        pares.push(("s".into(), px.to_string()));
    }
    u.query_pairs_mut().clear().extend_pairs(pares);
    u.to_string()
}

pub fn avatar_valido(raw: &Value) -> Option<String> {
    let s = raw.as_str().filter(|s| largo_js(s) <= MAX_URL)?;
    let u = Url::parse(s).ok()?;
    if u.scheme() != "https" || u.host_str() != Some(HOST_AVATAR) || !u.username().is_empty() || u.password().is_some() || u.port().is_some() {
        return None;
    }
    Some(u.to_string())
}

/// Lo que dice `gh api user` es un dato externo: se valida cada campo y lo que no cierra se ignora o se rechaza.
pub fn parsear_usuario_gh(stdout: &str) -> Option<IdentidadGh> {
    if largo_js(stdout) > MAX_STDOUT {
        return None;
    }
    let raw: Value = serde_json::from_str(stdout).ok()?;
    let r = raw.as_object()?;
    let avatar_url = avatar_valido(r.get("avatar_url").unwrap_or(&Value::Null))?;
    let login = r.get("login").and_then(Value::as_str).filter(|l| login_gh_valido(l))?;
    let nombre = r.get("name").and_then(Value::as_str).and_then(nombre_perfil_valido);
    Some(IdentidadGh { login: login.to_string(), nombre, avatar_url })
}

/// El cuerpo de la foto, cortado al tope aunque el servidor no diga cuánto pesa o mienta.
pub fn leer_foto_con_tope(declarado: Option<u64>, cuerpo: impl Read) -> Result<Vec<u8>, String> {
    if declarado.is_some_and(|n| n > MAX_BYTES_FOTO as u64) {
        return Err(PESA_DEMASIADO.into());
    }
    let mut bytes = Vec::new();
    cuerpo.take(MAX_BYTES_FOTO as u64 + 1).read_to_end(&mut bytes).map_err(|e| e.to_string())?;
    if bytes.len() > MAX_BYTES_FOTO {
        return Err(PESA_DEMASIADO.into());
    }
    Ok(bytes)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn ok(extra: Value) -> String {
        let mut v = json!({ "login": "octo-cat", "name": "Octo Cat", "avatar_url": "https://avatars.githubusercontent.com/u/583231?v=4" });
        for (k, x) in extra.as_object().unwrap() {
            v[k] = x.clone();
        }
        v.to_string()
    }

    #[test]
    fn una_respuesta_valida_de_gh_se_acepta_completa() {
        let i = parsear_usuario_gh(&format!("{}\n", ok(json!({})))).unwrap();
        assert_eq!(i, IdentidadGh { login: "octo-cat".into(), nombre: Some("Octo Cat".into()), avatar_url: "https://avatars.githubusercontent.com/u/583231?v=4".into() });
    }

    #[test]
    fn sin_nombre_o_con_nombre_inservible_se_ignora_solo_el_nombre() {
        for name in [json!(null), json!("x".repeat(41)), json!("Ana\u{7} Pérez"), json!(42), json!("Ana\u{202e}Pérez")] {
            let i = parsear_usuario_gh(&ok(json!({ "name": name }))).unwrap();
            assert_eq!(i.nombre, None, "{name}");
            assert_eq!(i.login, "octo-cat");
        }
    }

    #[test]
    fn rechaza_json_roto_que_no_sea_objeto_y_logins_invalidos() {
        for s in ["{roto", "", "[]", "null"] {
            assert_eq!(parsear_usuario_gh(s), None, "{s}");
        }
        for login in [json!("con espacio"), json!(""), json!("a".repeat(40)), json!("../etc"), json!(7)] {
            assert_eq!(parsear_usuario_gh(&ok(json!({ "login": login }))), None, "{login}");
        }
    }

    #[test]
    fn el_avatar_solo_puede_ser_https_de_github_sin_credenciales_ni_puerto() {
        let largo = format!("https://avatars.githubusercontent.com/{}", "a".repeat(400));
        for url in [
            "http://avatars.githubusercontent.com/u/1",
            "https://evil.example/u/1",
            "https://avatars.githubusercontent.com.evil.example/u/1",
            "https://evil.example/avatars.githubusercontent.com/u/1",
            "https://user:pass@avatars.githubusercontent.com/u/1",
            "https://avatars.githubusercontent.com:8443/u/1",
            "javascript:alert(1)",
            "data:image/png;base64,AAAA",
            "file:///C:/Windows/win.ini",
            "//avatars.githubusercontent.com/u/1",
            "no es una url",
            largo.as_str(),
        ] {
            assert_eq!(avatar_valido(&json!(url)), None, "{url}");
            assert_eq!(parsear_usuario_gh(&ok(json!({ "avatar_url": url }))), None, "{url}");
        }
        assert_eq!(parsear_usuario_gh(&ok(json!({ "avatar_url": 5 }))), None);
        assert_eq!(parsear_usuario_gh(&json!({ "login": "a", "name": "b" }).to_string()), None);
    }

    #[test]
    fn la_url_del_avatar_suma_s_sin_duplicarlo() {
        assert_eq!(url_avatar_con_tamano("https://avatars.githubusercontent.com/u/1?v=4", 128), "https://avatars.githubusercontent.com/u/1?v=4&s=128");
        assert_eq!(url_avatar_con_tamano("https://avatars.githubusercontent.com/u/1", 128), "https://avatars.githubusercontent.com/u/1?s=128");
        assert_eq!(url_avatar_con_tamano("https://avatars.githubusercontent.com/u/1?s=999", 128), "https://avatars.githubusercontent.com/u/1?s=128");
    }

    #[test]
    fn una_salida_enorme_de_gh_se_descarta_sin_parsearla() {
        assert_eq!(parsear_usuario_gh(&ok(json!({ "relleno": "x".repeat(20000) }))), None);
    }

    #[test]
    fn la_foto_se_corta_al_tope_diga_lo_que_diga_el_servidor() {
        assert_eq!(leer_foto_con_tope(Some(3), &b"abc"[..]).unwrap(), b"abc");
        assert_eq!(leer_foto_con_tope(Some(MAX_BYTES_FOTO as u64 + 1), &b"abc"[..]).unwrap_err(), PESA_DEMASIADO);
        let grande = vec![0u8; MAX_BYTES_FOTO + 1];
        assert_eq!(leer_foto_con_tope(None, &grande[..]).unwrap_err(), PESA_DEMASIADO);
        assert_eq!(leer_foto_con_tope(Some(1), &grande[..]).unwrap_err(), PESA_DEMASIADO, "el largo declarado puede mentir");
        assert_eq!(leer_foto_con_tope(None, &grande[..MAX_BYTES_FOTO]).unwrap().len(), MAX_BYTES_FOTO);
    }
}
