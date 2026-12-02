//! «Mover espacio a otra cuenta». Es siempre manual: Sloth no cambia de cuenta solo. La conversación de Claude se
//! copia a la carpeta de la cuenta destino y la terminal arranca una vez con `claude --resume <id>`; los archivos del
//! proyecto no se tocan. Es del núcleo porque cambia la cuenta del espacio, cierra y reabre su terminal y escribe el
//! resumen en el primer `SessionStart`. Lo puro está en `sloth_core::features::move_account`.
use super::arranque::ahora_ms;
use super::Nucleo;
use serde_json::{json, Map, Value};
use sloth_core::agent_machine::EstadoAgente;
use sloth_core::cuentas::estado_de_cuenta;
use sloth_core::daemon_protocolo::HookEventPayload;
use sloth_core::features::celular::core::LIMITES_ARCHIVO;
use sloth_core::features::move_account::{armar_resumen, carpeta_proyecto, copiar_conversacion, sanear_resumen, ultima_sesion, EntradaResumen};
use sloth_core::git_ops::change_count;
use sloth_core::git_run::{Git, ProcesoEjecutor};
use sloth_core::proveedores::motivo_sin_capacidad;
use sloth_core::relevo::{proponer_relevo, relevo_activo, CuentaRelevo, TEXTO_RELEVO};
use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::sync::{Mutex, MutexGuard};
use std::time::Duration;

pub const NOMBRE: &str = "move-account";

/// Un `sloth-limites.json` más grande que esto no es de la statusline: se ignora en vez de leerlo entero.
const MAX_LIMITES_BYTES: u64 = 64 * 1024;
const ESPERA_RESUMEN_MS: u64 = 10 * 60 * 1000;
/// Pegado entre corchetes: Claude Code recibe el texto de varias líneas sin enviarlo a mitad.
const PEGADO_INICIO: &str = "\x1b[200~";
const PEGADO_FIN: &str = "\x1b[201~";
const ESPERA_PEGADO_MS: u64 = 1500;
/// El Enter va aparte, después de que el pegado llegó.
const ESPERA_ENTER_MS: u64 = 300;

#[derive(Default)]
pub struct MoverCuenta {
    /// Resumen pendiente por espacio, con su vencimiento: se escribe en el primer SessionStart si llega a tiempo.
    resumenes: Mutex<HashMap<String, (String, u64)>>,
    moviendo: Mutex<HashSet<String>>,
}

/// Suelta la marca de «se está moviendo» pase lo que pase.
struct Moviendo<'a>(&'a MoverCuenta, String);

impl Drop for Moviendo<'_> {
    fn drop(&mut self) {
        self.0.moviendo().remove(&self.1);
    }
}

fn es_id(v: &Value) -> Option<&str> {
    v.as_str().filter(|s| !s.is_empty() && s.encode_utf16().count() <= 100)
}

fn texto<'a>(v: &'a Value, k: &str) -> &'a str {
    v.get(k).and_then(Value::as_str).unwrap_or_default()
}

/// Mover copia y retoma conversaciones de Claude: si la cuenta es de otro agente, se rechaza.
fn sin_mover(n: &Nucleo, cuenta: &str) -> Result<(), String> {
    match n.cuenta(cuenta).and_then(|c| motivo_sin_capacidad(&c, "moverCuenta")) {
        Some(motivo) => Err(motivo),
        None => Ok(()),
    }
}

fn espacio_que_se_puede_mover(n: &Nucleo, id: &Value) -> Result<Value, String> {
    let id = es_id(id).ok_or("Espacio inválido.")?;
    let ws = n.espacio(id).ok_or("Ese espacio ya no existe.")?;
    sin_mover(n, texto(&ws, "accountId"))?;
    Ok(ws)
}

/// Lo que dejó la statusline en la carpeta de la cuenta; ilegible o desmesurado cuenta como «sin datos».
fn leer_limites_de(cuenta: &Value) -> Option<String> {
    let archivo = Path::new(texto(cuenta, "configDir")).join(LIMITES_ARCHIVO);
    std::fs::metadata(&archivo).ok().filter(|m| m.len() <= MAX_LIMITES_BYTES)?;
    std::fs::read_to_string(archivo).ok()
}

