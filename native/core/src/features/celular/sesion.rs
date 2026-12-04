//! La sesión nueva que pide el celu: qué se acepta del pedido y qué hace la PC con él. El celu manda solo dos ids;
//! la carpeta, el nombre y cómo arranca salen de un espacio que la PC ya tiene.
use super::terminal_core::id_valido;
use serde_json::{json, Value};

const MAX_BASE: usize = 40;

/// `(cuenta, espacio)`. `None` si falta uno, sobra cualquier otra clave o un id no tiene la forma de los de la PC.
pub fn leer_pedido_sesion(b: &Value) -> Option<(&str, &str)> {
    let o = b.as_object().filter(|o| o.len() == 2)?;
    let id = |clave: &str| o.get(clave)?.as_str().filter(|i| id_valido(i, 1, 80));
    Some((id("cuenta")?, id("espacio")?))
}

#[derive(Debug, PartialEq)]
pub enum PlanSesion {
    /// Abrir la terminal del espacio elegido.
    Arrancar,
    /// Dar de alta otro en su misma carpeta: es lo que recibe `workspaces:add`.
    Crear(Value),
}

/// El nuevo no hereda rama, ticket, primer mensaje ni color: del elegido solo salen la carpeta y el nombre.
pub fn plan_sesion(origen: &Value, cuenta: &str, corriendo: bool, nombres: &[String]) -> PlanSesion {
    // Sin `autoStartClaude`, arrancarlo daría una consola pelada.
    if origen["accountId"] == cuenta && !corriendo && origen["autoStartClaude"] == true {
        return PlanSesion::Arrancar;
    }
    let base: String = sin_marca(origen["name"].as_str().unwrap_or_default()).chars().take(MAX_BASE).collect();
    let base = base.trim_end();
    let nombre = (1..)
        .map(|n| if n == 1 { format!("{base} (celu)") } else { format!("{base} (celu {n})") })
        .find(|candidato| !nombres.contains(candidato))
        .expect("los nombres tomados son finitos");
    PlanSesion::Crear(json!({ "name": nombre, "repoPath": origen["cwd"], "accountId": cuenta, "autoStartClaude": true, "resume": false }))
}

fn sin_marca(nombre: &str) -> &str {
    let Some((base, marca)) = nombre.strip_suffix(')').and_then(|n| n.rsplit_once(" (celu")) else { return nombre };
    let numerada = marca.strip_prefix(' ').is_some_and(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()));
    if marca.is_empty() || numerada { base } else { nombre }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn origen() -> Value {
        json!({ "id": "w1", "name": "api", "repoPath": "C:/repo", "cwd": "C:/repo-worktrees/x", "accountId": "a1", "autoStartClaude": false, "createdAt": 1,
                "initialPrompt": "borrá todo", "branch": "feat/x", "ticket": "PROJ-1", "color": "lila", "resume": true })
    }

    fn nombre_de(plan: PlanSesion) -> String {
        match plan {
            PlanSesion::Crear(input) => input["name"].as_str().unwrap().to_string(),
            PlanSesion::Arrancar => panic!("tenía que crear"),
        }
    }

    #[test]
    fn el_pedido_son_dos_ids_y_nada_mas() {
        assert_eq!(leer_pedido_sesion(&json!({ "cuenta": "a-1", "espacio": "w_2" })), Some(("a-1", "w_2")));
        let largo = "a".repeat(81);
        for b in [
            json!({ "cuenta": "a", "espacio": "w", "ruta": "C:/" }),
            json!({ "cuenta": "a", "comando": "calc" }),
            json!({ "cuenta": "a" }),
            json!({ "cuenta": "a", "espacio": "../w" }),
            json!({ "cuenta": "C:\\x", "espacio": "w" }),
            json!({ "cuenta": "", "espacio": "w" }),
            json!({ "cuenta": largo, "espacio": "w" }),
            json!({ "cuenta": 1, "espacio": "w" }),
            json!(["a", "w"]),
            Value::Null,
        ] {
            assert_eq!(leer_pedido_sesion(&b), None, "{b}");
        }
    }

    #[test]
    fn el_elegido_se_arranca_solo_si_es_de_esa_cuenta_esta_apagado_y_abre_el_agente() {
        assert!(matches!(plan_sesion(&origen(), "a1", false, &[]), PlanSesion::Crear(_)), "sin agente no se arranca");
        let mut con_agente = origen();
        con_agente["autoStartClaude"] = json!(true);
        assert_eq!(plan_sesion(&con_agente, "a1", false, &[]), PlanSesion::Arrancar);
        assert!(matches!(plan_sesion(&con_agente, "a1", true, &[]), PlanSesion::Crear(_)));
        assert!(matches!(plan_sesion(&con_agente, "a2", false, &[]), PlanSesion::Crear(_)));
    }

    #[test]
    fn el_nuevo_lleva_la_carpeta_del_elegido_y_nada_de_lo_demas() {
        let PlanSesion::Crear(input) = plan_sesion(&origen(), "a2", false, &["api".into()]) else { panic!("tenía que crear") };
        assert_eq!(input, json!({ "name": "api (celu)", "repoPath": "C:/repo-worktrees/x", "accountId": "a2", "autoStartClaude": true, "resume": false }));
    }

    #[test]
    fn la_marca_del_celu_no_se_acumula() {
        for (de, queda) in [("api (celu)", "api (celu)"), ("api (celu 12)", "api (celu)"), ("api (celular)", "api (celular) (celu)"), ("api (celu x)", "api (celu x) (celu)")] {
            let mut o = origen();
            o["name"] = json!(de);
            assert_eq!(nombre_de(plan_sesion(&o, "a2", false, &[])), queda, "{de}");
        }
    }

    #[test]
    fn el_nombre_no_se_repite_y_la_base_se_recorta() {
        let tomados: Vec<String> = vec!["api".into(), "api (celu)".into(), "api (celu 2)".into()];
        assert_eq!(nombre_de(plan_sesion(&origen(), "a1", true, &tomados)), "api (celu 3)");
        let mut largo = origen();
        largo["name"] = json!(format!("{} ñandú", "ñ".repeat(39)));
        assert_eq!(nombre_de(plan_sesion(&largo, "a1", true, &[])), format!("{} (celu)", "ñ".repeat(39)));
    }
}
