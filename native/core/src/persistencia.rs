//! Lectura y escritura de los JSON del usuario. Tmp + fsync + rename, archivos dañados que se apartan en vez de
//! pisarse, solo lectura cuando no se puede leer ni apartar, respaldos podados. Cada ruta tiene su cerrojo dentro del
//! proceso: leer, apartar y escribir el mismo archivo desde dos hilos no se pisan.
use crate::avisos::Avisos;
use crate::versionado::{migrar, EstadoVersion, Migraciones};
use serde_json::{Map, Value};
use std::cell::Cell;
use std::collections::{HashMap, HashSet};
use std::fs::{self, File, OpenOptions};
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

pub const RESPALDOS_POR_ARCHIVO: usize = 5;
const TMP_HUERFANO: Duration = Duration::from_secs(60);

pub struct OpcionesLectura<'a, T> {
    /// Devuelve el valor normalizado, o None si el contenido no sirve (el archivo se aparta).
    pub validar: &'a dyn Fn(&Value) -> Option<T>,
    pub por_defecto: &'a dyn Fn() -> T,
    /// Sin aviso a la UI (p. ej. quien llama arma su propio mensaje).
    pub silencioso: bool,
    /// Solo mirar: ante cualquier problema devuelve el valor por defecto sin apartar, avisar ni bloquear.
    pub solo_consulta: bool,
    /// Archivo versionado: versión actual y migraciones. A `validar` le llega ya migrado (con `version`). Uno sin
    /// `version` es de la v1; uno de una versión más nueva se lee como se pueda y queda en solo lectura.
    pub version: Option<(u32, &'a Migraciones)>,
    /// Archivo versionado cuya v1 era una lista pelada: llega a las migraciones como `{ <clave>: [...] }`.
    pub lista_v1: Option<&'a str>,
}

impl<'a, T> OpcionesLectura<'a, T> {
    pub fn nuevas(validar: &'a dyn Fn(&Value) -> Option<T>, por_defecto: &'a dyn Fn() -> T) -> Self {
        OpcionesLectura { validar, por_defecto, silencioso: false, solo_consulta: false, version: None, lista_v1: None }
    }

    pub fn con_version(self, version: u32, migraciones: &'a Migraciones) -> Self {
        OpcionesLectura { version: Some((version, migraciones)), ..self }
    }

    pub fn con_lista_v1(self, clave: &'a str) -> Self {
        OpcionesLectura { lista_v1: Some(clave), ..self }
    }
}

#[derive(Debug, PartialEq)]
pub struct LecturaJson<T> {
    pub valor: T,
    /// Ruta donde quedó el archivo roto, si hubo que apartarlo.
    pub apartado: Option<PathBuf>,
    /// No se pudo leer o apartar: el archivo puede estar sano, así que no se escribe encima hasta reiniciar.
    pub solo_lectura: bool,
    pub motivo: Option<String>,
}

fn bloqueados() -> &'static Mutex<HashSet<String>> {
    static B: OnceLock<Mutex<HashSet<String>>> = OnceLock::new();
    B.get_or_init(Mutex::default)
}

fn cerrojos() -> &'static Mutex<HashMap<String, Arc<Mutex<()>>>> {
    static C: OnceLock<Mutex<HashMap<String, Arc<Mutex<()>>>>> = OnceLock::new();
    C.get_or_init(Mutex::default)
}

/// El cerrojo de esa ruta (archivo o carpeta) dentro de este proceso. `leer_json`, `escribir_json_atomico`,
/// `actualizar_json` y `guardar_json_con` toman el de su archivo: no se llaman con ese cerrojo ya tomado.
pub fn cerrojo_de(p: &Path) -> Arc<Mutex<()>> {
    cerrojos().lock().unwrap_or_else(|e| e.into_inner()).entry(clave(p)).or_default().clone()
}

fn con_cerrojo<R>(p: &Path, f: impl FnOnce() -> R) -> R {
    let c = cerrojo_de(p);
    let _g = c.lock().unwrap_or_else(|e| e.into_inner());
    f()
}

fn bloquear(p: &Path) {
    bloqueados().lock().unwrap_or_else(|e| e.into_inner()).insert(clave(p));
}

fn clave(p: &Path) -> String {
    let abs = std::path::absolute(p).unwrap_or_else(|_| p.to_path_buf());
    let t = abs.to_string_lossy().into_owned();
    if cfg!(windows) {
        t.to_lowercase()
    } else {
        t
    }
}

fn ahora_ms() -> u128 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0)
}

