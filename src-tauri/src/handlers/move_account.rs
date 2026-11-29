//! Los canales de «move-account» (`feat:move-account:*`), como src/main/features/move-account.ts. Mover cambia la
//! cuenta del espacio y reinicia su terminal: lo hace el núcleo (`nucleo/mover_cuenta.rs`), dueño de las dos cosas.
use super::arg;
use crate::nucleo::Nucleo;
use crate::router::Router;
use serde_json::Value;
use std::sync::Arc;

pub use crate::nucleo::mover_cuenta::NOMBRE;

pub fn registrar(router: &mut Router, nucleo: &Arc<Nucleo>) {
    macro_rules! canal {
        ($op:literal, |$n:ident, $a:ident| $cuerpo:expr) => {{
            let $n = nucleo.clone();
            router.registrar(concat!("feat:move-account:", $op), move |$a: Vec<Value>| {
                let $n: &Nucleo = &$n;
                $cuerpo
            });
        }};
    }
    canal!("summary", |n, a| n.mover_cuenta.resumen(n, arg(&a, 0)));
    canal!("peek", |n, a| n.mover_cuenta.mirar(n, arg(&a, 0)));
    canal!("relevo", |n, a| n.mover_cuenta.relevo(n, arg(&a, 0)));
    canal!("move", |n, a| n.mover_cuenta.mover(n, arg(&a, 0), arg(&a, 1), arg(&a, 2), arg(&a, 3)));
}
