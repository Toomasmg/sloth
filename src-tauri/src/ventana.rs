//! La ventana principal como la dejaba el main de Electron: tamaño, posición y maximizado entre sesiones
//! (`window-state.json`, como src/main/window-state.ts) y los enlaces que la interfaz manda al navegador.
use crate::entorno::Entorno;
use crate::router::Router;
use serde_json::Value;
use sloth_core::app_state::Plataforma;
use sloth_core::window_state_core::Rect;
use sloth_core::window_state_fs::{cargar_estado, guardar_estado, ruta_estado, DEBOUNCE_MS};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Manager, Runtime, Window};

/// `window.open` y los enlaces con `target=_blank` de la interfaz (tauri-bridge.ts): WebView2 abriría una ventana propia.
pub const ABRIR_AFUERA: &str = "tauri:open-external";

pub fn registrar(router: &mut Router, entorno: Arc<Entorno>) {
    router.registrar_envio(ABRIR_AFUERA, move |a| {
        let Some(url) = a.first().and_then(Value::as_str) else { return };
        if let Err(e) = entorno.plataforma.abrir_enlace_externo(url) {
            sloth_core::logger_global::aviso("ventana", &format!("no se abrió un enlace: {e}"));
        }
    });
}

/// Lo último que se vio de la ventana. Se guarda el rectángulo normal (el de antes de maximizar), como
/// `getNormalBounds()` de Electron.
#[derive(Debug, Default, PartialEq)]
struct Visto {
    normal: Option<Rect>,
    maximizada: bool,
    minimizada: bool,
}

impl Visto {
    fn anotar(&mut self, bounds: Rect, maximizada: bool, minimizada: bool) {
        self.maximizada = maximizada;
        self.minimizada = minimizada;
        if !maximizada && !minimizada {
            self.normal = Some(bounds);
        }
    }

    /// Minimizada, los bounds no sirven: no se guarda.
    fn a_guardar(&self) -> Option<(Rect, bool)> {
        if self.minimizada {
            return None;
        }
        self.normal.map(|n| (n, self.maximizada))
    }
}

pub struct EstadoDeVentana {
    archivo: PathBuf,
    visto: Mutex<Visto>,
    /// Cada cambio pide guardar `DEBOUNCE_MS` después; solo guarda el último.
    turno: AtomicU64,
}

/// Rectángulo lógico (DIP) de la ventana, como `getBounds()` en Electron.
pub fn limites<R: Runtime>(v: &Window<R>) -> Option<Rect> {
    let f = v.scale_factor().ok()?;
    let p = v.outer_position().ok()?.to_logical::<f64>(f);
    let t = v.outer_size().ok()?.to_logical::<f64>(f);
    Some(Rect { x: p.x.round(), y: p.y.round(), width: t.width.round(), height: t.height.round() })
}

/// El área de trabajo de cada monitor en DIP, como `screen.getAllDisplays()[i].workArea`.
fn areas_de_trabajo<R: Runtime>(v: &Window<R>) -> Vec<Rect> {
    let monitores = v.available_monitors().unwrap_or_default();
    monitores
        .iter()
        .map(|m| {
            let (f, a) = (m.scale_factor(), m.work_area());
            Rect { x: a.position.x as f64 / f, y: a.position.y as f64 / f, width: a.size.width as f64 / f, height: a.size.height as f64 / f }
        })
        .collect()
}

impl EstadoDeVentana {
    pub fn nuevo(raiz_datos: &Path) -> Arc<EstadoDeVentana> {
        Arc::new(EstadoDeVentana { archivo: ruta_estado(raiz_datos), visto: Mutex::default(), turno: AtomicU64::new(0) })
    }

    /// Al arrancar: el tamaño y la posición de la última vez si todavía se ven en algún monitor, y maximizada si quedó así.
    pub fn restaurar(&self, app: &AppHandle, plataforma: &dyn Plataforma) {
        let Some(w) = app.get_webview_window("main").map(|w| w.as_ref().window()) else { return };
        match cargar_estado(&self.archivo, &areas_de_trabajo(&w)) {
            Ok(e) if e.bounds.is_some() => plataforma.mostrar_ventana(e.maximized, e.bounds.as_ref()),
            Ok(_) => {}
            Err(e) => sloth_core::logger_global::aviso("ventana", &e),
        }
    }

