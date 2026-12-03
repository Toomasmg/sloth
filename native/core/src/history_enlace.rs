//! Enlace a una conversación del historial: `sloth://historial/<cuenta>/<sesión>`. Se pega en la paleta o lo abre
//! Windows; lleva solo los dos ids, nunca una ruta. Espejo en `src/renderer/src/features/history/enlace.ts`.
use crate::history_core::es_uuid;
use crate::settings_model::id_de_cuenta_valido;
use std::sync::Mutex;

const PREFIJO: &str = "sloth://historial/";
/// Prefijo, cuenta de 64, barra y uuid.
const LARGO_MAXIMO: usize = PREFIJO.len() + 64 + 1 + 36;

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

/// El enlace con el que Windows abrió Sloth. Cualquier web puede disparar `sloth://`, así que solo vale la forma exacta
/// del registro (`"sloth.exe" "%1"`): el ejecutable y un único argumento, sin nada alrededor. Si unas comillas en el
/// enlace lo partieron en más argumentos, se descarta entero.
pub fn de_argumentos(args: &[String]) -> Option<(String, String)> {
    let [_, enlace] = args else { return None };
    if enlace.len() > LARGO_MAXIMO || enlace.trim() != enlace {
        return None;
    }
    leer(enlace)
}

/// Si una segunda instancia con estos argumentos muestra la ventana: abrir Sloth sin nada o con un enlace válido.
/// Cualquier otra cosa la puede disparar una web en bucle para robar el foco.
pub fn trae_al_frente(args: &[String]) -> bool {
    args.len() <= 1 || de_argumentos(args).is_some()
}

/// El último enlace de Windows que la interfaz todavía no abrió: uno nuevo pisa al anterior.
pub struct Buzon(Mutex<Option<(String, String)>>);

impl Buzon {
    pub const fn nuevo() -> Buzon {
        Buzon(Mutex::new(None))
    }

    /// `true` si los argumentos eran un enlace. Lo que no lo es no pisa al que esté esperando.
    pub fn recibir(&self, args: &[String]) -> bool {
        let Some(enlace) = de_argumentos(args) else { return false };
        *self.0.lock().unwrap_or_else(|e| e.into_inner()) = Some(enlace);
        true
    }

    pub fn tomar(&self) -> Option<(String, String)> {
        self.0.lock().unwrap_or_else(|e| e.into_inner()).take()
    }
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

    fn args(a: &[&str]) -> Vec<String> {
        a.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn de_windows_solo_vale_un_unico_argumento_exacto() {
        let e = armar("acc", SID).unwrap();
        assert_eq!(de_argumentos(&args(&["sloth.exe", &e])), Some(("acc".into(), SID.into())));
        let mas_largo = armar(&"a".repeat(64), SID).unwrap();
        assert!(de_argumentos(&args(&["sloth.exe", &mas_largo])).is_some());
        let con_blancos = format!(" {e}");
        let enorme = format!("{e}{}", " ".repeat(100_000));
        for a in [
            args(&[]),
            args(&[&e]),
            args(&["sloth.exe"]),
            args(&["sloth.exe", &e, "--sin-enlace"]),
            args(&["sloth.exe", "--flag", &e]),
            args(&["sloth.exe", &con_blancos]),
            args(&["sloth.exe", &enorme]),
            args(&["sloth.exe", &format!("{e}?retomar=1")]),
            args(&["sloth.exe", &format!("{e}\" --force-run")]),
            args(&["sloth.exe", "sloth://abrir/calc.exe"]),
        ] {
            assert_eq!(de_argumentos(&a), None, "{a:?}");
        }
    }

    #[test]
    fn solo_abrir_sin_nada_o_con_un_enlace_valido_trae_la_ventana() {
        assert!(trae_al_frente(&args(&["sloth.exe"])));
        assert!(trae_al_frente(&args(&["sloth.exe", &armar("acc", SID).unwrap()])));
        assert!(!trae_al_frente(&args(&["sloth.exe", "sloth://x"])));
        assert!(!trae_al_frente(&args(&["sloth.exe", "sloth://x", "--force-run"])));
    }

    #[test]
    fn el_buzon_entrega_una_vez_el_ultimo_enlace_y_lo_invalido_no_lo_pisa() {
        let b = Buzon::nuevo();
        assert!(b.recibir(&args(&["sloth.exe", &armar("una", SID).unwrap()])));
        assert!(b.recibir(&args(&["sloth.exe", &armar("otra", SID).unwrap()])));
        assert!(!b.recibir(&args(&["sloth.exe"])));
        assert_eq!(b.tomar(), Some(("otra".into(), SID.into())));
        assert_eq!(b.tomar(), None);
    }
}