/// Sin daemon no hay terminal viva que cerrar: al reabrir el panel la UI la arranca (o muestra el error).
fn cerrar_terminal(n: &Nucleo, id: &str) -> Result<(), String> {
    match n.matar(id) {
        Err(e) if n.terminales_si_hay().is_none() => {
            sloth_core::logger_global::aviso(NOMBRE, &format!("sin terminales para cerrar «{id}»: {e}"));
            Ok(())
        }
        r => r,
    }
}

fn reiniciar_terminal(n: &Nucleo, id: &str) -> Result<(), String> {
    cerrar_terminal(n, id)?;
    n.ui("ui:command", &[json!({ "type": "restart-pane", "id": id })]);
    Ok(())
}

impl MoverCuenta {
    fn moviendo(&self) -> MutexGuard<'_, HashSet<String>> {
        self.moviendo.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn resumenes(&self) -> MutexGuard<'_, HashMap<String, (String, u64)>> {
        self.resumenes.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Texto inicial del resumen, armado con datos reales del espacio (la persona lo edita).
    pub fn resumen(&self, n: &Nucleo, ws: &Value) -> Result<Value, String> {
        let ws = espacio_que_se_puede_mover(n, ws)?;
        let cwd = texto(&ws, "cwd");
        let changes = change_count(&Git::new(ProcesoEjecutor), cwd).ok().flatten().map_or(-1, |c| c as i64);
        let text = armar_resumen(&EntradaResumen { name: texto(&ws, "name"), cwd, branch: ws.get("branch").and_then(Value::as_str), changes });
        Ok(json!({ "text": text }))
    }

    /// ¿El espacio tiene una conversación en su cuenta actual? Solo mira nombres de archivo.
    pub fn mirar(&self, n: &Nucleo, ws: &Value) -> Result<Value, String> {
        let ws = espacio_que_se_puede_mover(n, ws)?;
        let hay = n.cuenta(texto(&ws, "accountId")).and_then(|c| ultima_sesion(&carpeta_proyecto(Path::new(texto(&c, "configDir")), texto(&ws, "cwd")))).is_some();
        Ok(json!({ "hasConversation": hay }))
    }

    /// ¿Conviene proponer pasar el espacio a otra cuenta porque la suya llegó al límite? Solo propone: no mueve nada, y
    /// el texto que se escribe después es siempre `TEXTO_RELEVO`.
    pub fn relevo(&self, n: &Nucleo, ws: &Value) -> Result<Value, String> {
        let ws_id = es_id(ws).ok_or("Datos inválidos.")?;
        let sin_oferta = Ok(json!({ "offer": null }));
        if !relevo_activo(&Value::Object(n.ajustes())) {
            return sin_oferta;
        }
        let Some(ws) = n.espacio(ws_id) else { return sin_oferta };
        if matches!(n.estado_de_agente(ws_id).map(|e| e.estado), Some(EstadoAgente::Working | EstadoAgente::Waiting | EstadoAgente::Exited)) {
            return sin_oferta;
        }
        let cuentas: Vec<Value> = n.store().accounts().iter().filter(|c| motivo_sin_capacidad(c, "moverCuenta").is_none()).cloned().collect();
        let datos: Vec<(&Value, Option<String>, bool)> = cuentas
            .iter()
            .map(|c| (c, leer_limites_de(c), Path::new(texto(c, "configDir")).exists() && estado_de_cuenta(c)["loggedIn"] == Value::Bool(true)))
            .collect();
        let en_relevo: Vec<CuentaRelevo> = datos.iter().map(|(c, l, sesion)| CuentaRelevo { id: texto(c, "id"), etiqueta: texto(c, "label"), sesion: *sesion, limites: l.as_deref() }).collect();
        let Some(actual) = en_relevo.iter().find(|c| c.id == texto(&ws, "accountId")) else { return sin_oferta };
        let Some(r) = proponer_relevo(actual, &en_relevo, ahora_ms() as i64) else { return sin_oferta };
        Ok(json!({ "offer": {
            "from": r.desde, "toId": r.hasta_id, "toLabel": r.hasta_etiqueta, "usedPct": r.uso_pct, "resetsAt": r.reinicia_en,
            "autoStart": ws.get("autoStartClaude") == Some(&Value::Bool(true)), "text": TEXTO_RELEVO,
        } }))
    }

