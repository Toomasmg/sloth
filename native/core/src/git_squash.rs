//! Ramas que entraron en la base con squash o rebase: sus commits no están, pero sus cambios sí. No se compara por
//! patch-id (`git cherry` ignora los espacios y daría por entrada una rama que difiere en la indentación): se pide que la
//! base ya tenga exactamente lo que la rama cambió. Ante cualquier duda no se marca.
//!
//! Casi todo sale leyendo (`diff-tree`, `ls-tree`). Solo si la base volvió a tocar un archivo de la rama se la fusiona
//! con `merge-tree --write-tree`, que no toca refs, índice ni carpeta; los objetos que arma van a una carpeta temporal.
use crate::git_run::{Ejecutor, Env, Git, OpcionesRun, Resultado};
use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

#[derive(Clone, Copy, Debug)]
pub struct Limites {
    /// Cuántas puntas sin veredicto se revisan por pedido.
    pub puntas: usize,
    pub tiempo: Duration,
    /// Con más archivos cambiados que esto, la rama no se revisa.
    pub archivos: usize,
}

impl Default for Limites {
    fn default() -> Self {
        Limites { puntas: 40, tiempo: Duration::from_secs(3), archivos: 500 }
    }
}

const MAX_VISTAS: usize = 4000;
const RUTAS_POR_LOTE: usize = 100;
/// Windows corta la línea de comandos en 32 767.
const LARGO_POR_LOTE: usize = 8000;

/// Veredictos ya sacados por (repo, base, punta): con los mismos commits la respuesta no cambia, así que cada recarga del
/// panel gasta su presupuesto en las que faltan y no vuelve a fusionar.
#[derive(Default)]
pub struct Vistas(Mutex<HashMap<(String, String, String), bool>>);

/// (modo, objeto). Un archivo que no está es todo ceros, como lo escribe `diff-tree`.
type Estado = (String, String);

struct Cambio {
    ruta: String,
    antes: Estado,
    despues: Estado,
}

fn es_ausente(e: &Estado) -> bool {
    e.0.bytes().all(|b| b == b'0')
}

fn mismo(a: &Estado, b: &Estado) -> bool {
    (es_ausente(a) && es_ausente(b)) || a == b
}

/// La salida de `diff-tree -r -z --no-renames`. `None` si no se entiende, si son demasiados o si una ruta no es UTF-8
/// (con la ruta alterada, «no está en la base» parecería un borrado ya hecho).
fn parsear_cambios(crudo: &str, tope: usize) -> Option<Vec<Cambio>> {
    let mut partes = crudo.split('\0').filter(|p| !p.is_empty());
    let mut v = Vec::new();
    while let Some(cabecera) = partes.next() {
        let ruta = partes.next()?;
        let mut c = cabecera.strip_prefix(':')?.split(' ');
        let (modo_a, modo_b, a, b) = (c.next()?, c.next()?, c.next()?, c.next()?);
        if v.len() >= tope || ruta.contains('\u{FFFD}') {
            return None;
        }
        v.push(Cambio { ruta: ruta.to_string(), antes: (modo_a.into(), a.into()), despues: (modo_b.into(), b.into()) });
    }
    Some(v)
}

/// La salida de `ls-tree -z`: `<modo> <tipo> <objeto>\t<ruta>`.
fn parsear_arbol(crudo: &str) -> HashMap<&str, Estado> {
    crudo
        .split('\0')
        .filter_map(|l| {
            let (datos, ruta) = l.split_once('\t')?;
            let mut d = datos.split(' ');
            let (modo, _, objeto) = (d.next()?, d.next()?, d.next()?);
            Some((ruta, (modo.to_string(), objeto.to_string())))
        })
        .collect()
}

fn lotes<'a>(rutas: &[&'a str]) -> Vec<Vec<&'a str>> {
    let mut v: Vec<Vec<&str>> = Vec::new();
    let mut largo = 0;
    for r in rutas {
        match v.last_mut() {
            Some(l) if l.len() < RUTAS_POR_LOTE && largo + r.len() < LARGO_POR_LOTE => l.push(r),
            _ => {
                v.push(vec![r]);
                largo = 0;
            }
        }
        largo += r.len() + 1;
    }
    v
}

/// Dónde escribe `merge-tree` los objetos del resultado, para no dejar nada en el repo (tampoco si se lo corta a mitad).
struct ObjetosAparte(PathBuf);

