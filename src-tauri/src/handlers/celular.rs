//! Los canales de «celular» (`feat:celular:*`), como src/main/features/celular.ts. La función la lleva el núcleo
//! (`nucleo/celular.rs`), que es el dueño de las terminales, los agentes y los permisos que muestra el celu.
use super::{a_json, arg};
use crate::nucleo::Nucleo;
use crate::router::Router;
use serde_json::Value;
use std::sync::Arc;

pub use crate::nucleo::celular::NOMBRE;

pub fn registrar(router: &mut Router, nucleo: &Arc<Nucleo>) {
    macro_rules! canal {
        ($op:literal, |$c:ident, $a:ident| $cuerpo:expr) => {{
            let n = nucleo.clone();
            router.registrar(concat!("feat:celular:", $op), move |$a: Vec<Value>| {
                let $c = n.celular()?;
                let _ = &$a;
                $cuerpo
            });
        }};
    }
    canal!("vista", |c, a| a_json(Ok(c.vista())));
    canal!("encender", |c, a| a_json(c.encender(arg(&a, 0))));
    canal!("puerto", |c, a| a_json(c.puerto(arg(&a, 0))));
    canal!("tailscale", |c, a| a_json(c.tailscale(arg(&a, 0))));
    canal!("tailscale-https", |c, a| a_json(c.tailscale_https(arg(&a, 0))));
    canal!("regenerar", |c, a| a_json(Ok(c.regenerar())));
    canal!("entrar", |c, a| a_json(c.entrar(arg(&a, 0))));
    canal!("nivel", |c, a| a_json(c.nivel(arg(&a, 0))));
    canal!("sacar", |c, a| a_json(c.sacar(arg(&a, 0))));
    canal!("terminal", |c, a| a_json(c.terminal(arg(&a, 0))));
    canal!("aprobar", |c, a| a_json(c.aprobar(arg(&a, 0))));
    canal!("ntfy", |c, a| a_json(c.ntfy(arg(&a, 0))));
    canal!("remoto", |c, a| a_json(c.remoto(arg(&a, 0))));
    canal!("remoto-regenerar", |c, a| a_json(c.remoto_regenerar(arg(&a, 0))));
    canal!("probar-ntfy", |c, a| c.probar_ntfy().map(|_| Value::Null));
    canal!("visto-ip", |c, a| {
        c.visto_ip();
        Ok(Value::Null)
    });
}
