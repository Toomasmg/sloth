# Para Mateo: migración de Sloth a Rust (dónde quedamos y cómo seguir)

Mateo: esto es para que sigas la migración de Sloth a Rust sobre Tauri sin tener que reconstruir el contexto. Está
al 28/11/2026. El plan general y la frontera técnica están en [`migracion-rust.md`](migracion-rust.md) y
[`migracion-tauri.md`](migracion-tauri.md). Acá va el estado real, lo que está a medias y lo que falta, en orden.

## 1. El objetivo

Sloth entero en Rust sobre Tauri 2, **sin Node**. Electron sigue siendo la app que se publica hasta que la versión
Tauri esté completa y probada: nada de esto cambia la app instalada de nadie mientras no se haga una release de
Tauri.

Regla que pidió Tomy: código escalable, sin parches ni duplicados. Antes de escribir algo, buscá si ya existe en
`native/core` o en `src-tauri/src/handlers/comun.rs`.

## 2. Cómo está armado hoy

| Pieza | Qué es |
|---|---|
| `native/core` (crate `sloth-core`) | La lógica de todo `src/main` y de todas las features, en Rust puro, sin Tauri. ~2060 tests (`cargo test --lib`). Lo que toca el SO o la UI entra por traits (`Entorno`, `Contexto…`) que implementa la cáscara. |
| `native/daemon` | El daemon de terminales en Rust (protocolo v2). |
| `native/helper` | `sloth-hook.exe`: hooks, statusline, aviso de Codex y el servidor MCP del chat (`sloth-hook chat-mcp`). Reemplaza a los `.cjs` que se corrían con `node`. |
| `src-tauri` | La app Tauri, sin Node en ejecución. `router.rs`: `ipc_invoke` atiende cada canal con su handler de Rust; un canal sin handler es un error. `canales.rs` registra todos y su test falla si la interfaz usa uno que Rust no atiende. |
| `src-tauri/src/nucleo/` | El dueño del estado: perfil, store, ajustes, terminales (daemon), agentes, cuentas. |
| `src-tauri/src/handlers/` | Una función por archivo, conectada al router. Las listas son `FUNCIONES_EN_RUST` y `FUNCIONES_DEL_NUCLEO` en `handlers/mod.rs`. |
| `src-tauri/src/e2e.rs` | Lo que los e2e le piden a la app (tamaño y X de la ventana, eventos a la UI, salir...), solo con `SLOTH_E2E=1`. |

Piezas que conviene conocer de la cáscara:

- `entorno.rs`: `Entorno::estado` lee el store (`sloth-state.json`) de solo consulta y `Entorno::pedir(canal, args)` le
  pide un cambio al dueño del store (el núcleo) por el router (ej. `workspaces:add`).
- `plataforma.rs`: eventos a la UI, abrir URL o carpeta, diálogos, portapapeles, papelera, guardar como, etc.
- `handlers/comun.rs`: helpers compartidos (`ahora_ms`, `nuevo_uuid`, `texto`, `fecha_local`, `ui`, `espacios`).
- `AlHook` (en `handlers/mod.rs`): avisos a las funciones, como `al_hook` (hooks de Claude), `al_enfocar`
  (foco de la ventana), `al_perfil` (perfil listo) y `al_salir`.

## 3. Lo que ya está en `staging` (todo con CI verde)

**Núcleo en Rust (lógica pura):** estado y migraciones, perfiles, hooks, ajustes, cupo, proveedores (Claude, Codex,
Copilot), escáner de uso, setup compartido, logger, cliente del daemon y armado de ptys, git, worktrees, history,
todas las features chicas (sleep, rendimiento, help, templates, onboarding, move-account, diagnóstico, report,
permissions, broadcast), export-import (cifrado **byte-compatible** con el de Node), dictado (con el cortador de
partes), prs, team, team-config, tickets completo, chat completo (red, PostgREST, GoTrue, Realtime, sesión cifrada
compatible con `safeStorage` de Electron en Windows, invitaciones, MCP), celular completo (sellos, servidor HTTP,
página embebida idéntica byte a byte), y las piezas de cuentas (detección de agentes, límites y aviso de Codex).

**Funciones que ya atiende Rust en la app Tauri** (sin pasar por Node): `git`, `help`, `report`, `team-config`,
`prs`, `chat`, `history`, `templates`, `worktrees`, `dictado`, `export-import`, `onboarding`, `tickets` y `team`.

PRs principales, por si querés leer el detalle: #172 a #182 (núcleo), #188, #195, #197 (tickets), #189 (prs/team),
#190, #193, #194, #199 (chat), #191 (celular), #192 (cambios tuyos de dictado y ajustes), #198 (router y cáscara),
#200, #201, #202, #203 (funciones conectadas al router), #204 (cuentas).

## 4. Ramas que estaban a medias: ya entraron

