use super::*;
use serde_json::json;
use std::sync::atomic::{AtomicU32, Ordering};

struct Entorno {
    raiz: PathBuf,
    home: PathBuf,
    cuenta: PathBuf,
}

impl Entorno {
    fn nuevo() -> Self {
        static N: AtomicU32 = AtomicU32::new(0);
        let raiz = std::env::temp_dir().join(format!("sloth-setup-rs-{}-{}", std::process::id(), N.fetch_add(1, Ordering::SeqCst)));
        let _ = fs::remove_dir_all(&raiz);
        let (home, cuenta) = (raiz.join("home"), raiz.join("cuenta"));
        fs::create_dir_all(home.join(".claude")).unwrap();
        fs::create_dir_all(&cuenta).unwrap();
        Entorno { raiz, home, cuenta }
    }

    fn setup(&self, rel: &str, contenido: &str) {
        let f = self.home.join(".claude").join(rel);
        fs::create_dir_all(f.parent().unwrap()).unwrap();
        fs::write(f, contenido).unwrap();
    }

    fn cuenta(&self) -> CuentaSetup<'_> {
        CuentaSetup { config_dir: &self.cuenta, share_setup: None }
    }

    fn sincronizar(&self, mcp: bool) -> SetupSyncReport {
        sincronizar_setup_compartido(&self.cuenta(), &self.home, mcp)
    }

    fn mcp_de_usuario(&self, v: &Value) {
        fs::write(self.home.join(".claude.json"), v.to_string()).unwrap();
    }

    fn json_de_cuenta(&self) -> Value {
        serde_json::from_str(&fs::read_to_string(self.cuenta.join(".claude.json")).unwrap()).unwrap()
    }
}

impl Drop for Entorno {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.raiz);
    }
}

fn v(xs: &[&str]) -> Vec<String> {
    xs.iter().map(|s| s.to_string()).collect()
}

#[test]
fn enlaza_las_carpetas_que_existen_y_copia_los_archivos() {
    let e = Entorno::nuevo();
    e.setup("skills/una/SKILL.md", "x");
    e.setup("hooks/h.sh", "y");
    e.setup("CLAUDE.md", "reglas");
    e.setup("statusline.py", "print(1)");
    let r = e.sincronizar(true);
    assert_eq!(r, SetupSyncReport { linked: v(&["skills", "hooks"]), copied: v(&["CLAUDE.md", "statusline.py"]), mcp_servers: vec![], skipped: vec![] });
    assert_eq!(fs::read_to_string(e.cuenta.join("skills/una/SKILL.md")).unwrap(), "x");
    assert_eq!(fs::read_to_string(e.cuenta.join("CLAUDE.md")).unwrap(), "reglas");
    assert!(!e.cuenta.join("agents").exists());
}

#[test]
fn volver_a_sincronizar_reconoce_los_enlaces_y_se_ve_lo_nuevo_al_instante() {
    let e = Entorno::nuevo();
    e.setup("skills/una/SKILL.md", "x");
    e.sincronizar(true);
    e.setup("skills/otra/SKILL.md", "z");
    assert_eq!(e.sincronizar(true).linked, v(&["skills"]));
    assert!(e.cuenta.join("skills/otra/SKILL.md").exists());
}

#[test]
fn no_pisa_una_carpeta_propia_de_la_cuenta() {
    let e = Entorno::nuevo();
    e.setup("agents/a.md", "tuyo");
    fs::create_dir_all(e.cuenta.join("agents")).unwrap();
    fs::write(e.cuenta.join("agents/b.md"), "de la cuenta").unwrap();
    let r = e.sincronizar(true);
    assert_eq!(r.skipped, v(&["agents (la cuenta ya tiene la suya)"]));
    assert!(r.linked.is_empty());
    assert!(e.cuenta.join("agents/b.md").exists() && !e.cuenta.join("agents/a.md").exists());
}

#[test]
fn un_enlace_roto_ocupa_el_nombre_y_no_se_pisa() {
    let e = Entorno::nuevo();
    e.setup("plugins/p.json", "{}");
    let viejo = e.raiz.join("viejo");
    fs::create_dir_all(&viejo).unwrap();
    crear_enlace_carpeta(&viejo, &e.cuenta.join("plugins")).unwrap();
    fs::remove_dir_all(&viejo).unwrap();
    assert_eq!(e.sincronizar(true).skipped, v(&["plugins (la cuenta ya tiene la suya)"]));
}