    /// `conservar` en false: seguir sin copiar la conversación (arranca de cero, con el resumen si hay). Se usa tras un
    /// fallo de copia que la persona eligió ignorar.
    pub fn mover(&self, n: &Nucleo, ws: &Value, destino: &Value, resumen: &Value, conservar: &Value) -> Result<Value, String> {
        let (Some(ws_id), Some(to_id)) = (es_id(ws), es_id(destino)) else { return Err("Datos inválidos.".into()) };
        let text = if resumen.is_null() { None } else { Some(sanear_resumen(resumen)?) };
        let ws = n.espacio(ws_id).ok_or("Ese espacio ya no existe.")?;
        let to = n.cuenta(to_id).ok_or("Esa cuenta ya no existe.")?;
        if texto(&ws, "accountId") == to_id {
            return Err("El espacio ya usa esa cuenta.".into());
        }
        sin_mover(n, texto(&ws, "accountId"))?;
        sin_mover(n, to_id)?;
        let etiqueta = texto(&to, "label");
        if !Path::new(texto(&to, "configDir")).exists() {
            return Err(format!("Falta la carpeta de la cuenta «{etiqueta}»."));
        }
        if estado_de_cuenta(&to)["loggedIn"] != Value::Bool(true) {
            return Err(format!("La cuenta «{etiqueta}» no tiene sesión iniciada."));
        }
        // Con el store en solo lectura no se llega a cerrar la terminal: el cambio de cuenta no se guardaría.
        n.store().exigir_escritura()?;
        if !self.moviendo().insert(ws_id.to_string()) {
            return Err("Ese espacio ya se está moviendo.".into());
        }
        let _marca = Moviendo(self, ws_id.to_string());
        // Guarda real: no se corta a Claude mientras trabaja o espera una respuesta.
        if matches!(n.estado_de_agente(ws_id).map(|e| e.estado), Some(EstadoAgente::Working | EstadoAgente::Waiting)) {
            return Err("Claude está trabajando. Esperá a que termine o movelo cuando esté libre.".into());
        }
        self.mover_ya(n, &ws, &to, text.filter(|t| !t.is_empty()), conservar.as_bool() != Some(false))
    }