impl ObjetosAparte {
    fn nuevo() -> Option<Self> {
        static N: AtomicU32 = AtomicU32::new(0);
        let dir = std::env::temp_dir().join(format!("sloth-merge-{}-{}", std::process::id(), N.fetch_add(1, Ordering::Relaxed)));
        std::fs::create_dir(&dir).ok()?;
        Some(ObjetosAparte(dir))
    }
}

impl Drop for ObjetosAparte {
    fn drop(&mut self) {
        // Si no se puede borrar queda en la carpeta temporal del sistema: no es motivo para perder el veredicto.
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

struct Revision<'a, E: Ejecutor> {
    g: &'a Git<E>,
    /// La raíz del repo: `ls-tree` y `check-attr` toman las rutas desde ahí.
    top: &'a str,
    base: &'a str,
    fin: Instant,
    archivos: usize,
}

impl<E: Ejecutor> Revision<'_, E> {
    /// `None` si no queda tiempo, el comando no corrió o su salida llegó cortada.
    fn correr(&self, args: &[&str], env: Env) -> Option<Resultado> {
        let queda = self.fin.checked_duration_since(Instant::now()).filter(|d| !d.is_zero())?;
        let opts = OpcionesRun { env, ..OpcionesRun::timeout(queda.as_millis().max(1) as u64) };
        self.g.git_raw(self.top, args, opts).ok().filter(|r| !r.cortado)
    }

    /// `Some(None)`: corrió y git contestó con un error.
    fn salida(&self, args: &[&str], env: Env) -> Option<Option<String>> {
        self.correr(args, env).map(|r| (r.code == 0).then_some(r.stdout))
    }

    /// En un clon parcial, comparar árboles o fusionar baja objetos por la red.
    fn clon_completo(&self) -> bool {
        self.correr(&["config", "--get-regexp", "^(remote\\..*\\.promisor|extensions\\.partialclone)$"], vec![]).is_some_and(|r| r.code == 1)
    }

    /// `None`: algún comando no llegó a correr entero (se reintenta). Si git contesta que no puede es `Some(false)` y se
    /// recuerda: con los mismos commits lo va a repetir y gastaría el presupuesto de las demás.
    fn ya_esta(&self, punta: &str) -> Option<bool> {
        // Con más de un ancestro común git se niega: queda sin marcar.
        let diff = self.salida(&["diff-tree", "-r", "-z", "--no-renames", "--no-abbrev", "--ignore-submodules=none", "--merge-base", self.base, punta], vec![])?;
        let Some(crudo) = diff else { return Some(false) };
        let Some(cambios) = parsear_cambios(&crudo, self.archivos) else { return Some(false) };
        // Sin cambios netos no hay nada que haya podido entrar (commits que se deshacen entre sí).
        if cambios.is_empty() {
            return Some(false);
        }
        let rutas: Vec<&str> = cambios.iter().map(|c| c.ruta.as_str()).collect();
        let mut retocadas: Vec<&str> = Vec::new();
        let mut resto = cambios.iter();
        for lote in lotes(&rutas) {
            let mut args = vec!["ls-tree", "-z", "--full-tree", self.base, "--"];
            args.extend_from_slice(&lote);
            let listado = self.salida(&args, vec![("GIT_LITERAL_PATHSPECS".into(), "1".into())])?;
            let Some(arbol) = listado else { return Some(false) };
            let en_base = parsear_arbol(&arbol);
            for c in resto.by_ref().take(lote.len()) {
                let hoy = en_base.get(c.ruta.as_str()).cloned().unwrap_or_else(|| ("000000".into(), String::new()));
                if mismo(&hoy, &c.despues) {
                    continue;
                }
                if mismo(&hoy, &c.antes) {
                    return Some(false);
                }
                retocadas.push(&c.ruta);
            }
        }
        if retocadas.is_empty() {
            Some(true)
        } else {
            self.fusionar_no_agrega(punta, &retocadas)
        }
    }

