<p align="right"><a href="README.md">🇦🇷 Español</a></p>

<p align="center">
  <img src="docs/img/hero-en.svg" width="100%" alt="Sloth: several Claude Code accounts at once, each one in its own terminal and repo">
</p>

<p align="center">
  <a href="https://github.com/Toomasmg/sloth/releases/latest"><img src="https://img.shields.io/github/v/release/Toomasmg/sloth?style=for-the-badge&labelColor=1C1F29&color=47848F&label=version" alt="Latest version"></a>
  <img src="https://img.shields.io/badge/Windows-x64-9FEAF9?style=for-the-badge&labelColor=1C1F29&logo=windows&logoColor=9FEAF9" alt="Windows x64">
  <img src="https://img.shields.io/badge/Claude_Code-multi--account-9FEAF9?style=for-the-badge&labelColor=1C1F29&logo=claude&logoColor=9FEAF9" alt="Claude Code">
  <img src="https://img.shields.io/badge/telemetry-none-6FD3A0?style=for-the-badge&labelColor=1C1F29" alt="No telemetry">
</p>

<h3 align="center">Run several Claude Code sessions, each with its own account and repo,<br>and see at a glance which one needs you.</h3>

<p align="center">
  <a href="https://github.com/Toomasmg/sloth/releases/latest"><img src="https://img.shields.io/badge/%E2%AC%87%20Download%20for%20Windows-47848F?style=for-the-badge&labelColor=47848F" height="38" alt="Download for Windows"></a>
</p>

<p align="center">
  <a href="#problem">🤔 Why</a> ·
  <a href="#features">✨ Features</a> ·
  <a href="#install">⬇️ Install</a> ·
  <a href="#getting-started">🚀 Getting started</a> ·
  <a href="#internals">⚙️ Internals</a> ·
  <a href="#lightweight">🪶 Lightweight</a> ·
  <a href="#development">🛠️ Development</a>
</p>

<p align="center">
  <img src="docs/img/demo.gif" width="100%" alt="Demo: three Claude Code sessions working in a grid; one asks for permission, it's approved from the card and the others finish">