    fn mover_ya(&self, n: &Nucleo, ws: &Value, to: &Value, text: Option<String>, conservar: bool) -> Result<Value, String> {
        let (id, nombre, cwd, to_id) = (texto(ws, "id"), texto(ws, "name"), texto(ws, "cwd"), texto(to, "id"));
        let from = n.cuenta(texto(ws, "accountId"));
        // Primero se cierra la terminal: así la conversación no cambia mientras se copia.
        cerrar_terminal(n, id)?;

        let mut sesion = None;
        if let (true, Some(from)) = (conservar, &from) {
            let desde = Path::new(texto(from, "configDir"));
            let copia = ultima_sesion(&carpeta_proyecto(desde, cwd)).map(|s| copiar_conversacion(desde, Path::new(texto(to, "configDir")), cwd, &s.session_id, ahora_ms() as i64).map(|_| s.session_id)).transpose();
            match copia {
                Ok(s) => sesion = s,
                Err(e) => {
                    sloth_core::logger_global::info(NOMBRE, &format!("no se pudo copiar la conversación de «{nombre}»: {e}"));
                    // La cuenta no cambió: se vuelve a abrir la terminal como estaba.
                    reiniciar_terminal(n, id)?;
                    return Ok(json!({ "ok": false, "copyFailed": true, "message": "No se pudo copiar la conversación a la otra cuenta. El espacio sigue con la cuenta anterior." }));
                }
            }
        }

        let mut parche = Map::new();
        parche.insert("accountId".into(), json!(to_id));
        n.cambiar(|s| s.update_workspace(id, &parche))?.ok_or("Ese espacio ya no existe.")?;
        // Solo se retoma sola si el espacio arranca Claude al abrirse (respeta «Arrancar Claude»).
        let retoma = sesion.as_deref().filter(|_| ws.get("autoStartClaude") == Some(&Value::Bool(true)));
        match retoma {
            Some(s) => n.cuentas.retomar_una_vez(id, to_id, s),
            None => n.cuentas.no_retomar(id),
        }
        match &text {
            Some(t) => self.resumenes().insert(id.to_string(), (t.clone(), ahora_ms() + ESPERA_RESUMEN_MS)),
            None => self.resumenes().remove(id),
        };

        n.cuentas.preparar(n, to);
        n.ui("ui:command", &[json!({ "type": "reload" })]);
        reiniciar_terminal(n, id)?;
        let desde = from.as_ref().map_or("?", |f| texto(f, "label"));
        let extra = format!("{}{}", retoma.map(|s| format!(" (retoma {s})")).unwrap_or_default(), if text.is_some() { " (con resumen)" } else { "" });
        sloth_core::logger_global::info(NOMBRE, &format!("«{nombre}» pasó de {desde} a {}{extra}", texto(to, "label")));
        Ok(json!({ "ok": true, "resumed": retoma.is_some(), "summary": text.is_some() }))
    }

    /// El resumen pendiente del espacio si todavía no venció; se gasta al tomarlo.
    pub fn tomar_resumen(&self, ws: &str, ahora: u64) -> Option<String> {
        let (t, hasta) = self.resumenes().remove(ws)?;
        (ahora <= hasta).then_some(t)
    }

    /// Cuando Claude arranca en un espacio con un resumen pendiente, lo escribe en su terminal.
    pub fn al_hook(&self, n: &Nucleo, p: &HookEventPayload) {
        if p.event != "SessionStart" {
            return;
        }
        let Some(t) = self.tomar_resumen(&p.ws, ahora_ms()) else { return };
        let (ws, nucleo) = (p.ws.clone(), n.yo.clone());
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(ESPERA_PEGADO_MS));
            let Some(n) = nucleo.upgrade() else { return };
            n.escribir_crudo(&ws, &format!("{PEGADO_INICIO}{t}{PEGADO_FIN}"));
            drop(n);
            std::thread::sleep(Duration::from_millis(ESPERA_ENTER_MS));
            if let Some(n) = nucleo.upgrade() {
                n.escribir_crudo(&ws, "\r");
            }
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn el_resumen_se_toma_una_vez_y_solo_si_no_vencio() {
        let m = MoverCuenta::default();
        m.resumenes().insert("w1".into(), ("hola".into(), 1_000));
        assert_eq!(m.tomar_resumen("w1", 1_000).as_deref(), Some("hola"));
        assert_eq!(m.tomar_resumen("w1", 1_000), None, "se gasta");
        m.resumenes().insert("w1".into(), ("tarde".into(), 1_000));
        assert_eq!(m.tomar_resumen("w1", 1_001), None, "vencido");
        assert!(m.resumenes().is_empty(), "el vencido también se descarta");
    }

    #[test]
    fn los_ids_tienen_que_ser_texto_corto_y_no_vacio() {
        assert_eq!(es_id(&json!("w1")), Some("w1"));
        assert_eq!(es_id(&json!("x".repeat(100))).map(str::len), Some(100));
        for mal in [json!(""), json!("x".repeat(101)), json!(5), json!(null)] {
            assert_eq!(es_id(&mal), None, "{mal}");
        }
    }

    #[test]
    fn la_marca_de_moviendo_se_suelta_al_terminar() {
        let m = MoverCuenta::default();
        m.moviendo().insert("w1".into());
        drop(Moviendo(&m, "w1".into()));
        assert!(m.moviendo().is_empty());
    }
}