/// `<base>` si está libre; si no, `<base>-1`, `<base>-2`...
pub fn ruta_libre(base: &str) -> PathBuf {
    let b = PathBuf::from(base);
    if !b.exists() {
        return b;
    }
    (1..).map(|i| PathBuf::from(format!("{base}-{i}"))).find(|p| !p.exists()).expect("rango infinito")
}

/// ¿Este archivo quedó en solo lectura en esta sesión?
pub fn bloqueado(p: &Path) -> bool {
    bloqueados().lock().unwrap_or_else(|e| e.into_inner()).contains(&clave(p))
}

fn en_solo_lectura<T>(p: &Path, o: &OpcionesLectura<T>, avisos: &Avisos, motivo: String) -> LecturaJson<T> {
    bloquear(p);
    if !o.silencioso {
        avisos.solo_lectura(p, &motivo);
    }
    LecturaJson { valor: (o.por_defecto)(), apartado: None, solo_lectura: true, motivo: Some(motivo) }
}

fn nombre(p: &Path) -> String {
    p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default()
}

/// Lee un JSON del usuario. Si no existe, el valor por defecto. Si existe pero no se puede usar, lo aparta como
/// `<archivo>.corrupt-<ts>` para que el próximo guardado no lo pise. Si no se puede leer (permisos, antivirus) o
/// apartar, no falla: devuelve el valor por defecto y deja el archivo en solo lectura, porque puede estar sano.
pub fn leer_json<T>(p: &Path, o: &OpcionesLectura<T>, avisos: &Avisos) -> LecturaJson<T> {
    con_cerrojo(p, || leer_sin_cerrojo(p, o, avisos))
}

/// Pasa lo leído por la migración (si el archivo es versionado) y por `validar`. Una versión futura que no valida no
/// se aparta: es de una app más nueva y puede estar sana.
fn validar_leido<T>(v: &Value, o: &OpcionesLectura<T>, estado: &Cell<Option<EstadoVersion>>) -> Option<T> {
    let Some((version, migraciones)) = o.version else { return (o.validar)(v) };
    let envuelta = match (v, o.lista_v1) {
        (Value::Array(_), Some(clave)) => Some(Value::Object(Map::from_iter([(clave.to_string(), v.clone())]))),
        _ => None,
    };
    let r = migrar(envuelta.as_ref().unwrap_or(v), migraciones, version);
    estado.set(Some(r.estado));
    match r.estado {
        EstadoVersion::Invalida => None,
        EstadoVersion::Futura => Some((o.validar)(&r.datos).unwrap_or_else(|| (o.por_defecto)())),
        EstadoVersion::Actual | EstadoVersion::Migrado => (o.validar)(&r.datos),
    }
}

fn leer_sin_cerrojo<T>(p: &Path, o: &OpcionesLectura<T>, avisos: &Avisos) -> LecturaJson<T> {
    if !o.solo_consulta {
        limpiar_tmp_huerfanos(p);
    }
    let defecto = |t: T| LecturaJson { valor: t, apartado: None, solo_lectura: false, motivo: None };
    let crudo = match fs::read(p) {
        Ok(b) => b,
        Err(e) => {
            if e.kind() == ErrorKind::NotFound || o.solo_consulta {
                return defecto((o.por_defecto)());
            }
            return en_solo_lectura(p, o, avisos, format!("no se pudo leer ({e})"));
        }
    };
    let texto = String::from_utf8_lossy(&crudo);
    let texto = texto.strip_prefix('\u{feff}').unwrap_or(&texto);
    let estado = Cell::new(None);
    let valor = serde_json::from_str::<Value>(texto).ok().and_then(|v| validar_leido(&v, o, &estado));
    if let Some(v) = valor {
        if o.solo_consulta {
            return defecto(v);
        }
        match estado.get() {
            Some(EstadoVersion::Futura) => {
                bloquear(p);
                if !o.silencioso {
                    avisos.version_futura(p);
                }
                return LecturaJson { valor: v, apartado: None, solo_lectura: true, motivo: Some("lo guardó una versión más nueva de Sloth".into()) };
            }
            // El próximo guardado lo deja en el formato nuevo: antes, una copia del que había.
            Some(EstadoVersion::Migrado) => {
                if let Err(e) = respaldar(p) {
                    let motivo = format!("hay que pasarlo al formato nuevo y no se pudo respaldar ({e})");
                    bloquear(p);
                    if !o.silencioso {
                        avisos.solo_lectura(p, &motivo);
                    }
                    return LecturaJson { valor: v, apartado: None, solo_lectura: true, motivo: Some(motivo) };
                }
            }
            _ => {}
        }
        return defecto(v);
    }
    if o.solo_consulta {
        return defecto((o.por_defecto)());
    }
    let apartado = ruta_libre(&format!("{}.corrupt-{}", p.display(), ahora_ms()));
    if let Err(e) = fs::rename(p, &apartado) {
        return en_solo_lectura(p, o, avisos, format!("está dañado y no se pudo apartar ({e})"));
    }
    podar_respaldos(p, ".corrupt-", RESPALDOS_POR_ARCHIVO);
    if !o.silencioso {
        avisos.archivo_apartado(p, &apartado);
    }
    LecturaJson { valor: (o.por_defecto)(), apartado: Some(apartado), solo_lectura: false, motivo: None }
}