    /// La base tiene en esos archivos algo distinto de antes y de la rama (siguió cambiando después de que entrara, o
    /// nunca entró): está adentro solo si fusionar la rama deja el mismo árbol que la base.
    fn fusionar_no_agrega(&self, punta: &str, retocadas: &[&str]) -> Option<bool> {
        // Un driver propio es un comando que puede venir en el `.git/config` de un repo ajeno.
        if self.correr(&["config", "--get-regexp", "^(merge\\.default|merge\\..*\\.driver)$"], vec![])?.code != 1 {
            return Some(false);
        }
        // `merge=union` puede descartar un borrado de la rama sin conflicto.
        for lote in lotes(retocadas) {
            let mut args = vec!["check-attr", "-z", "merge", "--"];
            args.extend_from_slice(&lote);
            let Some(salida) = self.salida(&args, vec![])? else { return Some(false) };
            let valores: Vec<&str> = salida.split('\0').skip(2).step_by(3).collect();
            if valores.len() != lote.len() || valores.iter().any(|v| !matches!(*v, "unspecified" | "set")) {
                return Some(false);
            }
        }
        let Some(arbol) = self.salida(&["rev-parse", "--verify", &format!("{}^{{tree}}", self.base)], vec![])? else { return Some(false) };
        let Some(objetos) = self.salida(&["rev-parse", "--path-format=absolute", "--git-path", "objects"], vec![])? else { return Some(false) };
        let aparte = ObjetosAparte::nuevo()?;
        let env = vec![
            ("GIT_OBJECT_DIRECTORY".into(), aparte.0.to_string_lossy().into_owned()),
            ("GIT_ALTERNATE_OBJECT_DIRECTORIES".into(), objetos.trim().to_string()),
        ];
        // Sin detectar renombres: así los únicos archivos que se combinan son los que se acaban de revisar.
        let r = self.correr(&["-c", "merge.renormalize=false", "-c", "merge.renames=false", "merge-tree", "--write-tree", "--no-messages", self.base, punta], env)?;
        Some(r.code == 0 && r.stdout.lines().next().map(str::trim) == Some(arbol.trim()))
    }
}

