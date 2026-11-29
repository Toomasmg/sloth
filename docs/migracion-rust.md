# Sacar Node: el main de Sloth en Rust

Objetivo: que Sloth no lleve Node. Hoy la cáscara de Tauri (`src-tauri`) lanza un proceso Node que corre el main
(`src/main`, ~26 mil líneas de TypeScript en 63 archivos y 80 de features, más ~4 mil de `src/shared`) con un
shim de `electron` (`src/sidecar`). Se pasa a Rust módulo a módulo en `native/core` (crate sin Tauri, con tests
propios) y la cáscara lo usa. Sloth anda y se puede publicar en cada paso; el proceso Node se retira cuando no
queda nada que correr ahí.

Tamaño real: ~26 mil líneas de main, ~4 mil de lógica compartida y ~17 mil de tests. Son meses de trabajo.
Cada módulo se porta con sus tests del TypeScript traducidos; donde hay fixtures (`src/main/fixtures`) los lee
también Rust, así las dos implementaciones se prueban contra el mismo archivo.

## Cómo conviven mientras tanto

- Rust es el dueño del estado. Las features que siguen en Node ven una copia de solo lectura del store (las
  features casi solo leen: ~120 lecturas contra 3 escrituras) y piden las escrituras y el daemon por llamadas
  asíncronas al núcleo de Rust.
- `ipc_invoke` busca primero un handler de Rust para el canal (`feat:<nombre>:<op>`); si no hay, reenvía al proceso
  de apoyo. Así cada feature pasa a Rust sin tocar a las demás.
- Al terminar: se quita `src/sidecar`, el shim de `electron`, el `node.exe` del instalador y `externalBin`.

## Orden

1. **Base (`native/core`)** — hecho: `versionado`, `persistencia` (JSON atómico, apartado de archivos dañados,
   respaldos), `avisos`, `store_core` y `store`. 58 tests.
1b. **Hooks sin Node** — hecho: `native/helper` es `sloth-hook.exe`, que reemplaza a los tres scripts que Claude Code y
   Codex ejecutaban con `node` (`sloth-hook.cjs`, la statusline y el aviso de Codex). `hooks.ts` lo copia a
   `userData/bin` y escribe sus comandos (con ruta 8.3 si hay espacios, porque PowerShell no ejecuta una ruta entre
   comillas seguida de argumentos). Una statusline envuelta con Node se migra sola. Si el ejecutable no está, se sigue
   con Node. Falta el servidor MCP del chat (`chat-mcp-script.ts`), que Claude también arranca con `node`.
2. **Núcleo de la app**: perfiles (`perfil`, `perfiles-core`, `perfiles-fs`), `setup`, `hooks` y servidor de hooks,
   cliente del daemon (protocolo v2 nativo), terminales (`ptys`), estado de agentes, `usage`, ventana
   (`window-state`), ajustes (`settings-model`, `settings`), y el equivalente de `index.ts` (registro de features,
   `state:get`, cuentas y espacios).
3. **Features chicas y aisladas**: sleep, rendimiento, help, avisos, diagnostico, onboarding, move-account,
   templates, report, permissions, broadcast.
4. **Features medianas**: history, git, worktrees, prs, team-config, team, perfiles, export-import, tickets, dictado.
5. **Features grandes**: chat (`chat`, `chat-data`, `chat-mcp`, `chat-auth`...), celular (servidor, remoto, terminal,
   página web), updater y tray (conectados en Rust: `handlers/updater.rs` y `handlers/tray.rs`).
6. **Retiro de Node**: quitar el proceso de apoyo, el shim, `node.exe` y `build-sidecar`. Los e2e ya hablan con Rust
   (`src-tauri/src/e2e.rs`).

## Reglas del port

- Mismo formato en disco, byte a byte donde importe: JSON con 2 espacios, orden de claves (`preserve_order`),
  campos desconocidos conservados, nombres de archivo y `version`. Un usuario puede volver a una versión anterior.
