//! Relevo de cuenta: cuando la cuenta de un espacio llegó al límite, cuál otra con sesión y aire propone Sloth para
//! seguir (la persona decide). Solo mira lo que dejó la statusline en `sloth-limites.json`; no lee archivos ni el reloj.
use crate::features::celular::core::{leer_limites, LimitesLeidos};
use crate::features::celular::tipos::VentanaLimite;
use serde_json::Value;

/// Desde este porcentaje (de cualquiera de las dos ventanas) la cuenta se da por frenada.
pub const UMBRAL_LIMITE: f64 = 99.0;
/// Una cuenta con 90 % o más ya está por frenarse: no sirve de destino.
pub const UMBRAL_DESTINO: f64 = 90.0;
/// Pasado este tiempo sin que la statusline escriba, el dato no dice cómo está la cuenta ahora.
pub const FRESCURA_MS: i64 = 15 * 60 * 1000;
/// Lo único que Sloth escribe en la terminal al relevar: nunca texto que venga de afuera.
pub const TEXTO_RELEVO: &str = "Continuá donde quedaste.";

/// El ajuste «relevoCupo»: ausente vale que sí (los ajustes viejos no lo tienen).
pub fn relevo_activo(ajustes: &Value) -> bool {
    ajustes.get("relevoCupo").and_then(Value::as_bool).unwrap_or(true)
}

pub struct CuentaRelevo<'a> {
    pub id: &'a str,
    pub etiqueta: &'a str,
    pub sesion: bool,
    pub limites: Option<&'a str>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Relevo {
    pub desde: String,
    pub hasta_id: String,
    pub hasta_etiqueta: String,
    pub uso_pct: f64,
    pub reinicia_en: Option<i64>,
}

fn ventana_mayor(l: &LimitesLeidos) -> Option<VentanaLimite> {
    [l.cinco_horas, l.semana].into_iter().flatten().reduce(|a, b| if b.pct > a.pct { b } else { a })
}

pub fn pct_max(l: &LimitesLeidos) -> Option<f64> {
    ventana_mayor(l).map(|v| v.pct)
}

fn fresco(l: &LimitesLeidos, ahora: i64) -> bool {
    l.at.is_some_and(|at| (0..=FRESCURA_MS).contains(&(ahora - at)))
}

pub fn al_limite(texto: Option<&str>, ahora: i64) -> bool {
    let l = leer_limites(texto, ahora);
    fresco(&l, ahora) && pct_max(&l).is_some_and(|p| p >= UMBRAL_LIMITE)
}

