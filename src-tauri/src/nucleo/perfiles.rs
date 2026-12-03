//! «perfiles» en Rust: crear, renombrar, borrar y cambiar de perfil, traer usuario y foto de GitHub y la actividad. Es
//! del núcleo porque vive de sus terminales (las vivas, las de otros perfiles) y de su cierre: cambiar de perfil
//! reinicia la app conservando las terminales. `perfiles.json` lo escribe solo Rust (`sloth_core::perfiles_fs`, tmp +
//! rename); el arranque lo migra (`arranque.rs`).
use super::Nucleo;
use serde_json::{json, Value};
use sloth_core::git_run::{Ejecutor, OpcionesRun, ProcesoEjecutor, Programa};
use sloth_core::perfiles_actividad::leer_actividad;
use sloth_core::perfiles_core::{id_perfil_valido, nombre_libre, IndicePerfiles, NOMBRE_INICIAL};
use sloth_core::perfiles_fs::{borrar_perfil_fs, crear_perfil_fs, guardar_color, guardar_foto, guardar_gh_login, leer_foto_data_url, leer_indice_vigente, preparar_cambio_fs, renombrar_perfil_fs, rutas_perfiles, tiene_foto};
use sloth_core::perfiles_github::{leer_foto_con_tope, parsear_usuario_gh, url_avatar_con_tamano};
use std::collections::HashSet;
use std::path::Path;
use std::sync::atomic::Ordering;
use std::sync::{Arc, RwLock};
use std::time::Duration;

pub const NOMBRE: &str = "perfiles";
const SIN_GH: &str = "No encontré un GitHub conectado en esta PC. Iniciá sesión con `gh auth login`.";
const SIN_PERFILES: &str = "Los perfiles no están disponibles: Sloth está usando tus datos de siempre. Reiniciá para reintentar.";
const NO_EXISTE: &str = "Ese perfil no existe.";
const OPCIONES_INVALIDAS: &str = "Opciones inválidas.";
const TAMANO_AVATAR: u32 = 128;
const ESPERA_GH_MS: u64 = 15_000;
/// La respuesta tiene que llegar a la UI antes de que se cierre la app.
const ESPERA_RESPUESTA_MS: u64 = 150;

/// `gh` y la bajada de la foto: en los tests, simulados.
pub trait Github: Send + Sync {
    /// Código de salida y stdout de `gh api user`, o el error si gh no se pudo correr.
    fn usuario(&self) -> Result<(i32, String), String>;
    fn foto(&self, url: &str) -> Result<Vec<u8>, String>;
}

pub struct GithubReal;

impl Github for GithubReal {
    fn usuario(&self) -> Result<(i32, String), String> {
        let args: Vec<String> = ["api", "user", "--jq", "{login: .login, name: .name, avatar_url: .avatar_url}"].map(String::from).to_vec();
        let opts = OpcionesRun { max_bytes: Some(16 * 1024), ..OpcionesRun::timeout(ESPERA_GH_MS) };
        ProcesoEjecutor.ejecutar(Programa::Gh, &args, &opts).map(|r| (r.code, r.stdout)).map_err(|e| e.to_string())
    }

    /// La URL ya pasó por `parsear_usuario_gh` (https y host exacto); no se siguen redirecciones.
    fn foto(&self, url: &str) -> Result<Vec<u8>, String> {
        let agente = ureq::AgentBuilder::new().redirects(0).timeout(Duration::from_millis(ESPERA_GH_MS)).build();
        let r = match agente.get(url).call() {
            Ok(r) => r,
            Err(ureq::Error::Status(codigo, _)) => return Err(format!("GitHub respondió {codigo} al pedir la foto.")),
            Err(e) => return Err(e.to_string()),
        };
        if !(200..300).contains(&r.status()) {
            return Err(format!("GitHub respondió {} al pedir la foto.", r.status()));
        }
        let declarado = r.header("content-length").and_then(|n| n.trim().parse().ok());
        leer_foto_con_tope(declarado, r.into_reader())
    }
}

pub struct Perfiles {
    /// El índice que se ve: si releerlo falla se conserva el anterior (perder de vista los perfiles es peor que uno viejo).
    indice: RwLock<IndicePerfiles>,
    github: RwLock<Arc<dyn Github>>,
}

fn opcion(raw: &Value, clave: &str) -> Result<bool, String> {
    match raw {
        Value::Null => Ok(false),
        Value::Object(o) => match o.get(clave) {
            None => Ok(false),
            Some(Value::Bool(b)) => Ok(*b),
            Some(_) => Err(OPCIONES_INVALIDAS.into()),
        },
        _ => Err(OPCIONES_INVALIDAS.into()),
    }
}