#[test]
fn sin_compartir_o_sin_carpetas_no_hace_nada() {
    let e = Entorno::nuevo();
    e.setup("skills/una/SKILL.md", "x");
    let sin = CuentaSetup { config_dir: &e.cuenta, share_setup: Some(false) };
    assert_eq!(sincronizar_setup_compartido(&sin, &e.home, true), SetupSyncReport::default());
    assert!(!e.cuenta.join("skills").exists());
    let fantasma = CuentaSetup { config_dir: &e.raiz.join("no-existe"), share_setup: Some(true) };
    assert_eq!(sincronizar_setup_compartido(&fantasma, &e.home, true), SetupSyncReport::default());
    fs::remove_dir_all(e.home.join(".claude")).unwrap();
    assert_eq!(e.sincronizar(true), SetupSyncReport::default());
}

#[test]
fn agrega_los_mcp_que_faltan_sin_pisar_los_de_la_cuenta() {
    let e = Entorno::nuevo();
    e.setup("CLAUDE.md", "x");
    e.mcp_de_usuario(&json!({ "mcpServers": { "uno": { "command": "a" }, "dos": { "command": "b" } }, "otra": 1 }));
    fs::write(e.cuenta.join(".claude.json"), r#"{"userID":"u","mcpServers":{"dos":{"command":"propio"}}}"#).unwrap();
    let r = e.sincronizar(true);
    assert_eq!(r.mcp_servers, v(&["dos", "uno"]));
    let j = e.json_de_cuenta();
    assert_eq!(j["mcpServers"]["dos"]["command"], "propio");
    assert_eq!(j["mcpServers"]["uno"]["command"], "a");
    assert_eq!(j["userID"], "u");
    assert!(j.get("otra").is_none());
}

#[test]
fn crea_el_claude_json_de_la_cuenta_si_no_existe() {
    let e = Entorno::nuevo();
    e.mcp_de_usuario(&json!({ "mcpServers": { "uno": { "command": "a" } } }));
    assert_eq!(e.sincronizar(true).mcp_servers, v(&["uno"]));
    assert_eq!(e.json_de_cuenta(), json!({ "mcpServers": { "uno": { "command": "a" } } }));
}

#[test]
fn si_no_falta_ninguno_no_reescribe_el_archivo() {
    let e = Entorno::nuevo();
    e.mcp_de_usuario(&json!({ "mcpServers": { "uno": {} } }));
    let propio = "{\"mcpServers\":{\"uno\":{}}}";
    fs::write(e.cuenta.join(".claude.json"), propio).unwrap();
    assert_eq!(e.sincronizar(true).mcp_servers, v(&["uno"]));
    assert_eq!(fs::read_to_string(e.cuenta.join(".claude.json")).unwrap(), propio);
}

#[test]
fn con_claude_abierto_no_escribe_los_mcp_y_lo_avisa() {
    let e = Entorno::nuevo();
    e.mcp_de_usuario(&json!({ "mcpServers": { "uno": {} } }));
    let r = e.sincronizar(false);
    assert_eq!(r.skipped, v(&["MCP (Claude está abierto con esta cuenta; se sincroniza al próximo arranque)"]));
    assert!(!e.cuenta.join(".claude.json").exists());
}

#[test]
fn un_claude_json_ilegible_de_la_cuenta_no_se_toca() {
    let e = Entorno::nuevo();
    e.mcp_de_usuario(&json!({ "mcpServers": { "uno": {} } }));
    for roto in ["{ roto", "[1]", r#"{"mcpServers":"texto"}"#] {
        fs::write(e.cuenta.join(".claude.json"), roto).unwrap();
        assert_eq!(e.sincronizar(true).skipped, v(&["MCP (.claude.json de la cuenta ilegible)"]), "{roto}");
        assert_eq!(fs::read_to_string(e.cuenta.join(".claude.json")).unwrap(), roto);
    }
}

#[test]
fn el_claude_json_del_usuario_puede_traer_bom_y_sin_mcp_no_se_hace_nada() {
    let e = Entorno::nuevo();
    fs::write(e.home.join(".claude.json"), "\u{feff}{\"mcpServers\":{\"uno\":{}}}").unwrap();
    assert_eq!(e.sincronizar(true).mcp_servers, v(&["uno"]));
    e.mcp_de_usuario(&json!({ "otra": 1 }));
    fs::remove_file(e.cuenta.join(".claude.json")).unwrap();
    assert_eq!(e.sincronizar(true), SetupSyncReport::default());
    assert!(!e.cuenta.join(".claude.json").exists());
}

#[test]
fn dejar_de_compartir_quita_solo_los_enlaces_hacia_el_setup() {
    let e = Entorno::nuevo();
    e.setup("skills/una/SKILL.md", "x");
    e.setup("agents/a.md", "y");
    e.sincronizar(true);
    fs::remove_dir_all(e.cuenta.join("agents")).unwrap();
    fs::create_dir_all(e.cuenta.join("agents")).unwrap();
    fs::write(e.cuenta.join("agents/propio.md"), "mio").unwrap();
    dejar_de_compartir(&e.cuenta(), &e.home).unwrap();
    assert!(!e.cuenta.join("skills").exists());
    assert!(e.cuenta.join("agents/propio.md").exists());
    assert!(e.home.join(".claude/skills/una/SKILL.md").exists(), "el setup original queda");
}

#[test]
fn base_settings_es_el_del_usuario_si_comparte_y_nada_si_no() {
    let e = Entorno::nuevo();
    assert_eq!(base_settings_para(&e.cuenta(), &e.home), Some(Map::new()));
    e.setup("settings.json", "\u{feff}{\"theme\":\"dark\"}");
    assert_eq!(base_settings_para(&e.cuenta(), &e.home).unwrap()["theme"], "dark");
    e.setup("settings.json", "[1]");
    assert_eq!(base_settings_para(&e.cuenta(), &e.home), Some(Map::new()));
    let sin = CuentaSetup { config_dir: &e.cuenta, share_setup: Some(false) };
    assert_eq!(base_settings_para(&sin, &e.home), None);
}

fn obj(v: Value) -> Map<String, Value> {
    v.as_object().unwrap().clone()
}

#[test]
fn las_listas_de_permisos_se_unen_con_la_base_primero_y_sin_duplicados() {
    let base = obj(json!({ "permissions": { "allow": ["Bash(ls)", "Read"], "deny": ["Bash(rm *)"], "ask": ["Edit"], "additionalDirectories": ["C:/a"] } }));
    let cuenta = obj(json!({ "permissions": {
        "allow": ["Read", "Bash(git status)", "Bash(git status)", "Bash(ls)"],
        "deny": ["Bash(sudo *)"],
        "ask": ["Edit", "Write"],
        "additionalDirectories": ["C:/b", "C:/a"]
    } }));
    let r = mezclar_base_con_cuenta(&base, &cuenta);
    assert_eq!(
        Value::Object(r.base),
        json!({ "permissions": {
            "allow": ["Bash(ls)", "Read", "Bash(git status)"],
            "deny": ["Bash(rm *)", "Bash(sudo *)"],
            "ask": ["Edit", "Write"],
            "additionalDirectories": ["C:/a", "C:/b"]
        } })
    );
    assert!(r.descartadas.is_empty());
}

#[test]
fn de_las_listas_de_la_cuenta_solo_entran_strings() {
    let base = obj(json!({ "permissions": { "allow": ["Read"] } }));
    let cuenta = obj(json!({ "permissions": { "allow": [null, 5, "", { "x": 1 }, ["Read"], "Write"], "deny": [1, null], "ask": "Edit" } }));
    let r = mezclar_base_con_cuenta(&base, &cuenta);
    assert_eq!(Value::Object(r.base), json!({ "permissions": { "allow": ["Read", "Write"] } }));
}

#[test]
fn la_base_vacia_recibe_solo_las_listas_de_la_cuenta() {
    let cuenta = obj(json!({ "permissions": { "allow": ["Read"], "defaultMode": "plan" }, "theme": "dark" }));
    let r = mezclar_base_con_cuenta(&Map::new(), &cuenta);
    assert_eq!(Value::Object(r.base), json!({ "permissions": { "allow": ["Read"] } }));
    assert_eq!(r.descartadas, v(&["permissions.defaultMode", "theme"]));
}

#[test]
fn todo_lo_que_no_es_una_lista_de_permisos_sale_de_la_base() {
    let base = obj(json!({ "model": "opus", "enabledPlugins": { "a": true }, "permissions": { "defaultMode": "default", "allow": ["Read"] } }));
    let cuenta = obj(json!({
        "model": "sonnet",
        "env": { "X": "1" },
        "apiKeyHelper": "x.sh",
        "enabledPlugins": { "b": true },
        "permissions": { "defaultMode": "bypassPermissions", "disableBypassPermissionsMode": "x", "allow": ["Read", "Write"] }
    }));
    let r = mezclar_base_con_cuenta(&base, &cuenta);
    let mut esperado = base.clone();
    esperado["permissions"]["allow"] = json!(["Read", "Write"]);
    assert_eq!(r.base, esperado);
    assert_eq!(r.descartadas, v(&["env", "apiKeyHelper", "permissions.disableBypassPermissionsMode"]));
}

#[test]
fn hooks_y_statusline_de_la_cuenta_no_pasan_y_no_se_anotan() {
    let base = obj(json!({ "hooks": { "Stop": [] }, "statusLine": { "type": "command", "command": "a" } }));
    let cuenta = obj(json!({ "hooks": { "Stop": [{ "x": 1 }] }, "statusLine": { "type": "command", "command": "b" } }));
    let r = mezclar_base_con_cuenta(&base, &cuenta);
    assert_eq!(r.base, base);
    assert!(r.descartadas.is_empty());
    let r = mezclar_base_con_cuenta(&Map::new(), &cuenta);
    assert!(r.base.is_empty() && r.descartadas.is_empty());
}

#[test]
fn una_cuenta_igual_a_la_base_no_descarta_nada_y_no_se_muta_nada() {
    let base = obj(json!({ "model": "opus", "permissions": { "allow": ["Read", "Bash(ls)"], "deny": [] } }));
    let cuenta = base.clone();
    let (base0, cuenta0) = (base.clone(), cuenta.clone());
    let r = mezclar_base_con_cuenta(&base, &cuenta);
    assert_eq!(r, BaseMezclada { base: base0.clone(), descartadas: vec![] });
    assert_eq!((base, cuenta), (base0, cuenta0));
}

#[test]
fn el_orden_de_la_mezcla_es_estable() {
    let base = obj(json!({ "permissions": { "allow": ["b", "a"] } }));
    let cuenta = obj(json!({ "permissions": { "allow": ["d", "c"] } }));
    let primera = mezclar_base_con_cuenta(&base, &cuenta);
    assert_eq!(primera.base["permissions"]["allow"], json!(["b", "a", "d", "c"]));
    assert_eq!(mezclar_base_con_cuenta(&primera.base, &cuenta), BaseMezclada { base: primera.base.clone(), descartadas: vec![] });
}

#[test]
fn el_settings_de_la_cuenta_se_lee_distinguiendo_falta_disco_y_formato() {
    let e = Entorno::nuevo();
    assert_eq!(leer_settings_cuenta(&e.cuenta), Ok(None));
    let f = e.cuenta.join("settings.json");
    fs::write(&f, "[1]").unwrap();
    assert_eq!(leer_settings_cuenta(&e.cuenta), Err(SettingsIlegible::Formato));
    fs::write(&f, "{ roto").unwrap();
    assert_eq!(leer_settings_cuenta(&e.cuenta), Err(SettingsIlegible::Formato));
    fs::write(&f, [0xff, 0xfe, 0x00]).unwrap();
    assert_eq!(leer_settings_cuenta(&e.cuenta), Err(SettingsIlegible::Formato));
    fs::write(&f, "\u{feff}{\"theme\":\"dark\"}").unwrap();
    assert_eq!(leer_settings_cuenta(&e.cuenta).unwrap().unwrap()["theme"], "dark");
    fs::remove_file(&f).unwrap();
    fs::create_dir(&f).unwrap();
    assert_eq!(leer_settings_cuenta(&e.cuenta), Err(SettingsIlegible::Io));
}

#[test]
fn la_base_de_la_cuenta_segun_lo_que_se_pudo_leer() {
    let base = obj(json!({ "model": "opus" }));
    let cuenta = obj(json!({ "model": "sonnet", "theme": "dark", "permissions": { "allow": ["Read"] } }));
    let b = base_de_cuenta(base.clone(), Ok(Some(cuenta)));
    assert_eq!(Value::Object(b.base.clone().unwrap()), json!({ "model": "opus", "permissions": { "allow": ["Read"] } }));
    assert_eq!(b.descartadas, v(&["theme"]));
    assert!(!b.roto);
    assert_eq!(base_de_cuenta(base.clone(), Ok(None)), BaseDeCuenta { base: Some(base.clone()), descartadas: vec![], roto: false });
    assert_eq!(base_de_cuenta(base.clone(), Err(SettingsIlegible::Formato)), BaseDeCuenta { base: Some(base.clone()), descartadas: vec![], roto: true });
    assert_eq!(base_de_cuenta(base, Err(SettingsIlegible::Io)), BaseDeCuenta { base: None, descartadas: vec![], roto: false });
}

#[test]
fn el_aviso_nombra_claves_cortas_y_solo_cuando_hay_algo_que_decir() {
    let sin = BaseDeCuenta { base: Some(Map::new()), descartadas: vec![], roto: false };
    assert_eq!(aviso_de_base("Trabajo", &sin), None);
    let con = BaseDeCuenta { descartadas: v(&["env", "theme"]), ..sin.clone() };
    assert_eq!(
        aviso_de_base("Trabajo", &con).unwrap(),
        "En la cuenta «Trabajo» había ajustes que no están en tu ~/.claude (env, theme): no se conservaron; quedaron en settings.json.sloth-prev."
    );
    let largas = BaseDeCuenta { descartadas: (0..10).map(|i| format!("{i}{}", "x".repeat(100))).collect(), ..sin.clone() };
    let t = aviso_de_base("T", &largas).unwrap();
    assert!(t.contains("y 2 más") && t.len() < 500, "{t}");
    let roto = BaseDeCuenta { roto: true, ..sin };
    assert!(aviso_de_base("T", &roto).unwrap().contains("no se entendía"));
}

#[test]
fn un_claude_md_editado_en_la_cuenta_se_respalda_antes_de_reemplazarlo() {
    let e = Entorno::nuevo();
    e.setup("CLAUDE.md", "reglas");
    let destino = e.cuenta.join("CLAUDE.md");
    fs::write(&destino, "lo que escribí en la cuenta").unwrap();
    assert_eq!(e.sincronizar(false).copied, v(&["CLAUDE.md"]));
    assert_eq!(fs::read_to_string(&destino).unwrap(), "reglas");
    assert_eq!(fs::read_to_string(e.cuenta.join("CLAUDE.md.sloth-bak")).unwrap(), "lo que escribí en la cuenta");
    fs::write(&destino, "otra edición").unwrap();
    e.sincronizar(false);
    assert_eq!(fs::read_to_string(e.cuenta.join("CLAUDE.md.sloth-bak")).unwrap(), "lo que escribí en la cuenta", "la primera no se pisa");
    assert_eq!(fs::read_to_string(e.cuenta.join("CLAUDE.md.sloth-prev")).unwrap(), "otra edición");
    assert_eq!(fs::read_to_string(&destino).unwrap(), "reglas");
}

#[test]
fn un_archivo_ya_igual_no_se_reescribe_ni_se_respalda() {
    let e = Entorno::nuevo();
    e.setup("statusline.py", "print(1)");
    e.sincronizar(false);
    let destino = e.cuenta.join("statusline.py");
    let antes = fs::metadata(&destino).unwrap().modified().unwrap();
    std::thread::sleep(std::time::Duration::from_millis(20));
    assert_eq!(e.sincronizar(false).copied, v(&["statusline.py"]));
    assert_eq!(fs::metadata(&destino).unwrap().modified().unwrap(), antes);
    let quedan: Vec<String> = fs::read_dir(&e.cuenta).unwrap().map(|x| x.unwrap().file_name().to_string_lossy().into_owned()).collect();
    assert_eq!(quedan, v(&["statusline.py"]), "sin respaldos ni tmp");
}

#[test]
fn interpretar_settings_distingue_que_no_esta_de_que_no_se_puede_leer() {
    use std::io::{Error, ErrorKind};
    assert_eq!(interpretar_settings_cuenta(Err(Error::from(ErrorKind::NotFound))), Ok(None));
    assert_eq!(interpretar_settings_cuenta(Err(Error::from(ErrorKind::PermissionDenied))), Err(SettingsIlegible::Io));
    assert_eq!(interpretar_settings_cuenta(Ok(b"{\"a\":\"\xff\"}".to_vec())), Err(SettingsIlegible::Formato));
    assert_eq!(interpretar_settings_cuenta(Ok(br#"{"a":1}"#.to_vec())).unwrap().unwrap()["a"], json!(1));
}
