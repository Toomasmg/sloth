mod canales;
mod e2e;
mod entorno;
mod handlers;
mod handlers_estado;
pub mod nucleo;
mod permisos;
mod plataforma;
mod recursos;
pub mod router;
mod sistema;
#[cfg(test)]
mod tests_comunes;
mod ventana;
mod ventanas_win;

use router::Router;
use serde_json::Value;
use std::sync::Arc;
use tauri::{Manager, State, Window, WindowEvent};

/// El daemon de terminales: instalado, copiado a userData/daemon-bin/<versión> (así no queda abierto el de la carpeta
/// de instalación y el instalador puede actualizar con terminales vivas); en desarrollo, el de `out/daemon`.
fn exe_del_daemon(app: &tauri::AppHandle, raiz: &std::path::Path) -> Option<std::path::PathBuf> {
    if let Some(p) = std::env::var_os("SLOTH_DAEMON_EXE") {
        return Some(p.into());
    }
    let nombre = "sloth-daemon.exe";
    let origen = recursos::exe_de_la_app(app, nombre);
    if !recursos::raiz_de_la_app(app).1 {
        return Some(origen).filter(|p| p.exists());
    }
    let version: String = app.package_info().version.to_string().chars().map(|c| if c.is_ascii_alphanumeric() || ".+-".contains(c) { c } else { '_' }).collect();
    let destino = raiz.join("daemon-bin").join(version).join(nombre);
    if std::fs::read(&destino).ok() != std::fs::read(&origen).ok() {
        let _ = std::fs::create_dir_all(destino.parent()?);
        if std::fs::copy(&origen, &destino).is_err() {
            return Some(origen).filter(|p| p.exists());
        }
    }
    Some(destino)
}

fn arrancar(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    use sloth_core::app_state::{texto_perfiles_bloqueados, Plataforma, TITULO_PERFILES_BLOQUEADOS};
    let plataforma = Arc::new(plataforma::PlataformaTauri::nueva(app.handle().clone()));
    let entorno = entorno::Entorno::nuevo(plataforma.clone());
    app.manage(entorno.clone());
    entorno.fijar_runtime(tauri::async_runtime::handle().inner().clone());
    let app_n = app.handle().clone();
    entorno.fijar_notificador(Arc::new(move |titulo, cuerpo| {
        use tauri_plugin_notification::NotificationExt;
        if let Err(e) = app_n.notification().builder().title(titulo).body(cuerpo).show() {
            sloth_core::logger_global::aviso("notificaciones", &format!("no se pudo mostrar el aviso del sistema: {e}"));
        }
    }));
    let raiz = plataforma.carpeta_de_datos();
    nucleo::arranque::iniciar_logger(&raiz);
    let (marca, crash_previo) = nucleo::arranque::MarcaDeSesion::iniciar(&raiz);
    sloth_core::logger_global::info("main", &sloth_core::app_state::linea_de_arranque(&app.package_info().version.to_string(), crash_previo));
    let prueba = std::env::var("SLOTH_USER_DATA").is_ok_and(|v| !v.is_empty());
    let antirea = if prueba { None } else { app.path().data_dir().ok().map(|d| d.join("AntiRea")) };
    let arranque = nucleo::arranque::arrancar(&raiz, antirea.as_deref(), sloth_core::avisos::Avisos::global());
    if let Some(motivo) = &arranque.bloqueado {
        marca.cerrar();
        // Con perfiles que no se pueden usar no hay un lugar seguro donde trabajar: se avisa y no se toca nada.
        plataforma.mostrar_error(TITULO_PERFILES_BLOQUEADOS, &texto_perfiles_bloqueados(motivo));
        std::process::exit(1);
    }
    entorno.fijar_perfil(arranque.perfil.clone());
    let conf = nucleo::terminales::ConfDaemon { raiz: raiz.clone(), version: app.package_info().version.to_string(), exe: exe_del_daemon(app.handle(), &raiz), admin: plataforma.empaquetada() && !e2e::activas() };
    let nucleo = nucleo::Nucleo::nuevo(plataforma.clone(), arranque, conf);
    nucleo.fijar_sesion(marca, crash_previo);
    nucleo.cuentas.fijar_origen_del_helper(recursos::exe_de_la_app(app.handle(), "sloth-hook.exe"));
    let n = nucleo.clone();
    entorno.fijar_fuente_del_estado(move || n.store().instantanea());
    if plataforma.empaquetada() {
        use tauri_plugin_autostart::ManagerExt;
        // Lo que diga Windows manda: si se apagó desde el Administrador de tareas, se refleja.
        if let Ok(activo) = app.autolaunch().is_enabled() {
            nucleo.fijar_ajuste_sin_guardar("openAtLogin", Value::Bool(activo));
        }
    }
    if let Some(w) = app.get_webview_window("main") {
        if let Ok(t) = w.theme() {
            nucleo.al_cambiar_tema_del_sistema(sistema::es_oscuro(t));
        }
    }
    nucleo.pintar_ventana();
    app.manage(nucleo.clone());
    app.manage(ventana::EstadoDeVentana::nuevo(&raiz));

    let mut router = Router::nuevo();
    let bandeja = handlers::tray::armar_en_tauri(&mut router, entorno.clone(), app.handle().clone());
    if e2e::activas() {
        e2e::registrar(&mut router, app.handle().clone());
    }
    let actualizador = handlers::updater::armar_en_tauri(entorno.clone(), app.handle().clone());
    app.manage(bandeja.clone());
    let app_imagen = app.handle().clone();
    let piezas = canales::Piezas {
        bandeja,
        actualizador,
        webview: tauri::webview_version().unwrap_or_default(),
        imagen: Arc::new(move || plataforma::imagen_del_portapapeles(&app_imagen)),
    };
    let handlers::Registradas { hooks, chat, dictado } = canales::registrar(&mut router, &entorno, &nucleo, piezas);
    nucleo.sumar_al_hook(hooks);
    nucleo.avisar_perfil_listo();
    nucleo.fijar_entorno(entorno.clone());
    nucleo.arrancar_celular(Arc::new(move || chat.sesion_chat()), Arc::new(move |wav| dictado.transcribir_wav(wav)));
    nucleo.arrancar_dormir();
    app.manage(router);
    // Los handlers piden por el router lo que atiende otro (p. ej. `workspaces:add`, que es del núcleo).
    let app_h = app.handle().clone();
    entorno.fijar_pedidos(Arc::new(move |canal, args| {
        let futuro = app_h.try_state::<Router>().map(|r| r.invocar(canal, args));
        Box::pin(async move {
            match futuro {
                Some(f) => f.await,
                None => Err("Sloth todavía está arrancando.".into()),
            }
        })
    }));

    // En otro hilo, sin esperar a la ventana: así la primera terminal que pide la interfaz ya encuentra el daemon
    // conectado y las shells detectadas. Después, el setup de cada cuenta.
    let n = nucleo.clone();
    std::thread::spawn(move || {
        if let Err(e) = n.backend() {
            sloth_core::logger_global::aviso("terminales", &e);
        }
        handlers_estado::precalentar();
        let cuentas = n.store().accounts().to_vec();
        for c in cuentas {
            n.cuentas.preparar(&n, &c);
        }
    });
    Ok(())
}