/// Ids de espacio de otro perfil, solo lectura: sirve para saber si tiene terminales vivas en el daemon.
fn espacios_de(raiz: &Path, id: &str) -> Vec<String> {
    let Ok(texto) = std::fs::read_to_string(rutas_perfiles(raiz).carpeta.join(id).join("sloth-state.json")) else { return Vec::new() };
    let Ok(v) = serde_json::from_str::<Value>(texto.strip_prefix('\u{feff}').unwrap_or(&texto)) else { return Vec::new() };
    v["workspaces"].as_array().map(|ws| ws.iter().filter_map(|w| w["id"].as_str().map(str::to_owned)).collect()).unwrap_or_default()
}

impl Perfiles {
    pub fn nuevos(indice: IndicePerfiles) -> Perfiles {
        Perfiles { indice: RwLock::new(indice), github: RwLock::new(Arc::new(GithubReal)) }
    }

    #[cfg(test)]
    pub fn fijar_github(&self, g: Arc<dyn Github>) {
        *self.github.write().unwrap() = g;
    }

    fn indice(&self) -> IndicePerfiles {
        self.indice.read().unwrap_or_else(|e| e.into_inner()).clone()
    }

    fn recargar(&self, n: &Nucleo) {
        match leer_indice_vigente(&n.arranque.raiz) {
            Some(i) => *self.indice.write().unwrap_or_else(|e| e.into_inner()) = i,
            None => sloth_core::logger_global::aviso(NOMBRE, "no pude releer perfiles.json; sigo con el índice de antes"),
        }
    }

    fn cambio(&self, n: &Nucleo) {
        self.recargar(n);
        n.ui(&format!("feat:{NOMBRE}:cambio"), &[]);
    }

    fn exigir(n: &Nucleo) -> Result<(), String> {
        if n.arranque.modo_raiz {
            return Err(SIN_PERFILES.into());
        }
        Ok(())
    }

    fn existente(&self, n: &Nucleo, id: &Value) -> Result<String, String> {
        Self::exigir(n)?;
        match id.as_str() {
            Some(id) if id_perfil_valido(id) && self.indice().perfiles.iter().any(|p| p.id == id) => Ok(id.to_string()),
            _ => Err(NO_EXISTE.into()),
        }
    }

    pub fn estado(&self, n: &Nucleo) -> Value {
        let indice = self.indice();
        let activo = &n.arranque.id_perfil;
        let terminales = n.terminales_si_hay();
        let vivas = terminales.as_ref().and_then(|t| t.list().ok()).unwrap_or_default();
        let perfiles: Vec<Value> = indice
            .perfiles
            .iter()
            .map(|p| {
                let mut v = p.a_json();
                v["tieneFoto"] = json!(tiene_foto(&n.arranque.raiz, &p.id));
                v["activo"] = json!(&p.id == activo);
                v
            })
            .collect();
        json!({
            "perfiles": perfiles,
            "activo": activo,
            "ajenas": { "cantidad": n.ajenas().len() },
            "modoRaiz": n.arranque.modo_raiz,
            "terminalesVivas": vivas.iter().filter(|s| s.running && n.espacio(&s.id).is_some()).count(),
            "puedeConservarTerminales": terminales.is_some(),
        })
    }

    pub fn crear(&self, n: &Nucleo, nombre: &Value) -> Result<Value, String> {
        Self::exigir(n)?;
        let azar = || sloth_core::daemon_protocolo::nuevo_nonce()[..8].to_string();
        let p = crear_perfil_fs(&n.arranque.raiz, nombre.as_str().unwrap_or_default(), super::arranque::ahora_ms(), azar)?;
        self.cambio(n);
        Ok(p.a_json())
    }

    pub fn renombrar(&self, n: &Nucleo, id: &Value, nombre: &Value) -> Result<Value, String> {
        let id = self.existente(n, id)?;
        let p = renombrar_perfil_fs(&n.arranque.raiz, &id, nombre.as_str().unwrap_or_default())?;
        self.cambio(n);
        Ok(p.a_json())
    }

    /// `color` es un hex de la paleta o `null` para volver al automático.
    pub fn colorear(&self, n: &Nucleo, id: &Value, color: &Value) -> Result<Value, String> {
        let id = self.existente(n, id)?;
        let color = match color {
            Value::Null => None,
            Value::String(c) => Some(c.as_str()),
            _ => return Err("Ese color no está en la lista.".into()),
        };
        let p = guardar_color(&n.arranque.raiz, &id, color)?;
        self.cambio(n);
        Ok(p.a_json())
    }