/// tmp + fsync + rename: ni un corte de luz deja el JSON a medias o vacío. Devuelve `Ok(false)` sin tocar nada si el
/// archivo quedó en solo lectura al leerlo.
pub fn escribir_json_atomico(p: &Path, datos: &Value) -> std::io::Result<bool> {
    con_cerrojo(p, || escribir_sin_cerrojo(p, datos))
}

fn escribir_sin_cerrojo(p: &Path, datos: &Value) -> std::io::Result<bool> {
    if bloqueado(p) {
        return Ok(false);
    }
    let texto = serde_json::to_string_pretty(datos).map_err(std::io::Error::other)?;
    escribir_atomico_si(p, texto.as_bytes(), || Ok(true))
}

/// Escribe `datos` en `<archivo>.<pid>-<n>.tmp` (único por proceso y por escritura), fsync y, si `antes_de_renombrar`
/// todavía da true, rename. Devuelve si se escribió; si no, no deja el tmp.
pub fn escribir_atomico_si(p: &Path, datos: &[u8], antes_de_renombrar: impl FnOnce() -> std::io::Result<bool>) -> std::io::Result<bool> {
    if let Some(dir) = p.parent().filter(|d| !d.as_os_str().is_empty()) {
        fs::create_dir_all(dir)?;
    }
    let tmp = ruta_tmp(p);
    let resultado = (|| -> std::io::Result<bool> {
        let mut f: File = OpenOptions::new().write(true).create_new(true).open(&tmp)?;
        f.write_all(datos)?;
        sincronizar(&f)?;
        drop(f);
        if !antes_de_renombrar()? {
            return Ok(false);
        }
        fs::rename(&tmp, p)?;
        Ok(true)
    })();
    if !matches!(resultado, Ok(true)) {
        let _ = fs::remove_file(&tmp);
    }
    resultado
}

fn ruta_tmp(p: &Path) -> PathBuf {
    static N: AtomicU64 = AtomicU64::new(0);
    let mut s = p.as_os_str().to_owned();
    s.push(format!(".{}-{}.tmp", std::process::id(), N.fetch_add(1, Ordering::Relaxed)));
    PathBuf::from(s)
}

/// Leer, modificar y escribir bajo el cerrojo del archivo: dos actualizaciones a la vez no se pierden una a la otra.
/// `f` recibe lo leído y devuelve qué guardar (`None`: nada) y lo que se le devuelve a quien llama; el bool dice si se
/// escribió (false también si el archivo quedó en solo lectura).
pub fn actualizar_json<T, R>(p: &Path, o: &OpcionesLectura<T>, avisos: &Avisos, f: impl FnOnce(T) -> (Option<Value>, R)) -> std::io::Result<(R, bool)> {
    con_cerrojo(p, || {
        let (nuevo, r) = f(leer_sin_cerrojo(p, o, avisos).valor);
        let escrito = match nuevo {
            Some(v) => escribir_sin_cerrojo(p, &v)?,
            None => false,
        };
        Ok((r, escrito))
    })
}

/// Para quien guarda un estado que tiene en memoria: `armar` corre bajo el cerrojo del archivo, así la última escritura
/// lleva la foto más nueva aunque dos hilos guarden a la vez.
pub fn guardar_json_con(p: &Path, armar: impl FnOnce() -> Value) -> std::io::Result<bool> {
    con_cerrojo(p, || escribir_sin_cerrojo(p, &armar()))
}

/// `version` primero y después el resto, como lo escribe el TypeScript (`{ version, ...datos }`).
pub fn con_version(version: u32, datos: Value) -> Value {
    let mut o = Map::new();
    o.insert("version".into(), Value::from(version));
    if let Value::Object(d) = datos {
        o.extend(d.into_iter().filter(|(k, _)| k != "version"));
    }
    Value::Object(o)
}

/// Algunos montajes (unidades virtuales, ciertos SMB) no soportan fsync: ahí se sigue sin él.
pub(crate) fn sincronizar(f: &File) -> std::io::Result<()> {
    match f.sync_all() {
        Err(e) if matches!(e.kind(), ErrorKind::Unsupported | ErrorKind::InvalidInput | ErrorKind::PermissionDenied) => Ok(()),
        otro => otro,
    }
}

