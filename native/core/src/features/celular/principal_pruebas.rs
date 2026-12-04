use super::*;
use crate::features::celular::adjuntos::{Subida, TipoAdjunto};
use crate::features::celular::contexto::{CuentaInfo, FotoTerminal};
use crate::features::celular::core::{AgenteEstado, EspacioEntrada, InterfazRed, LimitesLeidos, PedidoPendiente};
use crate::features::celular::pruebas::{carpeta_temporal, clave_de};
use crate::features::chat::http::pruebas::{json_resp, HttpFalso};
use crate::features::chat::principal::SesionChat;
use crate::features::dictado_core::encode_wav;
use crate::usage::UsoCuenta;
use std::sync::atomic::{AtomicBool, Ordering};

#[derive(Default)]
struct Falso {
    logs: Mutex<Vec<String>>,
    cambios: Mutex<Vec<CelularVista>>,
    eventos: Mutex<Vec<(String, Value)>>,
    redes: Mutex<Vec<(String, Vec<InterfazRed>)>>,
    pedidos: Mutex<Vec<PedidoPendiente>>,
    respondidos: Mutex<Vec<(String, Decision)>>,
    viva: AtomicBool,
    escrito: Mutex<Vec<String>>,
    enfocada: AtomicBool,
    /// El tamaño de la PC; `None` = 120x30.
    pc: Mutex<Option<(u32, u32)>>,
    tamanos: Mutex<Vec<(u32, u32)>>,
    /// Lo que contesta el dictado; `None` = falla.
    dictado: Mutex<Option<String>>,
    /// Corre una vez, mientras se transcribe.
    al_transcribir: Mutex<Option<Box<dyn FnOnce() + Send>>>,
    dictado_ocupado: AtomicBool,
    adjuntos: Mutex<Option<PathBuf>>,
    /// Las aperturas que llegaron a la app, `(cuenta, espacio)`.
    abiertas: Mutex<Vec<(String, String)>>,
    /// Corre una vez, mientras se abre una sesión.
    al_abrir: Mutex<Option<Box<dyn FnOnce() + Send>>>,
    /// Con esto, abrir falla con este texto.
    falla_al_abrir: Mutex<Option<String>>,
}

impl ContextoCelular for Falso {
    fn log(&self, t: &str) {
        self.logs.lock().unwrap().push(t.into());
    }
    fn emitir_cambio(&self, v: &CelularVista) {
        self.cambios.lock().unwrap().push(v.clone());
    }
    fn emitir(&self, e: &str, d: Value) {
        self.eventos.lock().unwrap().push((e.into(), d));
    }
    fn cuentas(&self) -> Vec<CuentaInfo> {
        vec![CuentaInfo { id: "a1".into(), label: "Personal".into(), config_dir: "no-existe".into(), limites_por_statusline: true, agente: "Claude".into() }, CuentaInfo { id: "cx".into(), label: "Codex".into(), config_dir: "x".into(), limites_por_statusline: false, agente: "Codex".into() }]
    }
    fn espacios(&self) -> Vec<EspacioEntrada> {
        vec![EspacioEntrada { id: "w1".into(), name: "web".into(), account_id: "a1".into() }]
    }
    fn nombre_espacio(&self, id: &str) -> Option<String> {
        (id == "w1").then(|| "web".into())
    }
    fn agentes(&self) -> HashMap<String, AgenteEstado> {
        HashMap::from([("w1".into(), AgenteEstado { state: "working".into(), detail: None, at: 5 })])
    }
    fn uso_reciente(&self) -> HashMap<String, UsoCuenta> {
        HashMap::new()
    }
    fn escanear_uso(&self) -> Result<HashMap<String, UsoCuenta>, String> {
        Err("sin disco".into())
    }
    fn limites_del_agente(&self, cuenta: &str) -> Option<LimitesLeidos> {
        (cuenta == "cx").then(|| LimitesLeidos { cinco_horas: None, semana: None, at: Some(7) })
    }
    fn pedidos_pendientes(&self) -> Vec<PedidoPendiente> {
        self.pedidos.lock().unwrap().clone()
    }
    fn responder_permiso(&self, id: &str, d: Decision) -> Result<(), String> {
        let mut p = self.pedidos.lock().unwrap();
        let i = p.iter().position(|x| x.id == id).ok_or("Ese permiso ya no está pendiente.")?;
        p.remove(i);
        self.respondidos.lock().unwrap().push((id.into(), d));
        Ok(())
    }
    fn terminal_viva(&self, id: &str) -> bool {
        id == "w1" && self.viva.load(Ordering::SeqCst)
    }
    fn foto_terminal(&self, _: &str) -> Result<FotoTerminal, String> {
        Ok(FotoTerminal { chunks: vec![PtyChunk { seq: 1, data: "hola\r\n".into() }], hasta: 1 })
    }
    fn escribir_pty(&self, _: &str, t: &str) {
        self.escrito.lock().unwrap().push(t.into());
    }
    fn tam_pty(&self, _: &str) -> Option<(u32, u32)> {
        self.pc.lock().unwrap().or(Some((120, 30)))
    }
    fn redimensionar_pty(&self, _: &str, cols: u32, rows: u32) {
        self.tamanos.lock().unwrap().push((cols, rows));
    }
    fn interfaces_de_red(&self) -> Vec<(String, Vec<InterfazRed>)> {
        self.redes.lock().unwrap().clone()
    }
    fn leer_icono(&self, _: Option<&str>) -> Option<Vec<u8>> {
        None
    }
    fn xterm(&self) -> Option<(String, String)> {
        None
    }
    fn ventana_enfocada(&self) -> bool {
        self.enfocada.load(Ordering::SeqCst)
    }
    fn no_molestar(&self) -> bool {
        false
    }
    fn sesion_chat(&self) -> Option<SesionChat> {
        None
    }
    fn transcribir(&self, _: &[u8]) -> Result<String, String> {
        let durante = self.al_transcribir.lock().unwrap().take();
        if let Some(f) = durante {
            f();
        }
        if self.dictado_ocupado.load(Ordering::SeqCst) {
            return Err(crate::features::celular::contexto::DICTADO_OCUPADO.into());
        }
        self.dictado.lock().unwrap().clone().ok_or_else(|| "No se pudo dictar.".into())
    }
    fn carpeta_adjuntos(&self) -> Option<PathBuf> {
        self.adjuntos.lock().unwrap().clone()
    }
    fn abrir_sesion(&self, cuenta: &str, espacio: &str) -> Result<(String, String), String> {
        self.abiertas.lock().unwrap().push((cuenta.into(), espacio.into()));
        let durante = self.al_abrir.lock().unwrap().take();
        if let Some(f) = durante {
            f();
        }
        match self.falla_al_abrir.lock().unwrap().clone() {
            Some(e) => Err(e),
            None => Ok((espacio.into(), "web".into())),
        }
    }
}

