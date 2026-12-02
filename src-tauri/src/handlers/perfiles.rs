//! Los canales de «perfiles» (`feat:perfiles:*`). Los atiende el núcleo (`nucleo/perfiles.rs`): usan sus
//! terminales y cambiar de perfil reinicia la app.
use super::arg;
use crate::nucleo::Nucleo;
use crate::router::Router;
use serde_json::Value;
use std::sync::Arc;

pub use crate::nucleo::perfiles::NOMBRE;

pub fn registrar(router: &mut Router, nucleo: &Arc<Nucleo>) {
    macro_rules! canal {
        ($op:literal, |$n:ident, $a:ident| $cuerpo:expr) => {{
            let $n = nucleo.clone();
            router.registrar(concat!("feat:perfiles:", $op), move |$a: Vec<Value>| {
                let $n: &Nucleo = &$n;
                $cuerpo
            });
        }};
    }
    canal!("estado", |n, _a| Ok(n.perfiles.estado(n)));
    canal!("crear", |n, a| n.perfiles.crear(n, arg(&a, 0)));
    canal!("renombrar", |n, a| n.perfiles.renombrar(n, arg(&a, 0), arg(&a, 1)));
    canal!("colorear", |n, a| n.perfiles.colorear(n, arg(&a, 0), arg(&a, 1)));
    canal!("cambiar", |n, a| n.perfiles.cambiar(n, arg(&a, 0), arg(&a, 1)));
    canal!("borrar", |n, a| n.perfiles.borrar(n, arg(&a, 0)));
    canal!("traerDeGithub", |n, a| n.perfiles.traer_de_github(n, arg(&a, 0), arg(&a, 1)));
    canal!("foto", |n, a| n.perfiles.foto(n, arg(&a, 0)));
    canal!("actividad", |n, a| n.perfiles.actividad(n, arg(&a, 0), arg(&a, 1)));
    canal!("cerrarAjenas", |n, _a| n.perfiles.cerrar_ajenas(n));
}
