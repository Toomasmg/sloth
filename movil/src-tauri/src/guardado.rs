//! El enlace de la PC vinculada. Lleva la clave del QR, así que queda en la carpeta privada de la app.

use std::{fs, io, path::Path};

const VERSION: u64 = 1;
const ARCHIVO: &str = "pc.json";

pub fn leer(dir: &Path) -> Option<String> {
    let texto = fs::read_to_string(dir.join(ARCHIVO)).ok()?;
    let v: serde_json::Value = serde_json::from_str(&texto).ok()?;
    if v.get("version").and_then(|n| n.as_u64()).unwrap_or(1) > VERSION {
        return None;
    }
    v.get("enlace")?.as_str().map(str::to_owned)
}

pub fn escribir(dir: &Path, enlace: &str) -> io::Result<()> {
    fs::create_dir_all(dir)?;
    let tmp = dir.join(format!("{ARCHIVO}.tmp"));
    fs::write(&tmp, serde_json::json!({ "version": VERSION, "enlace": enlace }).to_string())?;
    fs::rename(tmp, dir.join(ARCHIVO))
}

pub fn borrar(dir: &Path) -> io::Result<()> {
    match fs::remove_file(dir.join(ARCHIVO)) {
        Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e),
        _ => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn guarda_lee_y_olvida() {
        let dir = std::env::temp_dir().join(format!("sloth-celu-{}", std::process::id()));
        assert_eq!(leer(&dir), None);
        escribir(&dir, "uno").unwrap();
        escribir(&dir, "dos").unwrap();
        assert_eq!(leer(&dir).as_deref(), Some("dos"));
        fs::write(dir.join(ARCHIVO), r#"{"version":9,"enlace":"x"}"#).unwrap();
        assert_eq!(leer(&dir), None);
        borrar(&dir).unwrap();
        borrar(&dir).unwrap();
        fs::remove_dir_all(dir).unwrap();
    }
}
