//! «Últimos envíos» de Enviar a varios: validación de cada entrada y la lista guardada en `broadcast.json`. El envío en sí lo hace la interfaz.
use crate::perfiles_core::es_blanco_js;
use crate::persistencia::con_version;
use crate::versionado::Migraciones;
use serde_json::{json, Map, Number, Value};

/// `broadcast.json`: la v1 era la lista pelada; desde la v2 es `{ version, entries }`.
pub const VERSION_ARCHIVO: u32 = 2;
/// Dónde queda la lista: también la clave con la que la lectura envuelve la lista pelada de la v1.
pub const CLAVE_LISTA: &str = "entries";

/// La lectura ya envuelve la lista de la v1 en `entries` (`con_lista_v1`): de la 1 a la 2 no queda nada por cambiar.
pub fn migraciones_archivo() -> Migraciones {
    let mut m = Migraciones::new();
    m.insert(1, Box::new(Ok));
    m
}

/// Valida el archivo ya migrado. Un objeto sin lista no tiene envíos.
pub fn leer_archivo(raw: &Value) -> Option<Vec<Envio>> {
    match raw.as_object()?.get(CLAVE_LISTA) {
        None => Some(Vec::new()),
        Some(l) => leer_lista(l),
    }
}

pub fn archivo_a_json(l: &[Envio]) -> Value {
    con_version(VERSION_ARCHIVO, json!({ CLAVE_LISTA: lista_a_json(l) }))
}

pub const MAX_ENTRIES: usize = 6;
const MAX_TEXT: usize = 2000;
const MAX_IDS: usize = 50;

#[derive(Debug, Clone, PartialEq)]
pub struct Envio {
    pub id: String,
    /// Epoch ms.
    pub time: Number,
    pub text: String,
    /// Ids de espacio a los que se mandó.
    pub ids: Vec<String>,
    /// Nombres en el momento del envío (por si el espacio se borra después).
    pub names: Vec<String>,
}

impl Envio {
    pub fn a_json(&self) -> Value {
        json!({ "id": self.id, "time": self.time, "text": self.text, "ids": self.ids, "names": self.names })
    }
}

fn textos(v: Option<&Value>) -> Vec<String> {
    match v {
        Some(Value::Array(a)) => a.iter().filter_map(|x| x.as_str().map(str::to_string)).take(MAX_IDS).collect(),
        _ => vec![],
    }
}

/// Valida una entrada guardada o recibida. None si no sirve.
pub fn limpiar(raw: &Value) -> Option<Envio> {
    let o: &Map<String, Value> = raw.as_object()?;
    let text = o.get("text")?.as_str().filter(|t| t.encode_utf16().count() <= MAX_TEXT)?.trim_matches(es_blanco_js);
    let id = o.get("id")?.as_str()?;
    let time = o.get("time")?.as_number()?.clone();
    if text.is_empty() {
        return None;
    }
    let mut unidades = 0;
    let id: String = id
        .chars()
        .take_while(|c| {
            unidades += c.len_utf16();
            unidades <= 64
        })
        .collect();
    Some(Envio { id, time, text: text.to_string(), ids: textos(o.get("ids")), names: textos(o.get("names")) })
}

/// Lo que valida la lectura del archivo: un arreglo da hasta 6 entradas válidas; cualquier otra cosa se rechaza.
pub fn leer_lista(raw: &Value) -> Option<Vec<Envio>> {
    let a = raw.as_array()?;
    Some(a.iter().filter_map(limpiar).take(MAX_ENTRIES).collect())
}

pub fn lista_a_json(l: &[Envio]) -> Value {
    Value::Array(l.iter().map(Envio::a_json).collect())
}