- Mismos textos de aviso y de error (la UI y los tests de la UI los muestran).
- Cada archivo del TypeScript que se porta se borra en la misma rama, junto con su test, cuando su reemplazo en
  Rust ya está conectado.
- Lo que se escribe en `userData` sigue yendo con tmp + rename y respaldo.

## Router híbrido (`src-tauri`)

`ipc_invoke(canal, args)` pasa por `Router` (`src-tauri/src/router.rs`): si el canal tiene handler en Rust lo atiende
ahí (en un hilo aparte, sin trabar la ventana) y si no lo reenvía al proceso de apoyo, igual que antes. `src-tauri`
depende de `sloth-core` por path; con el mismo `CARGO_TARGET_DIR` las dependencias comunes se compilan una vez.

- **Plataforma:** `plataforma.rs` implementa `sloth_core::app_state::Plataforma` sobre Tauri (eventos a la UI por
  `sloth://event`, abrir enlace o carpeta, elegir carpeta, error, portapapeles, zoom, ventana). La carpeta de datos es
  `%APPDATA%\Sloth`, la de Electron; `SLOTH_USER_DATA` la cambia en pruebas. El `safeStorage` de Electron lo replica
  `sloth_core::features::chat::safestorage` (mismo `Local State`); por ahora lo usa el chat.
- **Una función a la vez:** cada archivo de `src-tauri/src/handlers/` registra sus canales `feat:<nombre>:<op>` y se anota
  en `FUNCIONES_EN_RUST`. La cáscara le pasa esa lista al proceso de apoyo (`SLOTH_RUST_FEATURES`) y este no registra la
  función (`src/main/rust-features.ts`); en Electron no hay lista y todo sigue igual.
- **Perfil y estado (Rust es el dueño):** ver «Frontera del estado» más abajo.

Conectado: `git` (26 canales), `help` (2), `report` (4), `team-config` (11), `prs` (9), `chat` (42), `history` (9),
`templates` (10), `worktrees` (7), `dictado` (2), `export-import` (10), `onboarding` (6), `tickets` (20),
`team` (4), `tray` (2), `updater` (7), `broadcast` (2), `avisos` (1) y el núcleo
(`src-tauri/src/handlers_estado.rs`): `state:get`, `permission:pending`, `daemon:info`, `daemon:shutdown`, `accounts:add`,
`accounts:setShareSetup`, `accounts:remove`, `accounts:statuses`, `accounts:agentes`, `accounts:usage`,
`accounts:limitesCodex`, `accounts:setLimitesExperimentales`, `accounts:setAvisoDeTurno`, `workspaces:add|remove|update|reveal`, `ui:openPanes`,
`dialog:pickFolder`, `pty:start|write|resize|kill|cuentaOcupada|running|resumeOnce`, `clipboard:read|write`,
`feat:settings:get|set|reset|pickProjectsDir`, `feat:diagnostico:texto|crashPrevio|errorRenderer`
(`src-tauri/src/handlers/diagnostico.rs`), `feat:sleep:wake` (`handlers/sleep.rs`),
`feat:permissions:list|decide|rule:set|rule:remove|addRules|undo|focus` (`handlers/permissions.rs`),
`feat:move-account:summary|peek|move` (`handlers/move_account.rs`), `feat:rendimiento:estado|reaplicar`
(`handlers/rendimiento.rs`), `feat:perfiles:estado|crear|renombrar|cambiar|borrar|traerDeGithub|foto|actividad|cerrarAjenas`
(`handlers/perfiles.rs`) y los 16 de `feat:celular:*` (`handlers/celular.rs`). Estas siete son del núcleo porque viven
de su estado: ver `FUNCIONES_DEL_NUCLEO`.