    /// Cambia el perfil activo y reinicia la app; las terminales quedan vivas en el daemon salvo que se pida cerrarlas.
    pub fn cambiar(&self, n: &Nucleo, id: &Value, opts: &Value) -> Result<Value, String> {
        let destino = self.existente(n, id)?;
        let cerrar = opcion(opts, "cerrarTerminales")?;
        if destino == n.arranque.id_perfil {
            return Err("Ya estás en ese perfil.".into());
        }
        // Se valida el destino antes de cerrar nada: si no se puede cambiar, las terminales siguen donde estaban.
        let aplicar = preparar_cambio_fs(&n.arranque.raiz, &destino)?;
        if cerrar {
            n.cerrar_terminales_propias(&n.backend()?);
        }
        aplicar()?;
        n.cambiando_perfil.store(true, Ordering::SeqCst);
        let plataforma = n.plataforma.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(ESPERA_RESPUESTA_MS));
            // Desde otro hilo pasa por `RunEvent::Exit`: el núcleo suelta las terminales (`al_salir`).
            plataforma.reiniciar();
        });
        Ok(json!({ "reiniciando": true }))
    }

    pub fn borrar(&self, n: &Nucleo, id: &Value) -> Result<Value, String> {
        let objetivo = self.existente(n, id)?;
        if objetivo == n.arranque.id_perfil {
            return Err("No se puede borrar el perfil activo. Cambiá a otro primero.".into());
        }
        let ajenas: HashSet<String> = n.ajenas().into_iter().collect();
        if espacios_de(&n.arranque.raiz, &objetivo).iter().any(|w| ajenas.contains(w)) {
            return Err("Cerrá sus terminales antes de borrarlo.".into());
        }
        let respaldo = borrar_perfil_fs(&n.arranque.raiz, &objetivo, super::arranque::ahora_ms())?;
        self.cambio(n);
        Ok(json!({ "respaldo": respaldo.to_string_lossy() }))
    }

    pub fn traer_de_github(&self, n: &Nucleo, id: &Value, opts: &Value) -> Result<Value, String> {
        let objetivo = self.existente(n, id)?;
        let usar_nombre = opcion(opts, "usarNombre")?;
        let github = self.github.read().unwrap_or_else(|e| e.into_inner()).clone();
        let (codigo, stdout) = github.usuario().map_err(|e| {
            sloth_core::logger_global::aviso(NOMBRE, &format!("gh no respondió: {e}"));
            SIN_GH.to_string()
        })?;
        if codigo != 0 {
            return Err(SIN_GH.into());
        }
        let identidad = parsear_usuario_gh(&stdout).ok_or("GitHub devolvió una respuesta que Sloth no pudo usar.")?;
        let raiz = &n.arranque.raiz;
        guardar_gh_login(raiz, &objetivo, &identidad.login)?;
        let indice = self.indice();
        let actual = indice.perfiles.iter().find(|p| p.id == objetivo);
        let mut nombre_aplicado = false;
        if let (Some(nombre), Some(actual)) = (&identidad.nombre, actual) {
            if (usar_nombre || actual.nombre == NOMBRE_INICIAL) && nombre_libre(nombre, &indice.perfiles, Some(&objetivo)) {
                renombrar_perfil_fs(raiz, &objetivo, nombre)?;
                nombre_aplicado = true;
            }
        }
        let foto = github.foto(&url_avatar_con_tamano(&identidad.avatar_url, TAMANO_AVATAR)).and_then(|b| guardar_foto(raiz, &objetivo, &b));
        self.cambio(n);
        let mut r = json!({ "login": identidad.login, "nombreAplicado": nombre_aplicado, "foto": foto.is_ok() });
        if let Err(e) = foto {
            sloth_core::logger_global::aviso(NOMBRE, &format!("no se pudo traer la foto: {e}"));
            r["aviso"] = json!("Traje tu usuario, pero no pude bajar la foto.");
        }
        Ok(r)
    }

    pub fn foto(&self, n: &Nucleo, id: &Value) -> Result<Value, String> {
        let id = self.existente(n, id)?;
        Ok(leer_foto_data_url(&n.arranque.raiz, &id)?.map_or(Value::Null, Value::String))
    }

    pub fn actividad(&self, n: &Nucleo, id: &Value, limite: &Value) -> Result<Value, String> {
        let id = self.existente(n, id)?;
        leer_actividad(&rutas_perfiles(&n.arranque.raiz).carpeta.join(id).join("actividad"), limite).map(Value::Array)
    }

    pub fn cerrar_ajenas(&self, n: &Nucleo) -> Result<Value, String> {
        let cerradas = n.cerrar_terminales_ajenas()?;
        self.cambio(n);
        Ok(json!(cerradas))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn las_opciones_son_un_objeto_con_booleanos() {
        assert_eq!(opcion(&Value::Null, "x"), Ok(false));
        assert_eq!(opcion(&json!({}), "x"), Ok(false));
        assert_eq!(opcion(&json!({ "x": true }), "x"), Ok(true));
        assert_eq!(opcion(&json!({ "x": false, "y": 3 }), "x"), Ok(false));
        for malo in [json!([]), json!("x"), json!(1), json!({ "x": "si" }), json!({ "x": null })] {
            assert_eq!(opcion(&malo, "x").unwrap_err(), OPCIONES_INVALIDAS, "{malo}");
        }
    }
}