/// `feat:broadcast:add`: la entrada nueva va primera y reemplaza a la de igual id.
pub fn sumar(actual: &[Envio], raw: &Value) -> Result<Vec<Envio>, String> {
    let e = limpiar(raw).ok_or("Envío inválido.")?;
    let mut nueva = vec![e.clone()];
    nueva.extend(actual.iter().filter(|x| x.id != e.id).cloned());
    nueva.truncate(MAX_ENTRIES);
    Ok(nueva)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn e(id: &str) -> Value {
        json!({ "id": id, "time": 5, "text": "hola", "ids": ["a"], "names": ["A"] })
    }

    #[test]
    fn limpia_y_recorta_una_entrada() {
        let r = limpiar(&json!({ "id": "x".repeat(70), "time": 1.5, "text": "  hola  ", "ids": ["a", 3, "b"], "names": "n" })).unwrap();
        assert_eq!((r.id.len(), r.text.as_str(), r.ids, r.names), (64, "hola", vec!["a".to_string(), "b".to_string()], vec![]));
        assert_eq!(r.time.as_f64(), Some(1.5));
        let muchos: Vec<String> = (0..80).map(|i| i.to_string()).collect();
        assert_eq!(limpiar(&json!({ "id": "a", "time": 1, "text": "t", "ids": muchos })).unwrap().ids.len(), 50);
    }

    #[test]
    fn rechaza_lo_que_no_sirve() {
        for malo in [
            json!(null),
            json!("x"),
            json!([]),
            json!({ "id": "a", "time": 1, "text": "   " }),
            json!({ "id": "a", "time": 1, "text": "t".repeat(2001) }),
            json!({ "id": 1, "time": 1, "text": "t" }),
            json!({ "id": "a", "time": "1", "text": "t" }),
            json!({ "id": "a", "text": "t" }),
        ] {
            assert_eq!(limpiar(&malo), None, "{malo}");
        }
        assert!(limpiar(&json!({ "id": "a", "time": 1, "text": "t".repeat(2000) })).is_some());
    }

    #[test]
    fn la_lectura_filtra_y_corta_a_seis() {
        let raw = json!([e("1"), 5, e("2"), e("3"), e("4"), e("5"), e("6"), e("7")]);
        let l = leer_lista(&raw).unwrap();
        assert_eq!(l.iter().map(|x| x.id.as_str()).collect::<Vec<_>>(), ["1", "2", "3", "4", "5", "6"]);
        assert_eq!(leer_lista(&json!({})), None);
        assert_eq!(lista_a_json(&l)[0], e("1"));
    }

    #[test]
    fn sumar_pone_primero_y_reemplaza_el_mismo_id() {
        let actual = leer_lista(&json!([e("1"), e("2"), e("3"), e("4"), e("5"), e("6")])).unwrap();
        let n = sumar(&actual, &e("3")).unwrap();
        assert_eq!(n.iter().map(|x| x.id.as_str()).collect::<Vec<_>>(), ["3", "1", "2", "4", "5", "6"]);
        let n = sumar(&actual, &e("9")).unwrap();
        assert_eq!(n.iter().map(|x| x.id.as_str()).collect::<Vec<_>>(), ["9", "1", "2", "3", "4", "5"]);
        assert_eq!(sumar(&actual, &json!({})), Err("Envío inválido.".to_string()));
    }

    fn leer_de(texto: &str) -> (crate::persistencia::LecturaJson<Vec<Envio>>, std::path::PathBuf) {
        static N: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
        let d = std::env::temp_dir().join(format!("sloth-broadcast-rs-{}-{}", std::process::id(), N.fetch_add(1, std::sync::atomic::Ordering::SeqCst)));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        let f = d.join("broadcast.json");
        std::fs::write(&f, texto).unwrap();
        let m = migraciones_archivo();
        let por_defecto = Vec::new;
        let o = crate::persistencia::OpcionesLectura::nuevas(&leer_archivo, &por_defecto).con_version(VERSION_ARCHIVO, &m).con_lista_v1(CLAVE_LISTA);
        (crate::persistencia::leer_json(&f, &o, &crate::avisos::Avisos::nuevo()), f)
    }

    #[test]
    fn el_archivo_viejo_de_la_lista_pelada_se_sigue_leyendo_y_se_guarda_con_version() {
        let (r, f) = leer_de(&json!([e("1"), e("2")]).to_string());
        assert_eq!(r.valor.iter().map(|x| x.id.as_str()).collect::<Vec<_>>(), ["1", "2"]);
        assert!(r.apartado.is_none() && !r.solo_lectura);
        crate::persistencia::escribir_json_atomico(&f, &archivo_a_json(&r.valor)).unwrap();
        let escrito: Value = serde_json::from_str(&std::fs::read_to_string(&f).unwrap()).unwrap();
        assert_eq!(escrito["version"], 2);
        assert_eq!(escrito["entries"][1]["id"], "2");
        let (r2, _) = leer_de(&escrito.to_string());
        assert_eq!(r2.valor, r.valor);
    }

    #[test]
    fn un_archivo_de_una_version_mas_nueva_no_se_reescribe() {
        let futuro = json!({ "version": 3, "entries": [e("1")], "otra": true }).to_string();
        let (r, f) = leer_de(&futuro);
        assert_eq!(r.valor.len(), 1);
        assert!(r.solo_lectura);
        assert!(!crate::persistencia::escribir_json_atomico(&f, &archivo_a_json(&[])).unwrap());
        assert_eq!(std::fs::read_to_string(&f).unwrap(), futuro);
    }
}
