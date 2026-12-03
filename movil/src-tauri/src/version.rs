//! La app no está en Google Play: se entera de que hay un APK nuevo mirando las releases de GitHub.

use serde::Serialize;
use serde_json::Value;

const ETIQUETA: &str = "celu-v";
const DESCARGAS: &str = "https://github.com/Toomasmg/sloth/releases/download/celu-v";

#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct Nueva {
    pub version: String,
    pub url: String,
}

fn numeros(version: &str) -> Option<[u32; 3]> {
    let mut partes = version.split('.').map(|p| p.parse::<u32>().ok());
    let v = [partes.next()??, partes.next()??, partes.next()??];
    partes.next().is_none().then_some(v)
}

/// Solo se abre un APK de una release de la app en el repo de Sloth, venga de donde venga la dirección.
pub fn es_descarga(url: &str) -> bool {
    url.starts_with(DESCARGAS) && url.ends_with(".apk") && !url.contains("..")
}

pub fn nueva(actual: &str, releases: &str) -> Option<Nueva> {
    let actual = numeros(actual)?;
    let lista: Vec<Value> = serde_json::from_str(releases).ok()?;
    lista
        .iter()
        .filter(|r| r["draft"] != true && r["prerelease"] != true)
        .filter_map(|r| {
            let version = r["tag_name"].as_str()?.strip_prefix(ETIQUETA)?;
            let url = r["assets"].as_array()?.iter().filter_map(|a| a["browser_download_url"].as_str()).find(|u| es_descarga(u))?;
            Some((numeros(version)?, Nueva { version: version.into(), url: url.into() }))
        })
        .filter(|(v, _)| *v > actual)
        .max_by_key(|(v, _)| *v)
        .map(|(_, n)| n)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn release(tag: &str, url: &str) -> String {
        format!(r#"{{"tag_name":"{tag}","assets":[{{"browser_download_url":"{url}"}}]}}"#)
    }

    fn de_la_app(v: &str) -> String {
        release(&format!("celu-v{v}"), &format!("{DESCARGAS}{v}/Sloth-celu-{v}.apk"))
    }

    #[test]
    fn elige_la_version_mas_alta_que_la_instalada() {
        let lista = format!("[{},{},{}]", de_la_app("0.2.0"), de_la_app("0.10.0"), release("v9.0.0", "https://github.com/Toomasmg/sloth/releases/download/v9.0.0/Sloth.exe"));
        assert_eq!(nueva("0.2.0", &lista).map(|n| n.version), Some("0.10.0".into()));
        assert_eq!(nueva("0.10.0", &lista), None);
    }

    #[test]
    fn no_ofrece_nada_de_afuera_del_repo() {
        let lista = format!("[{}]", release("celu-v9.0.0", "https://ejemplo.com/Sloth.apk"));
        assert_eq!(nueva("0.1.0", &lista), None);
        assert!(!es_descarga("https://github.com/Toomasmg/sloth/releases/download/celu-v1/../../x.apk"));
        assert!(!es_descarga("https://github.com/otro/sloth/releases/download/celu-v1.0.0/x.apk"));
    }

    #[test]
    fn una_respuesta_rara_o_un_borrador_no_rompen_nada() {
        assert_eq!(nueva("0.1.0", "{\"message\":\"rate limit\"}"), None);
        let borrador = de_la_app("2.0.0").replacen('{', "{\"draft\":true,", 1);
        assert_eq!(nueva("0.1.0", &format!("[{borrador}]")), None);
    }
}
