//! El canal de «costo» (`feat:costo:por-espacio`): lo gastado hoy y en 7 días por cada espacio, leído de los transcripts de su cuenta.
//! Lo propio de este canal es el escáner separado del de `accounts:usage`, para que el primer escaneo no lo frene.
use super::comun::{ahora_ms, desfase_local_min, texto};
use crate::nucleo::Nucleo;
use crate::router::Router;
use serde_json::Value;
use sloth_core::usage::{cuentas_de_uso, CuentaUso, EspacioUso};
use std::sync::Arc;

pub const NOMBRE: &str = "costo";
const FRESCO_MS: i64 = 20_000;

fn campo(w: &Value, clave: &str) -> Option<String> {
    texto(w, clave).filter(|t| !t.is_empty())
}

/// Qué espacios y cuentas entraron en el cálculo: si cambia (se movió un espacio, se creó otro), el memo ya no sirve.
fn huella(cuentas: &[CuentaUso], espacios: &[EspacioUso]) -> String {
    let mut partes: Vec<String> = espacios.iter().map(|e| format!("e|{}|{}|{}", e.id, e.cuenta_id, e.cwd)).collect();
    partes.extend(cuentas.iter().map(|c| format!("c|{}|{}|{:?}", c.id, c.config_dir.display(), c.carpeta_historial)));
    partes.sort();
    partes.join("\n")
}

fn por_espacio(n: &Nucleo) -> Result<Value, String> {
    let ahora = ahora_ms() as i64;
    let cuentas = cuentas_de_uso(n.store().accounts());
    let espacios: Vec<EspacioUso> = n
        .store()
        .workspaces()
        .iter()
        .filter_map(|w| Some(EspacioUso { id: campo(w, "id")?, cuenta_id: campo(w, "accountId")?, cwd: campo(w, "cwd")? }))
        .collect();
    let huella = huella(&cuentas, &espacios);
    let memo = || n.costo_memo.lock().unwrap_or_else(|x| x.into_inner()).as_ref().filter(|(t, h, _)| ahora - t < FRESCO_MS && *h == huella).map(|(_, _, v)| v.clone());
    if let Some(v) = memo() {
        return Ok(v);
    }
    let mut escaner = n.costo_escaner.lock().unwrap_or_else(|x| x.into_inner());
    // Quien esperaba el candado ya tiene el resultado de la llamada anterior.
    if let Some(v) = memo() {
        return Ok(v);
    }
    let costos = escaner.escanear_espacios(&cuentas, &espacios, ahora, desfase_local_min(ahora as u64));
    let valor = serde_json::to_value(costos).map_err(|x| x.to_string())?;
    *n.costo_memo.lock().unwrap_or_else(|x| x.into_inner()) = Some((ahora, huella, valor.clone()));
    Ok(valor)
}

pub fn registrar(router: &mut Router, nucleo: &Arc<Nucleo>) {
    let n = nucleo.clone();
    router.registrar("feat:costo:por-espacio", move |_: Vec<Value>| por_espacio(&n));
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn cuenta(id: &str) -> CuentaUso {
        CuentaUso { id: id.into(), config_dir: PathBuf::from(format!("/c/{id}")), carpeta_historial: Some("projects") }
    }

    fn espacio(id: &str, cuenta_id: &str, cwd: &str) -> EspacioUso {
        EspacioUso { id: id.into(), cuenta_id: cuenta_id.into(), cwd: cwd.into() }
    }

    #[test]
    fn la_huella_cambia_si_se_mueve_o_se_suma_un_espacio_y_no_depende_del_orden() {
        let base = huella(&[cuenta("a"), cuenta("b")], &[espacio("w1", "a", "/r"), espacio("w2", "a", "/s")]);
        assert_eq!(base, huella(&[cuenta("b"), cuenta("a")], &[espacio("w2", "a", "/s"), espacio("w1", "a", "/r")]));
        assert_ne!(base, huella(&[cuenta("a"), cuenta("b")], &[espacio("w1", "b", "/r"), espacio("w2", "a", "/s")]));
        assert_ne!(base, huella(&[cuenta("a"), cuenta("b")], &[espacio("w1", "a", "/r")]));
        assert_ne!(base, huella(&[cuenta("a")], &[espacio("w1", "a", "/r"), espacio("w2", "a", "/s")]));
    }
}