- `sleep`: lo decide `nucleo/dormir.rs`, que el núcleo alimenta con cada hook, escritura, salida de terminal y la
  rehidratación del daemon. Un hilo revisa cada minuto (`SLOTH_SLEEP_AFTER_MS` para probar) y cierra la terminal de los
  inactivos. El comando de un espacio dormido es `claude --continue` antes de preguntarle al apoyo (`nucleo:comando`).
  Los dormidos se ven «Dormido» desde el primer `state:get`.
- `permissions`: `nucleo/permisos.rs` lleva `permissions.json` (reglas «Permitir siempre» e historial). Un pedido que
  cubre una regla se aprueba antes de mostrar la tarjeta (la ruta real se revisa contra el disco con
  `permissions_paths::DiscoReal`). Los avisos de Windows («pide permiso», «terminó», «te espera») salen del núcleo con el
  foco de la ventana de `Entorno`. En Tauri el aviso no tiene «Permitir» ni «Ver» y el clic no abre el espacio: Tauri no
  da acciones ni el clic en Windows. «celular» decide desde el celu con el mismo `Permisos::decidir` de las tarjetas.
- `move-account`: `nucleo/mover_cuenta.rs` valida como el TS (capacidad `moverCuenta`, carpeta y sesión de la cuenta
  destino, Claude trabajando o esperando), cierra la terminal, copia la conversación con `features::move_account` y
  cambia la cuenta del espacio directo en el store del núcleo (no hay canal de la UI para eso: `workspaces:update` solo
  cambia nombre e ícono). La próxima terminal retoma con `claude --resume <id>` solo con la cuenta destino y una vez
  (`Cuentas::retomar_una_vez`, lo mismo que `pty:resumeOnce`), sin preguntarle al apoyo. El resumen se pega entre
  corchetes en el primer `SessionStart` que llegue en 10 minutos (`Nucleo::al_hook`), con Enter aparte.
- `rendimiento`: `nucleo/rendimiento.rs` arma el Job Object con el script de PowerShell de `sloth-core` (el mismo texto que
  el de Node, lo revisa un test), corrido con el ejecutor del núcleo (sin ventana, 30 s de plazo y los datos por variables
  de entorno) en un hilo propio que hace las pasadas de a una. El dueño del Job es el daemon: entra con sus terminales y las
  nuevas lo heredan, así que no se suman al abrirse (eso es solo de Electron sin daemon). Se aplica al conectar el daemon
  (al arrancar o después de apagarlo), al reconectar (`Evento::Reconnect`), cuando `rendimiento` cambia en los ajustes
  (`Nucleo::guardar_ajustes`, 700 ms después del último cambio) y al enchufar o desenchufar: `sistema.rs` le pasa la
  energía al núcleo además de al apoyo. Sin `stderr`, el error de un script que falla o vence es «El script de
  rendimiento falló.» (Node mostraba «Command failed: …»).

- `perfiles`: `nucleo/perfiles.rs` con `perfiles_fs`, `perfiles_actividad` y `perfiles_github` de `sloth-core`, mismos textos
  que el TS. `perfiles.json` lo escribe solo Rust (tmp + rename, `version: 1`); el índice que se ve se relee después de
  cada cambio y, si releerlo falla, se conserva el anterior. Cambiar valida el destino antes de cerrar nada, cierra las
  terminales del perfil si se pidió, guarda el activo, marca `cambiando_perfil` y 150 ms después (para que la respuesta
  llegue a la UI) reinicia con `Plataforma::reiniciar` desde otro hilo: así pasa por `RunEvent::Exit`, `al_salir`
  conserva las terminales y se cierra el apoyo. «Traer de GitHub» corre `gh api user` con el ejecutor de git (15 s,
  16 KB) y baja la foto con ureq sin redirecciones y cortada a 512 KB; Electron la bajaba con `net.fetch`, que usa el
  proxy del sistema, y ureq no. La actividad (`<perfil>/actividad`) la escriben el núcleo (espacios), git (PR) y tickets
  con `perfiles_actividad::agregar_actividad`.

