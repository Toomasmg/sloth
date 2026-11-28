//! La actividad de cada perfil (`<perfil>/actividad/actividad*.jsonl`): una línea por espacio abierto, ticket empezado o PR
//! creado. Equivale a src/main/perfiles-actividad.ts: mismo formato, misma rotación (tres archivos de 256 KB) y lo que se lee
//! del disco no se confía.
use serde_json::{Map, Value};
use std::fs::{self, OpenOptions};
use std::io::{ErrorKind, Write};
use std::path::Path;

pub const MAX_BYTES_ACTIVIDAD: u64 = 256 * 1024;
pub const ARCHIVOS_ACTIVIDAD: usize = 3;
const TIPOS: [&str; 3] = ["espacio", "ticket", "pr"];
const MAX_CAMPO: usize = 120;
const MAX_LIMITE: i64 = 200;
const INVALIDA: &str = "actividad inválida";

fn nombre_archivo(i: usize) -> String {
    if i == 0 { "actividad.jsonl".into() } else { format!("actividad-{i}.jsonl") }
}

fn es_control(c: char) -> bool {
    matches!(c, '\u{0}'..='\u{1f}' | '\u{7f}'..='\u{9f}' | '\u{2028}' | '\u{2029}')
}

fn campo(v: Option<&Value>) -> Option<String> {
    let s = v?.as_str()?;
    let sin_control: String = s.chars().map(|c| if es_control(c) { ' ' } else { c }).collect();
    let limpio: String = sin_control.trim_matches(crate::perfiles_core::es_blanco_js).chars().take(MAX_CAMPO).collect();
    let limpio = limpio.trim_matches(crate::perfiles_core::es_blanco_js);
    (!limpio.is_empty()).then(|| limpio.to_string())
}

/// Solo pasan los campos conocidos, en el orden de `limpiarEntrada`: `{t, tipo, espacio?, ticket?, pr?}`.
pub fn limpiar_entrada(raw: &Value) -> Option<Value> {
    let r = raw.as_object()?;
    let tipo = r.get("tipo").and_then(Value::as_str).filter(|t| TIPOS.contains(t))?;
    let t = r.get("t").and_then(Value::as_f64).filter(|t| t.fract() == 0.0 && *t > 0.0 && *t <= 9.007_199_254_740_991e15)?;
    let mut e = Map::new();
    e.insert("t".into(), Value::from(t as u64));
    e.insert("tipo".into(), tipo.into());
    for clave in ["espacio", "ticket", "pr"] {
        if let Some(v) = campo(r.get(clave)) {
            e.insert(clave.into(), v.into());
        }
    }
    Some(Value::Object(e))
}

pub fn agregar_actividad(dir: &Path, entrada: &Value) -> Result<(), String> {
    let e = limpiar_entrada(entrada).ok_or(INVALIDA)?;
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let actual = dir.join(nombre_archivo(0));
    if fs::metadata(&actual).is_ok_and(|m| m.len() > MAX_BYTES_ACTIVIDAD) {
        let _ = fs::remove_file(dir.join(nombre_archivo(ARCHIVOS_ACTIVIDAD - 1)));
        for i in (0..ARCHIVOS_ACTIVIDAD - 1).rev() {
            let origen = dir.join(nombre_archivo(i));
            if origen.exists() {
                fs::rename(&origen, dir.join(nombre_archivo(i + 1))).map_err(|e| e.to_string())?;
            }
        }
    }
    let mut f = OpenOptions::new().create(true).append(true).open(&actual).map_err(|e| e.to_string())?;
    writeln!(f, "{e}").map_err(|e| e.to_string())
}