fn armar(nombre: &str, http: Arc<HttpFalso>) -> (Celular, Arc<Falso>, PathBuf) {
    let carpeta = carpeta_temporal(nombre);
    let ctx = Arc::new(Falso::default());
    let mut o = Opciones::nuevas(carpeta.clone());
    o.http = http;
    o.fabrica = Some(Arc::new(|_| panic!("sin sesión del chat no se abre el canal remoto")));
    (Celular::nuevo(ctx.clone(), o), ctx, carpeta)
}

fn sin_red() -> Arc<HttpFalso> {
    HttpFalso::nuevo(|_| unreachable!("no va a la red"))
}

fn guardado(carpeta: &std::path::Path) -> Value {
    serde_json::from_str(&std::fs::read_to_string(carpeta.join("celular.json")).unwrap()).unwrap()
}

#[test]
fn al_crearla_guarda_la_configuracion_nueva_apagada() {
    let (c, _ctx, carpeta) = armar("nueva", sin_red());
    let g = guardado(&carpeta);
    assert_eq!((g["version"].clone(), g["encendido"].clone(), g["puerto"].clone()), (json!(2), json!(false), json!(c.vista().puerto)));
    assert!(g["clave"].as_str().is_some_and(|k| k.len() == 43));
    assert!(g["ntfy"]["tema"].as_str().is_some_and(|t| t.starts_with("sloth-") && t.len() == 30));
    let v = c.vista();
    assert!(!v.encendido && !v.escuchando && v.enlace.is_none());
    assert_eq!(v.remoto.estado, EstadoRemoto::Apagado);
}

#[test]
fn encender_sin_red_de_casa_lo_dice_y_queda_prendido_para_reintentar() {
    let (c, ctx, carpeta) = armar("sin-red", sin_red());
    let v = c.encender(&json!(true)).unwrap();
    assert_eq!(v.error.as_deref(), Some("No encontré la red de casa. Conectá la PC al Wi-Fi (o por cable al mismo router que el celu)."));
    assert!(v.encendido && !v.escuchando, "no es un error del puerto: sigue prendido y revisa la IP");
    assert_eq!(guardado(&carpeta)["encendido"], true);
    assert!(!ctx.cambios.lock().unwrap().is_empty(), "avisa a la UI");
    assert_eq!(c.encender(&json!("si")).unwrap_err(), VALOR_INVALIDO);
    assert_eq!(c.puerto(&json!(80)).unwrap_err(), "El puerto tiene que ser un número entre 1024 y 65535.");
    c.detener();
}

#[test]
fn una_ip_que_no_es_de_esta_pc_no_abre_y_lo_explica() {
    let (c, ctx, _) = armar("ip-ajena", sin_red());
    // Una IP que esta PC no tiene: nunca abre, así que la prueba no deja puertos abiertos.
    *ctx.redes.lock().unwrap() = vec![("Wi-Fi".into(), vec![InterfazRed { address: "10.255.255.254".into(), v4: true, internal: false }])];
    let v = c.encender(&json!(true)).unwrap();
    assert_eq!(v.ip.as_deref(), Some("10.255.255.254"));
    assert!(v.error.as_deref().is_some_and(|e| e.starts_with("No pude abrir el servidor: ")), "{:?}", v.error);
    c.detener();
}