#[tauri::command]
async fn ipc_invoke(router: State<'_, Router>, channel: String, args: Vec<Value>) -> Result<Value, String> {
    let respuesta = router.invocar(channel, args);
    respuesta.await
}

#[tauri::command]
fn ipc_send(router: State<'_, Router>, channel: String, args: Vec<Value>) {
    router.enviar(channel, args);
}

fn avisar_ventana(v: &Window, evento: &WindowEvent) {
    let app = v.app_handle();
    if let (WindowEvent::Focused(f), Some(e)) = (evento, app.try_state::<Arc<entorno::Entorno>>()) {
        e.fijar_foco(*f);
    }
    if let (WindowEvent::Focused(true), Some(n)) = (evento, app.try_state::<Arc<nucleo::Nucleo>>()) {
        n.al_enfocar();
    }
    if let (WindowEvent::ThemeChanged(t), Some(n)) = (evento, app.try_state::<Arc<nucleo::Nucleo>>()) {
        n.al_cambiar_tema_del_sistema(sistema::es_oscuro(*t));
    }
    if let Some(e) = app.try_state::<Arc<ventana::EstadoDeVentana>>() {
        match evento {
            WindowEvent::Resized(_) | WindowEvent::Moved(_) => e.al_cambiar(v),
            WindowEvent::CloseRequested { .. } => e.guardar_ahora(v),
            _ => {}
        }
    }
    if let WindowEvent::CloseRequested { api, .. } = evento {
        // La bandeja decide: ocultar, preguntar o salir (y al salir el núcleo decide qué pasa con las terminales).
        api.prevent_close();
        match app.try_state::<Arc<handlers::tray::Bandeja>>() {
            Some(b) => b.inner().al_pedir_cierre(),
            None => app.exit(0),
        }
    }
}