</p>
<p align="center"><sub>Recorded with the real app and sample data (the app's interface is in Spanish): <code>npm run readme:demo</code> records it again.</sub></p>

<p align="center"><img src="docs/img/divisor.svg" width="100%"></p>

<a id="problem"></a>

## 🤔 What problem it solves

Claude Code uses a single config folder per user, which means **one account at a time**. If you have a personal account and a work one, or want several agents on different repos, you end up logging out, opening loose terminals and never knowing which one is waiting for you.

<table>
<tr>
<th width="50%">😩 Without Sloth</th>
<th width="50%">🦥 With Sloth</th>
</tr>
<tr>
<td>

- Log out to switch accounts.
- Five loose, unnamed terminals.
- Check them one by one to see which finished.
- A pending permission blocks everything and you don't notice.

</td>
<td>

- Every account keeps its own login, always ready.
- Every task lives in a **space**: folder, account and terminal.
- Live status: **Working**, **Needs you**, **Done**.
- Permissions show up as a card: approve in one click.

</td>
</tr>
</table>

<p align="center"><img src="docs/img/divisor.svg" width="100%"></p>

<a id="features"></a>

## ✨ Features

<table>
<tr>
<td width="33%" valign="top">

### 👥 Separate accounts
Each account has its own login and history. A terminal never uses the wrong account by accident.

</td>
<td width="33%" valign="top">

### 🧩 Spaces in a grid
Several Claude sessions in view, each with its account color, folder and status.

</td>
<td width="33%" valign="top">

### 🚦 Live status
Ready, Working, Needs you, Done or Closed. You know where to go back without checking each one.

</td>
</tr>
<tr>
<td valign="top">

### 🛡️ Permissions in the app
When Claude asks for permission, a card shows up: Approve, Always approve, Deny or Answer in the terminal.

</td>
<td valign="top">

### ♾️ Terminals that stay alive
Close the window and the agents keep working. Reopen it and everything reconnects with its full history.

</td>
<td valign="top">

### 📊 Usage per account
Tokens for the last 5 h, today and 7 days. When you create a space, Sloth suggests the account you've used least.

</td>
</tr>
<tr>
<td valign="top">

### 📣 Send to many
The same message to every Claude you pick, each in its own terminal.

</td>
<td valign="top">

### 🎫 Tickets and templates
A space from a ticket (`PROJ-123`) or from a template with account, branch and first message.

</td>
<td valign="top">

### 🌿 Separate branches
`git worktree` for your repos, so two agents never step on each other in the same folder.

</td>
</tr>
<tr>
<td valign="top">

### 🔀 Git without leaving
Changes, commits, branches and PRs with `gh`. Nothing runs on its own: everything on demand.

</td>
<td valign="top">

### 🎙️ Voice dictation
Whisper on your PC: works offline and the audio never leaves your computer.

</td>
<td valign="top">

### ⌨️ Palette (`Ctrl+K`)
Find a space, an action or a teammate from the keyboard.

</td>
</tr>
</table>

<details>
<summary><b>More features</b></summary>

- **Resume**: reopening a space uses `claude --continue` if there was already a conversation in that folder.
- **Move a space to another account**: the conversation is copied to the target account and Claude picks up where it left off. Always manual.
- **Put idle spaces to sleep**: closes the Claude of an unused space to free memory and resumes it when you wake it up. Only when it's safe: no pending permissions and no unsent text.
- **History**: each account's conversations, read from its transcripts.
- **Team and chat**: what everyone is working on (GitHub via `gh`, read-only) and a team chat on your own Supabase project. See [`docs/chat-equipo.md`](docs/chat-equipo.md) and [`docs/team-config.md`](docs/team-config.md) (in Spanish).
- **Move your setup to another PC**: a `.sloth` file, with an optional password. It never includes tokens, credentials or sessions.
- **Updates**: from this repo's releases. Nothing downloads on its own and updating doesn't kill the terminals.
- **Privacy**: what Sloth stores, what leaves your PC and how to delete it, in [`PRIVACY.md`](PRIVACY.md) (in Spanish).

</details>

<table>
<tr>
<td width="50%"><img src="docs/img/nuevo-espacio.png" alt="New space dialog"></td>
<td width="50%"><img src="docs/img/enviar-a-varios.png" alt="Send to many spaces dialog"></td>
</tr>
<tr>
<td align="center"><b>New space</b>: folder, account and first message.</td>
<td align="center"><b>Send to many</b>: one message, several Claude sessions.</td>
</tr>
</table>

<p align="center"><img src="docs/img/divisor.svg" width="100%"></p>

<a id="install"></a>

## ⬇️ Install

You need **Windows x64** and [Claude Code](https://docs.claude.com/en/docs/claude-code) installed.

**With the installer.** Download `Sloth_<version>_x64-setup.exe` from [Releases](https://github.com/Toomasmg/sloth/releases/latest). After that it updates from inside the app. (`Sloth-Setup-<version>.exe` is the same installer under the old name, so installs older than 0.9.0 can update.)

**From source.** With Node 22.18 or newer and Rust (`cargo`, with the Visual Studio build tools):

```powershell
npm install
npm run dev           # the app with interface reload (tauri dev)
npm run build:tauri   # the executable in src-tauri/target/release/sloth.exe
```

<a id="getting-started"></a>

## 🚀 Getting started

1. **Add an account.** Type a name and add it: Claude opens with that account so you can log in. For the second account use an incognito browser window, so it doesn't reuse the first one's session.
2. **Create a space** with "Nuevo espacio" (`Ctrl+N`): folder, account, branch and, optionally, the first message for Claude. It also works from a ticket (`PROJ-123`) if you have a ticket connector: Claude opens with `/ticket PROJ-123`.
3. **Open several.** They show up in a grid. Everything else is in the palette, with `Ctrl+K`.

| Shortcut | What it does |
|---|---|
| `Ctrl+K` | Palette: spaces, actions and people |
| `Ctrl+N` | New space |
| `Ctrl+Shift+D` | Start or stop dictation |
| `Ctrl+Shift+C` / `Ctrl+Shift+V` | Copy and paste in the terminal |
| Right click | Copies the selection or pastes |

<p align="center"><img src="docs/img/divisor.svg" width="100%"></p>

<a id="internals"></a>

## ⚙️ How it works

```mermaid
flowchart LR
  V["🪟 Sloth window<br/>(Tauri: Rust + WebView2)"] <-->|"IPC"| D["🧵 Terminal daemon<br/>(survives closing)"]
  D --> T1["PowerShell · Personal account<br/>own CLAUDE_CONFIG_DIR"]
  D --> T2["PowerShell · Work account<br/>own CLAUDE_CONFIG_DIR"]
  T1 -. "hooks: status and permissions<br/>127.0.0.1 + token" .-> D
  T2 -. "hooks" .-> D
```

<details>
<summary><b>Accounts</b>: one folder per account</summary>

- Each account is its own folder used as `CLAUDE_CONFIG_DIR` (`%APPDATA%\Sloth\accounts\<id>\claude`). Login and history stay separate.
- **Shared setup** (one switch per account, on by default): `skills`, `agents`, `commands`, `hooks`, `plugins` and `output-styles` from `~/.claude` are linked with junctions, so whatever you change shows up instantly in every account. `CLAUDE.md` and the statusline are copied on every start, the `settings.json` is built from yours, and the MCPs from `~/.claude.json` are added to the account.
- Heads up on shared setup:
  - The account keeps only the permission rules it has accumulated (`allow`, `deny`, `ask` and `additionalDirectories`, like an "Always allow"), and they are added to the ones in `~/.claude`.
  - Everything else (model, permission mode, `env`, own hooks, etc.) comes from your `~/.claude/settings.json`. If the account had settings that are not there, Sloth lets you know.
  - A rule you delete from `~/.claude` may live on in the accounts. The previous version is kept in `settings.json.sloth-prev`, and the next change overwrites it.
- **Clean environment**: every terminal starts without `ANTHROPIC_API_KEY` or variables from another Claude session. If the account is missing, the terminal doesn't start.

</details>

<details>
<summary><b>Daemon</b>: terminals live apart from the window</summary>

- The PowerShells run in a Rust daemon (~9 MB, 0 % CPU at rest) separate from the window. That's why closing Sloth doesn't stop the agents.
- The daemon shuts down on its own after 30 s with no terminals or windows left.
- From the title bar: "Shut down all terminals".

</details>

<details>
<summary><b>Hooks</b>: status and permissions</summary>

- Live status comes from Claude Code hooks that only report inside Sloth, with a per-session token, to `127.0.0.1`.
- Permissions use the `PermissionRequest` hook. If you don't answer within 2 minutes or the app is closed, Claude asks in the terminal as usual.
- Usage per account is read from each account's transcripts.

</details>

<a id="lightweight"></a>

## 🪶 Lightweight by design

Sloth sits next to agents that already use their share. It shouldn't compete with them for the machine.

<table>
<tr>
<td align="center" width="25%"><h3>~9 MB</h3><sub>terminal daemon,<br>0 % CPU at rest</sub></td>
<td align="center" width="25%"><h3>16 ms</h3><sub>batched terminal output,<br>no polling</sub></td>
<td align="center" width="25%"><h3>1 MB</h3><sub>chunks to read transcripts<br>hundreds of MB large</sub></td>
<td align="center" width="25%"><h3>~10 MB</h3><sub>installer: uses the WebView2<br>Windows already has</sub></td>
</tr>
</table>

- Built with Tauri and Rust: no bundled Chromium or Node. The window uses Windows' WebView2, and the app and the daemon are two native processes (~80 MB together).
- No background workers, telemetry or plugins: just the window and the daemon.
- **Light mode** (in Settings): history reads only the last week, the chat skips profile photos and updates are checked every 12 h instead of every 6 h.

<p align="center"><img src="docs/img/divisor.svg" width="100%"></p>

<a id="development"></a>

## 🛠️ Development

Tauri: the core in Rust and the interface in React and TypeScript, on WebView2. Node is only needed to build.

| Command | What it does |
|---|---|
| `npm run dev` | The app with `tauri dev`: the interface reloads by itself, Rust recompiles on save |
| `npm run typecheck` | `tsc` without emitting |
| `npm test` | Unit tests for the interface and `src/shared` with `node --test` (Node ≥ 22.18) |
| `cargo test` | Rust tests, in `native/core`, `native/daemon`, `native/helper` and `src-tauri` |
| `npm run build` | The interface (`vite build`, into `out/renderer`) and the `native/` executables (`out/daemon`) |
| `npm run build:tauri` | The above plus the Tauri executable, without installer |
| `npm run test:e2e` | `build:tauri` plus the visual tests with Playwright on that executable |
| `npm run release:tauri` | Signed installer and GitHub Releases publishing (`--sin-subir` leaves it in `dist-tauri/`) |
| `npm run readme:demo` | Records `docs/img/demo.gif` again with the real app and sample data (needs `ffmpeg` in the PATH or in `FFMPEG`) |

For a test instance next to the installed one, without touching your data: `SLOTH_USER_DATA=<folder> npm run dev`.

<details>
<summary>Code layout</summary>

| Folder | What's there |
|---|---|
| `src-tauri/` | The app: window, tray, updates and the channels the interface uses (`src/canales.rs`) |
| `src-tauri/src/nucleo/` | Accounts, workspaces, terminals and startup |
| `src-tauri/src/handlers/` | One feature per file: the Rust side of each `feat:<feature>:<op>` |
| `native/core/` | The pure logic behind all of the above, with its tests: persistence and versioning, tickets, chat, phone… |
| `native/daemon/` | The terminal daemon |
| `native/helper/` | `sloth-hook.exe`: the Claude Code and Codex hooks |
| `src/renderer/src/features/` | The visual side of each feature. Registered in `features/registry.ts` |
| `src/shared/` | Interface types and logic that the phone page also uses |
| `src/celu-web/` | The phone page for GitHub Pages |
| `e2e/` | Visual tests with Playwright on the executable |
| `scripts/readme/` | The demo and the animated SVGs of this README |

</details>

## 🤝 Contributing

- Branches come from `origin/staging` and PRs go to `staging`. Nobody works on `main`.
- Before the PR, rebase on `origin/staging`. CI runs typecheck, test and build.
- UI text, comments and commits are in Rioplatense Spanish.
- If a visual test changes, explain why: `test:e2e:update` is never used just to make a test pass.
- Code style and project rules live in [`CLAUDE.md`](CLAUDE.md).

<p align="center"><img src="docs/img/divisor.svg" width="100%"></p>

<p align="center"><img src="build/icon-256.png" width="56" alt=""><br><sub>Made with 🦥 for people who have more than one Claude open.</sub></p>