#[test]
fn los_interruptores_validan_y_guardan() {
    let (c, _ctx, carpeta) = armar("interruptores", sin_red());
    assert!(c.terminal(&json!(true)).unwrap().terminal);
    assert!(c.aprobar(&json!(true)).unwrap().aprobar);
    assert!(c.remoto(&json!({ "aprobar": true })).unwrap().remoto.aprobar);
    assert!(!c.aprobar(&json!(false)).unwrap().remoto.aprobar, "sin aprobar en casa no se aprueba desde afuera");
    assert_eq!(c.remoto(&json!({ "aprobar": true })).unwrap_err(), "Primero prendé “Aprobar desde el celu”.");
    assert_eq!(c.remoto(&json!({ "encendido": 1 })).unwrap_err(), VALOR_INVALIDO);
    let v = c.remoto(&json!({ "encendido": true })).unwrap();
    assert_eq!((v.remoto.encendido, v.remoto.estado, v.remoto.enlace.clone()), (true, EstadoRemoto::SinChat, None), "sin sesión del chat no hay enlace");
    assert_eq!(c.tailscale_https(&json!("http://x.ts.net")).unwrap_err(), "Tiene que ser la dirección que da Tailscale: https://<tu-pc>.<tu-tailnet>.ts.net");
    assert_eq!(c.tailscale_https(&json!("https://pc.tail1.ts.net/")).unwrap().tailscale.https.as_deref(), Some("https://pc.tail1.ts.net"));
    assert_eq!(c.tailscale_https(&json!("")).unwrap().tailscale.https, None);
    let antes = guardado(&carpeta)["clave"].clone();
    c.regenerar();
    assert_ne!(guardado(&carpeta)["clave"], antes);
    let g = guardado(&carpeta);
    assert_eq!((g["terminal"].clone(), g["remoto"]["encendido"].clone()), (json!(true), json!(true)));
    assert!(c.remoto_regenerar(&json!({ "cerrarOtras": "x" })).is_err());
    let secreto = g["remoto"]["secreto"].clone();
    assert_eq!(c.remoto_regenerar(&json!({ "cerrarOtras": true })).unwrap_err(), "El código es nuevo, pero sin sesión en el chat no pude cerrar las sesiones de los otros dispositivos.");
    assert_ne!(guardado(&carpeta)["remoto"]["secreto"], secreto);
    c.detener();
}

#[test]
fn ntfy_valida_lo_que_llega_y_conserva_el_token_del_mismo_servidor() {
    let (c, _ctx, carpeta) = armar("ntfy", sin_red());
    assert!(c.ntfy(&json!({ "tema": "corto" })).unwrap_err().starts_with("El tema va de 20 a 64"));
    assert_eq!(c.ntfy(&json!({ "servidor": "http://x" })).unwrap_err(), "El servidor tiene que ser una dirección https:// sin usuario, parámetros ni #.");
    assert!(c.ntfy(&json!({ "token": "con espacio" })).is_err());
    assert_eq!(c.ntfy(&json!({ "generarTema": false })).unwrap_err(), VALOR_INVALIDO);
    let v = c.ntfy(&json!({ "encendido": true, "token": "tk_1", "privado": true })).unwrap();
    assert!(v.ntfy.encendido && v.ntfy.con_token && v.ntfy.privado);
    let tema = v.ntfy.tema.clone();
    assert_ne!(c.ntfy(&json!({ "generarTema": true })).unwrap().ntfy.tema, tema);
    assert!(c.ntfy(&json!({})).unwrap().ntfy.con_token, "el token sigue con el mismo servidor");
    assert!(!c.ntfy(&json!({ "servidor": "https://ntfy.mio.com" })).unwrap().ntfy.con_token, "otro servidor no se lleva el token");
    assert_eq!(guardado(&carpeta)["ntfy"]["servidor"], "https://ntfy.mio.com/");
}

#[test]
fn probar_ntfy_publica_con_el_token_y_los_avisos_no_salen_con_la_ventana_enfocada() {
    let http = HttpFalso::nuevo(|_| json_resp(200, json!({})));
    let (c, ctx, _) = armar("ntfy-envio", http.clone());
    c.ntfy(&json!({ "encendido": true, "token": "tk_1" })).unwrap();
    c.probar_ntfy().unwrap();
    let p = http.pedidos.lock().unwrap()[0].clone();
    assert_eq!((p.metodo, p.url.as_str()), ("POST", "https://ntfy.sh/"));
    assert!(p.cabeceras.contains(&("authorization".into(), "Bearer tk_1".into())));
    let cuerpo: Value = serde_json::from_slice(p.cuerpo.as_deref().unwrap()).unwrap();
    assert_eq!((cuerpo["title"].clone(), cuerpo["message"].clone()), (json!("Sloth"), json!("Así te van a llegar los avisos.")));

    ctx.enfocada.store(true, Ordering::SeqCst);
    assert!(c.i.mandar_ntfy(TipoAviso::Termino, "w1", None, false).is_ok());
    assert_eq!(http.pedidos.lock().unwrap().len(), 1, "con la ventana enfocada el aviso ya se ve en la PC");
    ctx.enfocada.store(false, Ordering::SeqCst);
    c.i.mandar_ntfy(TipoAviso::TeNecesita, "w1", Some("¿Sigo?"), false).unwrap();
    assert!(c.i.mandar_ntfy(TipoAviso::TeNecesita, "w1", Some("¿Sigo?"), false).is_ok());
    assert_eq!(http.pedidos.lock().unwrap().len(), 2, "el mismo aviso seguido sale una vez");
    let cuerpo: Value = serde_json::from_slice(http.pedidos.lock().unwrap()[1].cuerpo.as_deref().unwrap()).unwrap();
    assert_eq!((cuerpo["title"].clone(), cuerpo["message"].clone()), (json!("web te necesita"), json!("¿Sigo?")));

    let mal = HttpFalso::nuevo(|_| json_resp(429, json!({})));
    let (c2, _, _) = armar("ntfy-mal", mal);
    assert_eq!(c2.probar_ntfy().unwrap_err(), "ntfy respondió 429.");
}