- `celular`: la función entera está en `sloth_core::features::celular::principal` (configuración, servidor del Wi-Fi y
  por Tailscale, quién entra, actividad, visores de terminal, ntfy y los canales) y el canal remoto en `celular::remoto`,
  que publica por un socket de Realtime propio (`chat::realtime`, ahora también manda Broadcast) con el token de la sesión
  del chat de Rust: un solo dueño del refresh token. Los timers de celular.ts son plazos de un solo hilo. La cáscara
  (`nucleo/celular.rs`) implementa `ContextoCelular` sobre el núcleo: cuentas, espacios y agentes del store, permisos del
  núcleo, la foto del buffer con un `start` vacío, las interfaces de red con `GetAdaptersAddresses` (los mismos nombres que
  `os.networkInterfaces()`), y los íconos y xterm.js dentro del ejecutable (`include_bytes!`; en Tauri instalado el apoyo no
  los encontraba). El núcleo le pasa la salida y el cierre de cada terminal, los hooks y los pedidos de permiso que no
  resolvió una regla. Arranca con la sesión del chat ya conectada (`Nucleo::arrancar_celular`, en `lib.rs`). El TS
  (`src/main/features/celular*.ts`) queda como respaldo: Electron lo sigue usando.

- `diagnostico`: el texto sale del log en memoria de Rust, de la marca de cierre inesperado (`logs/sesion.json`, que Rust
  toma al arrancar y deja limpia en `al_salir`; `MarcaDeSesion` en `nucleo/arranque.rs`) y de los ajustes del núcleo. Las
  funciones activas son las de Rust más las que el apoyo registró (las manda con `rust.nucleo listo`). En lugar de
  Electron, Node y Chrome muestra la versión de WebView2. `errorRenderer` escribe en el log de Rust.

- `chat`: config y login (`principal`), datos y Realtime (`datos`) y el lado main del MCP (`mcp_main`), con la sesión cifrada
  como en Electron. Si una cuenta tiene terminales abiertas se pregunta con `pty:cuentaOcupada`; `cuentaPreparada`,
  `cuentaBorrada` y `terminalCerrada` se los avisa el núcleo directo (`AlHook::al_evento`). Los avisos a la persona van
  a `Avisos::global()` (los muestra `avisos`). «celular» toma la sesión con `Chat::sesion_chat` (cerrar las sesiones de
  los otros dispositivos es `Auth::cerrar_otras`). El aviso del sistema de un mensaje
  no abre la conversación al hacer clic: el aviso de Tauri en Windows no avisa el clic. El TS de chat
  (`src/main/features/chat*.ts`) queda como respaldo, igual que el de git: Electron lo sigue usando.

- `avisos`: `feat:avisos:tomar` y el evento `feat:avisos:nuevos` salen de `sloth_core::avisos::Avisos::global()`, donde
  avisan el arranque, los archivos de Rust y las funciones de Rust (`handlers/avisos.rs`). Las funciones que siguen en el
  apoyo y sus archivos (`json-file.ts`) también avisan: `mandarAvisosA` de `src/main/avisos.ts` le pasa cada texto a Rust
  con `rust.avisos`, así hay una sola lista y nadie más la vacía. Rust deja cada aviso en el log («avisos»), como Node.
- `broadcast`: solo guarda los «Últimos envíos» (`features/broadcast.json`, por perfil); el envío lo hace la UI con
  `pty:write`.
- `help`: el changelog lo genera `src-tauri/build.rs` desde `src/shared/changelog.ts` (`scripts/changelog-json.mjs`, con
  Node) y entra con `include_str!`; no hay copia a mano.
- `report`: la línea del daemon sale de `daemon:info` (1,5 s como mucho). La captura de la ventana no existe en Tauri
  todavía: `capture` responde un error claro.
