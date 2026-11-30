//! El canal de «costo» (`feat:costo:por-espacio`): lo gastado hoy y en 7 días por cada espacio, leído de los transcripts de su cuenta.
//! Corre en un hilo aparte del router, con un escáner propio: ni la UI ni `accounts:usage` esperan al primer escaneo.
use super::comun::{ahora_ms, desfase_local_min, texto};
use crate::nucleo::Nucleo;
use crate::router::Router;
use serde_json::Value;
use sloth_core::usage::{cuentas_de_uso, EspacioUso};
use std::sync::Arc;

pub const NOMBRE: &str = "costo";
const FRESCO_MS: i64 = 20_000;

fn campo(w: &Value, clave: &str) -> Option<String> {
    texto(w, clave).filter(|t| !t.is_empty())
}

fn por_espacio(n: &Nucleo) -> Result<Value, String> {
    let ahora = ahora_ms();
    let memo = |m: &Option<(i64, Value)>| m.as_ref().filter(|(t, _)| ahora as i64 - t < FRESCO_MS).map(|(_, v)| v.clone());
    if let Some(v) = memo(&n.costo_memo.lock().unwrap_or_else(|x| x.into_inner())) {
        return Ok(v);
    }
    let cuentas = cuentas_de_uso(n.store().accounts());
    let espacios: Vec<EspacioUso> = n
        .store()
        .workspaces()
        .iter()
        .filter_map(|w| Some(EspacioUso { id: campo(w, "id")?, cuenta_id: campo(w, "accountId")?, cwd: campo(w, "cwd")? }))
        .collect();
    let mut escaner = n.costo_escaner.lock().unwrap_or_else(|x| x.into_inner());
    // Quien esperaba el candado ya tiene el resultado de la llamada anterior.
    if let Some(v) = memo(&n.costo_memo.lock().unwrap_or_else(|x| x.into_inner())) {
        return Ok(v);
    }
    let costos = escaner.escanear_espacios(&cuentas, &espacios, ahora as i64, desfase_local_min(ahora));
    let valor = serde_json::to_value(costos).map_err(|x| x.to_string())?;
    *n.costo_memo.lock().unwrap_or_else(|x| x.into_inner()) = Some((ahora as i64, valor.clone()));
    Ok(valor)
}

pub fn registrar(router: &mut Router, nucleo: &Arc<Nucleo>) {
    let n = nucleo.clone();
    router.registrar("feat:costo:por-espacio", move |_: Vec<Value>| por_espacio(&n));
}