#[test]
fn un_celu_pide_entrar_la_pc_lo_deja_y_solo_entonces_ve_el_estado() {
    let (c, ctx, carpeta) = armar("entrar", sin_red());
    let p = c.proveedor();
    let quien = Quien::nuevo("192.168.1.9", "Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile");
    let clave_celu = clave_de(9);
    assert_eq!(p.entrar(&json!({ "clave": p.clave() }), &quien).0, 400, "la del QR no sirve de clave propia");
    let (st, r) = p.entrar(&json!({ "clave": clave_celu }), &quien);
    assert_eq!((st, r["estado"].clone()), (200, json!("esperando")));
    assert_eq!(p.entrar(&json!({ "clave": clave_celu, "consultar": true }), &quien).1["estado"], "esperando");
    let v = c.vista();
    assert_eq!(v.entradas[0].codigo, r["codigo"].as_str().unwrap());
    assert!(p.celus().is_empty());

    assert_eq!(c.entrar(&json!({ "id": "otro", "si": true })).unwrap_err(), "Ese pedido ya venció o se respondió. Que escaneen el QR de nuevo.");
    let v = c.entrar(&json!({ "id": v.entradas[0].id, "si": true })).unwrap();
    assert_eq!((v.con_acceso.len(), v.con_acceso[0].nivel), (1, NivelCelu::Controlar));
    assert_eq!(p.entrar(&json!({ "clave": clave_celu }), &quien).1["estado"], "listo");
    let (id, clave) = p.celus()[0].clone();
    assert_eq!(clave, clave_celu);
    assert_eq!(guardado(&carpeta)["celus"][0]["clave"], clave_celu);

    let con = Quien { celu: Some(id.clone()), ..quien.clone() };
    let e = p.estado(Some(&con));
    assert_eq!((e.aprobar, e.terminal), (false, false), "los interruptores siguen apagados");
    assert_eq!(e.cuentas.iter().map(|c| c.id.as_str()).collect::<Vec<_>>(), ["a1", "cx"]);
    assert_eq!(e.cuentas[1].limites_leidos_en, Some(7), "Codex lee sus límites del agente");
    assert_eq!(e.sesiones[0].id, "w1");
    assert!(ctx.eventos.lock().unwrap().iter().any(|(n, d)| n == "celu-nuevo" && d["ip"] == "192.168.1.9"));
    assert!(ctx.logs.lock().unwrap().iter().any(|l| l == "no se pudo leer el uso: sin disco"));
    assert_eq!(c.vista().celus.len(), 1);

    c.aprobar(&json!(true)).unwrap();
    assert!(p.puede_aprobar(Some(&con)));
    c.nivel(&json!({ "id": id, "nivel": "ver" })).unwrap();
    assert!(!p.puede_aprobar(Some(&con)));
    assert_eq!(c.nivel(&json!({ "id": id, "nivel": "todo" })).unwrap_err(), VALOR_INVALIDO);
    assert_eq!(c.sacar(&json!(id)).unwrap().con_acceso.len(), 0);
    assert!(p.celus().is_empty());
    assert_eq!(c.sacar(&json!(id)).unwrap_err(), "Ese celu ya no tiene acceso.");
}

#[test]
fn decidir_desde_el_celu_respeta_los_interruptores_y_anota_quien_fue() {
    let (c, ctx, _) = armar("decidir", sin_red());
    let p = c.proveedor();
    let pedido = |id: &str, cmd: String| PedidoPendiente { id: id.into(), ws: "w1".into(), tool: "Bash".into(), input: json!({ "command": cmd }).as_object().cloned().unwrap(), at: 1, expires_at: 2 };
    *ctx.pedidos.lock().unwrap() = vec![pedido("p1", "npm test".into()), pedido("largo", "x".repeat(5000))];
    assert_eq!(p.decidir("p1", Decision::Allow, None).unwrap_err(), "Aprobar desde el celu está apagado en Sloth.");
    c.aprobar(&json!(true)).unwrap();
    assert_eq!(p.decidir("largo", Decision::Allow, None).unwrap_err(), "Es demasiado largo para verlo entero en el celu: respondelo en la PC.");
    p.decidir("largo", Decision::Deny, None).unwrap();
    let extraño = Quien::nuevo("192.168.1.2", "x");
    assert!(p.decidir("p1", Decision::Allow, Some(&extraño)).unwrap_err().starts_with("Este celu solo puede mirar."));
    p.decidir("p1", Decision::Allow, None).unwrap();
    assert_eq!(*ctx.respondidos.lock().unwrap(), [("largo".to_string(), Decision::Deny), ("p1".to_string(), Decision::Allow)]);
    assert_eq!(p.decidir("p1", Decision::Allow, None).unwrap_err(), "Ese permiso ya no está pendiente.");
    let e = p.estado(None);
    assert!(e.pedidos.is_empty() && e.aprobar);
}

#[test]
fn la_terminal_desde_el_celu_muestra_la_foto_escribe_una_vez_y_espera_salida() {
    let (c, ctx, _) = armar("terminal", sin_red());
    let p = c.proveedor();
    let nunca = || false;
    let mirar = |desde| PedidoTerminal::mirar("w1", desde);
    assert_eq!(p.terminal(&mirar(-1), &nunca, None).unwrap_err().status, 403);
    c.terminal(&json!(true)).unwrap();
    assert_eq!(p.terminal(&PedidoTerminal::mirar("nada", -1), &nunca, None).unwrap_err().status, 404);
    let r = p.terminal(&mirar(-1), &nunca, None).unwrap();
    assert!(!r.viva && r.datos.is_empty(), "sin terminal viva no hay visor");

    ctx.viva.store(true, Ordering::SeqCst);
    let r = p.terminal(&mirar(-1), &nunca, None).unwrap();
    assert_eq!((r.reinicio, r.datos.as_str(), r.hasta, r.viva, r.cols, r.rows), (true, "hola\r\n", 1, true, 120, 30));

    let mut escribir = mirar(1);
    escribir.escribir = Some("ls\r".into());
    escribir.solo_escribir = true;
    escribir.sesion = Some("s1".into());
    escribir.n = Some(1);
    p.terminal(&escribir, &nunca, None).unwrap();
    p.terminal(&escribir, &nunca, None).unwrap();
    assert_eq!(*ctx.escrito.lock().unwrap(), ["ls\r"], "el reintento no escribe dos veces");

    let mut esperar = mirar(1);
    esperar.espera = Some(5000);
    let (c2, p2) = (Arc::new(c), p.clone());
    let hilo = {
        let c2 = c2.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(100));
            c2.al_salida("w1", &[PtyChunk { seq: 2, data: "nuevo".into() }]);
        })
    };
    let r = p2.terminal(&esperar, &nunca, None).unwrap();
    hilo.join().unwrap();
    assert_eq!((r.datos.as_str(), r.hasta, r.reinicio), ("nuevo", 2, false), "el pedido de mirar esperó la salida nueva");

    c2.terminal(&json!(false)).unwrap();
    assert_eq!(p2.terminal(&mirar(2), &nunca, None).unwrap_err().error, TERMINAL_APAGADA);
}