fn listar(dir: &Path) -> Vec<String> {
    fs::read_dir(dir).map(|r| r.filter_map(|e| e.ok()).map(|e| e.file_name().to_string_lossy().into_owned()).collect()).unwrap_or_default()
}

/// Los `<archivo>.<pid>-<n>.tmp` (o `<archivo>.<pid>.tmp`, de versiones anteriores) de otro proceso que quedaron de
/// un guardado cortado.
fn limpiar_tmp_huerfanos(p: &Path) {
    let dir = p.parent().unwrap_or_else(|| Path::new("."));
    let prefijo = format!("{}.", nombre(p));
    let propio = std::process::id().to_string();
    let numero = |t: &str| !t.is_empty() && t.bytes().all(|b| b.is_ascii_digit());
    for n in listar(dir) {
        let Some(medio) = n.strip_prefix(&prefijo).and_then(|r| r.strip_suffix(".tmp")) else { continue };
        let (pid, n_tmp) = medio.split_once('-').map_or((medio, None), |(a, b)| (a, Some(b)));
        if !numero(pid) || n_tmp.is_some_and(|t| !numero(t)) || pid == propio {
            continue;
        }
        let f = dir.join(&n);
        let viejo = fs::metadata(&f).and_then(|m| m.modified()).ok().and_then(|t| t.elapsed().ok()).map(|d| d > TMP_HUERFANO).unwrap_or(false);
        if viejo {
            let _ = fs::remove_file(f);
        }
    }
}

/// Respaldos `<archivo><marcador><ts>[-n]`, del más nuevo al más viejo.
fn respaldos(p: &Path, marcador: &str) -> Vec<PathBuf> {
    let dir = p.parent().unwrap_or_else(|| Path::new("."));
    let prefijo = format!("{}{marcador}", nombre(p));
    let mut v: Vec<(u128, u128, PathBuf)> = listar(dir)
        .into_iter()
        .filter_map(|n| {
            let resto = n.strip_prefix(&prefijo)?;
            let (a, b) = match resto.split_once('-') {
                Some((a, b)) => (a, Some(b)),
                None => (resto, None),
            };
            let ts: u128 = a.parse().ok().filter(|_| !a.is_empty() && a.bytes().all(|c| c.is_ascii_digit()))?;
            let n2: u128 = match b {
                Some(b) if !b.is_empty() && b.bytes().all(|c| c.is_ascii_digit()) => b.parse().ok()?,
                Some(_) => return None,
                None => 0,
            };
            Some((ts, n2, dir.join(n)))
        })
        .collect();
    v.sort_by(|x, y| y.0.cmp(&x.0).then(y.1.cmp(&x.1)));
    v.into_iter().map(|x| x.2).collect()
}

/// Deja solo los `conservar` respaldos más nuevos de ese archivo.
pub fn podar_respaldos(p: &Path, marcador: &str, conservar: usize) {
    for f in respaldos(p, marcador).into_iter().skip(conservar) {
        let _ = fs::remove_file(f);
    }
}

/// Copia el archivo a `<archivo>.bak-<ts>` y poda los viejos. Si el respaldo más nuevo ya tiene el mismo contenido
/// lo reusa, así no se suma uno por arranque. Falla si no puede copiar.
pub fn respaldar(p: &Path) -> std::io::Result<PathBuf> {
    let actual = fs::read(p)?;
    if let Some(ultimo) = respaldos(p, ".bak-").into_iter().next() {
        if fs::read(&ultimo).map(|c| c == actual).unwrap_or(false) {
            return Ok(ultimo);
        }
    }
    let bak = ruta_libre(&format!("{}.bak-{}", p.display(), ahora_ms()));
    fs::copy(p, &bak)?;
    podar_respaldos(p, ".bak-", RESPALDOS_POR_ARCHIVO);
    Ok(bak)
}