- `prs`: abrir la rama de un PR puede crear un espacio; lo hace el núcleo, pedido por el router
  (`Entorno::pedir("workspaces:add")`, mismas validaciones que «Nuevo espacio»).
- `tickets`: el `Entorno` de `servicio.rs` está en `handlers/tickets.rs` (cuentas y espacios de `Entorno::estado`, consumo
  de 5 h con `usage::EscanerUso`). Corre `claude -p`, `codex exec` y `gh` con `claude_run::ProcesoRun` y el entorno de la
  cuenta (`proveedores_fs::env_cuenta`, `ptys_core::entorno_limpio`). «Empezar» pide `workspaces:add` al núcleo.
  La UI pide su estado una sola vez al arrancar: el núcleo le avisa `AlHook::al_perfil` apenas arranca
  (el perfil se carga antes de registrar las funciones).
- `team`: lee en memoria lo que trae Tickets (`Tickets::para_equipo`) y se entera de cada cambio (`Tickets::al_cambiar`).
- Las funciones de Rust leen cuentas y espacios de la copia en memoria del núcleo (`Entorno::estado`).
- `history`: borrar manda el `.jsonl` a la Papelera (crate `trash`) y retomar crea el espacio con `workspaces:add`. Pregunta
  al núcleo si una terminal está viva (`pty:running`), pide que la próxima arranque con `claude --resume <id>`
  (`pty:resumeOnce`) y la reinicia con
  `pty:kill` más `ui:command` `restart-pane`, como `restartTerminal`. El modo liviano se lee de `feat:settings:get`.
- `templates`: `templates.json` lo escribe solo Rust (versionado y tmp + rename de `ArchivoPlantillas`). Crear un espacio
  desde una plantilla va por `workspaces:add`; la cuenta sugerida usa `accounts:usage` y `accounts:statuses` del dueño.
- `worktrees`: el contexto de `worktrees_feature` pide al dueño la baja de espacios (`workspaces:remove`), cerrar terminales
  (`pty:kill`), el modo solo lectura y la actividad de los agentes (`state:get`). El espacio de una rama nueva se da de alta
  con `workspaces:add` y la carpeta de la rama como repo (como «Abrir rama» de prs): con la rama, ese canal crearía otro
  worktree. Queda sin `branch` guardado; la rama se lee de git.
- `dictado`: whisper-cli corre con el ejecutor del núcleo (sin ventana, con el plazo de `timeout_ms`) desde
  `vendor/whisper` o los recursos instalados (`sidecar::raiz_de_la_app`). El modelo se baja con `asegurar_modelo` sobre
  ureq sin seguir redirecciones (el núcleo revisa el host de cada salto y el SHA-256). El WAV llega por el puente de Tauri
  como arreglo u objeto con índices (un `Uint8Array` pasado por JSON); el proceso de apoyo lo rechazaba.
  `dictadoPreciso` se lee de `feat:settings:get`.
- `export-import`: arma y lee el `.sloth` con `export_import*` y `export_crypto` (cifrado compatible con Node). Los ajustes
  saneados salen de `feat:settings:get`; plantillas, reglas y equipo se leen de sus archivos sin escribirlos. Importar pide
  al dueño `accounts:add` (y `accounts:setShareSetup` si el archivo lo apaga), `workspaces:remove` y `workspaces:add`;
  plantillas, ajustes y reglas los sigue guardando la UI con sus canales.

Siguen en el proceso de apoyo `avisos` (muestra los avisos a la persona, también los de Rust) y `perfiles`.

El TS de `git` (`src/main/features/git.ts`, `git-ops`, `git-run`) queda como respaldo: Electron lo sigue usando y worktrees,
prs y otros lo importan. Se borra cuando Electron se retire.

## Frontera del estado (Rust dueño, apoyo con copia)

En la cáscara de Tauri hay un solo dueño de `sloth-state.json`, `features/settings.json`, las terminales y el estado
de los agentes: `src-tauri/src/nucleo` (`Nucleo`). Electron no cambia (no hay puente nativo).