const ANGOSTO: Tam = Tam::Dim { cols: 60, rows: 50 };

fn con_terminal(nombre: &str) -> (Celular, Arc<Falso>) {
    let (c, ctx, _) = armar(nombre, sin_red());
    c.terminal(&json!(true)).unwrap();
    ctx.viva.store(true, Ordering::SeqCst);
    (c, ctx)
}

fn ancho(sesion: &str, n: u32, tam: Tam) -> PedidoTerminal {
    PedidoTerminal { tam: Some(tam), solo_escribir: true, sesion: Some(sesion.into()), n: Some(n), ..PedidoTerminal::mirar("w1", -1) }
}

fn pedir(c: &Celular, p: &PedidoTerminal, quien: Option<&Quien>) -> RespuestaTerminal {
    c.proveedor().terminal(p, &|| false, quien).unwrap()
}

fn mirada(c: &Celular, sesion: &str) -> RespuestaTerminal {
    pedir(c, &PedidoTerminal { sesion: Some(sesion.into()), ..PedidoTerminal::mirar("w1", -1) }, None)
}

fn tamanos(ctx: &Falso) -> Vec<(u32, u32)> {
    std::mem::take(&mut *ctx.tamanos.lock().unwrap())
}

fn con_celu(c: &Celular) -> Quien {
    let ahora = ahora_ms();
    c.i.e().cfg.celus.push(CeluGuardado { id: "c1".into(), nombre: "Celu".into(), clave: clave_de(3), nivel: NivelCelu::Controlar, creado: ahora, ultimo: ahora });
    Quien { celu: Some("c1".into()), ..Quien::nuevo("192.168.1.9", "x") }
}

#[test]
fn el_celu_achica_solo_las_columnas_y_con_pc_las_devuelve() {
    let (c, ctx) = con_terminal("ancho");
    let r = pedir(&c, &ancho("sesion-a", 1, ANGOSTO), None);
    assert_eq!((r.cols, r.rows, r.ajustado, r.pc_mando), (60, 30, true, false));
    assert_eq!(tamanos(&ctx), [(60, 30)], "las filas son las de la PC");
    assert_eq!(mirada(&c, "sesion-a").cols, 60);
    pedir(&c, &ancho("sesion-a", 2, ANGOSTO), None);
    assert_eq!(tamanos(&ctx), [], "el mismo ancho no vuelve a redimensionar");
    assert_eq!(pedir(&c, &ancho("sesion-a", 3, Tam::Dim { cols: 400, rows: 30 }), None).cols, 120);
    assert_eq!(tamanos(&ctx), [(120, 30)], "nunca más columnas que la PC");
    pedir(&c, &ancho("sesion-a", 4, ANGOSTO), None);
    let r = pedir(&c, &ancho("sesion-a", 5, Tam::Pc), None);
    assert_eq!((r.cols, r.rows, r.ajustado, r.pc_mando), (120, 30, false, false));
    assert_eq!(tamanos(&ctx), [(60, 30), (120, 30)]);
    pedir(&c, &ancho("sesion-a", 4, ANGOSTO), None);
    assert_eq!(tamanos(&ctx), [], "un pedido atrasado no vuelve a achicar");
    let escribir = PedidoTerminal { tam: None, escribir: Some("ls\r".into()), ..ancho("sesion-a", 1, Tam::Pc) };
    pedir(&c, &escribir, None);
    assert_eq!(*ctx.escrito.lock().unwrap(), ["ls\r"], "el ancho no gasta los números de lo tipeado");
}

#[test]
fn sin_permiso_de_terminal_no_se_achica() {
    let (c, ctx) = con_terminal("ancho-sin-permiso");
    let quien = con_celu(&c);
    c.nivel(&json!({ "id": "c1", "nivel": "ver" })).unwrap();
    assert_eq!(c.proveedor().terminal(&ancho("sesion-a", 1, ANGOSTO), &|| false, Some(&quien)).unwrap_err().status, 403);
    c.terminal(&json!(false)).unwrap();
    assert_eq!(c.proveedor().terminal(&ancho("sesion-a", 2, ANGOSTO), &|| false, None).unwrap_err().status, 403);
    assert_eq!(tamanos(&ctx), []);
}