/// El tamaño de arranque (1500x920) puede ser mayor que la pantalla: se achica al área de trabajo y se centra.
/// Si hay un tamaño guardado, después lo aplica `EstadoDeVentana::restaurar`.
fn ajustar_a_pantalla(app: &tauri::AppHandle) {
    let Some(w) = app.get_webview_window("main") else { return };
    let (Ok(Some(m)), Ok(actual)) = (w.current_monitor(), w.outer_size()) else { return };
    let area = m.work_area().size;
    if actual.width > area.width || actual.height > area.height {
        let _ = w.set_size(tauri::PhysicalSize::new(actual.width.min(area.width), actual.height.min(area.height)));
        let _ = w.center();
    }
}

/// La ventana se crea acá y no sola desde `tauri.conf.json` (`create: false`) para que los e2e le puedan sumar
/// argumentos a WebView2. Los de siempre son los que pone wry cuando nadie le pasa ninguno.
fn crear_ventana(app: &tauri::App) -> tauri::Result<()> {
    let Some(cfg) = app.config().app.windows.first().cloned() else { return Ok(()) };
    let mut b = tauri::WebviewWindowBuilder::from_config(app.handle(), &cfg)?;
    // Los e2e miden en px CSS al tamaño del board (sin el 80 % de la app instalada): ver `ESCALA_DISENO` en el puente.
    if e2e::activas() {
        b = b.initialization_script("window.__SLOTH_E2E__ = true");
    }
    if let Some(extra) = e2e::args_de_webview() {
        b = b.additional_browser_args(&format!("--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --autoplay-policy=no-user-gesture-required {extra}"));
    }
    b.build()?;
    Ok(())
}

pub fn run() {
    let argumentos: Vec<String> = std::env::args_os().map(|a| a.to_string_lossy().into_owned()).collect();
    // Un reinicio (cambio de perfil) repite los argumentos: el enlace con el que se abrió Sloth ya se atendió. La marca
    // se saca acá para que no la hereden el daemon ni las terminales.
    let reinicio = std::env::var_os(plataforma::REINICIO).is_some();
    std::env::remove_var(plataforma::REINICIO);
    if !reinicio {
        handlers::history::recibir_argumentos(None, &argumentos);
    }
    // El instalador de una actualización reabre Sloth repitiendo los argumentos y pone los suyos al final: con uno de
    // más, el enlace ya no tiene la forma que se acepta.
    let mut actualizaciones = tauri_plugin_updater::Builder::new();
    if sloth_core::history_enlace::de_argumentos(&argumentos).is_some() {
        actualizaciones = actualizaciones.installer_arg("--sin-enlace");
    }
    let mut builder = tauri::Builder::default();
    // Primero: una segunda instancia solo trae la primera al frente (y le pasa el enlace `sloth://`, si venía con uno) y
    // se va. Una de prueba con su propia carpeta de datos (SLOTH_USER_DATA: los e2e, o `npm run dev` al lado de la
    // instalada) abre aparte: si no, el Sloth instalado (mismo identificador) se la quedaba y la de prueba se cerraba sin
    // abrir.
    if std::env::var("SLOTH_USER_DATA").map_or(true, |v| v.is_empty()) {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if !sloth_core::history_enlace::trae_al_frente(&args) {
                return;
            }
            // Con la ventana oculta en la bandeja, abrir Sloth otra vez la muestra.
            if let Some(b) = app.try_state::<Arc<handlers::tray::Bandeja>>() {
                b.mostrar();
            } else if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
            let entorno = app.try_state::<Arc<entorno::Entorno>>();
            handlers::history::recibir_argumentos(entorno.as_ref().map(|e| e.inner().as_ref()), &args);
        }));
    }
    builder
        .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, None))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(actualizaciones.build())
        .invoke_handler(tauri::generate_handler![ipc_invoke, ipc_send])
        .setup(|app| {
            crear_ventana(app)?;
            arrancar(app)?;
            ajustar_a_pantalla(app.handle());
            if let (Some(e), Some(n)) = (app.try_state::<Arc<ventana::EstadoDeVentana>>(), app.try_state::<Arc<nucleo::Nucleo>>()) {
                e.restaurar(app.handle(), n.plataforma.as_ref());
            }
            sistema::vigilar_energia(app.handle());
            permisos::conceder_microfono(app.handle());
            Ok(())
        })
        .on_window_event(|ventana, evento| avisar_ventana(ventana, evento))
        .build(tauri::generate_context!())
        .expect("no se pudo iniciar Sloth")
        .run(|app, evento| {
            // Antes de que se cierre la ventana se guarda cómo quedó.
            if let (tauri::RunEvent::ExitRequested { .. }, Some(e), Some(w)) = (&evento, app.try_state::<Arc<ventana::EstadoDeVentana>>(), app.get_webview_window("main")) {
                e.guardar_ahora(&w.as_ref().window());
            }
            if let (tauri::RunEvent::Exit, Some(n)) = (&evento, app.try_state::<Arc<nucleo::Nucleo>>()) {
                n.al_salir();
            }
        });
}