/// Las más nuevas primero. `limite` se acota a 1..200 (50 si no es entero).
pub fn leer_actividad(dir: &Path, limite: &Value) -> Result<Vec<Value>, String> {
    let max = limite.as_f64().filter(|n| n.fract() == 0.0).map_or(50, |n| (n.clamp(1.0, MAX_LIMITE as f64)) as usize);
    let mut salida = Vec::new();
    for i in 0..ARCHIVOS_ACTIVIDAD {
        if salida.len() >= max {
            break;
        }
        let texto = match fs::read_to_string(dir.join(nombre_archivo(i))) {
            Ok(t) => t,
            Err(e) if e.kind() == ErrorKind::NotFound => continue,
            Err(e) => return Err(e.to_string()),
        };
        for linea in texto.split('\n').rev().filter(|l| !l.is_empty()) {
            if salida.len() >= max {
                break;
            }
            if let Some(e) = serde_json::from_str::<Value>(linea).ok().as_ref().and_then(limpiar_entrada) {
                salida.push(e);
            }
        }
    }
    Ok(salida)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::path::PathBuf;

    fn carpeta(nombre: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("sloth-actividad-{nombre}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    fn ts(v: &[Value]) -> Vec<u64> {
        v.iter().map(|e| e["t"].as_u64().unwrap()).collect()
    }

    #[test]
    fn limpiar_descarta_campos_extra_como_prompt_y_salida() {
        let e = limpiar_entrada(&json!({ "t": 5, "tipo": "espacio", "espacio": "api", "prompt": "secreto", "salida": "texto de la terminal" }));
        assert_eq!(e, Some(json!({ "t": 5, "tipo": "espacio", "espacio": "api" })));
    }

    #[test]
    fn limpiar_rechaza_tipos_desconocidos_tiempos_invalidos_y_lo_que_no_es_objeto() {
        for raw in [json!({ "t": 5, "tipo": "prompt" }), json!({ "t": 0, "tipo": "pr" }), json!({ "t": 1.5, "tipo": "pr" }), json!({ "t": "5", "tipo": "pr" }), json!(null), json!([]), json!("espacio")] {
            assert_eq!(limpiar_entrada(&raw), None, "{raw}");
        }
    }

    #[test]
    fn limpiar_recorta_el_largo_y_saca_saltos_de_linea_y_controles() {
        let e = limpiar_entrada(&json!({ "t": 1, "tipo": "ticket", "ticket": "ABC-1\nsegunda línea\u{0}", "espacio": "x".repeat(500) })).unwrap();
        assert_eq!(e["ticket"], "ABC-1 segunda línea");
        assert_eq!(e["espacio"].as_str().unwrap().chars().count(), 120);
        assert!(limpiar_entrada(&json!({ "t": 1, "tipo": "espacio", "espacio": "  \n " })).unwrap().get("espacio").is_none());
        let orden: Vec<String> = limpiar_entrada(&json!({ "pr": "#1", "ticket": "T", "espacio": "E", "tipo": "ticket", "t": 3 })).unwrap().as_object().unwrap().keys().cloned().collect();
        assert_eq!(orden, ["t", "tipo", "espacio", "ticket", "pr"]);
    }

    #[test]
    fn agregar_escribe_una_linea_por_entrada_como_node_y_rechaza_una_invalida() {
        let d = carpeta("linea");
        agregar_actividad(&d, &json!({ "t": 10, "tipo": "pr", "pr": "#42" })).unwrap();
        agregar_actividad(&d, &json!({ "t": 11, "tipo": "ticket", "ticket": "T-1", "espacio": "api" })).unwrap();
        assert_eq!(fs::read_to_string(d.join("actividad.jsonl")).unwrap(), "{\"t\":10,\"tipo\":\"pr\",\"pr\":\"#42\"}\n{\"t\":11,\"tipo\":\"ticket\",\"espacio\":\"api\",\"ticket\":\"T-1\"}\n");
        assert_eq!(agregar_actividad(&d, &json!({ "t": -1, "tipo": "pr" })).unwrap_err(), INVALIDA);
        assert!(!d.join("actividad-1.jsonl").exists());
    }

    #[test]
    fn agregar_rota_al_pasar_el_tope_y_nunca_deja_mas_de_tres_archivos() {
        let d = carpeta("rota");
        fs::write(d.join("actividad.jsonl"), vec![b'x'; MAX_BYTES_ACTIVIDAD as usize + 1]).unwrap();
        fs::write(d.join("actividad-1.jsonl"), "uno").unwrap();
        fs::write(d.join("actividad-2.jsonl"), "dos").unwrap();
        agregar_actividad(&d, &json!({ "t": 5, "tipo": "pr", "pr": "#1" })).unwrap();
        assert_eq!(fs::metadata(d.join("actividad-1.jsonl")).unwrap().len(), MAX_BYTES_ACTIVIDAD + 1);
        assert_eq!(fs::read_to_string(d.join("actividad-2.jsonl")).unwrap(), "uno");
        assert_eq!(fs::read_to_string(d.join("actividad.jsonl")).unwrap(), "{\"t\":5,\"tipo\":\"pr\",\"pr\":\"#1\"}\n");
        assert_eq!(fs::read_dir(&d).unwrap().count(), ARCHIVOS_ACTIVIDAD);
    }

    #[test]
    fn leer_salta_las_lineas_corruptas_y_devuelve_las_mas_nuevas_primero() {
        let d = carpeta("leer");
        let l = |t: i64| json!({ "t": t, "tipo": "espacio", "espacio": format!("e{t}") }).to_string();
        fs::write(d.join("actividad.jsonl"), format!("{}\n{{roto\n{}\n[1,2]\n{}\n", l(1), l(3), l(4))).unwrap();
        fs::write(d.join("actividad-1.jsonl"), format!("{}\n{}\n{}\n", l(-9), json!({ "t": 0.5, "tipo": "pr" }), l(2))).unwrap();
        assert_eq!(ts(&leer_actividad(&d, &json!(50)).unwrap()), [4, 3, 1, 2]);
        assert_eq!(ts(&leer_actividad(&d, &json!(2)).unwrap()), [4, 3]);
    }

    #[test]
    fn leer_acota_el_limite_y_devuelve_vacio_si_no_hay_carpeta() {
        let d = carpeta("limite");
        for i in 1..=250 {
            agregar_actividad(&d, &json!({ "t": i, "tipo": "espacio", "espacio": "a" })).unwrap();
        }
        assert_eq!(leer_actividad(&d, &json!(0)).unwrap().len(), 1);
        assert_eq!(leer_actividad(&d, &json!(9999)).unwrap().len(), 200);
        assert_eq!(leer_actividad(&d, &json!("10")).unwrap().len(), 50);
        assert_eq!(leer_actividad(&d, &json!(2.5)).unwrap().len(), 50);
        assert!(leer_actividad(&d.join("no-existe"), &json!(10)).unwrap().is_empty());
    }
}
