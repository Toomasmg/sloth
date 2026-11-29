# Migración de Sloth a Tauri

**Terminada.** Sloth se publica como Tauri desde la 0.9.0 y Electron se retiró del repo en la rama
`chore/sin-electron`: se fueron `src/main`, `src/preload`, el daemon de Node y la config de electron-builder. Lo que
sigue queda como historia de cómo se hizo. Para trabajar hoy, ver `CLAUDE.md`. Lo único que queda de Electron es a
propósito: la migración de las instalaciones viejas (`src-tauri/installer-hooks.nsh` y el `latest.yml` que publica
`release-tauri.mjs`) y la lectura de los datos que dejó (por ejemplo la sesión del chat cifrada con `safeStorage`).

Decisión: incremental. Tauri pone la ventana y lo nativo; la lógica del main (src/main, ~32k líneas de TypeScript,
80 features, 161 handlers `feat:<nombre>:<op>`) corrió primero en un proceso Node de apoyo y se pasó a Rust función por
función. Ya no queda nada en Node: la app Tauri es solo Rust (ver `migracion-rust.md`). Sloth anda y se publica en cada
hito.

## Cómo encajan las piezas

- **Rust (src-tauri):** ventana, bandeja, menú, updater, protocolos, portapapeles, diálogos, notificaciones,
  y el daemon de terminales (ya hecho en `native/daemon`).
- **El main en Rust:** el núcleo (`src-tauri/src/nucleo`) y una función por archivo en `src-tauri/src/handlers`,
  sobre `native/core`. `invoke` desde la UI -> router de Rust -> handler -> respuesta, y eventos al revés.
- **Renderer:** React sin cambios de fondo. `window.sloth` se reimplementa sobre `invoke`/`listen` de Tauri
  (hoy solo se usan 6 llamadas distintas; los canales `feat:*` pasan por `isFeatChannel`).

## Hitos

1. **Cáscara:** ventana Tauri que carga el renderer actual, con el sidecar Node corriendo el main sin
   Electron. Shim de las APIs de electron que el main usa (`shell`, `dialog`, `clipboard`, `app`, `session`,
   `Notification`, `safeStorage`, `powerMonitor`, `screen`, `nativeImage`) que llaman a Rust por el puente.
2. **Nativo en Rust:** bandeja, menú, ventana (tamaño mínimo 900x560, estado), atajos, deep links y
   protocolos propios, notificaciones, portapapeles, diálogos.
3. **Updater y empaquetado:** instalador NSIS de Tauri, updater firmado, migración de userData desde la
   instalación Electron (misma carpeta, sin pérdida de datos), daemon `.exe` como recurso.
4. **Features a Rust**, de las simples a las complejas, cada una quitando su parte del sidecar: ajustes,
   historial, plantillas, ramas/git, PRs, tickets, permisos, broadcast, celular, chat, dictado.
5. **Apagar el sidecar** cuando no quede nada, y quitar Electron (hecho).

## Riesgos conocidos

- `protocol`/`session` de Electron (17 y 32 usos): hay que ver qué hace cada uno (CSP, esquema propio,
  proxy). WebView2 no tiene un equivalente directo de `session`.
- `safeStorage` (cifrado con DPAPI): reemplazo por `windows` crate o un keyring; no se puede perder lo guardado.
- e2e con Playwright sobre Electron: hay que moverlos a WebView2 (CDP) o a tauri-driver.
- Autoupdate: las instalaciones actuales de Electron deben poder actualizarse al build Tauri sin reinstalar.

## Entorno de build (esta PC)

Rust (MSVC) con Build Tools en `D:\VS\BuildTools`; `CARGO_HOME`/`RUSTUP_HOME` en `D:\rust`.

## Estado (todos los hitos hechos)

Hito 3: `npm run release:tauri` arma el instalador NSIS firmado (sin Node: el ejecutable, el daemon de terminales,
`sloth-hook.exe`, el ícono y Whisper), `latest.json` para el updater de Tauri y `latest.yml` para que las instalaciones de Electron se actualicen
con electron-updater al mismo instalador (nombre `Sloth-Setup-<versión>.exe`). El instalador desinstala el Sloth de
Electron (clave `0169b5fe-...` en HKCU) sin tocar `%APPDATA%\Sloth` y se vuelve a abrir con `--force-run`.
La clave de firma está en `%USERPROFILE%\.sloth-keys\updater.key` de la PC de Mateo (fuera del repo): hay que guardarla y pasarla en
`TAURI_SIGNING_PRIVATE_KEY` al publicar; la pública va en `tauri.conf.json`.

Probado: build del instalador y ejecutable de release con recursos en otra carpeta (UI embebida, daemon Rust).
No probado: instalar encima de una instalación de Electron, el relanzado y la actualización por el updater de Tauri.
Hacerlo en una PC o VM de prueba antes de publicar una release. El updater es de Rust (`src-tauri/src/handlers/updater.rs`)
y respeta el canal de los ajustes: estable con el `latest.json` del endpoint y beta con el de la última prerelease de GitHub.

Hito 2 (ventana y bandeja):

Hito 2: ventana sin marco con botones propios (`layout/WindowControls.tsx`) y arrastre por `-webkit-app-region`,
tamaño y posición guardados en `window-state.json` (`ventana.rs`), cierre cancelable (la X -> confirmación o bandeja ->
`app.exit`) y bandeja del sistema con menú dinámico.

## Detalle del hito 1

La ventana de Tauri carga el renderer y `window.sloth` funciona sobre `ipc_invoke` / `ipc_send` / `sloth://event`.

Se prueba a mano con `npm run build && node scripts/prepare-tauri.mjs` y `npx tauri build --debug --no-bundle`; el
ejecutable queda en `src-tauri/target/debug/sloth.exe`.

### Resuelto después del hito 3

- `safeStorage` compatible con Electron (`sloth_core::features::chat::safestorage`): clave AES en `Local State`
  protegida con DPAPI y formato `v10`; lo que guardó Electron se sigue leyendo.
- Arrastrar archivos y carpetas: `tauri-archivos.ts` convierte el evento de Tauri en eventos DOM con `File` que
  recuerdan su ruta (`api.pathForFile`).
- Portapapeles con imagen (`clipboard.read`), papelera (`shell.trashItem`), color de fondo, tema del sistema,
  pantallas, batería (`powerMonitor`), inicio con Windows e instancia única.
- Micrófono del dictado: WebView2 lo concede sin preguntar (`permisos.rs`), como hacía `session` en Electron.
- Zoom con Ctrl + / - / 0 (`zoom-keys.ts` compartido con el main).
- e2e sobre Tauri: `npx playwright test` lanza `src-tauri/target/release/sloth.exe` (`npm run build:tauri`) y se
  conecta por CDP. Lo que en Electron era `app.evaluate` lo atienden los canales `e2e:*` de Rust
  (`src-tauri/src/e2e.rs`, solo con `SLOTH_E2E=1`), detrás de las funciones de `e2e/sloth.ts`. Las capturas de
  referencia se rehicieron sobre WebView2 al retirar Electron.
- CI: job `tauri` (daemon Rust con sus tests y `cargo check` de la cáscara).

### Brechas que quedan

- Menú de aplicación y clics en notificaciones (el plugin de Tauri no los da en escritorio).
- Bandeja (`src-tauri/src/handlers/tray.rs`, de Rust): se probó la decisión de la X y sus diálogos, no el ícono en la
  bandeja de Windows. El punto ámbar de la barra de tareas (`SetOverlayIcon`) y el diálogo con «No volver a preguntar»
  (`TaskDialogIndirect`) están en `ventanas_win.rs`.
