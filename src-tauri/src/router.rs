//! Router de `ipc_invoke` e `ipc_send`: cada canal de la interfaz tiene su handler en Rust (los registra `canales.rs`).
use serde_json::Value;
use std::collections::HashMap;
use std::future::Future;
use std::pin::Pin;
use std::sync::Arc;

pub type Futuro<T> = Pin<Box<dyn Future<Output = T> + Send>>;
pub type Respuesta = Result<Value, String>;

type Handler = Arc<dyn Fn(Vec<Value>) -> Respuesta + Send + Sync>;
type Oyente = Arc<dyn Fn(Vec<Value>) + Send + Sync>;

#[derive(Default)]
pub struct Router {
    handlers: HashMap<String, Handler>,
    oyentes: HashMap<String, Oyente>,
}

impl Router {
    pub fn nuevo() -> Router {
        Router::default()
    }

    /// Un canal tiene un solo dueño: registrarlo dos veces es un error de armado, no algo que se resuelva en silencio.
    pub fn registrar(&mut self, canal: &str, f: impl Fn(Vec<Value>) -> Respuesta + Send + Sync + 'static) {
        let anterior = self.handlers.insert(canal.to_string(), Arc::new(f));
        assert!(anterior.is_none(), "el canal {canal} ya tiene handler en Rust");
    }

    /// Un canal de `ipc_send` (sin respuesta) que atiende Rust, como `pty:write`.
    pub fn registrar_envio(&mut self, canal: &str, f: impl Fn(Vec<Value>) + Send + Sync + 'static) {
        let anterior = self.oyentes.insert(canal.to_string(), Arc::new(f));
        assert!(anterior.is_none(), "el envío {canal} ya tiene oyente en Rust");
    }

    pub fn atiende(&self, canal: &str) -> bool {
        self.handlers.contains_key(canal)
    }

    /// Si un envío (`ipc_send`) tiene oyente en Rust.
    pub fn escucha(&self, canal: &str) -> bool {
        self.oyentes.contains_key(canal)
    }

    pub fn canales(&self) -> Vec<String> {
        let mut c: Vec<String> = self.handlers.keys().cloned().collect();
        c.sort();
        c
    }

    pub fn invocar(&self, canal: String, args: Vec<Value>) -> Futuro<Respuesta> {
        let Some(h) = self.handlers.get(&canal).cloned() else { return Box::pin(async move { Err(sin_handler(&canal)) }) };
        // Los handlers hacen E/S (git, archivos): van fuera del hilo que atiende los comandos de la ventana.
        Box::pin(async move {
            tokio::task::spawn_blocking(move || h(args))
                .await
                .unwrap_or_else(|_| Err(format!("Falló un proceso interno al atender {canal}.")))
        })
    }

    pub fn enviar(&self, canal: String, args: Vec<Value>) {
        match self.oyentes.get(&canal).cloned() {
            // En orden y sin esperar: lo que se escribe en una terminal no puede llegar desordenado.
            Some(f) => f(args),
            None => sloth_core::logger_global::aviso("router", &sin_handler(&canal)),
        }
    }
}

/// Un canal que nadie atiende es un error de armado (la interfaz y Rust no se pusieron de acuerdo): se dice cuál.
fn sin_handler(canal: &str) -> String {
    format!("Sloth no atiende el canal {canal}.")
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::sync::Mutex;

    #[tokio::test]
    async fn un_canal_con_handler_responde_lo_que_devuelve() {
        let mut r = Router::nuevo();
        r.registrar("feat:x:suma", |a| Ok(json!(a[0].as_i64().unwrap() + a[1].as_i64().unwrap())));
        assert_eq!(r.invocar("feat:x:suma".into(), vec![json!(2), json!(3)]).await, Ok(json!(5)));
    }

    #[tokio::test]
    async fn un_canal_sin_handler_responde_un_error_que_lo_nombra() {
        let mut r = Router::nuevo();
        r.registrar("feat:x:suma", |_| Ok(Value::Null));
        assert_eq!(r.invocar("feat:x:resta".into(), vec![]).await, Err("Sloth no atiende el canal feat:x:resta.".to_string()));
        assert_eq!(r.invocar("nucleo:comando".into(), vec![]).await, Err("Sloth no atiende el canal nucleo:comando.".to_string()));
    }

    #[tokio::test]
    async fn el_error_de_un_handler_vuelve_con_su_mensaje() {
        let mut r = Router::nuevo();
        r.registrar("feat:x:mal", |_| Err("Espacio inválido.".into()));
        assert_eq!(r.invocar("feat:x:mal".into(), vec![]).await, Err("Espacio inválido.".to_string()));
    }

    #[tokio::test]
    async fn un_handler_que_entra_en_panico_devuelve_error_y_el_router_sigue_andando() {
        let mut r = Router::nuevo();
        r.registrar("feat:x:panico", |_| panic!("boom"));
        r.registrar("feat:x:ok", |_| Ok(json!(1)));
        let e = r.invocar("feat:x:panico".into(), vec![]).await.unwrap_err();
        assert!(e.contains("feat:x:panico"), "{e}");
        assert_eq!(r.invocar("feat:x:ok".into(), vec![]).await, Ok(json!(1)));
    }

    #[test]
    fn un_envio_sin_oyente_no_hace_nada() {
        let mut r = Router::nuevo();
        r.registrar("pty:write", |_| Ok(Value::Null));
        r.enviar("pty:write".into(), vec![json!("id"), json!("ls")]);
        assert!(!r.escucha("pty:write"));
    }

    #[test]
    fn el_envio_con_oyente_respeta_el_orden() {
        let mut r = Router::nuevo();
        let vistos = Arc::new(Mutex::new(Vec::new()));
        let v = vistos.clone();
        r.registrar_envio("pty:write", move |a| v.lock().unwrap().push(a[1].clone()));
        for t in ["a", "b", "c"] {
            r.enviar("pty:write".into(), vec![json!("id"), json!(t)]);
        }
        assert_eq!(*vistos.lock().unwrap(), vec![json!("a"), json!("b"), json!("c")]);
        assert!(r.escucha("pty:write"));
    }

    #[test]
    #[should_panic(expected = "ya tiene handler")]
    fn registrar_dos_veces_el_mismo_canal_es_un_error_de_armado() {
        let mut r = Router::nuevo();
        r.registrar("feat:x:a", |_| Ok(Value::Null));
        r.registrar("feat:x:a", |_| Ok(Value::Null));
    }

    #[test]
    fn los_canales_salen_ordenados() {
        let mut r = Router::nuevo();
        r.registrar("feat:b:z", |_| Ok(Value::Null));
        r.registrar("feat:a:y", |_| Ok(Value::Null));
        assert_eq!(r.canales(), ["feat:a:y", "feat:b:z"]);
        assert!(r.atiende("feat:a:y") && !r.atiende("feat:a:otro"));
    }
}
