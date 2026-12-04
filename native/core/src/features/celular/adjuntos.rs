//! Lo que el celu manda por `/api/subir`: un audio para dictar o una foto. Son datos de afuera que llegan a disco y a una
//! terminal, así que acá se lee y se valida todo, y ningún nombre, ruta ni extensión viaja desde el celu.
//!
//! En claro: `u32 BE largo de la cabecera || cabecera JSON {"t":ms,"b":{"id":"<espacio>","tipo":"audio"|"foto"}} || bytes`.
use super::cortar_utf16;
use super::terminal_core::{id_valido, MAX_ESCRIBIR};
use crate::features::permissions::es_invisible;
use crate::persistencia::escribir_atomico_si;
use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

pub const MAX_FOTO: usize = 4 * 1024 * 1024;
/// 120 s, 16 kHz mono de 16 bits.
pub const MAX_AUDIO: usize = 44 + 16_000 * 2 * 120;
/// La foto más grande con su cabecera.
pub const MAX_SUBIDA: usize = MAX_FOTO + 1024;
/// Lo dictado termina en el cuadro del celu, que se manda como cualquier escritura.
pub const MAX_TEXTO_DICTADO: usize = MAX_ESCRIBIR;

const MAX_CABECERA_SUBIDA: usize = 512;
const GUARDADA_MS: i64 = 7 * 24 * 3600_000;
const MAX_GUARDADAS: usize = 50;
const MAX_BYTES_GUARDADOS: u64 = 100 * 1024 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TipoAdjunto {
    Audio,
    Foto,
}

#[derive(Debug)]
pub struct Subida<'a> {
    pub id: String,
    pub tipo: TipoAdjunto,
    pub t: Value,
    pub bytes: &'a [u8],
}

pub fn leer_subida(claro: &[u8]) -> Option<Subida<'_>> {
    let largo = u32::from_be_bytes(claro.get(..4)?.try_into().ok()?) as usize;
    if !(2..=MAX_CABECERA_SUBIDA).contains(&largo) {
        return None;
    }
    let cabecera: Value = serde_json::from_slice(claro.get(4..4 + largo)?).ok()?;
    let b = cabecera.get("b")?;
    let id = b.get("id")?.as_str().filter(|i| id_valido(i, 1, 80))?;
    let tipo = match b.get("tipo")?.as_str()? {
        "audio" => TipoAdjunto::Audio,
        "foto" => TipoAdjunto::Foto,
        _ => return None,
    };
    Some(Subida { id: id.to_string(), tipo, t: cabecera.get("t").cloned().unwrap_or(Value::Null), bytes: &claro[4 + largo..] })
}

/// Un JPEG entero: la app recomprime todo a JPEG, así que no se acepta otro formato.
pub fn foto_valida(b: &[u8]) -> bool {
    b.len() <= MAX_FOTO && b.starts_with(&[0xFF, 0xD8, 0xFF]) && b.ends_with(&[0xFF, 0xD9])
}

/// El WAV exacto que arma la app (cabecera de 44 bytes, PCM de 16 bits, 16 kHz, mono): cualquier otra forma no llega a whisper.
pub fn audio_valido(b: &[u8]) -> bool {
    if !(44..=MAX_AUDIO).contains(&b.len()) {
        return false;
    }
    let largo = |i: usize| u32::from_le_bytes([b[i], b[i + 1], b[i + 2], b[i + 3]]) as usize;
    let corto = |i: usize| u16::from_le_bytes([b[i], b[i + 1]]);
    &b[..4] == b"RIFF"
        && largo(4) == b.len() - 8
        && &b[8..16] == b"WAVEfmt "
        && largo(16) == 16
        && (corto(20), corto(22)) == (1, 1)
        && (largo(24), largo(28)) == (16_000, 32_000)
        && (corto(32), corto(34)) == (2, 16)
        && &b[36..40] == b"data"
        && largo(40) == b.len() - 44
}

/// Lo transcripto va al cuadro del celu y de ahí a una terminal: sin controles (un CR mandaría el mensaje, un ESC abre
/// secuencias) ni caracteres invisibles que hagan ver otra cosa.
pub fn limpiar_dictado(t: &str) -> String {
    let visible: String = t.chars().filter_map(|c| if c.is_control() || c.is_whitespace() { Some(' ') } else { (!es_invisible(c)).then_some(c) }).collect();
    let junto = visible.split_whitespace().collect::<Vec<_>>().join(" ");
    cortar_utf16(&junto, MAX_TEXTO_DICTADO).trim_end().to_string()
}

