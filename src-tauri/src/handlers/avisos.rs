//! Canales `feat:avisos:*` en Rust, como src/main/features/avisos.ts: los avisos para la persona (un archivo dañado que se
//! apartó, uno en solo lectura, perfiles que no se pudieron preparar). Los junta `sloth_core::avisos::Avisos::global()`,
//! venga el aviso de Rust o del proceso de apoyo (`rust.avisos`). La UI los pide al montar y cada vez que llega
//! `feat:avisos:nuevos`.
use super::{a_json, arg, AlHook};
use crate::entorno::Entorno;
use crate::router::{Respuesta, Router};
use serde_json::Value;
use sloth_core::avisos::Avisos;
use std::sync::Arc;

pub const NOMBRE: &str = "avisos";
const MAX_AVISO: usize = 2000;

pub fn registrar(router: &mut Router, entorno: Arc<Entorno>) -> Arc<dyn AlHook> {
    registrar_con(router, entorno, Avisos::global())
}

pub fn registrar_con(router: &mut Router, entorno: Arc<Entorno>, avisos: &'static Avisos) -> Arc<dyn AlHook> {
    router.registrar("feat:avisos:tomar", move |_| a_json(Ok(avisos.tomar())));
    avisos.al_avisar(move || entorno.emitir(NOMBRE, "nuevos", &[]));
    Arc::new(DelApoyo(avisos))
}

/// Las funciones que siguen en el proceso de apoyo (y sus archivos) también avisan: mandan cada texto con `rust.avisos`.
struct DelApoyo(&'static Avisos);

impl AlHook for DelApoyo {
    fn al_hook(&self, _: &str, _: Option<&str>) {}

    fn nativo(&self, op: &str, args: &[Value]) -> Option<Respuesta> {
        if op != "rust.avisos" {
            return None;
        }
        Some(match arg(args, 0).as_str() {
            Some(t) if !t.trim().is_empty() && t.chars().count() <= MAX_AVISO => {
                self.0.avisar(t.to_string());
                Ok(Value::Null)
            }
            _ => Err("Aviso inválido.".into()),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tests_comunes::{EntornoDePrueba, ReenvioNulo};
    use serde_json::json;

    fn invocar(r: &Router, canal: &str) -> Respuesta {
        tauri::async_runtime::block_on(r.invocar(canal.into(), vec![]))
    }

    #[test]
    fn los_avisos_se_toman_una_vez_y_cada_uno_avisa_a_la_ui() {
        let t = EntornoDePrueba::nuevo("avisos");
        let avisos: &'static Avisos = Box::leak(Box::new(Avisos::nuevo()));
        avisos.avisar("antes de la ventana".into());
        let mut r = Router::nuevo(Arc::new(ReenvioNulo));
        let apoyo = registrar_con(&mut r, t.entorno.clone(), avisos);

        assert!(apoyo.nativo("rust.otro", &[]).is_none());
        assert_eq!(apoyo.nativo("rust.avisos", &[json!("desde el apoyo")]).unwrap().unwrap(), Value::Null);
        assert_eq!(apoyo.nativo("rust.avisos", &[json!("desde el apoyo")]).unwrap().unwrap(), Value::Null);
        avisos.version_futura(std::path::Path::new("C:\\datos\\features\\templates.json"));
        for malo in [json!(null), json!(3), json!("  "), json!("x".repeat(MAX_AVISO + 1))] {
            assert_eq!(apoyo.nativo("rust.avisos", &[malo]).unwrap().unwrap_err(), "Aviso inválido.");
        }

        let nuevos = t.eventos().iter().filter(|(c, a)| c == "feat:avisos:nuevos" && a.is_empty()).count();
        assert_eq!(nuevos, 2, "el repetido no vuelve a avisar");
        let tomados = invocar(&r, "feat:avisos:tomar").unwrap();
        assert_eq!(tomados[0], "antes de la ventana");
        assert_eq!(tomados[1], "desde el apoyo");
        assert!(tomados[2].as_str().unwrap().starts_with("templates.json lo guardó una versión más nueva de Sloth"));
        assert_eq!(tomados.as_array().unwrap().len(), 3);
        assert_eq!(invocar(&r, "feat:avisos:tomar").unwrap(), json!([]));
    }
}