/// De `puntas` (commits, en orden de prioridad) las que `base` ya contiene. Lo que falle o no entre en los límites queda
/// afuera.
pub fn contenidas<E: Ejecutor>(g: &Git<E>, top: &str, base: &str, puntas: &[&str], limites: Limites, vistas: &Vistas) -> HashSet<String> {
    let revision = Revision { g, top, base, fin: Instant::now() + limites.tiempo, archivos: limites.archivos };
    let mut dentro = HashSet::new();
    let mut hechas = HashSet::new();
    let mut revisadas = 0;
    let mut completo = None;
    for punta in puntas {
        if !hechas.insert(*punta) {
            continue;
        }
        let clave = (top.to_string(), base.to_string(), punta.to_string());
        let vista = vistas.0.lock().unwrap_or_else(|e| e.into_inner()).get(&clave).copied();
        let veredicto = match vista {
            Some(v) => Some(v),
            None if revisadas < limites.puntas && *completo.get_or_insert_with(|| revision.clon_completo()) => {
                revisadas += 1;
                let v = revision.ya_esta(punta);
                if let Some(v) = v {
                    let mut m = vistas.0.lock().unwrap_or_else(|e| e.into_inner());
                    if m.len() >= MAX_VISTAS {
                        m.clear();
                    }
                    m.insert(clave, v);
                }
                v
            }
            None => None,
        };
        if veredicto == Some(true) {
            dentro.insert(punta.to_string());
        }
    }
    dentro
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::git_run::prueba::Simulado;
    use crate::git_run::GitError;

    const CERO: &str = "0000000000000000000000000000000000000000";

    /// Cada punta cambia `a.txt` de `viejo` a `nuevo`, y la base ya tiene `nuevo`.
    fn ya_adentro() -> Git<Simulado> {
        Git::new(Simulado::con(|l| {
            Ok(match l.sub().first().copied() {
                Some("diff-tree") => Resultado::ok(":100644 100644 viejo nuevo M\0a.txt\0"),
                Some("ls-tree") => Resultado::ok("100644 blob nuevo\ta.txt\0"),
                Some("config") => Resultado::falla(1, ""),
                _ => Resultado::falla(128, "no esperado"),
            })
        }))
    }

    fn revisar(g: &Git<Simulado>, puntas: &[&str], limites: Limites, vistas: &Vistas) -> Vec<String> {
        let mut v: Vec<String> = contenidas(g, "repo", "base", puntas, limites, vistas).into_iter().collect();
        v.sort();
        v
    }

    #[test]
    fn el_tope_de_puntas_corta_y_la_siguiente_vuelta_sigue_con_las_que_faltan() {
        let g = ya_adentro();
        let vistas = Vistas::default();
        let dos = Limites { puntas: 2, ..Limites::default() };
        assert_eq!(revisar(&g, &["p1", "p1", "p2", "p3"], dos, &vistas), ["p1", "p2"]);
        let llamadas = g.ejecutor.registro().len();
        assert_eq!(revisar(&g, &["p1", "p2", "p3"], dos, &vistas), ["p1", "p2", "p3"]);
        assert_eq!(g.ejecutor.registro().len(), llamadas + 3);
    }

    #[test]
    fn sin_puntas_para_revisar_solo_salen_las_ya_sabidas_y_no_corre_nada() {
        let g = ya_adentro();
        let vistas = Vistas::default();
        revisar(&g, &["p1"], Limites::default(), &vistas);
        let llamadas = g.ejecutor.registro().len();
        let ninguna = Limites { puntas: 0, ..Limites::default() };
        assert_eq!(revisar(&g, &["p1", "p2"], ninguna, &vistas), ["p1"]);
        assert_eq!(g.ejecutor.registro().len(), llamadas);
    }

    #[test]
    fn lo_que_git_contesta_que_no_puede_se_recuerda_y_no_se_repite() {
        let g = Git::new(Simulado::con(|l| Ok(if l.sub().first() == Some(&"config") { Resultado::falla(1, "") } else { Resultado::falla(128, "multiple merge bases found") })));
        let vistas = Vistas::default();
        assert!(revisar(&g, &["p1"], Limites::default(), &vistas).is_empty());
        let llamadas = g.ejecutor.registro().len();
        assert!(revisar(&g, &["p1"], Limites::default(), &vistas).is_empty());
        assert_eq!(g.ejecutor.registro().len(), llamadas);
    }

    #[test]
    fn en_un_clon_parcial_no_se_comparan_arboles() {
        let g = Git::new(Simulado::con(|_| Ok(Resultado::ok("remote.origin.promisor true\n"))));
        assert!(revisar(&g, &["p1", "p2"], Limites::default(), &Vistas::default()).is_empty());
        assert_eq!(g.ejecutor.registro().len(), 1);
    }

    #[test]
    fn sin_tiempo_no_corre_nada_ni_marca() {
        let g = ya_adentro();
        let limites = Limites { tiempo: Duration::ZERO, ..Limites::default() };
        assert!(revisar(&g, &["p1"], limites, &Vistas::default()).is_empty());
        assert!(g.ejecutor.registro().is_empty());
    }

    #[test]
    fn cada_llamada_lleva_el_tiempo_que_queda() {
        let g = ya_adentro();
        revisar(&g, &["p1"], Limites::default(), &Vistas::default());
        assert!(g.ejecutor.registro().iter().all(|l| l.timeout_ms.is_some_and(|t| t <= 3000)));
    }

    #[test]
    fn un_fallo_no_marca_ni_se_recuerda() {
        let g = Git::new(Simulado::con(|_| Err(GitError::nuevo("tardó demasiado"))));
        let vistas = Vistas::default();
        assert!(revisar(&g, &["p1"], Limites::default(), &vistas).is_empty());
        assert!(vistas.0.lock().unwrap().is_empty());
    }

    #[test]
    fn demasiados_archivos_o_una_ruta_ilegible_no_se_revisan() {
        let dos = format!(":000000 100644 {CERO} n A\0a\0:000000 100644 {CERO} n A\0b\0");
        assert!(parsear_cambios(&dos, 1).is_none());
        assert_eq!(parsear_cambios(&dos, 2).unwrap().len(), 2);
        assert!(parsear_cambios(&format!(":100644 000000 v {CERO} D\0a\u{FFFD}\0"), 9).is_none());
        assert!(parsear_cambios("basura\0a\0", 9).is_none());
    }

    #[test]
    fn los_lotes_respetan_cantidad_y_largo_y_no_pierden_rutas() {
        let largas = vec!["x".repeat(3000); 5];
        let rutas: Vec<&str> = largas.iter().map(String::as_str).collect();
        assert_eq!(lotes(&rutas).iter().map(Vec::len).collect::<Vec<_>>(), [2, 2, 1]);
        assert_eq!(lotes(&vec!["a"; 250]).iter().map(Vec::len).collect::<Vec<_>>(), [100, 100, 50]);
        assert!(lotes(&[]).is_empty());
    }
}
