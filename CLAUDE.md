# Sloth

App de escritorio (Tauri: Rust + React + TypeScript sobre WebView2, Windows primero) para usar varias cuentas de Claude Code, cada una en su terminal y su repo. No lleva Node en ejecución: Node solo se usa para compilar la interfaz y para los tests. Textos de la UI, comentarios y commits en español rioplatense (voseo).

## Estructura
- `src-tauri/`: la app. `lib.rs` arma la ventana, la bandeja y el router. `router.rs` atiende cada canal (`ipc_invoke` / `ipc_send`) con su handler de Rust: un canal sin handler es un error.
- `src-tauri/src/nucleo/`: el dueño del estado (perfil, `sloth-state.json`, ajustes, terminales, agentes, cuentas, espacios). `handlers_estado.rs` atiende los canales del núcleo (`state:get`, `accounts:*`, `workspaces:*`, `pty:*`...).
- `src-tauri/src/handlers/<función>.rs`: una función por archivo. Registra `feat:<función>:<op>` con `router.registrar(...)` y avisa a la UI con eventos. Los argumentos que llegan de la UI no vienen validados: validalos (en `native/core`). Los helpers compartidos están en `handlers/comun.rs`; buscá ahí antes de escribir uno.
- `src-tauri/src/canales.rs`: registra todos los handlers. Su test falla si la interfaz usa un canal que Rust no atiende: lee los `invoke('feat:...')` de `src/renderer` y `canales-ui.txt` (los canales que la interfaz arma con el nombre de la operación).
- `src-tauri/src/e2e.rs`: lo que los e2e le piden a la app (ventana, X, diálogos, eventos a la UI), solo con `SLOTH_E2E=1`.
- `native/core/` (crate `sloth-core`): la lógica pura de todo lo anterior, sin Tauri y con sus tests. Lo que toca el SO o la UI entra por traits o closures que pone `src-tauri`.
- `native/daemon/`: el daemon de terminales (sigue vivo al cerrar la app). `native/helper/`: `sloth-hook.exe` (hooks de Claude Code y Codex, statusline y MCP del chat).
- `src/renderer/src/features/<nombre>/`: la parte visual de cada función. Se suma en `features/registry.ts` (`FEATURE_UIS`). `tauri-bridge.ts` arma `window.sloth` sobre los comandos de Tauri.
- `src/shared/`: tipos y lógica de la interfaz que también usa la página del celu (`src/celu-web`). No importa del renderer.
- `e2e/`: pruebas visuales con Playwright sobre el ejecutable de Tauri.

### Cómo se suma una función
1. La lógica en `native/core/src/features/<función>.rs`: validar lo que llega, decidir y armar las respuestas, con tests.
2. El handler en `src-tauri/src/handlers/<función>.rs` (con su `NOMBRE`), sumado a `FUNCIONES_EN_RUST` y a `registrar_todo` en `handlers/mod.rs`. Si vive del estado del núcleo, va en `FUNCIONES_DEL_NUCLEO` y se registra en `canales.rs`.
3. La UI en `src/renderer/src/features/<función>/`, sumada a `registry.ts`, que habla por `window.sloth.feat.invoke('feat:<función>:<op>')` y `feat.on`.
4. Si la UI arma el canal con el nombre de la operación (`` `feat:x:${op}` ``), sumalo a `canales-ui.txt`.

## Comandos
- `npm run dev`: la app con `tauri dev` (Vite con recarga para la interfaz; Rust se recompila al guardar). Compila antes los ejecutables de `native/` y arma `src-tauri/stage`. Para una instancia de prueba al lado de la instalada: `SLOTH_USER_DATA=<carpeta> npm run dev`.
- `npm run typecheck`: tsc sin emitir.
- `npm test`: tests de la interfaz, `src/shared` y `scripts` con `node --test`, usando el type stripping de Node (necesita Node ≥ 22.18).
- `cargo test` en `native/core`, `native/daemon`, `native/helper` y `src-tauri` (este último necesita `src-tauri/stage`: `node scripts/prepare-tauri.mjs`).
- `npm run build`: la interfaz (`vite build` en `out/renderer`, el `frontendDist` de Tauri), los ejecutables de `native/` en `out/daemon` y Whisper. `npm run build:tauri`: además el ejecutable de Tauri, sin instalador.
- `npm run test:e2e`: `build:tauri` más Playwright. Con el ejecutable ya armado alcanza `npx playwright test` (o `SLOTH_TAURI_EXE=<exe>`). Nunca uses `test:e2e:update` para que un test pase: si cambia una captura, explicá por qué.
- `npm run release:tauri`: instalador firmado y publicación en GitHub (`TAURI_SIGNING_PRIVATE_KEY`; `--sin-subir` solo arma `dist-tauri/`). Publica también `latest.yml` para que las instalaciones viejas de Electron se pasen a Tauri.
- `prepare-tauri.mjs` pone en `tauri.conf.json` la versión de `package.json`: fuera de una release, deshacé ese cambio.

## Estilo
- En TypeScript, sin punto y coma, comillas simples y 2 espacios. En Rust y en TypeScript, mirá el archivo vecino antes de escribir.
- Comentarios solo para explicar el porqué que no se ve en el código. Nada de separadores, pasos numerados ni JSDoc que repita la firma.
- Sin `any`, sin `console.log` y sin `catch {}` vacío que trague errores reales.
- Lo que se pueda testear va en un módulo puro (en Rust, en `native/core`; en TypeScript, sin `node:*` si lo usa la interfaz) con sus tests. En los módulos de TypeScript que corren con `node --test` no van enums, namespaces ni parameter properties (el type stripping no los soporta), y los imports de tipos van con `import type`.
- Lo que se escribe en la carpeta de datos va con tmp más rename (`escribir_json_atomico` de `native/core/src/persistencia.rs`). Nunca se pisa un archivo del usuario sin respaldo (`respaldar`).
- Archivos versionados: cada JSON de la carpeta de datos lleva `version` (sin `version` = 1). Un cambio de formato es una migración pura en el mapa de `Migraciones` que se pasa a `migrar` de `native/core/src/versionado.rs`, con test y fixture del archivo viejo. Si la versión es más nueva que la app (`EstadoVersion::Futura`): solo lectura, nunca se reescribe. Antes de migrar, `respaldar()`; los campos desconocidos se conservan. Ejemplos: `store_core.rs`, `features/templates.rs`, `features/celular/acceso.rs`. Con `leer_json`, `OpcionesLectura::con_version` hace la migración, el respaldo y la solo lectura de una versión futura (`git.json`, `history.json`, `broadcast.json`). Un archivo que se rearma en cada arranque (`chat-mcp.json` del pipe, `logs/sesion.json`) lleva `version` igual; si es de una versión futura, `logs/sesion.json` no se pisa.
- Leer-modificar-escribir un JSON va con `actualizar_json` (bajo el cerrojo del archivo); un estado en memoria se guarda con `guardar_json_con`, que arma la foto bajo ese cerrojo.
- Los datos que vienen de afuera (tickets, nombres, comentarios) no van a un prompt ni a una terminal sin validar.
- La carpeta de datos es la misma que usaba la versión Electron (`%APPDATA%\Sloth`): lo que dejó se sigue leyendo.

## Ramas y PR
- Las ramas salen de `origin/staging` y el PR va a `staging`. Nunca se trabaja sobre `main`.
- Antes del PR, rebase sobre `origin/staging`. La CI corre typecheck, lint:css, test, el build, `cargo test` de `native/` y la cáscara de Tauri.
- La versión de `package.json` y `src/shared/changelog.ts` se tocan solo en la rama de release.
