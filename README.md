# bTerminalX

Two apps from one codebase.

**In Chrome: [app.bterminalx.com](https://app.bterminalx.com).** Typed commands for your BSV wallet, and the files in a folder you choose. A web page can't run programs, so this isn't a full terminal. Static files; no server.

**On a Mac: `desktop/`.** A real terminal in tabs, with your files and an editor beside it, and a view of your AI agents: which need you, which are working, which have finished. There's no wallet in it, on purpose. It can be built from here; there's no signed download yet.

## Try it
You need Node 24 or later, pnpm, and a Mac for the desktop app.
- First, for both: `pnpm install`.
- Chrome app: `pnpm build && node serve.mjs pretend`, then http://localhost:4912, with a pretend wallet, names and money. **`node serve.mjs` without `pretend` uses your real wallet and real money.**
- Desktop: then `cd desktop && pnpm install && pnpm start`.
- Tests: `pnpm test`; `pnpm test` in `desktop/` drives the real desktop app with real shells; and with the pretend copy running, `desktop/node_modules/.bin/electron test/window.cjs` drives the whole Chrome app.

## Rules of the Chrome app
1. A fixed list of commands (`src/commands.ts`). No eval, pipes or scripts, and nothing from a link or the address bar.
2. Pasting never runs anything; only the first line of a paste goes in.
3. Everything from elsewhere is one line of plain text, hidden and direction characters removed (`plain`).
4. `send` shows the name, the signed key and the amount, needs `yes`, then the wallet's own approval. $100 and 15 BSV at most. The address and amount the name service gives are worked out again here, and each name's key is remembered: a new one is refused unless the old one signed it over, or somebody types `trust` (`src/names.ts`). **The first payment to a name does rely on the name service giving the right key**, so it shows the whole key and says to check it.
5. What was typed and shown stays in memory, and logout clears it in every tab of that window. The public keys of names you've paid stay in the browser, so a swapped one can be noticed.
6. Recovery words and private keys are refused when they're recognised. That's a check on their shape, so it can miss some.
7. Files stay on this computer, are opened read-only, and the browser asks before the first change. A file something else changed is never written over without asking.
8. Files are never shown as HTML, Markdown or SVG, and there is no 'unsafe-eval': this page can pay and has a folder open.

The desktop app's rules are in [docs/DESKTOP.md](docs/DESKTOP.md) and [docs/AGENTS.md](docs/AGENTS.md).

## Licence

Source-available under the [Open BSV License](LICENSE), version 6. Copyright © 2026 The Bitcoin Corporation Ltd. Other people’s parts are listed in [NOTICE](NOTICE), with their licences in [licenses/](licenses). Security reports: see [SECURITY.md](SECURITY.md). We don't promise support, and aren't taking pull requests yet.