    /// La ventana se movió, cambió de tamaño, se maximizó o se minimizó: se guarda un rato después del último cambio.
    pub fn al_cambiar<R: Runtime>(self: &Arc<Self>, v: &Window<R>) {
        let Some(b) = limites(v) else { return };
        self.visto.lock().unwrap_or_else(|e| e.into_inner()).anotar(b, v.is_maximized().unwrap_or(false), v.is_minimized().unwrap_or(false));
        let turno = self.turno.fetch_add(1, Ordering::SeqCst) + 1;
        let yo = self.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(DEBOUNCE_MS));
            if yo.turno.load(Ordering::SeqCst) == turno {
                yo.guardar();
            }
        });
    }

    /// Al tocar la X o al salir se guarda ya lo que tiene la ventana, aunque no se haya movido (como el `close` de
    /// window-state.ts).
    pub fn guardar_ahora<R: Runtime>(&self, v: &Window<R>) {
        if let Some(b) = limites(v) {
            self.visto.lock().unwrap_or_else(|e| e.into_inner()).anotar(b, v.is_maximized().unwrap_or(false), v.is_minimized().unwrap_or(false));
        }
        self.guardar();
    }

    fn guardar(&self) {
        let Some((normal, maximizada)) = self.visto.lock().unwrap_or_else(|e| e.into_inner()).a_guardar() else { return };
        if let Err(e) = guardar_estado(&self.archivo, normal, maximizada) {
            sloth_core::logger_global::aviso("ventana", &format!("no se pudo guardar el estado: {e}"));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tests_comunes::{EntornoDePrueba, ReenvioNulo};
    use serde_json::json;

    const R: Rect = Rect { x: 10.0, y: 20.0, width: 1200.0, height: 800.0 };

    #[test]
    fn maximizada_guarda_el_rectangulo_de_antes_de_maximizar() {
        let mut v = Visto::default();
        assert_eq!(v.a_guardar(), None);
        v.anotar(R, false, false);
        v.anotar(Rect { x: 0.0, y: 0.0, width: 1920.0, height: 1040.0 }, true, false);
        assert_eq!(v.a_guardar(), Some((R, true)));
        v.anotar(Rect { x: -32000.0, y: -32000.0, width: 160.0, height: 28.0 }, false, true);
        assert_eq!(v.a_guardar(), None, "minimizada no se guarda");
        v.anotar(R, false, false);
        assert_eq!(v.a_guardar(), Some((R, false)));
    }

    #[test]
    fn guarda_en_window_state_json_de_la_carpeta_de_datos() {
        let t = EntornoDePrueba::nuevo("ventana-guardar");
        let e = EstadoDeVentana::nuevo(&t.carpeta);
        e.guardar();
        assert!(!t.carpeta.join("window-state.json").exists(), "sin nada visto no escribe");
        e.visto.lock().unwrap().anotar(R, false, false);
        e.visto.lock().unwrap().anotar(Rect { x: 0.0, y: 0.0, width: 1920.0, height: 1040.0 }, true, false);
        e.guardar();
        let v: Value = serde_json::from_str(&std::fs::read_to_string(t.carpeta.join("window-state.json")).unwrap()).unwrap();
        assert_eq!(v, json!({ "bounds": { "x": 10, "y": 20, "width": 1200, "height": 800 }, "maximized": true }));
    }

    #[test]
    fn los_enlaces_de_la_interfaz_se_abren_afuera_y_solo_si_son_web() {
        let t = EntornoDePrueba::nuevo("ventana-enlaces");
        let mut r = Router::nuevo(Arc::new(ReenvioNulo));
        registrar(&mut r, t.entorno.clone());
        r.enviar(ABRIR_AFUERA.into(), vec![json!("https://github.com/x")]);
        r.enviar(ABRIR_AFUERA.into(), vec![json!(42)]);
        r.enviar(ABRIR_AFUERA.into(), vec![]);
        assert_eq!(*t.plataforma.abiertos.lock().unwrap(), vec!["https://github.com/x".to_string()]);
    }
}