- **Arranque:** Rust elige la carpeta de datos (`%APPDATA%\Sloth` o `SLOTH_USER_DATA`), inicia el logger
  (`logs/sloth.log`), trae la carpeta de AntiRea si hace falta, prepara los perfiles con sus migraciones
  (`perfiles_fs`), carga el store (`sloth_core::store`, con respaldo antes de migrar y solo lectura si es de una versión
  futura) y la Configuración. Con los perfiles bloqueados muestra el error y sale sin tocar nada. Después lanza el apoyo
  con `SLOTH_PERFIL_RUST` (perfil, carpeta e índice): `perfil.ts` usa eso y no repite la
  migración. El apoyo espera la primera copia antes de arrancar su main (`whenReady` del shim).
- **Copia de solo lectura:** Rust empuja por el protocolo del apoyo (`native-event`) `rust.estado` (store completo,
  solo lectura, confiable) después de cada cambio, `rust.ajustes`, `rust.agentes`/`rust.agente`, `rust.pty` (data,
  exit, hook, permission, permission-resolved, write, tam, start, sesiones, ajenas, info). Del lado del
  apoyo: `Store` en modo espejo, `currentSettings()` de la copia, `TerminalRemota` con la forma del backend del daemon
  (`src/main/nucleo-rust.ts`, lógica pura en `espejo-rust.ts`).
- **Escrituras del apoyo:** el store espejo aplica el cambio en su copia (quien llama lo lee enseguida) y lo pide a Rust
  (`rust.store`: addAccount, updateAccount, updateWorkspace con los campos a quitar, removeAccount, addWorkspace,
  removeWorkspace, setOpenPanes); Rust valida, guarda y contesta con otra copia. `patchSettings` va por `rust.ajustes`.
  Terminales, agentes y lo demás por `rust.nucleo` (start, write, resize, kill, list, answer, setAgent, addWorkspace,
  removeWorkspace, prepareAccount, cerrar, log). `write`, `resize` y `log` se atienden en
  el orden en que llegan. Los avisos a la persona van por `rust.avisos` (ver `avisos` más arriba).
- **Lo que Rust le pregunta al apoyo** (canales `nucleo:*`, que la interfaz no puede invocar): el comando de un espacio
  cuando una función del apoyo lo reemplaza (`nucleo:comando`) y el aviso antes de borrar una cuenta
  (`nucleo:cuentaBorrada`). Al preparar una cuenta Rust instala hooks y setup compartido, pone el aviso de turno de Codex
  (`notify`, con `sloth-hook.exe`) y avisa `rust.cuentaPreparada`: el apoyo corre las funciones que escuchan.
- **Logger:** el archivo, el log en memoria y la marca de sesión son de Rust. El apoyo manda cada línea a Rust.
- **Terminales:** Rust se conecta al daemon de Rust (`native/daemon`) con E/S superpuesta (tokio), lo lanza suelto si no
  está y reconecta con `daemon_cliente`. No hay terminales en proceso ni daemon de Node: si el daemon no arranca,
  `pty:start` devuelve el error. Con `SLOTH_INPROCESS=1` (pruebas) el daemon se apaga al salir, como pasaba con las
  terminales en proceso de Electron. Al cerrar decide con `decidir_cierre_terminales` («Terminales vivas», cambio de
  perfil, terminales de otros perfiles).
- **Sigue en el apoyo y escribe en userData sin ser estado:** los scripts de hooks (`writeHookScript`) y los archivos
  de cada función que no pasó. `perfiles.json` es de Rust: el arranque lo migra y la función `perfiles` lo reescribe
  (crear, renombrar, borrar, cambiar). El apoyo recibe el índice del arranque en `SLOTH_PERFIL_RUST` y ya no lo usa
  después: ninguna de sus funciones lee perfiles.

## Retiro de Node: lo que todavía pasaba por el apoyo

