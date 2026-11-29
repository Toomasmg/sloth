//! Todos los canales que atiende Rust se registran acá, en un solo lugar: lo usa `lib.rs` al arrancar y el test que revisa
//! que cada canal que usa la interfaz tenga su handler.
use crate::entorno::Entorno;
use crate::handlers::{self, Registradas};
use crate::handlers_estado::{self, LeerImagen};
use crate::nucleo::Nucleo;
use crate::router::Router;
use std::sync::Arc;

/// Lo que se arma con la app de Tauri antes de registrar los canales.
pub struct Piezas {
    pub bandeja: Arc<handlers::tray::Bandeja>,
    pub actualizador: Arc<handlers::updater::Actualizador>,
    /// Versión de WebView2, para el diagnóstico.
    pub webview: String,
    pub imagen: LeerImagen,
}

pub fn registrar(router: &mut Router, entorno: &Arc<Entorno>, nucleo: &Arc<Nucleo>, p: Piezas) -> Registradas {
    let mut r = handlers::registrar_todo(router, entorno);
    handlers::tray::registrar(router, &p.bandeja);
    handlers::updater::registrar(router, &p.actualizador);
    r.hooks.push(p.bandeja);
    r.hooks.push(p.actualizador);
    handlers_estado::registrar(router, nucleo, p.imagen);
    handlers::diagnostico::registrar(router, nucleo, p.webview);
    handlers::sleep::registrar(router, nucleo);
    handlers::permissions::registrar(router, nucleo);
    handlers::move_account::registrar(router, nucleo);
    handlers::rendimiento::registrar(router, nucleo);
    handlers::perfiles::registrar(router, nucleo);
    handlers::celular::registrar(router, nucleo);
    crate::ventana::registrar(router, entorno.clone());
    r
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::handlers::tray::{Bandeja, Escritorio};
    use crate::handlers::updater::{Actualizador, Fuente};
    use crate::nucleo::arranque::arrancar;
    use crate::nucleo::terminales::ConfDaemon;
    use crate::tests_comunes::{ApoyoNulo, EntornoDePrueba, ReenvioNulo};
    use std::collections::BTreeSet;
    use std::fs;
    use sloth_core::features::tray::{Dialogo, ItemMenu, RespuestaDialogo};
    use sloth_core::features::updater::{Canal, Encontrada};
    use std::path::{Path, PathBuf};

    struct SinEscritorio;

    impl Escritorio for SinEscritorio {
        fn hay_bandeja(&self) -> bool {
            false
        }
        fn pintar_bandeja(&self, _: &str, _: &[ItemMenu]) {}
        fn punto(&self, _: Option<&str>) {}
        fn mostrar(&self) {}
        fn ocultar(&self) {}
        fn titilar(&self, _: bool) {}
        fn preguntar(&self, d: &Dialogo) -> RespuestaDialogo {
            RespuestaDialogo { boton: d.cancelar, casilla: false }
        }
        fn salir(&self) {}
    }

    struct SinUpdates;

    impl Fuente for SinUpdates {
        fn buscar(&self, _: Canal) -> Result<Option<Encontrada>, String> {
            Ok(None)
        }
        fn bajar(&self, _: &mut dyn FnMut(u64, Option<u64>)) -> Result<(), String> {
            Ok(())
        }
        fn instalar(&self) -> Result<(), String> {
            Ok(())
        }
        fn release_en_github(&self, _: &str) -> (Option<String>, Option<String>) {
            (None, None)
        }
    }

    fn raiz_del_repo() -> PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR")).join("..")
    }

    /// Cada texto entre comillas simples que sigue a `antes` (`t.invoke('state:get'` → `state:get`).
    fn citados<'a>(texto: &'a str, antes: &str) -> Vec<&'a str> {
        texto.match_indices(antes).filter_map(|(i, _)| texto[i + antes.len()..].trim_start().strip_prefix('\'')?.split('\'').next()).collect()
    }

    fn archivos_ts(dir: &Path) -> Vec<PathBuf> {
        let mut v = vec![];
        for e in fs::read_dir(dir).unwrap().flatten() {
            let p = e.path();
            if p.is_dir() {
                v.extend(archivos_ts(&p));
            } else if p.to_string_lossy().ends_with(".ts") && !p.to_string_lossy().ends_with(".test.ts") {
                v.push(p);
            }
        }
        v
    }

    /// El nombre de la función de un archivo de src/main/features: el `name` de su `Feature`; si no lo tiene es una parte
    /// de otra (`chat-data.ts` es de `chat`; `tickets/conector.ts`, de `tickets`).
    fn funcion_del_archivo(features: &Path, archivo: &Path, texto: &str) -> String {
        let propio = texto.match_indices("name: '").find_map(|(i, _)| {
            let resto = &texto[i + 7..];
            let (nombre, despues) = resto.split_once('\'')?;
            let despues = despues.strip_prefix(',')?.trim_start();
            (despues.starts_with("register") || despues.starts_with("async register")).then(|| nombre.to_string())
        });
        propio.unwrap_or_else(|| match archivo.parent().filter(|d| *d != features) {
            Some(sub) => sub.file_name().unwrap().to_string_lossy().into_owned(),
            None => archivo.file_stem().unwrap().to_string_lossy().split('-').next().unwrap().to_string(),
        })
    }

    /// Lo que la interfaz puede pedirle al main, sacado del código: los canales del núcleo (`src/shared/api-bridge.ts`),
    /// los `feat:<función>:<op>` que registra el main de Electron (la interfaz solo habla con esos) y los propios de la
    /// ventana de Tauri (`tauri-bridge.ts`). Devuelve (pedidos con respuesta, envíos).
    fn canales_de_la_ui() -> (BTreeSet<String>, BTreeSet<String>) {
        let raiz = raiz_del_repo();
        let leer = |r: &str| fs::read_to_string(raiz.join(r)).unwrap();
        let puente = leer("src/shared/api-bridge.ts");
        let mut invoca: BTreeSet<String> = citados(&puente, "t.invoke(").into_iter().map(String::from).collect();
        let mut envia: BTreeSet<String> = citados(&puente, "t.send(").into_iter().map(String::from).collect();
        let tauri = leer("src/renderer/src/tauri-bridge.ts");
        envia.extend(citados(&tauri, "enviar(").into_iter().map(String::from));
        let features = raiz.join("src").join("main").join("features");
        for archivo in archivos_ts(&features) {
            let texto = fs::read_to_string(&archivo).unwrap();
            let ops = citados(&texto, ".handle(");
            if ops.is_empty() {
                continue;
            }
            let nombre = funcion_del_archivo(&features, &archivo, &texto);
            assert!(handlers::nombres_en_rust().any(|n| n == nombre), "{} registra canales de «{nombre}», que no es una función de Rust", archivo.display());
            invoca.extend(ops.into_iter().map(|op| format!("feat:{nombre}:{op}")));
        }
        (invoca, envia)
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn cada_canal_que_usa_la_interfaz_tiene_handler_en_rust() {
        let t = EntornoDePrueba::nuevo("canales-ui");
        let raiz = t.carpeta.join("datos");
        let arranque = arrancar(&raiz, None, sloth_core::avisos::Avisos::global());
        let nucleo = Nucleo::nuevo(t.plataforma.clone(), arranque, Arc::new(ApoyoNulo), ConfDaemon { raiz: raiz.clone(), version: "0.0.0-prueba".into(), exe: None });
        let mut router = Router::nuevo(Arc::new(ReenvioNulo));
        let piezas = Piezas {
            bandeja: Bandeja::nueva(t.entorno.clone(), Arc::new(SinEscritorio)),
            actualizador: Actualizador::nuevo(t.entorno.clone(), Arc::new(SinUpdates), false, Arc::new(|| {})),
            webview: String::new(),
            imagen: Arc::new(|| None),
        };
        registrar(&mut router, &t.entorno, &nucleo, piezas);

        let (invoca, envia) = canales_de_la_ui();
        assert!(invoca.len() > 200 && invoca.contains("state:get") && invoca.contains("feat:tickets:state"), "no se leyeron los canales: {invoca:?}");
        assert!(envia.contains("pty:write") && envia.contains(crate::ventana::ABRIR_AFUERA), "{envia:?}");
        let sin_handler: Vec<&String> = invoca.iter().filter(|c| !router.atiende(c)).chain(envia.iter().filter(|c| !router.escucha(c))).collect();
        assert!(sin_handler.is_empty(), "la interfaz usa canales que Rust no atiende: {sin_handler:?}");
        nucleo.al_salir();
    }
}
