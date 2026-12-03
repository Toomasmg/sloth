//! Enlace a una conversación del historial: `sloth://historial/<cuenta>/<sesión>`. Es texto que se pega en la paleta;
//! lleva solo los dos ids, nunca una ruta. Espejo en `src/renderer/src/features/history/enlace.ts`.
use crate::history_core::es_uuid;
use crate::settings_model::id_de_cuenta_valido;

const PREFIJO: &str = "sloth://historial/";

fn validos(cuenta: &str, sesion: &str) -> bool {
    id_de_cuenta_valido(cuenta) && es_uuid(sesion)
}

pub fn armar(cuenta: &str, sesion: &str) -> Option<String> {
    validos(cuenta, sesion).then(|| format!("{PREFIJO}{cuenta}/{sesion}"))
}

/// `(cuenta, sesión)` de un enlace pegado; tolera blancos alrededor y mayúsculas en el prefijo.
pub fn leer(texto: &str) -> Option<(String, String)> {
    let t = texto.trim();
    if !t.get(..PREFIJO.len())?.eq_ignore_ascii_case(PREFIJO) {
        return None;
    }
    let (cuenta, sesion) = t[PREFIJO.len()..].split_once('/')?;
    validos(cuenta, sesion).then(|| (cuenta.to_string(), sesion.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    const SID: &str = "11111111-2222-3333-4444-555555555555";

    #[test]
    fn ida_y_vuelta() {
        let e = armar("acc_1-B", SID).unwrap();
        assert_eq!(e, format!("sloth://historial/acc_1-B/{SID}"));
        assert_eq!(leer(&format!("  {e}\n")), Some(("acc_1-B".into(), SID.into())));
    }

    #[test]
    fn el_prefijo_no_distingue_mayusculas_y_los_ids_se_conservan() {
        assert_eq!(leer(&format!("SLOTH://Historial/Acc/{SID}")), Some(("Acc".into(), SID.into())));
    }

    #[test]
    fn rechaza_rutas_barras_de_mas_y_vacios() {
        for t in [
            String::new(),
            "sloth://historial/".into(),
            format!("sloth://historial//{SID}"),
            "sloth://historial/acc/".into(),
            format!("sloth://historial/../{SID}"),
            "sloth://historial/acc/..".into(),
            format!("sloth://historial/acc/{SID}/"),
            format!("sloth://historial/acc/x/{SID}"),
            format!("sloth://historial/a\\b/{SID}"),
            format!("sloth://historial/{}/{SID}", "a".repeat(65)),
            format!("https://historial/acc/{SID}"),
            format!("sloth://historiañ/acc/{SID}"),
            format!("mirá sloth://historial/acc/{SID}"),
        ] {
            assert_eq!(leer(&t), None, "{t}");
        }
        assert_eq!(armar("..", SID), None);
        assert_eq!(armar("acc", "no-uuid"), None);
    }
}