pub fn es_objeto(v: &Value) -> bool {
    v.is_object()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::fs;
    use std::sync::atomic::{AtomicU32, Ordering};

    fn carpeta() -> PathBuf {
        static N: AtomicU32 = AtomicU32::new(0);
        let d = std::env::temp_dir().join(format!("sloth-json-rs-{}-{}", std::process::id(), N.fetch_add(1, Ordering::SeqCst)));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    fn nombres(d: &Path) -> Vec<String> {
        let mut n = listar(d);
        n.sort();
        n
    }

    fn validar(v: &Value) -> Option<String> {
        v.get("theme").and_then(Value::as_str).map(str::to_owned)
    }
    fn defecto() -> String {
        "oscuro".into()
    }
    fn opciones() -> OpcionesLectura<'static, String> {
        OpcionesLectura::nuevas(&validar, &defecto)
    }

    #[test]
    fn sin_archivo_valor_por_defecto_sin_apartar_ni_avisar() {
        let (d, av) = (carpeta(), Avisos::nuevo());
        let r = leer_json(&d.join("settings.json"), &opciones(), &av);
        assert_eq!(r, LecturaJson { valor: "oscuro".into(), apartado: None, solo_lectura: false, motivo: None });
        assert!(av.tomar().is_empty());
    }

    #[test]
    fn archivo_valido_con_bom_se_lee_y_no_se_toca() {
        let (d, av) = (carpeta(), Avisos::nuevo());
        let f = d.join("settings.json");
        fs::write(&f, "\u{feff}{\"theme\":\"claro\"}").unwrap();
        assert_eq!(leer_json(&f, &opciones(), &av).valor, "claro");
        assert_eq!(nombres(&d), vec!["settings.json"]);
    }

    #[test]
    fn json_con_coma_de_mas_se_aparta_con_su_contenido_y_avisa() {
        let (d, av) = (carpeta(), Avisos::nuevo());
        let f = d.join("settings.json");
        let roto = "{ \"theme\":\"claro\", \"shortcuts\":{}, }";
        fs::write(&f, roto).unwrap();
        let r = leer_json(&f, &opciones(), &av);
        assert_eq!(r.valor, "oscuro");
        let apartado = r.apartado.clone().expect("se aparta");
        assert!(nombre(&apartado).starts_with("settings.json.corrupt-"));
        assert_eq!(fs::read_to_string(&apartado).unwrap(), roto);
        assert_eq!(nombres(&d), vec![nombre(&apartado)]);
        let a = av.tomar();
        assert_eq!(a.len(), 1);
        assert!(a[0].contains("settings.json") && a[0].contains("valores por defecto"));
        escribir_json_atomico(&f, &json!({ "theme": "oscuro" })).unwrap();
        assert_eq!(fs::read_to_string(&apartado).unwrap(), roto, "el guardado siguiente no pisa el respaldo");
    }

    #[test]
    fn json_valido_que_no_valida_tambien_se_aparta() {
        let (d, av) = (carpeta(), Avisos::nuevo());
        let f = d.join("settings.json");
        fs::write(&f, "[1,2]").unwrap();
        let o = OpcionesLectura { silencioso: true, ..opciones() };
        let r = leer_json(&f, &o, &av);
        assert!(r.apartado.is_some());
        assert_eq!(r.valor, "oscuro");
        assert!(av.tomar().is_empty());
    }

    #[test]
    fn error_de_lectura_que_no_es_not_found_deja_solo_lectura_y_no_pisa() {
        let (d, av) = (carpeta(), Avisos::nuevo());
        let f = d.join("settings.json");
        fs::create_dir(&f).unwrap();
        let r = leer_json(&f, &opciones(), &av);
        assert_eq!(r.valor, "oscuro");
        assert!(r.solo_lectura);
        assert!(r.motivo.unwrap().contains("no se pudo leer"));
        assert!(bloqueado(&f));
        assert!(!escribir_json_atomico(&f, &json!({ "theme": "claro" })).unwrap());
        assert!(f.is_dir(), "no se tocó");
        assert_eq!(nombres(&d), vec!["settings.json"]);
        let a = av.tomar();
        assert_eq!(a.len(), 1);
        assert!(a[0].contains("settings.json no se pudo leer") && a[0].contains("no voy a guardar cambios"));
    }

    #[test]
    fn solo_consulta_con_el_archivo_roto_no_aparta_ni_avisa_ni_bloquea() {
        let (d, av) = (carpeta(), Avisos::nuevo());
        let f = d.join("settings.json");
        fs::write(&f, "{ roto").unwrap();
        let o = OpcionesLectura { solo_consulta: true, ..opciones() };
        let r = leer_json(&f, &o, &av);
        assert_eq!(r.valor, "oscuro");
        assert_eq!(nombres(&d), vec!["settings.json"]);
        assert!(av.tomar().is_empty());
        assert!(!bloqueado(&f));
    }

    #[test]
    fn se_conservan_solo_los_cinco_corrupt_mas_nuevos_de_cada_archivo() {
        let (d, av) = (carpeta(), Avisos::nuevo());
        let f = d.join("git.json");
        for ts in 1..=6 {
            fs::write(format!("{}.corrupt-{ts}", f.display()), ts.to_string()).unwrap();
        }
        fs::write(format!("{}.corrupt-6-1", f.display()), "6-1").unwrap();
        fs::write(d.join("otro.json.corrupt-1"), "x").unwrap();
        fs::write(&f, "roto").unwrap();
        let o = OpcionesLectura { silencioso: true, ..opciones() };
        let r = leer_json(&f, &o, &av);
        let quedan: Vec<String> = nombres(&d).into_iter().filter(|n| n.starts_with("git.json.corrupt-")).collect();
        assert_eq!(quedan.len(), RESPALDOS_POR_ARCHIVO);
        assert!(quedan.contains(&nombre(&r.apartado.unwrap())));
        assert!(quedan.contains(&"git.json.corrupt-6-1".to_string()));
        for viejo in ["git.json.corrupt-1", "git.json.corrupt-2", "git.json.corrupt-3"] {
            assert!(!quedan.contains(&viejo.to_string()), "{viejo}");
        }
        assert!(d.join("otro.json.corrupt-1").exists(), "los de otro archivo no se tocan");
    }

    #[test]
    fn respaldar_reusa_el_ultimo_bak_si_no_cambio_y_poda_los_viejos() {
        let d = carpeta();
        let f = d.join("sloth-state.json");
        fs::write(&f, "{\"version\":2}").unwrap();
        let a = respaldar(&f).unwrap();
        assert_eq!(respaldar(&f).unwrap(), a, "mismo contenido: no se suma otro .bak");
        fs::write(&f, "{\"version\":3}").unwrap();
        let b = respaldar(&f).unwrap();
        assert_ne!(b, a);
        assert_eq!(fs::read_to_string(&b).unwrap(), "{\"version\":3}");
        for ts in 1..=5 {
            fs::write(format!("{}.bak-{ts}", f.display()), ts.to_string()).unwrap();
        }
        fs::write(&f, "{\"version\":4}").unwrap();
        respaldar(&f).unwrap();
        assert_eq!(nombres(&d).iter().filter(|n| n.starts_with("sloth-state.json.bak-")).count(), RESPALDOS_POR_ARCHIVO);
    }

    #[test]
    fn respaldar_falla_si_no_hay_archivo_que_copiar() {
        assert!(respaldar(&carpeta().join("no.json")).is_err());
    }

    #[test]
    fn al_leer_se_borran_los_tmp_viejos_de_otro_proceso() {
        let (d, av) = (carpeta(), Avisos::nuevo());
        let f = d.join("a.json");
        let viejo = PathBuf::from(format!("{}.999999.tmp", f.display()));
        let reciente = PathBuf::from(format!("{}.999998.tmp", f.display()));
        let propio = PathBuf::from(format!("{}.{}.tmp", f.display(), std::process::id()));
        for t in [&viejo, &reciente, &propio] {
            fs::write(t, "{").unwrap();
        }
        let hace = SystemTime::now() - Duration::from_secs(600);
        for t in [&viejo, &propio] {
            File::options().write(true).open(t).unwrap().set_modified(hace).unwrap();
        }
        leer_json(&f, &opciones(), &av);
        assert!(!viejo.exists());
        assert!(reciente.exists());
        assert!(propio.exists());
    }

    #[test]
    fn si_el_rename_falla_escribir_falla_y_no_deja_el_tmp() {
        let d = carpeta();
        let f = d.join("a.json");
        fs::create_dir_all(f.join("adentro")).unwrap();
        assert!(escribir_json_atomico(&f, &json!({ "a": 1 })).is_err());
        assert_eq!(nombres(&d), vec!["a.json"]);
    }

    #[test]
    fn escribir_crea_la_carpeta_reemplaza_y_no_deja_el_tmp() {
        let d = carpeta();
        let f = d.join("features").join("a.json");
        escribir_json_atomico(&f, &json!({ "a": 1 })).unwrap();
        escribir_json_atomico(&f, &json!({ "a": 2 })).unwrap();
        assert_eq!(serde_json::from_str::<Value>(&fs::read_to_string(&f).unwrap()).unwrap(), json!({ "a": 2 }));
        assert_eq!(nombres(&d.join("features")), vec!["a.json"]);
    }

    #[test]
    fn el_formato_es_el_de_json_stringify_con_dos_espacios() {
        let d = carpeta();
        let f = d.join("a.json");
        escribir_json_atomico(&f, &json!({ "version": 1, "lista": [1, 2], "vacio": {}, "texto": "ñ/ó" })).unwrap();
        assert_eq!(
            fs::read_to_string(&f).unwrap(),
            "{\n  \"version\": 1,\n  \"lista\": [\n    1,\n    2\n  ],\n  \"vacio\": {},\n  \"texto\": \"ñ/ó\"\n}"
        );
    }

    fn objeto(v: &Value) -> Option<Value> {
        v.is_object().then(|| v.clone())
    }
    fn vacio() -> Value {
        json!({})
    }

    #[test]
    fn escrituras_concurrentes_del_mismo_archivo_no_fallan_ni_dejan_tmp() {
        let d = carpeta();
        let f = d.join("git.json");
        std::thread::scope(|s| {
            for i in 0..16 {
                let f = &f;
                s.spawn(move || {
                    for j in 0..20 {
                        assert!(escribir_json_atomico(f, &json!({ "hilo": i, "vuelta": j })).unwrap());
                    }
                });
            }
        });
        let v: Value = serde_json::from_str(&fs::read_to_string(&f).unwrap()).unwrap();
        assert_eq!(v["vuelta"], 19, "el archivo queda entero, con la última vuelta de algún hilo");
        assert_eq!(nombres(&d), vec!["git.json"]);
    }

    #[test]
    fn actualizaciones_concurrentes_no_se_pierden() {
        let (d, av) = (carpeta(), Avisos::nuevo());
        let f = d.join("history.json");
        std::thread::scope(|s| {
            for i in 0..8 {
                let (f, av) = (&f, &av);
                s.spawn(move || {
                    for j in 0..10 {
                        let o = OpcionesLectura::nuevas(&objeto, &vacio);
                        actualizar_json(f, &o, av, |mut v| {
                            v.as_object_mut().unwrap().insert(format!("{i}-{j}"), json!(true));
                            (Some(v), ())
                        })
                        .unwrap();
                    }
                });
            }
        });
        let v: Value = serde_json::from_str(&fs::read_to_string(&f).unwrap()).unwrap();
        assert_eq!(v.as_object().unwrap().len(), 80);
        assert!(av.tomar().is_empty());
    }

    #[test]
    fn guardar_con_arma_el_valor_bajo_el_cerrojo() {
        let d = carpeta();
        let f = d.join("chat.json");
        let estado = Mutex::new(0u32);
        std::thread::scope(|s| {
            for _ in 0..8 {
                let (f, estado) = (&f, &estado);
                s.spawn(move || {
                    for _ in 0..10 {
                        *estado.lock().unwrap() += 1;
                        guardar_json_con(f, || json!({ "n": *estado.lock().unwrap() })).unwrap();
                    }
                });
            }
        });
        let v: Value = serde_json::from_str(&fs::read_to_string(&f).unwrap()).unwrap();
        assert_eq!(v["n"], 80, "la última escritura lleva el último estado");
    }

    #[test]
    fn dos_lecturas_a_la_vez_de_un_archivo_roto_lo_apartan_una_vez_y_ninguna_queda_en_solo_lectura() {
        let (d, av) = (carpeta(), Avisos::nuevo());
        let f = d.join("sleep.json");
        fs::write(&f, "{ roto").unwrap();
        let lecturas: Vec<LecturaJson<String>> = std::thread::scope(|s| {
            let h: Vec<_> = (0..8).map(|_| s.spawn(|| leer_json(&f, &OpcionesLectura { silencioso: true, ..opciones() }, &av))).collect();
            h.into_iter().map(|h| h.join().unwrap()).collect()
        });
        assert!(lecturas.iter().all(|l| !l.solo_lectura));
        assert_eq!(lecturas.iter().filter(|l| l.apartado.is_some()).count(), 1);
        assert!(!bloqueado(&f));
        assert!(escribir_json_atomico(&f, &json!({ "theme": "claro" })).unwrap());
    }

    #[test]
    fn al_leer_se_borran_los_tmp_viejos_con_contador_de_otro_proceso() {
        let (d, av) = (carpeta(), Avisos::nuevo());
        let f = d.join("a.json");
        let viejo = PathBuf::from(format!("{}.999999-3.tmp", f.display()));
        let propio = PathBuf::from(format!("{}.{}-0.tmp", f.display(), std::process::id()));
        let ajeno = PathBuf::from(format!("{}.otro-3.tmp", f.display()));
        for t in [&viejo, &propio, &ajeno] {
            fs::write(t, "{").unwrap();
            File::options().write(true).open(t).unwrap().set_modified(SystemTime::now() - Duration::from_secs(600)).unwrap();
        }
        leer_json(&f, &opciones(), &av);
        assert!(!viejo.exists());
        assert!(propio.exists());
        assert!(ajeno.exists(), "lo que no es un tmp nuestro no se toca");
    }

    fn sin_migraciones() -> Migraciones {
        Migraciones::new()
    }

    #[test]
    fn versionado_sin_version_se_lee_como_v1_y_se_respalda_una_vez() {
        let (d, av) = (carpeta(), Avisos::nuevo());
        let f = d.join("sleep.json");
        fs::write(&f, r#"{"asleep":["w1"],"otro":1}"#).unwrap();
        let m = sin_migraciones();
        let o = OpcionesLectura::nuevas(&objeto, &vacio).con_version(1, &m);
        let r = leer_json(&f, &o, &av);
        assert_eq!(r.valor, json!({ "asleep": ["w1"], "otro": 1, "version": 1 }));
        assert!(!r.solo_lectura);
        let baks: Vec<String> = nombres(&d).into_iter().filter(|n| n.starts_with("sleep.json.bak-")).collect();
        assert_eq!(baks.len(), 1);
        assert!(escribir_json_atomico(&f, &con_version(1, json!({ "asleep": [] }))).unwrap());
        leer_json(&f, &o, &av);
        assert_eq!(nombres(&d).iter().filter(|n| n.starts_with("sleep.json.bak-")).count(), 1, "ya en v1: no se respalda de nuevo");
        assert!(av.tomar().is_empty());
    }

    #[test]
    fn versionado_una_version_futura_se_lee_y_no_se_reescribe() {
        let (d, av) = (carpeta(), Avisos::nuevo());
        let f = d.join("git.json");
        let futuro = r#"{"version":9,"bases":{"r":"main"},"nuevo":true}"#;
        fs::write(&f, futuro).unwrap();
        let m = sin_migraciones();
        let o = OpcionesLectura::nuevas(&objeto, &vacio).con_version(1, &m);
        let r = leer_json(&f, &o, &av);
        assert_eq!(r.valor["bases"]["r"], "main");
        assert!(r.solo_lectura);
        assert!(!escribir_json_atomico(&f, &json!({ "bases": {} })).unwrap());
        assert_eq!(fs::read_to_string(&f).unwrap(), futuro);
        assert!(av.tomar()[0].contains("versión más nueva"));
    }

    #[test]
    fn versionado_una_version_futura_que_no_valida_tampoco_se_aparta() {
        let (d, av) = (carpeta(), Avisos::nuevo());
        let f = d.join("broadcast.json");
        fs::write(&f, r#"{"version":3,"theme":7}"#).unwrap();
        let m = sin_migraciones();
        let o = OpcionesLectura::nuevas(&validar, &defecto).con_version(2, &m);
        let r = leer_json(&f, &o, &av);
        assert_eq!(r.valor, "oscuro");
        assert!(r.apartado.is_none() && r.solo_lectura);
        assert_eq!(nombres(&d), vec!["broadcast.json"]);
    }

    #[test]
    fn versionado_una_version_que_no_se_entiende_se_aparta() {
        let (d, av) = (carpeta(), Avisos::nuevo());
        let f = d.join("chat.json");
        fs::write(&f, r#"{"version":"dos"}"#).unwrap();
        let m = sin_migraciones();
        let o = OpcionesLectura { silencioso: true, ..OpcionesLectura::nuevas(&objeto, &vacio).con_version(1, &m) };
        assert!(leer_json(&f, &o, &av).apartado.is_some());
    }

    #[test]
    fn versionado_una_lista_pelada_es_la_v1_y_pasa_por_las_migraciones() {
        let (d, av) = (carpeta(), Avisos::nuevo());
        let f = d.join("broadcast.json");
        fs::write(&f, r#"[{"id":"a"}]"#).unwrap();
        let mut m = sin_migraciones();
        m.insert(1, Box::new(Ok));
        let o = OpcionesLectura::nuevas(&objeto, &vacio).con_version(2, &m).con_lista_v1("entries");
        let r = leer_json(&f, &o, &av);
        assert_eq!(r.valor, json!({ "entries": [{ "id": "a" }], "version": 2 }));
        assert!(r.apartado.is_none() && !r.solo_lectura);
        assert_eq!(nombres(&d).iter().filter(|n| n.starts_with("broadcast.json.bak-")).count(), 1);
        let sin_clave = OpcionesLectura { silencioso: true, ..OpcionesLectura::nuevas(&objeto, &vacio).con_version(2, &m) };
        assert!(leer_json(&f, &sin_clave, &av).apartado.is_some(), "sin `lista_v1`, una lista no es un archivo versionado");
    }

    #[test]
    fn con_version_va_primero_y_no_duplica() {
        let v = con_version(2, json!({ "a": 1, "version": 1 }));
        assert_eq!(v, json!({ "version": 2, "a": 1 }));
        assert_eq!(v.as_object().unwrap().keys().next().unwrap(), "version");
    }
}