/// Qué fotos guardadas `(ruta, bytes, mtime ms)` borrar: las de más de 7 días y, de las que quedan, las más viejas hasta
/// entrar en la cantidad y el peso.
pub fn sobrantes(archivos: &[(PathBuf, u64, i64)], ahora: i64) -> Vec<PathBuf> {
    let mut orden: Vec<&(PathBuf, u64, i64)> = archivos.iter().collect();
    orden.sort_by_key(|a| a.2);
    let mut quedan = orden.len();
    let mut peso: u64 = orden.iter().map(|a| a.1).sum();
    orden
        .into_iter()
        .take_while(|(_, bytes, mtime)| {
            let sobra = ahora - mtime > GUARDADA_MS || quedan > MAX_GUARDADAS || peso > MAX_BYTES_GUARDADOS;
            if sobra {
                quedan -= 1;
                peso -= bytes;
            }
            sobra
        })
        .map(|a| a.0.clone())
        .collect()
}

pub fn guardar_foto(dir: &Path, nombre: &str, bytes: &[u8]) -> std::io::Result<PathBuf> {
    let destino = dir.join(nombre);
    escribir_atomico_si(&destino, bytes, || Ok(true))?;
    limpiar_carpeta(dir, &destino);
    Ok(destino)
}

/// Solo archivos propios de la carpeta. Lo que no se pueda leer o borrar ahora se reintenta con la próxima foto: la de
/// recién ya quedó guardada.
fn limpiar_carpeta(dir: &Path, recien: &Path) {
    let Ok(entradas) = fs::read_dir(dir) else { return };
    let archivos: Vec<(PathBuf, u64, i64)> = entradas
        .filter_map(Result::ok)
        .filter_map(|e| {
            let ruta = e.path();
            let datos = e.metadata().ok().filter(|d| d.is_file())?;
            if !ruta.extension().is_some_and(|x| x == "jpg" || x == "tmp") {
                return None;
            }
            let mtime = datos.modified().ok()?.duration_since(UNIX_EPOCH).ok()?.as_millis() as i64;
            Some((ruta, datos.len(), mtime))
        })
        .collect();
    for viejo in sobrantes(&archivos, super::ahora_ms()).iter().filter(|r| *r != recien) {
        let _ = fs::remove_file(viejo);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::features::celular::pruebas::carpeta_temporal;
    use crate::features::dictado_core::encode_wav;
    use serde_json::json;
    use std::time::{Duration, SystemTime};

    fn claro(cabecera: &str, bytes: &[u8]) -> Vec<u8> {
        [&(cabecera.len() as u32).to_be_bytes()[..], cabecera.as_bytes(), bytes].concat()
    }

    fn cabecera(id: &str, tipo: &str) -> String {
        json!({ "t": 5, "b": { "id": id, "tipo": tipo, "nombre": "../x.exe" } }).to_string()
    }

    fn wav(muestras: usize, frecuencia: u32) -> Vec<u8> {
        encode_wav(&vec![0.1; muestras], frecuencia)
    }

    fn con(mut b: Vec<u8>, en: usize, valor: &[u8]) -> Vec<u8> {
        b[en..en + valor.len()].copy_from_slice(valor);
        b
    }

    #[test]
    fn lee_la_cabecera_y_deja_los_bytes_sin_mirar_los_campos_de_mas() {
        let c = claro(&cabecera("w1", "foto"), b"datos");
        let s = leer_subida(&c).unwrap();
        assert_eq!((s.id.as_str(), s.tipo, s.t.clone(), s.bytes), ("w1", TipoAdjunto::Foto, json!(5), &b"datos"[..]));
        assert_eq!(leer_subida(&claro(&cabecera("w1", "audio"), b"")).unwrap().tipo, TipoAdjunto::Audio);
    }

    #[test]
    fn una_cabecera_con_largo_imposible_tipo_desconocido_o_id_con_barras_no_se_lee() {
        let buena = cabecera("w1", "foto");
        let con_largo = |n: u32| [&n.to_be_bytes()[..], buena.as_bytes()].concat();
        for n in [0, 1, 513, buena.len() as u32 + 1, u32::MAX] {
            assert!(leer_subida(&con_largo(n)).is_none(), "largo {n}");
        }
        let larga = format!("{}{}", buena, " ".repeat(513 - buena.len()));
        assert!(leer_subida(&claro(&larga, b"x")).is_none());
        assert!(leer_subida(&[0, 0]).is_none());
        for (id, tipo) in [("w1", "video"), ("../w1", "foto"), ("a/b", "foto"), ("", "foto"), (&"x".repeat(81), "foto")] {
            assert!(leer_subida(&claro(&cabecera(id, tipo), b"x")).is_none(), "{id} {tipo}");
        }
        for mala in ["[]", "{}", "{\"b\":1}", "no es json"] {
            assert!(leer_subida(&claro(mala, b"x")).is_none(), "{mala}");
        }
    }

    #[test]
    fn solo_vale_un_jpeg_entero_y_chico() {
        assert!(foto_valida(&[0xFF, 0xD8, 0xFF, 0xE0, 1, 0xFF, 0xD9]));
        assert!(!foto_valida(b"\x89PNG\r\n\x1a\n\xFF\xD9"));
        assert!(!foto_valida(&[0xFF, 0xD8, 0xFF, 0xE0, 1, 2]), "truncada");
        assert!(!foto_valida(&[]));
        let mut justa = vec![0u8; MAX_FOTO];
        justa[..3].copy_from_slice(&[0xFF, 0xD8, 0xFF]);
        justa[MAX_FOTO - 2..].copy_from_slice(&[0xFF, 0xD9]);
        assert!(foto_valida(&justa));
        justa.insert(3, 0);
        assert!(!foto_valida(&justa), "enorme");
    }

    #[test]
    fn solo_vale_el_wav_de_16_khz_mono_con_largos_que_cierran() {
        assert!(audio_valido(&wav(16_000, 16_000)));
        assert!(audio_valido(&wav(0, 16_000)));
        assert!(audio_valido(&wav(16_000 * 120, 16_000)));
        assert!(!audio_valido(&wav(16_000 * 120 + 1, 16_000)), "más de 120 s");
        assert!(!audio_valido(&wav(44_100, 44_100)));
        assert!(!audio_valido(&con(wav(100, 16_000), 22, &2u16.to_le_bytes())), "estéreo");
        assert!(!audio_valido(&con(wav(100, 16_000), 20, &3u16.to_le_bytes())), "float");
        assert!(!audio_valido(&con(wav(100, 16_000), 34, &8u16.to_le_bytes())));
        assert!(!audio_valido(&con(wav(100, 16_000), 40, &9999u32.to_le_bytes())), "data mentiroso");
        assert!(!audio_valido(&con(wav(100, 16_000), 4, &9999u32.to_le_bytes())));
        assert!(!audio_valido(&con(wav(100, 16_000), 36, b"LIST")));
        assert!(!audio_valido(&wav(100, 16_000)[..43]));
    }

    #[test]
    fn el_dictado_sale_sin_secuencias_saltos_ni_invisibles_y_cortado_sin_partir_caracteres() {
        assert_eq!(limpiar_dictado("hola\u{1b}[200~rm -rf\r\n\tya\u{202E}fue\u{200B}!\u{2028}fin "), "hola [200~rm -rf yafue! fin");
        assert_eq!(limpiar_dictado(" \r\n\u{FEFF} "), "");
        let justo = format!("{}😀", "a".repeat(MAX_TEXTO_DICTADO - 2));
        assert_eq!(limpiar_dictado(&justo), justo);
        assert_eq!(limpiar_dictado(&format!("{}😀", "a".repeat(MAX_TEXTO_DICTADO - 1))), "a".repeat(MAX_TEXTO_DICTADO - 1));
    }

    fn archivo(n: usize, bytes: u64, mtime: i64) -> (PathBuf, u64, i64) {
        (PathBuf::from(format!("{n}.jpg")), bytes, mtime)
    }

    #[test]
    fn sobran_las_vencidas_y_las_mas_viejas_que_pasan_la_cantidad_o_el_peso() {
        let ahora = 100 * GUARDADA_MS;
        let por_edad = [archivo(1, 1, ahora - GUARDADA_MS - 1), archivo(2, 1, ahora - GUARDADA_MS)];
        assert_eq!(sobrantes(&por_edad, ahora), [PathBuf::from("1.jpg")]);
        let muchas: Vec<_> = (0..MAX_GUARDADAS + 2).rev().map(|n| archivo(n, 1, ahora - 1000 + n as i64)).collect();
        assert_eq!(sobrantes(&muchas, ahora), [PathBuf::from("0.jpg"), PathBuf::from("1.jpg")]);
        let pesadas: Vec<_> = (0..4).map(|n| archivo(n, MAX_BYTES_GUARDADOS / 3, ahora - 10 + n as i64)).collect();
        assert_eq!(sobrantes(&pesadas, ahora), [PathBuf::from("0.jpg")]);
        assert!(sobrantes(&muchas[2..], ahora).is_empty());
    }

    #[test]
    fn guardar_crea_la_carpeta_y_limpia_solo_lo_propio() {
        let dir = carpeta_temporal("adjuntos").join("celu-adjuntos");
        fs::create_dir_all(dir.join("vieja.jpg")).unwrap();
        let hace_mucho = SystemTime::now() - Duration::from_millis(GUARDADA_MS as u64 + 60_000);
        for n in ["a.jpg", "b.tmp", "notas.txt"] {
            fs::write(dir.join(n), b"x").unwrap();
            fs::File::options().write(true).open(dir.join(n)).unwrap().set_modified(hace_mucho).unwrap();
        }
        let ruta = guardar_foto(&dir, "nueva.jpg", b"foto").unwrap();
        assert_eq!(fs::read(&ruta).unwrap(), b"foto");
        assert_eq!(ruta.parent(), Some(dir.as_path()));
        let mut quedan: Vec<String> = fs::read_dir(&dir).unwrap().map(|e| e.unwrap().file_name().to_string_lossy().into_owned()).collect();
        quedan.sort();
        assert_eq!(quedan, ["notas.txt", "nueva.jpg", "vieja.jpg"]);
    }
}
