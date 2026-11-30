<p align="right"><a href="README.md">Español</a></p>

<p align="center">
  <img src="docs/img/hero-en.svg" width="100%" alt="Sloth: several Claude Code accounts at once, each in its own terminal and repo">
</p>

<p align="center">
  <a href="https://github.com/Toomasmg/sloth/releases/latest"><img src="https://img.shields.io/github/v/release/Toomasmg/sloth?labelColor=1C1F29&color=47848F&label=version" alt="Latest version"></a>
</p>

Sloth is a Windows desktop app that runs several Claude Code sessions at once, each with its own account, folder and terminal, and shows you which one is working, which one finished and which one is waiting on you.

Claude Code uses a single config folder per user: one account at a time. If you have a personal account and a work one, or want several agents in different repos, you end up logging out and checking loose terminals one by one. Sloth gives each account its own folder and puts everything in one window.

[Download for Windows](https://github.com/Toomasmg/sloth/releases/latest) · [What it does](#what-it-does) · [Installation](#installation) · [How it works](#how-it-works) · [Development](#development)

The app's interface is in Spanish.

<p align="center">
  <img src="docs/img/demo.gif" width="100%" alt="Three Claude Code sessions working in a grid; one asks for permission, it is approved from the card and the others finish">
</p>
<p align="center"><sub>Recorded with the real app and sample data (<code>npm run readme:demo</code>).</sub></p>

## What it does

- **Separate accounts.** Each account has its own login and history, and a terminal never uses another one by accident.
- **Spaces.** Each task is a space: a folder, an account and a terminal. They show up in a grid, in their account's color.
- **Live status.** Ready, Working, Needs you, Done or Closed, without checking them one by one.
- **Permissions from the app.** When Claude asks for permission a card shows up: approve, always approve, deny or answer in the terminal.
- **Terminals that stay alive.** If you close the window the agents keep working; when you reopen it, it reconnects with the full history.
- **Usage per account.** Tokens for the last 5 h, today and 7 days. When you create a space, Sloth suggests the account you've used least.
- **Send to several.** The same message to the Claude sessions you pick, each in its own terminal.
- **Tickets and templates.** A space from a ticket (`PROJ-123`) or from a template with account, branch and first message.
- **Separate branches.** Your repos' `git worktree`s, so two agents don't work in the same folder.
- **Git.** Changes, commit, branches and PRs with `gh`, always on demand.
- **Dictation.** Whisper runs on your PC: it works offline and the audio never leaves your computer.
- **Palette (`Ctrl+K`).** Spaces, actions and people from the keyboard.

<details>
<summary>More</summary>

- **Resume**: reopening a space uses `claude --continue` if there was already a conversation in that folder.
- **Move a space to another account**: the conversation is copied to the target account and Claude picks up where it was. Always manual.
- **Put idle spaces to sleep**: closes the Claude of an unused space to free memory and resumes it on wake, only if there are no pending permissions or unsent text.
- **History**: each account's conversations, read from its transcripts.
- **Team and chat**: what everyone is working on (GitHub via `gh`, read-only) and a team chat on your own Supabase project. See [`docs/chat-equipo.md`](docs/chat-equipo.md) and [`docs/team-config.md`](docs/team-config.md).
- **Take your setup to another PC**: a `.sloth` file, with an optional password. It never includes tokens, credentials or sessions.
- **Updates**: from this repo's releases. Nothing downloads on its own and updating doesn't stop the terminals.
- **Privacy**: what Sloth stores, what leaves your PC and how to delete it, in [`PRIVACY.md`](PRIVACY.md). There's no telemetry.

</details>

<table>
<tr>
<td width="50%"><img src="docs/img/nuevo-espacio.png" alt="New space dialog"></td>
<td width="50%"><img src="docs/img/enviar-a-varios.png" alt="Send to several spaces dialog"></td>
</tr>
<tr>
<td align="center"><sub>New space: folder, account and first message.</sub></td>
<td align="center"><sub>Send to several: one message, several Claude sessions.</sub></td>
</tr>
</table>

## Installation

You need Windows x64 and [Claude Code](https://docs.claude.com/en/docs/claude-code) installed.

Download `Sloth_<version>_x64-setup.exe` from [Releases](https://github.com/Toomasmg/sloth/releases/latest). After that it updates from inside the app. `Sloth-Setup-<version>.exe` is the same installer under the old name, so installs older than 0.9.0 can update.

To build it yourself, see [Development](#development).

### First steps

1. **Add an account.** Claude opens with that account so you can log in. For the second one, use an incognito browser window so it doesn't reuse the first one's session.
2. **Create a space** with "Nuevo espacio" (`Ctrl+N`): folder, account, branch and, optionally, the first message for Claude. If you have a ticket connector, you can also create it from a ticket: Claude opens with `/ticket PROJ-123`.
3. **Open several.** They show up in a grid. Everything else is in the palette (`Ctrl+K`).

| Shortcut | What it does |
|---|---|
| `Ctrl+K` | Palette: spaces, actions and people |
| `Ctrl+N` | New space |
| `Ctrl+Shift+D` | Start or stop dictation |
| `Ctrl+Shift+C` / `Ctrl+Shift+V` | Copy and paste in the terminal |
| Right click | Copies the selection or pastes |

## How it works

```mermaid
flowchart LR
  V["Sloth window<br/>(Tauri: Rust + WebView2)"] <-->|"IPC"| D["Terminal daemon<br/>(stays alive on close)"]
  D --> T1["PowerShell · Personal account<br/>own CLAUDE_CONFIG_DIR"]
  D --> T2["PowerShell · Work account<br/>own CLAUDE_CONFIG_DIR"]
  T1 -. "hooks: status and permissions<br/>127.0.0.1 + token" .-> D
  T2 -. "hooks" .-> D
```

**Accounts.** Each account is its own folder used as `CLAUDE_CONFIG_DIR` (`%APPDATA%\Sloth\accounts\<id>\claude`), so login and history stay separate. Each terminal starts without `ANTHROPIC_API_KEY` or variables from another Claude session, and if the account is missing it doesn't start.

**Shared setup.** A per-account switch, on by default. `skills`, `agents`, `commands`, `hooks`, `plugins` and `output-styles` from `~/.claude` are linked with junctions, so a change shows up in every account right away. `CLAUDE.md` and the statusline are copied when they change (with a backup), `settings.json` is built from yours and the MCP servers in `~/.claude.json` are added to the account. Keep in mind:

- The account keeps only the permission rules it has accumulated (`allow`, `deny`, `ask` and `additionalDirectories`, like an "Always allow"), and they are added to the ones in `~/.claude`.
- Everything else (model, permission mode, `env`, own hooks) comes from your `~/.claude/settings.json`. If the account had settings that aren't there, Sloth lets you know.
- A rule you delete from `~/.claude` may live on in the accounts. The previous version stays in `settings.json.sloth-prev` until the next change.

**Daemon.** The PowerShells run in a Rust daemon, separate from the window: that's why closing Sloth doesn't stop the agents. It uses about 9 MB and no CPU at rest, and shuts itself down after 30 s if there are no terminals or windows left. You can shut down every terminal from the title bar.

**Hooks.** Live status comes from Claude Code hooks that only report inside Sloth, to `127.0.0.1` and with a per-session token. Permissions use the `PermissionRequest` hook: if you don't answer within 2 minutes or the app is closed, Claude asks in the terminal as usual. Usage per account is read from the transcripts.

**Footprint.** Sloth runs next to agents that already use plenty, so it tries to stay small. There's no bundled Chromium or Node: the window uses Windows' WebView2, and the app and the daemon take about 80 MB together. The installer is about 10 MB. Terminal output is batched every 16 ms instead of polling, and large transcripts are read in 1 MB chunks. There are no background workers, telemetry or plugins. Light mode (in Settings) makes history read only the last week, the chat skip loading photos and updates get checked every 12 h instead of every 6 h.

## Development

The app is Tauri: the core in Rust and the interface in React and TypeScript, on WebView2. Node is only needed to build. You need Node 22.18 or newer and Rust (`cargo`, with the Visual Studio build tools).

```powershell
npm install
npm run dev           # the app with interface hot reload (tauri dev)
npm run build:tauri   # the executable at src-tauri/target/release/sloth.exe
```

| Command | What it does |
|---|---|
| `npm run dev` | The app with `tauri dev`: the interface reloads by itself and Rust recompiles on save |
| `npm run typecheck` | `tsc` without emitting |
| `npm test` | Tests for the interface and `src/shared` with `node --test` |
| `cargo test` | Rust tests, in `native/core`, `native/daemon`, `native/helper` and `src-tauri` |
| `npm run build` | The interface (`vite build`, into `out/renderer`) and the `native/` executables (`out/daemon`) |
| `npm run build:tauri` | The above plus the Tauri executable, without installer |
| `npm run test:e2e` | `build:tauri` plus the visual tests with Playwright on that executable |
| `npm run release:tauri` | Signed installer and publishing to GitHub Releases (`--sin-subir` leaves it in `dist-tauri/`) |
| `npm run readme:demo` | Records `docs/img/demo.gif` again (needs `ffmpeg` in the PATH or in `FFMPEG`) |

For a test instance next to the installed one, without touching your data: `SLOTH_USER_DATA=<folder> npm run dev`.

<details>
<summary>Code structure</summary>

| Folder | What's there |
|---|---|
| `src-tauri/` | The app: window, tray, updates and the channels the interface uses (`src/canales.rs`) |
| `src-tauri/src/nucleo/` | Accounts, spaces, terminals and startup |
| `src-tauri/src/handlers/` | One feature per file: the Rust side of each `feat:<feature>:<op>` |
| `native/core/` | The pure logic of all of the above, with its tests |
| `native/daemon/` | The terminal daemon |
| `native/helper/` | `sloth-hook.exe`: the Claude Code and Codex hooks |
| `src/renderer/src/features/` | The visual part of each feature, registered in `features/registry.ts` |
| `src/shared/` | Interface types and logic that the phone page also uses |
| `src/celu-web/` | The phone page for GitHub Pages |
| `e2e/` | Visual tests with Playwright on the executable |
| `scripts/readme/` | The demo and the SVGs in this README |

</details>

### Contributing

- Branches come from `origin/staging` and PRs go to `staging`; nobody works on `main`. Before the PR, rebase onto `origin/staging`.
- CI runs typecheck, CSS lint, tests, the build and the Rust tests.
- Interface text, comments and commits in Rioplatense Spanish.
- If a visual test changes, explain why in the PR: `test:e2e:update` isn't used to make a test pass.
- Code style and project rules are in [`CLAUDE.md`](CLAUDE.md).
