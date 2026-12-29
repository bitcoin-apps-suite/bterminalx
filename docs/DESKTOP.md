# bTerminalX for the desktop

Why: a web page can't run programs, so a real terminal has to be a desktop app.

## The rules it's built to
1. No wallet in it, and it never shares a process, a permission or a bundle id with one. Payments are approved in the wallet's own window, never in a terminal: a program can draw a fake box.
2. A shell runs as you and can read your files, so no key, token or secret of ours goes in its environment or anywhere else it can read.
3. A program can't fill the clipboard (OSC 52), and a link shows its real address and opens http and https only. The terminal answers only fixed questions (what kind it is, where the cursor is, its colours, whether it shows status); sequences that would type back a program's own words are ignored. A program's title comes after ours.
4. A paste of several lines is asked about when the shell would run them at once. Shells that take a paste as one piece, as zsh does, aren't asked about. Hidden control characters are always taken out.
5. The shell runs in a utility process; the page is sandboxed with context isolation and a strict policy; every message's sender and shape is checked.
6. macOS: Full Disk Access is never asked for. A release has the hardened runtime and library validation, and is notarised.
7. Recovery words can't be screened in a real shell. No scrollback or history is written to disk by us.

## The design

**What it is.** A Mac app of its own (bundle id `com.bterminalx.desktop`, never shared with a wallet). Simple: real terminals, in tabs and windows, like the Mac's own. Full: the same with the files and the editor this repo already has.

**Electron, not Tauri.** xterm.js and node-pty are what VS Code uses; and one browser engine everywhere means the terminal draws the same. It costs about 100 MB of download.

**Three parts.**
| Part | Runs in | May |
|---|---|---|
| Shell host | a utility process, one for each window | start your login shell with node-pty; nothing else |
| Main | the main process | open windows, choose folders, read and write inside a chosen folder, run git to see what an agent changed (AGENTS.md) |
| Page | a sandboxed window (context isolation, no Node, the web app's policy without outside addresses) | draw. It never sees a path outside the chosen folder |

**Messages.** The whole list is `desktop/preload.cjs`. Folders are named by an opaque id and a path inside them, and links that lead outside are refused. No "run this command" message exists: the page can only pass on what is typed.

**No wallet in it.** Electron keeps its storage as plain files, and anything run in a shell can read and change those, so a wallet pairing or the memory of names' keys would not be safe there. A Wallet item opens the web version in the browser. Inside a shell, the installed `bwalletx` command works as it does today, under its own limits.

**The terminal itself.** Rules 3 and 4, plus: scrollback of 10,000 lines in memory only; copying is always the person's own act; a bell never steals focus; closing a tab with something running asks first.

**Files.** The same editor. Nothing is previewed as HTML, Markdown or SVG.

**Updates.** None by itself: a new version is downloaded by hand.

**Not in version one:** Windows and Linux, split panes, themes beyond light and dark, SSH help, extensions.

## In detail
- One utility process for each window. It holds nothing but node-pty: no files, no network.
- **Files, in main, on every operation:** refuse NUL, absolute paths and `..` before resolving; the target's real path must be inside the folder's; a write never follows a link (lstat), goes to a temporary file beside it and is renamed, keeping the mode; only regular files and folders (a FIFO would hang); size from fstat on the open handle; folder ids are random, per window, and forgotten with it.
- **Entitlements:** only `cs.allow-jit`. Never unsigned executable memory, disabled library validation, dyld variables, page protection off, get-task-allow in a release, Apple events, camera, microphone or personal information.
- **Fuses:** RunAsNode, NodeOptions, NodeCliInspect and file-protocol privileges off; asar integrity, only-from-asar and cookie encryption on.
- The page comes from `app://` inside the asar, never a local server. No navigation, no new windows except http and https in the browser, no webview, every permission refused, no crash reports sent. A shell's environment drops `ELECTRON_*`, `NODE_OPTIONS` and anything of ours.
- **Tell people:** when something in the terminal wants your Documents, macOS says bTerminalX is asking, and a yes holds for everything you run in it. We never ask in advance.

## Building it
`pnpm test` drives the real app with real shells (hostile output, pasting, links out of a folder, agents, a page gone bad). `pnpm run app` makes `local-only/mac-arm64/bTerminalX.app`, for the Mac it was built on and nobody else: it's signed ad hoc without the hardened runtime, because library validation needs a real certificate. `run release` is the only way to make one for other people, and refuses anything unsigned, unhardened or not notarised.

Saving replaces a file instead of writing into it, so a file's hard links and extended attributes (Finder tags, for example) aren't kept.
