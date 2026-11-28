//! Los canales de «rendimiento» (`feat:rendimiento:*`), como src/main/features/rendimiento.ts. El Job lo arma el núcleo
//! (`nucleo/rendimiento.rs`), que tiene los ajustes, el daemon y la energía.
use super::a_json;
use crate::nucleo::Nucleo;
use crate::router::Router;
use std::sync::Arc;

pub use crate::nucleo::rendimiento::NOMBRE;

pub fn registrar(router: &mut Router, nucleo: &Arc<Nucleo>) {
    let n = nucleo.clone();
    router.registrar("feat:rendimiento:estado", move |_| a_json(Ok(n.rendimiento.estado())));
    // Sin Job Objects (fuera de Windows) solo está el estado, como en Electron.
    if !nucleo.rendimiento.estado().soportado {
        return;
    }
    let n = nucleo.clone();
    router.registrar("feat:rendimiento:reaplicar", move |_| a_json(Ok(n.rendimiento.aplicar_y_esperar(true))));
}