Inventario para sacar el proceso de apoyo (etapa 6 de «Orden»). Con #217 todas las funciones de
`src/main/features/index.ts` y los canales del núcleo los atiende Rust.

- **Canales de la interfaz:** el único que seguía yendo al apoyo era `tauri:open-external` (los enlaces de `window.open`
  y `target=_blank` de `tauri-bridge.ts`); ahora lo atiende `ventana.rs`. Todos los canales se registran en
  `canales.rs`, y su test `cada_canal_que_usa_la_interfaz_tiene_handler_en_rust` falla si la interfaz usa uno sin handler
  en Rust: lee los del núcleo de `src/shared/api-bridge.ts`, los `feat:<función>:<op>` que registra el main de Electron
  (`ctx.handle` en `src/main/features`, que es con lo único que la interfaz puede hablar) y los de `tauri-bridge.ts`.
- **Pruebas:** lo que los specs hacen en Electron con `app.evaluate` (tamaño y X de la ventana, el celu simulado, eventos
  a la interfaz, salir, espiar los enlaces) pasa por funciones de `e2e/sloth.ts` (`fijarTamano`, `cerrarConX`,
  `abrirVentana`, `enviarALaUi`, `salir`, `espiarNavegador`...). En Tauri usan los canales `e2e:*` de
  `src-tauri/src/e2e.rs`, que solo existen con `SLOTH_E2E=1`; los diálogos de la X siguen en `handlers/tray.rs`. Ya no
  hay `e2e:evaluate` en el apoyo.
- **Lo que el apoyo hacía por su cuenta y pasó a Rust:**
  - Tamaño, posición y maximizado de la ventana (`window-state.json`): `ventana.rs` con `sloth_core::window_state_fs`, el
    mismo archivo y el mismo formato que `window-state.ts`. Se restaura al arrancar y se guarda 500 ms después de cada
    cambio, y al tocar la X y al salir aunque no se haya movido.
  - El fondo de la ventana según el tema y «Abrir Sloth al iniciar Windows»: `settings.ts` los aplicaba con cada copia
    `rust.ajustes`; ahora `Nucleo::guardar_ajustes` y `Nucleo::pintar_ventana` (`settings_model::fondo_de_ventana`).
  - `sloth-hook.exe`: Rust lo buscaba con `SLOTH_RESOURCES` y `SLOTH_APP_PATH`, que solo tenía el apoyo, y el instalador
    de Tauri no lo llevaba. Instalado, los hooks quedaban con `node sloth-hook.cjs` (los scripts que escribe
    `writeHookScript`). Ahora sale de los recursos (`daemon/sloth-hook.exe`, lo copia `prepare-tauri.mjs`).
- **Lo que solo existe para el apoyo y se va con él:**
  - Rust → apoyo: las copias `rust.estado`, `rust.ajustes`, `rust.agentes`, `rust.agente`, `rust.pty` y
    `rust.cuentaPreparada`, y los eventos `window`, `theme`, `screen:displays`, `login-item`, `power`, `power:battery`,
    `app` y `notification:click`. Ya no los lee nadie: ninguna función corre en el apoyo.
  - Rust le pregunta `nucleo:comando` (siempre `null`: retomar y despertar ya los resuelve `Cuentas::comando`) y
    `nucleo:cuentaBorrada` (no hay funciones que escuchen).
  - Apoyo → Rust: `rust.nucleo listo` (`state:get` lo espera hasta 15 s), `rust.nucleo cerrar` y `app.exit` (el cierre: la
    bandeja le manda `window close` y el apoyo sale), `rust.nucleo log` y `rust.avisos`.
  - Arranque y build: `sidecar.rs` (con `node.exe` junto al ejecutable por `externalBin`), `build-sidecar.mjs`, y node-pty
    y el daemon de Node en el instalador. `sistema::empujar_estado` solo mira la energía (para «rendimiento») si hay apoyo.