#[test]
fn el_ancho_de_la_pc_vuelve_solo_por_cada_camino() {
    type Camino = fn(&Celular);
    let caminos: [(&str, Camino); 7] = [
        ("vence el visor", |c| c.i.vencer(ahora_ms() + VISOR_VENCE_MS + 1)),
        ("la página que lo pidió se fue y otro sigue mirando", |c| {
            let despues = ahora_ms() + VISOR_VENCE_MS + 1;
            bloquear(&c.i.visores).get_mut("w1").unwrap().usado_en = despues;
            c.i.vencer(despues);
        }),
        ("se apaga la terminal", |c| drop(c.terminal(&json!(false)).unwrap())),
        ("se apaga el celular", |c| drop(c.encender(&json!(false)).unwrap())),
        ("se cierra Sloth", Celular::detener),
        ("sacan el celu", |c| drop(c.sacar(&json!("c1")).unwrap())),
        ("le sacan el permiso", |c| drop(c.nivel(&json!({ "id": "c1", "nivel": "aprobar" })).unwrap())),
    ];
    for (nombre, camino) in caminos {
        let (c, ctx) = con_terminal("ancho-vuelve");
        let quien = con_celu(&c);
        pedir(&c, &ancho("sesion-a", 1, ANGOSTO), Some(&quien));
        c.i.vencer(ahora_ms());
        c.nivel(&json!({ "id": "c1", "nivel": "controlar" })).unwrap();
        assert_eq!(tamanos(&ctx), [(60, 30)], "{nombre}: mientras se usa queda angosta");
        camino(&c);
        assert_eq!(tamanos(&ctx), [(120, 30)], "{nombre}");
        assert!(bloquear(&c.i.ajustes).vacio(), "{nombre}");
    }
    let (c, ctx) = con_terminal("ancho-regenerar");
    pedir(&c, &ancho("sesion-a", 1, ANGOSTO), None);
    c.regenerar();
    assert_eq!(tamanos(&ctx), [(60, 30), (120, 30)], "se regenera la clave");
    pedir(&c, &ancho("sesion-a", 2, ANGOSTO), None);
    c.al_cierre("w1");
    c.detener();
    assert_eq!(tamanos(&ctx), [(60, 30)], "una terminal que se cerró no se redimensiona");
}

#[test]
fn si_la_pc_redimensiona_manda_ella() {
    let (c, ctx) = con_terminal("ancho-manda-pc");
    pedir(&c, &ancho("sesion-a", 1, ANGOSTO), None);
    c.al_redimensionar_la_pc("w1", || *ctx.pc.lock().unwrap() = Some((100, 30)));
    let r = mirada(&c, "sesion-a");
    assert_eq!((r.cols, r.ajustado, r.pc_mando), (100, false, true));
    assert!(!mirada(&c, "sesion-b").pc_mando, "se le avisa a la página que lo tenía");
    assert!(pedir(&c, &ancho("sesion-a", 2, ANGOSTO), None).pc_mando);
    assert_eq!(tamanos(&ctx), [(60, 30)], "sin pelear: ni se pisa ni se vuelve a achicar");
    assert!(!pedir(&c, &ancho("sesion-a", 3, Tam::Pc), None).pc_mando);
    assert_eq!(tamanos(&ctx), []);
    assert!(pedir(&c, &ancho("sesion-a", 4, ANGOSTO), None).ajustado, "soltado, se puede volver a pedir");

    // La PC puede repetir el mismo tamaño (vuelve a montar la terminal): la PTY ya no está angosta.
    c.al_redimensionar_la_pc("w1", || {});
    assert!(mirada(&c, "sesion-a").pc_mando);
    pedir(&c, &ancho("sesion-a", 5, Tam::Pc), None);
    tamanos(&ctx);

    pedir(&c, &ancho("sesion-a", 6, ANGOSTO), None);
    *ctx.pc.lock().unwrap() = Some((90, 30));
    c.detener();
    assert_eq!(tamanos(&ctx), [(60, 30)], "si cambió el tamaño de la PC, no se repone el viejo");
}

#[test]
fn un_hook_en_fondo_o_un_aviso_de_permiso_de_claude_no_manda_otro_ntfy() {
    let http = HttpFalso::nuevo(|_| json_resp(200, json!({})));
    let (c, _ctx, _) = armar("hooks", http.clone());
    c.ntfy(&json!({ "encendido": true })).unwrap();
    let hook = |event: &str, tipo: Option<&str>, en_fondo: Option<u64>| HookEventPayload { ws: "w1".into(), event: event.into(), tool: None, message: None, notification_type: tipo.map(String::from), en_segundo_plano: None, aviso_de_tarea: None, en_fondo, at: None };
    c.al_hook(&hook("Stop", None, Some(2)));
    c.al_hook(&hook("Notification", Some("permission_prompt"), None));
    c.al_hook(&hook("PreToolUse", None, None));
    c.al_permiso("w1", "Bash");
    let hasta = std::time::Instant::now() + Duration::from_secs(5);
    while http.pedidos.lock().unwrap().is_empty() && std::time::Instant::now() < hasta {
        std::thread::sleep(Duration::from_millis(10));
    }
    std::thread::sleep(Duration::from_millis(100));
    let pedidos = http.pedidos.lock().unwrap();
    assert_eq!(pedidos.len(), 1, "solo el del permiso");
    let cuerpo: Value = serde_json::from_slice(pedidos[0].cuerpo.as_deref().unwrap()).unwrap();
    assert_eq!((cuerpo["title"].clone(), cuerpo["message"].clone()), (json!("web pide permiso"), json!("Claude quiere correr un comando.")));
}

const FOTO: [u8; 6] = [0xFF, 0xD8, 0xFF, 0xE0, 0xFF, 0xD9];

fn subir(c: &Celular, id: &str, tipo: TipoAdjunto, bytes: &[u8], quien: Option<&Quien>) -> Result<Value, (u16, String)> {
    c.proveedor().subir(&Subida { id: id.into(), tipo, t: Value::Null, bytes }, quien).map_err(|e| (e.status, e.error))
}

fn con_adjuntos(nombre: &str) -> (Celular, Arc<Falso>, Quien, PathBuf) {
    let (c, ctx) = con_terminal(nombre);
    let dir = carpeta_temporal(nombre).join("celu-adjuntos");
    *ctx.adjuntos.lock().unwrap() = Some(dir.clone());
    let quien = con_celu(&c);
    (c, ctx, quien, dir)
}

