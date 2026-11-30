<p align="right"><a href="README.en.md">English</a></p>

<p align="center">
  <img src="docs/img/hero.svg" width="100%" alt="Sloth: varias cuentas de Claude Code a la vez, cada una en su terminal y su repo">
</p>

<p align="center">
  <a href="https://github.com/Toomasmg/sloth/releases/latest"><img src="https://img.shields.io/github/v/release/Toomasmg/sloth?labelColor=1C1F29&color=47848F&label=versi%C3%B3n" alt="Última versión"></a>
</p>

Sloth es una app de escritorio para Windows que abre varios Claude Code a la vez, cada uno con su cuenta, su carpeta y su terminal, y te muestra cuál está trabajando, cuál terminó y cuál te está esperando.

Claude Code usa una sola carpeta de configuración por usuario: una cuenta por vez. Si tenés una cuenta personal y otra del trabajo, o querés varios agentes en repos distintos, terminás cerrando sesión y revisando terminales sueltas una por una. Sloth le da a cada cuenta su propia carpeta y junta todo en una ventana.

[Descargar para Windows](https://github.com/Toomasmg/sloth/releases/latest) · [Qué hace](#qué-hace) · [Instalación](#instalación) · [Cómo funciona](#cómo-funciona) · [Desarrollo](#desarrollo)

<p align="center">
  <img src="docs/img/demo.gif" width="100%" alt="Tres Claude Code trabajando en grilla; uno pide permiso, se aprueba desde la tarjeta y los otros terminan">
</p>
<p align="center"><sub>Grabada con la app real y datos de ejemplo (<code>npm run readme:demo</code>).</sub></p>

## Qué hace

- **Cuentas separadas.** Cada cuenta tiene su login y su historial, y una terminal nunca usa otra por accidente.
- **Espacios.** Cada tarea es un espacio: una carpeta, una cuenta y una terminal. Se ven en grilla, con el color de su cuenta.
- **Estado en vivo.** Listo, Trabajando, Te necesita, Terminó o Cerrado, sin revisar una por una.
- **Permisos desde la app.** Cuando Claude pide permiso aparece una tarjeta: aprobar, aprobar siempre, rechazar o responder en la terminal.
- **Terminales que siguen vivas.** Si cerrás la ventana, los agentes siguen trabajando; al reabrir se reconecta con todo el historial.
- **Uso por cuenta.** Tokens de las últimas 5 h, de hoy y de 7 días. Al crear un espacio, Sloth sugiere la cuenta que menos usaste.
- **Enviar a varios.** El mismo mensaje a los Claude que elijas, cada uno en su terminal.
- **Tickets y plantillas.** Un espacio a partir de un ticket (`PROJ-123`) o de una plantilla con cuenta, rama y primer mensaje.
- **Ramas aparte.** Los `git worktree` de tus repos, para que dos agentes no trabajen en la misma carpeta.
- **Git.** Cambios, commit, ramas y PR con `gh`, siempre a pedido.
- **Dictado.** Whisper corre en tu PC: anda sin internet y el audio no sale de tu computadora.
- **Paleta (`Ctrl+K`).** Espacios, acciones y personas desde el teclado.

<details>
<summary>Más</summary>

- **Retomar**: al reabrir un espacio se usa `claude --continue` si ya hubo una conversación en esa carpeta.
- **Mover un espacio a otra cuenta**: la conversación se copia a la cuenta destino y Claude sigue donde estaba. Es siempre manual.
- **Dormir espacios inactivos**: cierra el Claude de un espacio sin uso para liberar memoria y lo retoma al despertarlo, solo si no hay permisos esperando ni texto sin enviar.
- **Historial**: las conversaciones de cada cuenta, leídas de sus transcripts.
- **Equipo y chat**: en qué anda cada uno (GitHub con `gh`, solo lectura) y un chat de equipo sobre tu propio proyecto de Supabase. Ver [`docs/chat-equipo.md`](docs/chat-equipo.md) y [`docs/team-config.md`](docs/team-config.md).
- **Llevar la configuración a otra PC**: un archivo `.sloth`, con contraseña opcional. Nunca incluye tokens, credenciales ni sesiones.
- **Actualizaciones**: desde los releases de este repo. Nada se descarga solo y actualizar no corta las terminales.
- **Privacidad**: qué guarda Sloth, qué sale de tu PC y cómo borrarlo, en [`PRIVACY.md`](PRIVACY.md). No hay telemetría.

</details>

<table>
<tr>
<td width="50%"><img src="docs/img/nuevo-espacio.png" alt="Diálogo Nuevo espacio"></td>
<td width="50%"><img src="docs/img/enviar-a-varios.png" alt="Diálogo Enviar a varios espacios"></td>
</tr>
<tr>
<td align="center"><sub>Nuevo espacio: carpeta, cuenta y primer mensaje.</sub></td>
<td align="center"><sub>Enviar a varios: un mensaje, varios Claude.</sub></td>
</tr>
</table>

## Instalación

Necesitás Windows x64 y [Claude Code](https://docs.claude.com/en/docs/claude-code) instalado.

Bajá `Sloth_<versión>_x64-setup.exe` de [Releases](https://github.com/Toomasmg/sloth/releases/latest). Después se actualiza desde la propia app. `Sloth-Setup-<versión>.exe` es el mismo instalador con el nombre viejo, para que se actualicen las instalaciones anteriores a la 0.9.0.

Para compilarlo vos, ver [Desarrollo](#desarrollo).

### Primeros pasos

1. **Agregá una cuenta.** Se abre Claude con esa cuenta para iniciar sesión. Para la segunda, usá una ventana de incógnito en el navegador, así no reusa la sesión de la primera.
2. **Creá un espacio** con «Nuevo espacio» (`Ctrl+N`): carpeta, cuenta, rama y, si querés, el primer mensaje para Claude. Si tenés un conector de tickets, también se puede crear desde un ticket: abre Claude con `/ticket PROJ-123`.
3. **Abrí varios.** Se ven en grilla. El resto está en la paleta (`Ctrl+K`).

| Atajo | Qué hace |
|---|---|
| `Ctrl+K` | Paleta: espacios, acciones y personas |
| `Ctrl+N` | Nuevo espacio |
| `Ctrl+Shift+D` | Empezar o cortar el dictado |
| `Ctrl+Shift+C` / `Ctrl+Shift+V` | Copiar y pegar en la terminal |
| Clic derecho | Copia la selección o pega |

## Cómo funciona

```mermaid
flowchart LR
  V["Ventana de Sloth<br/>(Tauri: Rust + WebView2)"] <-->|"IPC"| D["Daemon de terminales<br/>(sigue vivo al cerrar)"]
  D --> T1["PowerShell · cuenta Personal<br/>CLAUDE_CONFIG_DIR propio"]
  D --> T2["PowerShell · cuenta Trabajo<br/>CLAUDE_CONFIG_DIR propio"]
  T1 -. "hooks: estado y permisos<br/>127.0.0.1 + token" .-> D
  T2 -. "hooks" .-> D
```

**Cuentas.** Cada cuenta es una carpeta propia que se usa como `CLAUDE_CONFIG_DIR` (`%APPDATA%\Sloth\accounts\<id>\claude`), así el login y el historial quedan separados. Cada terminal arranca sin `ANTHROPIC_API_KEY` ni variables de otra sesión de Claude, y si la cuenta falta no arranca.

**Setup compartido.** Es un switch por cuenta, activado por defecto. `skills`, `agents`, `commands`, `hooks`, `plugins` y `output-styles` de `~/.claude` se enlazan con junctions, así que un cambio se ve al instante en todas las cuentas. `CLAUDE.md` y la statusline se copian cuando cambian (con respaldo), el `settings.json` se arma a partir del tuyo y los MCP de `~/.claude.json` se agregan a la cuenta. Tené en cuenta que:

- La cuenta conserva solo las reglas de permisos que fue acumulando (`allow`, `deny`, `ask` y `additionalDirectories`, como un «Always allow»), y se suman a las de `~/.claude`.
- Todo lo demás (modelo, modo de permisos, `env`, hooks propios) sale de tu `~/.claude/settings.json`. Si la cuenta tenía ajustes que ahí no están, Sloth te avisa.
- Una regla que borres de `~/.claude` puede seguir viva en las cuentas. La versión anterior queda en `settings.json.sloth-prev` hasta el siguiente cambio.

**Daemon.** Las PowerShell corren en un daemon en Rust, aparte de la ventana: por eso cerrar Sloth no corta a los agentes. Usa unos 9 MB y nada de CPU en reposo, y se apaga solo a los 30 s si no quedan terminales ni ventanas. Desde la barra de título se pueden apagar todas las terminales.

**Hooks.** El estado en vivo llega por hooks de Claude Code que solo reportan dentro de Sloth, a `127.0.0.1` y con un token por sesión. Los permisos usan el hook `PermissionRequest`: si no respondés en 2 minutos o la app está cerrada, Claude pregunta en la terminal como siempre. El uso por cuenta se lee de los transcripts.

**Consumo.** Sloth acompaña a agentes que ya consumen lo suyo, así que trata de ocupar poco. No lleva Chromium ni Node adentro: la ventana usa el WebView2 de Windows, y la app y el daemon suman unos 80 MB. El instalador pesa unos 10 MB. La salida de las terminales se agrupa cada 16 ms en vez de consultar todo el tiempo, y los transcripts grandes se leen en bloques de 1 MB. No hay workers de fondo, telemetría ni plugins. El modo liviano (en Configuración) hace que el historial lea solo la última semana, que el chat no cargue fotos y que las actualizaciones se busquen cada 12 h en vez de cada 6 h.

## Desarrollo

La app es Tauri: el núcleo en Rust y la interfaz en React y TypeScript, sobre WebView2. Node solo hace falta para compilar. Necesitás Node 22.18 o más nuevo y Rust (`cargo`, con las herramientas de compilación de Visual Studio).

```powershell
npm install
npm run dev           # la app con recarga de la interfaz (tauri dev)
npm run build:tauri   # el ejecutable en src-tauri/target/release/sloth.exe
```

| Comando | Qué hace |
|---|---|
| `npm run dev` | La app con `tauri dev`: la interfaz se recarga sola y Rust se recompila al guardar |
| `npm run typecheck` | `tsc` sin emitir |
| `npm test` | Tests de la interfaz y de `src/shared` con `node --test` |
| `cargo test` | Tests de Rust, en `native/core`, `native/daemon`, `native/helper` y `src-tauri` |
| `npm run build` | La interfaz (`vite build`, en `out/renderer`) y los ejecutables de `native/` (`out/daemon`) |
| `npm run build:tauri` | Lo anterior más el ejecutable de Tauri, sin instalador |
| `npm run test:e2e` | `build:tauri` más las pruebas visuales con Playwright sobre ese ejecutable |
| `npm run release:tauri` | Instalador firmado y publicación en GitHub Releases (`--sin-subir` lo deja en `dist-tauri/`) |
| `npm run readme:demo` | Vuelve a grabar `docs/img/demo.gif` (necesita `ffmpeg` en el PATH o en `FFMPEG`) |

Para una instancia de prueba al lado de la instalada, sin tocar tus datos: `SLOTH_USER_DATA=<carpeta> npm run dev`.

<details>
<summary>Estructura del código</summary>

| Carpeta | Qué hay |
|---|---|
| `src-tauri/` | La app: ventana, bandeja, actualizaciones y los canales que usa la interfaz (`src/canales.rs`) |
| `src-tauri/src/nucleo/` | Cuentas, espacios, terminales y el arranque |
| `src-tauri/src/handlers/` | Una función por archivo: el lado Rust de cada `feat:<función>:<op>` |
| `native/core/` | La lógica pura de todo lo anterior, con sus tests |
| `native/daemon/` | El daemon de terminales |
| `native/helper/` | `sloth-hook.exe`: los hooks de Claude Code y Codex |
| `src/renderer/src/features/` | La parte visual de cada función, sumada en `features/registry.ts` |
| `src/shared/` | Tipos y lógica de la interfaz que también usa la página del celu |
| `src/celu-web/` | La página del celu para GitHub Pages |
| `e2e/` | Pruebas visuales con Playwright sobre el ejecutable |
| `scripts/readme/` | La demo y los SVG de este README |

</details>

### Contribuir

- Las ramas salen de `origin/staging` y el PR va a `staging`; nunca se trabaja sobre `main`. Antes del PR, rebase sobre `origin/staging`.
- La CI corre typecheck, lint de CSS, tests, el build y los tests de Rust.
- Textos de la interfaz, comentarios y commits en español rioplatense.
- Si una prueba visual cambia, explicá por qué en el PR: `test:e2e:update` no se usa para que un test pase.
- El estilo de código y las reglas del proyecto están en [`CLAUDE.md`](CLAUDE.md).