- `feat/estado-rust` (#205), `feat/cuentas-rust` (#207, los cinco canales `accounts:*`) y `feat/updater-tray-rust`
  (`handlers/updater.rs` y `handlers/tray.rs`) están en `staging`. Las ramas se pueden borrar.
- `fix/seguridad-urgente`: sus 14 parches ya están en `staging` con otros hashes (se verificaron `fsmonitor`,
  `NoDefaultCurrentDirectoryInExePath`, `remove_member` y `EncodedCommand`). Se puede borrar.
- Con la 0.9.0 todas las funciones y canales los atiende Rust y el proceso de apoyo ya no existe (ver
  `migracion-rust.md`, «Retiro de Node»).

## 5. Lo que falta, en orden

1. Probar la migración Electron → Tauri sobre una instalación real en otra PC o VM. El instalador desinstala el Sloth
   Electron y conserva `%APPDATA%\Sloth`. Nunca se probó.
2. Verificar `safeStorage` contra un archivo real de Electron (el formato `v10` se probó con un vector armado a mano).
3. Regenerar las capturas de los e2e, con OK de Tomy: las de referencia son de Electron y en Tauri difieren un 2-3 %.
4. Probar a mano la bandeja (ícono, punto ámbar de la barra de tareas y el diálogo «No volver a preguntar»).
5. Brechas de Tauri: menú de la aplicación, clic en notificaciones, adjuntar captura en «Reportar» y almacén de
   secretos en macOS y Linux.
6. Investigar `teclado › F6`, que falla de forma intermitente en Tauri y en Electron.
7. Respaldar la clave de firma del updater (`%USERPROFILE%\.sloth-keys\updater.key`). No se commitea nunca.
8. Changelog y versión solo en la rama de release.

## 6. Cómo trabajar

### Antes de arrancar: tus cambios en TypeScript también van a Rust

Mientras convivan las dos versiones, **cada cambio que hagas en `src/main` o `src/shared` tiene que estar también en
Rust** (o anotado como pendiente). Para no perder ninguno:

```sh
node scripts/deriva-rust.mjs            # lista el TS cambiado desde el último sync con Rust
node scripts/deriva-rust.mjs --avanzar  # cuando ya lo portaste: avanza la base (docs/migracion-rust-base.txt)
```

Ejemplo de lo que pasó: tu `dictadoPreciso` y las partes de 15 a 28 s del dictado se agregaron después a Rust en
#192.

### Conectar una función nueva al router

1. Mirá su núcleo en `native/core` y el TS original en `src/main/features/<nombre>*.ts`.
2. Creá `src-tauri/src/handlers/<nombre>.rs`. Modelo: `prs.rs` o `tickets.rs`. Mismos canales `feat:<nombre>:<op>`,
   misma validación de argumentos (los args de IPC no vienen validados) y mismos textos que el TS.
3. Registrala en `registrar_todo` y sumala a `FUNCIONES_EN_RUST`.
4. No escribas `sloth-state.json` ni los ajustes desde la función: leelos con `Entorno::estado` y pedí los cambios con
   `Entorno::pedir`.
5. Si la UI pide su estado una sola vez al arrancar, implementá `AlHook::al_perfil` para mandarlo cuando el perfil
   esté listo. Si no, la pantalla puede quedar en «Cargando…»: le pasó a Tickets.

### Comandos

```sh
# Núcleo
cargo test --manifest-path native/core/Cargo.toml --lib     # ~4 min en debug
# Cáscara
cargo test --manifest-path src-tauri/Cargo.toml
# App Tauri: siempre con tauri build (un cargo build --release suelto no embebe la UI)
npx tauri build --no-bundle
git checkout -- src-tauri/tauri.conf.json   # el build le cambia la versión: no lo commitees
# e2e sobre Tauri
SLOTH_TAURI_EXE=<target>/release/sloth.exe node scripts/e2e-tauri.mjs e2e/<spec>.spec.ts
# e2e sobre Electron (solo los specs de lo que tocaste)
npm run build && npx playwright test e2e/<spec>.spec.ts
```

- Nunca `test:e2e:update` para que un test pase.
- En Tauri las capturas fallan por las referencias de Electron: lo que importa es que pasen los `toBeVisible` y el
  comportamiento.
- Si tocás `src/preload`, `src/renderer` o `src/main`, corré también los specs de Electron afectados: la CI no
  corre el e2e de Electron.

### CI

Jobs: `verificar` (typecheck, tests, build), `rust`, `rust-hooks`, `rust-linux` (compila el núcleo en Linux) y
`tauri`. Mergeá solo con todo en verde. Los PR van a `staging`, de a uno, con rebase. Los PR de la migración tocan
casi siempre `src-tauri/src/handlers/mod.rs`, `FUNCIONES_EN_RUST`, `src/main/index.ts` y `docs/migracion-rust.md`: al
rebasar, quedate con lo de ambos lados.

## 7. Cosas para tener en cuenta

- **Tests intermitentes conocidos**:
  - `chat-auth.test.ts` falla con `listen EACCES` en algunas PCs.
  - `celular-espera.test.ts` falla según la carga.
  - En Rust, `features::redactar::tests::texto_enorme_sin_forma_de_secreto_no_se_cuelga` mide tiempo de pared y
    puede fallar con la PC cargada.
  - Corridos todos juntos, algunos specs de Electron fallan de a uno distinto y al repetirlos pasan.
- **Brechas de Tauri sin resolver**:
  - El clic en el aviso del sistema no abre la conversación del chat, porque Tauri no avisa el clic en Windows.
  - «Reportar» no adjunta captura de la ventana.
  - En macOS y Linux no hay almacén de secretos, así que la sesión del chat no queda guardada entre reinicios.
  - El overlay de la barra de tareas y el menú de la app: ver `migracion-tauri.md` y lo que resuelva
    `feat/updater-tray-rust`.
- **Rama `fix/seguridad-urgente`**: tiene 14 commits subidos sin PR. Por título y por contenido, casi todos parecen
  ya estar en `staging`, pero no se verificó uno por uno. Revisala antes de borrarla.
- **El Sloth instalado también se llama `Sloth.exe`**: nunca mates procesos por nombre en pruebas; cerrá por PID solo
  lo que lanzaste.
- El daemon de Node de la versión 0.8.0 tira a veces una aserción de `node-pty` (`remove_pty_baton`) al cerrar una
  terminal. Si aparece, «Omitir» y no «Anular» (anular mata el daemon y corta las terminales). El daemon de Rust no
  usa `node-pty`.