#[test]
fn una_foto_del_celu_queda_en_su_carpeta_con_nombre_propio_y_no_toca_la_terminal() {
    let (c, ctx, quien, dir) = con_adjuntos("foto");
    let r = subir(&c, "w1", TipoAdjunto::Foto, &FOTO, Some(&quien)).unwrap();
    let ruta = PathBuf::from(r["ruta"].as_str().unwrap());
    assert_eq!(ruta.parent(), Some(dir.as_path()));
    let nombre = ruta.file_name().unwrap().to_str().unwrap();
    assert!(nombre.len() == 36 && nombre.ends_with(".jpg") && nombre[..32].bytes().all(|b| b.is_ascii_hexdigit()), "{nombre}");
    assert_eq!(std::fs::read(&ruta).unwrap(), FOTO);
    assert!(ctx.escrito.lock().unwrap().is_empty(), "subir nunca escribe en la terminal");
    assert_eq!(c.vista().actividad[0].tipo, TipoEventoCelu::Adjunto);
    assert_eq!(subir(&c, "w1", TipoAdjunto::Foto, b"GIF89a", Some(&quien)).unwrap_err().0, 400);
    assert_eq!(subir(&c, "nada", TipoAdjunto::Foto, &FOTO, Some(&quien)).unwrap_err().0, 404);
    *ctx.adjuntos.lock().unwrap() = Some(ruta.clone());
    let (status, texto) = subir(&c, "w1", TipoAdjunto::Foto, &FOTO, Some(&quien)).unwrap_err();
    assert_eq!((status, texto.as_str()), (409, "La PC no pudo guardar la foto."));
}

#[test]
fn sin_clave_de_celu_sin_permiso_de_controlar_o_sin_sesion_abierta_no_se_guarda_nada() {
    let (c, ctx, quien, dir) = con_adjuntos("sin-permiso");
    let sin_celu = Quien::nuevo("192.168.1.9", "x");
    for q in [None, Some(&sin_celu)] {
        assert_eq!(subir(&c, "w1", TipoAdjunto::Foto, &FOTO, q).unwrap_err().0, 403);
    }
    c.nivel(&json!({ "id": "c1", "nivel": "aprobar" })).unwrap();
    assert_eq!(subir(&c, "w1", TipoAdjunto::Foto, &FOTO, Some(&quien)).unwrap_err(), (403, SIN_PERMISO_DE_TERMINAL.to_string()));
    c.nivel(&json!({ "id": "c1", "nivel": "controlar" })).unwrap();
    ctx.viva.store(false, Ordering::SeqCst);
    assert_eq!(subir(&c, "w1", TipoAdjunto::Foto, &FOTO, Some(&quien)).unwrap_err(), (409, "Esa sesión no está abierta.".to_string()));
    ctx.viva.store(true, Ordering::SeqCst);
    c.terminal(&json!(false)).unwrap();
    assert!(!c.proveedor().admite_subida());
    assert_eq!(subir(&c, "w1", TipoAdjunto::Foto, &FOTO, Some(&quien)).unwrap_err(), (403, TERMINAL_APAGADA.to_string()));
    assert!(!dir.exists());
}

#[test]
fn el_estado_anuncia_los_adjuntos_solo_a_un_celu_que_puede_abrir_la_terminal() {
    let (c, _ctx, quien, _) = con_adjuntos("anuncia");
    let p = c.proveedor();
    assert_eq!(p.estado(Some(&quien)).adjuntos, Some(true));
    assert_eq!(p.estado(None).adjuntos, None, "por «desde cualquier red» no se sube nada");
    c.nivel(&json!({ "id": "c1", "nivel": "aprobar" })).unwrap();
    assert_eq!(p.estado(Some(&quien)).adjuntos, None);
    c.nivel(&json!({ "id": "c1", "nivel": "controlar" })).unwrap();
    c.terminal(&json!(false)).unwrap();
    assert_eq!(p.estado(Some(&quien)).adjuntos, None);
}

#[test]
fn un_audio_vuelve_como_texto_limpio_de_a_uno_y_revisando_el_permiso_al_terminar() {
    let (c, ctx, quien, _) = con_adjuntos("audio");
    let wav = encode_wav(&[0.1; 1600], 16_000);
    let dictar = |c: &Celular| subir(c, "w1", TipoAdjunto::Audio, &wav, Some(&quien));
    assert_eq!(subir(&c, "w1", TipoAdjunto::Audio, &FOTO, Some(&quien)).unwrap_err().0, 400);
    assert_eq!(dictar(&c).unwrap_err(), (409, "No se pudo dictar.".to_string()));
    *ctx.dictado.lock().unwrap() = Some(" \u{1b} \r\n".into());
    assert_eq!(dictar(&c).unwrap_err(), (409, "No se escuchó nada.".to_string()));
    ctx.dictado_ocupado.store(true, Ordering::SeqCst);
    assert_eq!(dictar(&c).unwrap_err().0, 429);
    ctx.dictado_ocupado.store(false, Ordering::SeqCst);

    *ctx.dictado.lock().unwrap() = Some("corré los tests\r\n".into());
    let c = Arc::new(c);
    let otro: Arc<Mutex<Option<u16>>> = Arc::default();
    let (c2, otro2, q2, w2) = (Arc::downgrade(&c), otro.clone(), quien.clone(), wav.clone());
    *ctx.al_transcribir.lock().unwrap() = Some(Box::new(move || {
        let c = c2.upgrade().unwrap();
        *otro2.lock().unwrap() = subir(&c, "w1", TipoAdjunto::Audio, &w2, Some(&q2)).err().map(|e| e.0);
    }));
    assert_eq!(dictar(&c).unwrap(), json!({ "texto": "corré los tests" }));
    assert_eq!(*otro.lock().unwrap(), Some(429));
    assert!(ctx.escrito.lock().unwrap().is_empty());

    let c3 = Arc::downgrade(&c);
    *ctx.al_transcribir.lock().unwrap() = Some(Box::new(move || {
        c3.upgrade().unwrap().sacar(&json!("c1")).unwrap();
    }));
    assert_eq!(dictar(&c).unwrap_err().0, 403, "sacaron al celu mientras se transcribía");
}

