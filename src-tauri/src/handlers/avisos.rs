//! Canales `feat:avisos:*` en Rust, como src/main/features/avisos.ts: los avisos para la persona (un archivo dañado que se
//! apartó, uno en solo lectura, perfiles que no se pudieron preparar). Los junta `sloth_core::avisos::Avisos::global()`.
//! La UI los pide al montar y cada vez que llega `feat:avisos:nuevos`.
use super::a_json;
use crate::entorno::Entorno;
use crate::router::Router;
use sloth_core::avisos::Avisos;
use std::sync::Arc;

pub const NOMBRE: &str = "avisos";

pub fn registrar(router: &mut Router, entorno: Arc<Entorno>) {
    registrar_con(router, entorno, Avisos::global());
}

pub fn registrar_con(router: &mut Router, entorno: Arc<Entorno>, avisos: &'static Avisos) {
    router.registrar("feat:avisos:tomar", move |_| a_json(Ok(avisos.tomar())));
    avisos.al_avisar(move || entorno.emitir(NOMBRE, "nuevos", &[]));
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::router::Respuesta;
    use crate::tests_comunes::EntornoDePrueba;
    use serde_json::json;

    fn invocar(r: &Router, canal: &str) -> Respuesta {
        tauri::async_runtime::block_on(r.invocar(canal.into(), vec![]))
    }

    #[test]
    fn los_avisos_se_toman_una_vez_y_cada_uno_avisa_a_la_ui() {
        let t = EntornoDePrueba::nuevo("avisos");
        let avisos: &'static Avisos = Box::leak(Box::new(Avisos::nuevo()));
        avisos.avisar("antes de la ventana".into());
        let mut r = Router::nuevo();
        registrar_con(&mut r, t.entorno.clone(), avisos);

        avisos.avisar("después".into());
        avisos.avisar("después".into());
        avisos.version_futura(std::path::Path::new(r"C:\datos\features\templates.json"));

        let nuevos = t.eventos().iter().filter(|(c, a)| c == "feat:avisos:nuevos" && a.is_empty()).count();
        assert_eq!(nuevos, 2, "el repetido no vuelve a avisar");
        let tomados = invocar(&r, "feat:avisos:tomar").unwrap();
        assert_eq!(tomados[0], "antes de la ventana");
        assert_eq!(tomados[1], "después");
        assert!(tomados[2].as_str().unwrap().starts_with("templates.json lo guardó una versión más nueva de Sloth"));
        assert_eq!(tomados.as_array().unwrap().len(), 3);
        assert_eq!(invocar(&r, "feat:avisos:tomar").unwrap(), json!([]));
    }
}
