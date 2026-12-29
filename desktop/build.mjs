// Builds page/ from page.ts and the web app's own parts, and gets the two programs we run ready.
import './ensure-electron.mjs';
import { build } from 'esbuild';
import { chmod, cp, mkdir, rm, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
const here = import.meta.dirname, up = path.join(here, '..'), out = path.join(here, 'page');
await rm(out, { recursive: true, force: true }); await mkdir(out);
for (const f of ['b.svg', 'office-menu.js', 'space-grotesk-700.woff2']) await cp(path.join(up, 'static', f), path.join(out, f));
await writeFile(path.join(out, 'early.js'), "try { document.documentElement.classList.toggle('light', localStorage.getItem('bterminalx-theme') === 'light'); } catch { /* dark */ }\n");
await writeFile(path.join(out, 'style.css'), (await Promise.all([path.join(here, 'node_modules/@xterm/xterm/css/xterm.css'), path.join(up, 'static/style.css'), path.join(here, 'page.css')].map((f) => readFile(f, 'utf8')))).join('\n'));
await build({ entryPoints: [path.join(here, 'page.ts')], outdir: out, splitting: true, chunkNames: 'part-[hash]', bundle: true, minify: true, format: 'esm', platform: 'browser', target: 'chrome140', legalComments: 'none', logLevel: 'warning' });
await writeFile(path.join(out, 'index.html'), `<!DOCTYPE html>
<html lang="en" style="background:#000"><head><meta charset="utf-8"><title>bTerminalX</title><script src="/early.js"></script><link rel="stylesheet" href="/style.css"></head>
<body><div id="app"></div><script defer src="/office-menu.js"></script><script type="module" src="/page.js"></script></body></html>
`);
// node-pty's own helper comes without permission to run.
for (const a of ['arm64', 'x64']) await chmod(path.join(here, `node_modules/node-pty/prebuilds/darwin-${a}/spawn-helper`), 0o755);
console.log('built desktop/page');
