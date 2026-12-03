//! La actividad de un ticket: los conectores no devuelven el historial de estados, así que se arma con lo que sí hay
//! (comentarios del detalle, creación o cierre del ticket) más lo que se hizo desde Sloth, que se anota en un registro
//! local. No se inventa ningún evento. Todo texto viene de afuera: se muestra, nunca va a un prompt ni a una terminal.
use super::modelo::{Accion, Detalle, Ticket};
use super::motor::AccionInput;
use super::texto::{colapsar, cortar16};
use crate::avisos::Avisos;
use crate::persistencia::{escribir_json_atomico, leer_json, OpcionesLectura};
use crate::usage::parsear_iso_ms;
use crate::versionado::Migraciones;
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::path::Path;

pub const VERSION: u32 = 1;
const MAX_REGISTRO: usize = 50;
const MAX_EVENTOS: usize = 30;
const MAX_TEXTO: usize = 300;
const MAX_AUTOR: usize = 80;
const CLAVES_EVENTO: [&str; 6] = ["conector", "ticket", "tipo", "autor", "fecha", "texto"];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TipoEvento {
    Comentario,
    Estado,
    Creado,
    Horas,
}

impl TipoEvento {
    fn desde_texto(s: &str) -> Option<Self> {
        match s {
            "comentario" => Some(Self::Comentario),
            "estado" => Some(Self::Estado),
            "creado" => Some(Self::Creado),
            "horas" => Some(Self::Horas),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Evento {
    pub tipo: TipoEvento,
    pub autor: Option<String>,
    pub fecha: Option<String>,
    pub texto: String,
}

/// Lo hecho desde Sloth sobre un ticket, tal como se guarda en el registro local.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Anotacion {
    /// Vacío en lo anotado antes de guardar el conector: no se le puede atribuir a ninguno, así que no se muestra.
    pub conector: String,
    pub ticket: String,
    pub evento: Evento,
    /// Lo que el archivo traía y esta versión no conoce: se reescribe tal cual.
    pub extra: Map<String, Value>,
}

/// El registro entero: las anotaciones y los campos desconocidos de la raíz del archivo.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Registro {
    pub eventos: Vec<Anotacion>,
    pub extra: Map<String, Value>,
}

fn limpio(s: &str, max: usize) -> String {
    cortar16(&colapsar(s), max).trim().to_string()
}

fn horas_legibles(minutos: i64) -> String {
    let m = minutos.unsigned_abs();
    let (h, r) = (m / 60, m % 60);
    match (h, r) {
        (0, r) => format!("{r} min"),
        (h, 0) => format!("{h} h"),
        (h, r) => format!("{h} h {r} min"),
    }
}

/// El evento que deja una acción hecha desde Sloth, o None si no hay nada que anotar (el comentario ya queda en el
/// detalle, y sin ticket o sin datos no se inventa nada). `estado_nombre` es cómo se llama el estado pedido; sin él, va la clave.
pub fn evento_de_accion(a: Accion, input: &AccionInput, conector: &str, estado_nombre: Option<&str>, autor: Option<&str>, fecha: &str) -> Option<Anotacion> {
    let (tipo, texto) = match a {
        Accion::Estado => (TipoEvento::Estado, format!("Pasó a {}.", limpio(estado_nombre.unwrap_or(input.estado.as_deref()?), 60))),
        Accion::Tomar => (TipoEvento::Estado, "Se lo asignó.".to_string()),
        Accion::Soltar => (TipoEvento::Estado, "Lo soltó.".to_string()),
        Accion::Criterio => (TipoEvento::Estado, if input.hecho == Some(true) { "Tildó un criterio.".to_string() } else { "Destildó un criterio.".to_string() }),
        Accion::Horas => {
            let m = input.minutos.filter(|m| *m != 0)?;
            (TipoEvento::Horas, if m > 0 { format!("Sumó {}.", horas_legibles(m)) } else { format!("Restó {}.", horas_legibles(m)) })
        }
        Accion::Comentar => return None,
    };
    let autor = autor.map(|a| limpio(a, MAX_AUTOR)).filter(|a| !a.is_empty());
    Some(Anotacion { conector: conector.to_string(), ticket: input.ticket.clone(), evento: Evento { tipo, autor, fecha: Some(fecha.to_string()), texto }, extra: Map::new() })
}

/// Suma una anotación al registro: el anillo se queda con las últimas 50.
pub fn anotar(registro: &mut Registro, nueva: Anotacion) {
    registro.eventos.push(nueva);
    if registro.eventos.len() > MAX_REGISTRO {
        let sobran = registro.eventos.len() - MAX_REGISTRO;
        registro.eventos.drain(..sobran);
    }
}

fn ms(e: &Evento) -> Option<i64> {
    e.fecha.as_deref().and_then(parsear_iso_ms)
}

/// Los eventos del ticket, del más nuevo al más viejo (los sin fecha al final), hasta 30.
/// `cerrado`: el estado del ticket es de categoría «hecho», y entonces `Ticket.fecha` es la del cierre.
/// Del registro entra solo lo anotado para ese ticket de ese conector: los ids se repiten entre conectores.
pub fn armar(ticket: &Ticket, cerrado: bool, conector: &str, detalle: Option<&Detalle>, registro: &[Anotacion]) -> Vec<Evento> {
    let mut out: Vec<Evento> = Vec::new();
    if let Some(d) = detalle {
        for c in &d.comentarios {
            let texto = limpio(&c.cuerpo, MAX_TEXTO);
            if texto.is_empty() {
                continue;
            }
            let autor = Some(limpio(&c.autor, MAX_AUTOR)).filter(|a| !a.is_empty());
            out.push(Evento { tipo: TipoEvento::Comentario, autor, fecha: c.fecha.clone(), texto });
        }
    }
    if let Some(f) = ticket.fecha.as_deref().filter(|f| parsear_iso_ms(f).is_some()) {
        let (tipo, texto) = if cerrado { (TipoEvento::Estado, "Se cerró el ticket.") } else { (TipoEvento::Creado, "Se creó el ticket.") };
        out.push(Evento { tipo, autor: None, fecha: Some(f.to_string()), texto: texto.to_string() });
    }
    out.extend(registro.iter().filter(|a| a.ticket == ticket.id && a.conector == conector).map(|a| a.evento.clone()));
    // Estable: lo que empata en fecha queda en el orden en que se armó.
    out.sort_by(|a, b| match (ms(a), ms(b)) {
        (Some(x), Some(y)) => y.cmp(&x),
        (Some(_), None) => std::cmp::Ordering::Less,
        (None, Some(_)) => std::cmp::Ordering::Greater,
        (None, None) => std::cmp::Ordering::Equal,
    });
    out.truncate(MAX_EVENTOS);
    out
}

fn evento_desde_json(v: &Value) -> Option<Anotacion> {
    let o = v.as_object()?;
    let ticket = o.get("ticket")?.as_str().filter(|t| !t.is_empty() && t.len() <= 64 && !t.chars().any(char::is_control))?;
    let tipo = TipoEvento::desde_texto(o.get("tipo")?.as_str()?)?;
    let texto = limpio(o.get("texto")?.as_str()?, MAX_TEXTO);
    if texto.is_empty() {
        return None;
    }
    let fecha = o.get("fecha").and_then(Value::as_str).filter(|f| parsear_iso_ms(f).is_some()).map(String::from);
    let autor = o.get("autor").and_then(Value::as_str).map(|a| limpio(a, MAX_AUTOR)).filter(|a| !a.is_empty());
    let conector = o.get("conector").and_then(Value::as_str).filter(|c| c.len() <= 64 && !c.chars().any(char::is_control)).unwrap_or_default();
    let extra = o.iter().filter(|(k, _)| !CLAVES_EVENTO.contains(&k.as_str())).map(|(k, v)| (k.clone(), v.clone())).collect();
    Some(Anotacion { conector: conector.to_string(), ticket: ticket.to_string(), evento: Evento { tipo, autor, fecha, texto }, extra })
}

pub fn registro_desde_json(v: &Value) -> Option<Registro> {
    let o = v.as_object()?;
    let mut eventos: Vec<Anotacion> = o.get("eventos")?.as_array()?.iter().filter_map(evento_desde_json).collect();
    if eventos.len() > MAX_REGISTRO {
        eventos.drain(..eventos.len() - MAX_REGISTRO);
    }
    let extra = o.iter().filter(|(k, _)| k.as_str() != "version" && k.as_str() != "eventos").map(|(k, v)| (k.clone(), v.clone())).collect();
    Some(Registro { eventos, extra })
}

pub fn registro_a_json(registro: &Registro) -> Value {
    let eventos: Vec<Value> = registro
        .eventos
        .iter()
        .map(|a| {
            let mut o = a.extra.clone();
            o.insert("conector".into(), json!(a.conector));
            o.insert("ticket".into(), json!(a.ticket));
            o.insert("tipo".into(), json!(a.evento.tipo));
            o.insert("autor".into(), json!(a.evento.autor));
            o.insert("fecha".into(), json!(a.evento.fecha));
            o.insert("texto".into(), json!(a.evento.texto));
            Value::Object(o)
        })
        .collect();
    let mut raiz = registro.extra.clone();
    raiz.insert("version".into(), json!(VERSION));
    raiz.insert("eventos".into(), Value::Array(eventos));
    Value::Object(raiz)
}

/// Un archivo de una app más nueva se lee tal cual y no se reescribe (`escribir_json_atomico` no lo pisa); uno roto se aparta.
pub fn cargar(ruta: &Path, avisos: &Avisos) -> Registro {
    let validar = |v: &Value| registro_desde_json(v);
    let vacio = Registro::default;
    let m = Migraciones::new();
    let o = OpcionesLectura::nuevas(&validar, &vacio).con_version(VERSION, &m);
    leer_json(ruta, &o, avisos).valor
}

pub fn guardar(ruta: &Path, registro: &Registro) -> std::io::Result<bool> {
    escribir_json_atomico(ruta, &registro_a_json(registro))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::features::tickets::modelo::Comentario;

    fn ticket(fecha: Option<&str>) -> Ticket {
        let mut t = Ticket::nuevo("TCK-1", "Uno");
        t.fecha = fecha.map(String::from);
        t
    }

    fn com(autor: &str, cuerpo: &str, fecha: Option<&str>) -> Comentario {
        Comentario { autor: autor.into(), cuerpo: cuerpo.into(), fecha: fecha.map(String::from) }
    }

    fn detalle(comentarios: Vec<Comentario>) -> Detalle {
        Detalle { criterios: vec![], comentarios, minutos: None, descripcion: None }
    }

    fn nota(ticket: &str, tipo: TipoEvento, texto: &str, fecha: &str) -> Anotacion {
        Anotacion { conector: "gruv".into(), ticket: ticket.into(), evento: Evento { tipo, autor: Some("Tomy".into()), fecha: Some(fecha.into()), texto: texto.into() }, extra: Map::new() }
    }

    #[test]
    fn arma_comentarios_creacion_y_registro_del_mas_nuevo_al_mas_viejo() {
        let d = detalle(vec![com("Ana", "Lo reviso", Some("2026-11-02T10:00:00Z")), com("Beto", "Sin fecha", None), com("Ana", "  ", Some("2026-11-03T10:00:00Z"))]);
        let reg = vec![nota("TCK-1", TipoEvento::Horas, "Sumó 1 h.", "2026-11-04T09:00:00Z"), nota("TCK-9", TipoEvento::Horas, "Sumó 5 h.", "2026-11-05T09:00:00Z")];
        let ev = armar(&ticket(Some("2026-11-01T08:00:00Z")), false, "gruv", Some(&d), &reg);
        let resumen: Vec<(TipoEvento, &str)> = ev.iter().map(|e| (e.tipo, e.texto.as_str())).collect();
        assert_eq!(
            resumen,
            [(TipoEvento::Horas, "Sumó 1 h."), (TipoEvento::Comentario, "Lo reviso"), (TipoEvento::Creado, "Se creó el ticket."), (TipoEvento::Comentario, "Sin fecha")]
        );
        assert_eq!(ev[1].autor.as_deref(), Some("Ana"));
    }

    #[test]
    fn un_ticket_cerrado_cuenta_su_fecha_como_cierre() {
        let ev = armar(&ticket(Some("2026-11-01T08:00:00Z")), true, "gruv", None, &[]);
        assert_eq!(ev, vec![Evento { tipo: TipoEvento::Estado, autor: None, fecha: Some("2026-11-01T08:00:00Z".into()), texto: "Se cerró el ticket.".into() }]);
    }

    #[test]
    fn sin_datos_no_inventa_eventos() {
        assert!(armar(&ticket(None), false, "gruv", None, &[]).is_empty());
        assert!(armar(&ticket(Some("ayer")), false, "gruv", Some(&detalle(vec![])), &[]).is_empty());
    }

    #[test]
    fn corta_a_treinta_eventos_y_a_trescientos_caracteres() {
        let coms: Vec<Comentario> = (0..40).map(|i| com("Ana", &"x".repeat(500), Some(&format!("2026-11-01T10:{:02}:00Z", i)))).collect();
        let ev = armar(&ticket(None), false, "gruv", Some(&detalle(coms)), &[]);
        assert_eq!(ev.len(), 30);
        assert!(ev.iter().all(|e| e.texto.chars().count() == 300));
        assert_eq!(ev[0].fecha.as_deref(), Some("2026-11-01T10:39:00Z"));
    }

    #[test]
    fn el_texto_de_afuera_se_colapsa_en_una_linea() {
        let ev = armar(&ticket(None), false, "gruv", Some(&detalle(vec![com("An\na", "hola\n\n  che\t!", None)])), &[]);
        assert_eq!((ev[0].texto.as_str(), ev[0].autor.as_deref()), ("hola che !", Some("An a")));
    }

    fn entrada(f: impl FnOnce(&mut AccionInput)) -> AccionInput {
        let mut i = AccionInput::nuevo("TCK-1");
        f(&mut i);
        i
    }

    #[test]
    fn evento_de_accion_anota_lo_hecho_desde_sloth() {
        let f = "2026-11-04T09:00:00Z";
        let ev = |a: Accion, i: &AccionInput| evento_de_accion(a, i, "gruv", Some("En QA"), Some("Tomy"), f).map(|x| (x.evento.tipo, x.evento.texto));
        assert_eq!(ev(Accion::Estado, &entrada(|i| i.estado = Some("en_qa".into()))), Some((TipoEvento::Estado, "Pasó a En QA.".into())));
        assert_eq!(ev(Accion::Tomar, &entrada(|_| {})), Some((TipoEvento::Estado, "Se lo asignó.".into())));
        assert_eq!(ev(Accion::Soltar, &entrada(|_| {})), Some((TipoEvento::Estado, "Lo soltó.".into())));
        assert_eq!(ev(Accion::Criterio, &entrada(|i| i.hecho = Some(true))), Some((TipoEvento::Estado, "Tildó un criterio.".into())));
        assert_eq!(ev(Accion::Criterio, &entrada(|i| i.hecho = Some(false))), Some((TipoEvento::Estado, "Destildó un criterio.".into())));
        assert_eq!(ev(Accion::Horas, &entrada(|i| i.minutos = Some(90))), Some((TipoEvento::Horas, "Sumó 1 h 30 min.".into())));
        assert_eq!(ev(Accion::Horas, &entrada(|i| i.minutos = Some(-30))), Some((TipoEvento::Horas, "Restó 30 min.".into())));
        assert_eq!(ev(Accion::Horas, &entrada(|i| i.minutos = Some(120))), Some((TipoEvento::Horas, "Sumó 2 h.".into())));
        assert_eq!(ev(Accion::Horas, &entrada(|i| i.minutos = Some(0))), None);
        assert_eq!(ev(Accion::Estado, &entrada(|_| {})), None);
        assert_eq!(ev(Accion::Comentar, &entrada(|i| i.cuerpo = Some("hola".into()))), None);
    }

    #[test]
    fn el_registro_guarda_las_ultimas_cincuenta() {
        let mut r = Registro::default();
        for i in 0..60 {
            anotar(&mut r, nota("TCK-1", TipoEvento::Estado, &format!("n{i}"), "2026-11-04T09:00:00Z"));
        }
        let e = &r.eventos;
        assert_eq!((e.len(), e[0].evento.texto.as_str(), e[49].evento.texto.as_str()), (50, "n10", "n59"));
    }

    #[test]
    fn el_registro_va_y_vuelve_por_json_y_descarta_lo_raro() {
        let r = Registro { eventos: vec![nota("TCK-1", TipoEvento::Horas, "Sumó 1 h.", "2026-11-04T09:00:00Z")], extra: Map::new() };
        let v = registro_a_json(&r);
        assert_eq!(v["version"], 1);
        assert_eq!(registro_desde_json(&v).unwrap(), r);
        let sucio = json!({ "version": 1, "eventos": [
            { "ticket": "TCK-1", "tipo": "horas", "texto": "ok", "fecha": "no es fecha", "autor": 5 },
            { "ticket": "", "tipo": "horas", "texto": "sin ticket" },
            { "ticket": "TCK-1", "tipo": "inventado", "texto": "x" },
            { "ticket": "TCK-1", "tipo": "estado", "texto": "   " },
            "basura"
        ] });
        let leido = registro_desde_json(&sucio).unwrap();
        assert_eq!(leido.eventos.len(), 1);
        assert_eq!((leido.eventos[0].evento.fecha.clone(), leido.eventos[0].evento.autor.clone(), leido.eventos[0].conector.as_str()), (None, None, ""));
        assert!(registro_desde_json(&json!([1])).is_none());
        assert!(registro_desde_json(&json!({ "version": 1 })).is_none());
    }

    #[test]
    fn la_actividad_de_un_ticket_no_se_mezcla_con_la_de_otro_conector() {
        let reg = vec![nota("12", TipoEvento::Estado, "Pasó a closed.", "2026-11-04T09:00:00Z"), Anotacion { conector: "github".into(), ..nota("12", TipoEvento::Estado, "Lo soltó.", "2026-11-05T09:00:00Z") }, Anotacion { conector: String::new(), ..nota("12", TipoEvento::Estado, "Viejo.", "2026-11-06T09:00:00Z") }];
        let t = Ticket::nuevo("12", "Uno");
        let textos = |c: &str| armar(&t, false, c, None, &reg).into_iter().map(|e| e.texto).collect::<Vec<_>>();
        assert_eq!(textos("gruv"), ["Pasó a closed."]);
        assert_eq!(textos("github"), ["Lo soltó."]);
        assert!(textos("jira").is_empty());
    }

    #[test]
    fn el_registro_conserva_lo_que_no_conoce_y_las_anotaciones_viejas_sin_conector() {
        let v = json!({ "version": 1, "nuevo": { "a": 1 }, "eventos": [
            { "ticket": "TCK-1", "tipo": "horas", "texto": "Sumó 1 h.", "futuro": [1, 2] },
            { "conector": "gruv", "ticket": "TCK-2", "tipo": "estado", "texto": "Lo soltó.", "autor": "Tomy", "fecha": "2026-11-04T09:00:00Z" }
        ] });
        let r = registro_desde_json(&v).unwrap();
        assert_eq!((r.eventos[0].conector.as_str(), r.eventos[1].conector.as_str()), ("", "gruv"));
        let de_vuelta = registro_a_json(&r);
        assert_eq!(de_vuelta["nuevo"], json!({ "a": 1 }));
        assert_eq!(de_vuelta["eventos"][0]["futuro"], json!([1, 2]));
        assert_eq!(de_vuelta["eventos"][1]["conector"], "gruv");
        assert_eq!(registro_desde_json(&de_vuelta).unwrap(), r);
    }

    #[test]
    fn el_registro_se_guarda_y_se_lee_del_disco_y_una_version_futura_no_se_pisa() {
        let dir = std::env::temp_dir().join(format!("sloth-tickets-actividad-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let ruta = dir.join("tickets-actividad.json");
        let avisos = Avisos::nuevo();
        assert!(cargar(&ruta, &avisos).eventos.is_empty());
        let r = Registro { eventos: vec![nota("TCK-1", TipoEvento::Horas, "Sumó 1 h.", "2026-11-04T09:00:00Z")], extra: Map::new() };
        assert!(guardar(&ruta, &r).unwrap());
        assert_eq!(cargar(&ruta, &avisos), r);
        let futuro = json!({ "version": 2, "eventos": [{ "ticket": "TCK-2", "tipo": "estado", "texto": "de otra app" }], "otro": true });
        std::fs::write(&ruta, futuro.to_string()).unwrap();
        assert_eq!(cargar(&ruta, &avisos).eventos.len(), 1);
        assert!(!guardar(&ruta, &r).unwrap());
        assert_eq!(serde_json::from_str::<Value>(&std::fs::read_to_string(&ruta).unwrap()).unwrap(), futuro);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
