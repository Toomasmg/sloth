//! Lo que se lee de un QR viene de afuera: la app solo abre direcciones que puede haber armado Sloth.

use url::{Host, Url};

const WEB_REMOTA: (&str, &str) = ("toomasmg.github.io", "/sloth/celu/");
const LARGO_MAXIMO: usize = 4096;

pub fn validar(texto: &str) -> Result<Url, &'static str> {
    const AJENO: &str = "Ese código no es de Sloth. Escaneá el QR del panel Celular.";
    let texto = texto.trim();
    if texto.len() > LARGO_MAXIMO {
        return Err(AJENO);
    }
    let url = Url::parse(texto).map_err(|_| AJENO)?;
    if !url.username().is_empty() || url.password().is_some() || url.query().is_some() {
        return Err(AJENO);
    }
    let marca = url.fragment().ok_or(AJENO)?;
    let valido = match (url.scheme(), url.host()) {
        ("http", Some(Host::Ipv4(ip))) => {
            let [a, b, ..] = ip.octets();
            let tailscale = a == 100 && (64..128).contains(&b);
            (ip.is_private() || tailscale) && url.path() == "/" && clave(marca)
        }
        ("https", Some(Host::Domain(d))) if d.ends_with(".ts.net") => url.path() == "/" && clave(marca),
        ("https", Some(Host::Domain(d))) => d == WEB_REMOTA.0 && url.port().is_none() && url.path() == WEB_REMOTA.1 && marca.starts_with("p="),
        _ => false,
    };
    if valido {
        Ok(url)
    } else {
        Err(AJENO)
    }
}

/// Lo que se muestra de la PC vinculada: nunca la clave.
pub fn etiqueta(url: &Url) -> String {
    match (url.host_str(), url.port()) {
        (Some(h), _) if h == WEB_REMOTA.0 => "Desde cualquier red".into(),
        (Some(h), Some(p)) => format!("{h}:{p}"),
        (h, _) => h.unwrap_or_default().into(),
    }
}

fn clave(marca: &str) -> bool {
    marca.strip_prefix("k=").is_some_and(|k| k.len() == 43 && k.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_'))
}

pub fn es_salida(url: &url::Url) -> bool {
    url.scheme() == "https" && url.host_str() == Some("salir.sloth.invalid")
}

#[cfg(test)]
mod tests {
    use super::{etiqueta, validar};

    const K: &str = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8";

    #[test]
    fn acepta_los_enlaces_que_arma_sloth() {
        for base in ["http://192.168.1.20:47321", "http://10.0.0.5:47325", "http://172.16.4.2:47321", "http://100.101.102.103:47321", "https://mi-pc.cola-azul.ts.net"] {
            assert!(validar(&format!("{base}/#k={K}")).is_ok(), "{base}");
        }
        assert!(validar("https://toomasmg.github.io/sloth/celu/#p=abc").is_ok());
    }

    #[test]
    fn la_etiqueta_no_lleva_la_clave() {
        let de = |t: &str| etiqueta(&validar(t).unwrap());
        assert_eq!(de(&format!("http://192.168.1.20:47321/#k={K}")), "192.168.1.20:47321");
        assert_eq!(de("https://toomasmg.github.io/sloth/celu/#p=abc"), "Desde cualquier red");
    }

    #[test]
    fn rechaza_lo_que_no_es_de_sloth() {
        let malos = [
            "http://8.8.8.8:47321/#k=K",
            "http://100.200.1.1:47321/#k=K",
            "http://ejemplo.com/#k=K",
            "https://ejemplo.com/#k=K",
            "https://ts.net.ejemplo.com/#k=K",
            "http://usuario@192.168.1.2/#k=K",
            "http://192.168.1.2@ejemplo.com/#k=K",
            "http://192.168.1.2/otra#k=K",
            "http://192.168.1.2/?a=1#k=K",
            "http://192.168.1.2/",
            "https://toomasmg.github.io/otro/#p=abc",
            "javascript:alert(1)#k=K",
            "file:///sdcard/x#k=K",
        ];
        for m in malos {
            assert!(validar(&m.replace("=K", &format!("={K}"))).is_err(), "{m}");
        }
        assert!(validar("http://192.168.1.2/#k=corta").is_err());
        assert!(validar(&format!("https://toomasmg.github.io/sloth/celu/#p={}", "a".repeat(5000))).is_err());
    }

    #[test]
    fn solo_la_direccion_de_salida_cierra_la_sesion() {
        let es = |u: &str| super::es_salida(&url::Url::parse(u).unwrap());
        assert!(es("https://salir.sloth.invalid/"));
        assert!(!es("http://salir.sloth.invalid/"));
        assert!(!es("https://salir.sloth.invalid.ejemplo.com/"));
        assert!(!es("http://192.168.1.10:47321/"));
    }
}