pub fn proponer_relevo(actual: &CuentaRelevo, otras: &[CuentaRelevo], ahora: i64) -> Option<Relevo> {
    if !al_limite(actual.limites, ahora) {
        return None;
    }
    let (cuenta, ventana) = otras
        .iter()
        .filter(|c| c.id != actual.id && c.sesion)
        .filter_map(|c| {
            let l = leer_limites(c.limites, ahora);
            let v = ventana_mayor(&l).filter(|v| fresco(&l, ahora) && v.pct < UMBRAL_DESTINO)?;
            Some((c, v))
        })
        .reduce(|mejor, c| if c.1.pct < mejor.1.pct { c } else { mejor })?;
    Some(Relevo {
        desde: actual.etiqueta.to_string(),
        hasta_id: cuenta.id.to_string(),
        hasta_etiqueta: cuenta.etiqueta.to_string(),
        uso_pct: ventana.pct,
        reinicia_en: ventana.reinicia_en.map(|r| r as i64),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn el_relevo_esta_activo_salvo_que_el_ajuste_lo_apague() {
        assert!(relevo_activo(&serde_json::json!({})));
        assert!(relevo_activo(&serde_json::json!({ "relevoCupo": true })));
        assert!(relevo_activo(&serde_json::json!({ "relevoCupo": "no" })));
        assert!(!relevo_activo(&serde_json::json!({ "relevoCupo": false })));
        assert!(relevo_activo(&Value::Null));
    }

    const AHORA: i64 = 1_800_000_000_000;
    const FUTURO: i64 = AHORA + 3_600_000;

    fn limites(cinco: f64, semana: f64, at: i64) -> String {
        format!(r#"{{"fiveHour":{{"pct":{cinco},"resetsAt":{FUTURO}}},"sevenDay":{{"pct":{semana},"resetsAt":{FUTURO}}},"at":{at}}}"#)
    }

    fn reciente(cinco: f64, semana: f64) -> String {
        limites(cinco, semana, AHORA - 1000)
    }

    fn con<'a>(id: &'a str, sesion: bool, limites: Option<&'a str>) -> CuentaRelevo<'a> {
        CuentaRelevo { id, etiqueta: id, sesion, limites }
    }

    #[test]
    fn propone_la_cuenta_con_aire_cuando_la_actual_llego_al_limite() {
        let (a, b) = (reciente(99.0, 0.0), reciente(20.0, 5.0));
        let r = proponer_relevo(&con("a", true, Some(&a)), &[con("b", true, Some(&b))], AHORA).unwrap();
        assert_eq!((r.desde.as_str(), r.hasta_id.as_str(), r.uso_pct), ("a", "b", 20.0));
        assert_eq!(r.reinicia_en, Some(FUTURO));
    }

    #[test]
    fn el_limite_arranca_en_99_en_cualquiera_de_las_dos_ventanas() {
        let (casi, semanal, b) = (reciente(98.9, 98.9), reciente(0.0, 99.0), reciente(20.0, 5.0));
        let otras = [con("b", true, Some(&b))];
        assert_eq!(proponer_relevo(&con("a", true, Some(&casi)), &otras, AHORA), None);
        assert!(proponer_relevo(&con("a", true, Some(&semanal)), &otras, AHORA).is_some());
    }

    #[test]
    fn un_dato_viejo_o_del_futuro_no_cuenta() {
        let (b, viejo_b) = (reciente(20.0, 0.0), limites(20.0, 0.0, AHORA - FRESCURA_MS - 1));
        let (viejo_a, futuro_a) = (limites(100.0, 0.0, AHORA - FRESCURA_MS - 1), limites(100.0, 0.0, AHORA + 1));
        let otras = [con("b", true, Some(&b))];
        assert_eq!(proponer_relevo(&con("a", true, Some(&viejo_a)), &otras, AHORA), None);
        assert_eq!(proponer_relevo(&con("a", true, Some(&futuro_a)), &otras, AHORA), None);
        let en_el_borde = limites(100.0, 0.0, AHORA - FRESCURA_MS);
        assert!(proponer_relevo(&con("a", true, Some(&en_el_borde)), &otras, AHORA).is_some());
        let a = reciente(100.0, 0.0);
        assert_eq!(proponer_relevo(&con("a", true, Some(&a)), &[con("b", true, Some(&viejo_b))], AHORA), None);
    }

    #[test]
    fn una_ventana_al_100_con_el_reinicio_vencido_no_es_limite() {
        let vencida = format!(r#"{{"fiveHour":{{"pct":100,"resetsAt":{}}},"at":{}}}"#, AHORA - 1, AHORA - 1000);
        let b = reciente(20.0, 0.0);
        assert_eq!(proponer_relevo(&con("a", true, Some(&vencida)), &[con("b", true, Some(&b))], AHORA), None);
    }

    #[test]
    fn descarta_los_destinos_que_no_sirven() {
        let a = reciente(100.0, 0.0);
        let (lleno, roto, bien) = (reciente(90.0, 0.0), "{no es json".to_string(), reciente(89.9, 0.0));
        let malos = [con("sin-sesion", false, Some(&bien)), con("lleno", true, Some(&lleno)), con("sin-archivo", true, None), con("roto", true, Some(&roto))];
        assert_eq!(proponer_relevo(&con("a", true, Some(&a)), &malos, AHORA), None);
        let con_uno_bueno = [con("sin-sesion", false, Some(&bien)), con("ok", true, Some(&bien))];
        assert_eq!(proponer_relevo(&con("a", true, Some(&a)), &con_uno_bueno, AHORA).unwrap().hasta_id, "ok");
    }

    #[test]
    fn gana_el_menos_usado_y_nunca_la_propia_cuenta() {
        let (a, treinta, diez, propia) = (reciente(100.0, 0.0), reciente(30.0, 0.0), reciente(10.0, 0.0), reciente(0.0, 0.0));
        let otras = [con("a", true, Some(&propia)), con("treinta", true, Some(&treinta)), con("diez", true, Some(&diez))];
        assert_eq!(proponer_relevo(&con("a", true, Some(&a)), &otras, AHORA).unwrap().hasta_id, "diez");
        let empate = [con("primera", true, Some(&diez)), con("segunda", true, Some(&diez))];
        assert_eq!(proponer_relevo(&con("a", true, Some(&a)), &empate, AHORA).unwrap().hasta_id, "primera");
    }

    #[test]
    fn el_porcentaje_del_destino_es_el_de_su_ventana_mas_cargada() {
        let (a, b) = (reciente(100.0, 0.0), reciente(5.0, 60.0));
        let r = proponer_relevo(&con("a", true, Some(&a)), &[con("b", true, Some(&b))], AHORA).unwrap();
        assert_eq!(r.uso_pct, 60.0);
    }

    #[test]
    fn el_bom_y_el_texto_vacio_no_revientan() {
        let con_bom = format!("\u{feff}{}", reciente(100.0, 0.0));
        assert!(al_limite(Some(&con_bom), AHORA));
        for t in [None, Some(""), Some("   "), Some("null"), Some("[]")] {
            assert!(!al_limite(t, AHORA), "{t:?}");
        }
        assert_eq!(pct_max(&LimitesLeidos::default()), None);
    }
}