fn abrir(c: &Celular, cuenta: &str, espacio: &str, quien: Option<&Quien>) -> Result<Value, (u16, String)> {
    c.proveedor().abrir_sesion(cuenta, espacio, quien).map_err(|e| (e.status, e.error))
}

#[test]
fn abrir_una_sesion_pide_un_celu_de_nivel_controlar_y_la_terminal_prendida() {
    let (c, ctx) = con_terminal("sesion-permiso");
    let quien = con_celu(&c);
    let sin_celu = Quien::nuevo("192.168.1.9", "x");
    for q in [None, Some(&sin_celu)] {
        assert_eq!(abrir(&c, "a1", "w1", q).unwrap_err().0, 403);
    }
    c.nivel(&json!({ "id": "c1", "nivel": "aprobar" })).unwrap();
    assert_eq!(abrir(&c, "a1", "w1", Some(&quien)).unwrap_err(), (403, SIN_PERMISO_DE_TERMINAL.to_string()));
    c.nivel(&json!({ "id": "c1", "nivel": "controlar" })).unwrap();
    c.terminal(&json!(false)).unwrap();
    assert_eq!(abrir(&c, "a1", "w1", Some(&quien)).unwrap_err(), (403, TERMINAL_APAGADA.to_string()));
    assert!(ctx.abiertas.lock().unwrap().is_empty(), "sin permiso la app ni se entera");
}

#[test]
fn abrir_una_sesion_pide_una_cuenta_y_un_espacio_que_esten_en_la_pc() {
    let (c, ctx) = con_terminal("sesion-ids");
    let quien = con_celu(&c);
    assert_eq!(abrir(&c, "otra", "w1", Some(&quien)).unwrap_err(), (404, "Esa cuenta ya no está en la PC.".to_string()));
    assert_eq!(abrir(&c, "a1", "nada", Some(&quien)).unwrap_err().0, 404);
    assert!(ctx.abiertas.lock().unwrap().is_empty());
    assert_eq!(abrir(&c, "cx", "w1", Some(&quien)).unwrap(), json!({ "id": "w1", "nombre": "web" }));
    assert_eq!(*ctx.abiertas.lock().unwrap(), [("cx".to_string(), "w1".to_string())]);
    let ultimo = &c.vista().actividad[0];
    assert_eq!((ultimo.tipo, ultimo.espacio.as_deref()), (TipoEventoCelu::Sesion, Some("web")));
}

#[test]
fn las_sesiones_se_abren_de_a_una_y_el_error_de_la_pc_no_viaja_al_celu() {
    let (c, ctx) = con_terminal("sesion-turno");
    let quien = con_celu(&c);
    let c = Arc::new(c);
    let otra: Arc<Mutex<Option<u16>>> = Arc::default();
    let (c2, otra2, q2) = (Arc::downgrade(&c), otra.clone(), quien.clone());
    *ctx.al_abrir.lock().unwrap() = Some(Box::new(move || {
        *otra2.lock().unwrap() = abrir(&c2.upgrade().unwrap(), "a1", "w1", Some(&q2)).err().map(|e| e.0);
    }));
    abrir(&c, "a1", "w1", Some(&quien)).unwrap();
    assert_eq!(*otra.lock().unwrap(), Some(429));
    *ctx.falla_al_abrir.lock().unwrap() = Some("No existe la carpeta C:\\secreto".into());
    let antes = c.vista().actividad.len();
    assert_eq!(abrir(&c, "a1", "w1", Some(&quien)).unwrap_err(), (409, "La PC no pudo abrir la sesión. Fijate en la PC.".to_string()));
    assert!(ctx.logs.lock().unwrap().iter().any(|l| l.contains("C:\\secreto")), "el motivo queda en la PC");
    assert_eq!(c.vista().actividad.len(), antes, "lo que no se abrió no se anota");
    *ctx.falla_al_abrir.lock().unwrap() = None;
    abrir(&c, "a1", "w1", Some(&quien)).expect("el turno se libera aunque falle");
}

#[test]
fn el_estado_anuncia_las_sesiones_nuevas_solo_a_un_celu_que_puede_abrir_la_terminal() {
    let (c, _ctx) = con_terminal("sesion-anuncia");
    let quien = con_celu(&c);
    let p = c.proveedor();
    let estado = p.estado(Some(&quien));
    assert_eq!(estado.abre, Some(true));
    assert_eq!(estado.carpetas.expect("van las carpetas").len(), _ctx.espacios().len(), "tengan o no un agente andando");
    assert_eq!(p.estado(None).abre, None, "por «desde cualquier red» no se abre nada");
    assert_eq!(p.estado(None).carpetas, None);
    c.nivel(&json!({ "id": "c1", "nivel": "aprobar" })).unwrap();
    assert_eq!(p.estado(Some(&quien)).abre, None);
    c.nivel(&json!({ "id": "c1", "nivel": "controlar" })).unwrap();
    c.terminal(&json!(false)).unwrap();
    assert_eq!(p.estado(Some(&quien)).abre, None);
}
