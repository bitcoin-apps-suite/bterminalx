// Builds dist/: static files for https://app.bterminalx.com. There is no server behind it.
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const here = import.meta.dirname, out = path.join(here, 'dist'), ORIGIN = 'https://app.bterminalx.com'; // the wallet names this origin: never change it
await rm(out, { recursive: true, force: true });
await mkdir(out);
await cp(path.join(here, 'static'), out, { recursive: true });
await cp(path.join(here, 'LICENSE'), path.join(out, 'LICENSE.txt'));
// The notices and every licence text, in one page.
const texts = path.join(here, 'licenses'), each = (await readdir(texts, { recursive: true, withFileTypes: true })).filter((f) => f.isFile()).map((f) => path.join(f.parentPath, f.name)).sort();
await writeFile(path.join(out, 'NOTICE.txt'), [await readFile(path.join(here, 'NOTICE'), 'utf8'), ...await Promise.all(each.map(async (f) => `\n\n######## ${path.relative(texts, f)}\n\n${await readFile(f, 'utf8')}`))].join(''));
// npm's @bwalletx/connect 0.9.9 global build, byte for byte. Change this only together with the file, after checking it against npm.
const CONNECT = 'Hiu4/bxz2hDMIMWjb0WvlOXnHi5rM0+EOUn5TlnP61A=';
if (createHash('sha256').update(await readFile(path.join(here, 'vendor/bwalletx-connect.global.js'))).digest('base64') !== CONNECT) throw new Error('connect.js isn’t the build it should be');
await cp(path.join(here, 'vendor/bwalletx-connect.global.js'), path.join(out, 'connect.js'));
await build({ entryPoints: ['app'].map((n) => path.join(here, `src/${n}.ts`)), outdir: out, splitting: true, chunkNames: 'part-[hash]', bundle: true, minify: true, format: 'esm', platform: 'browser', target: 'es2022', legalComments: 'none', logLevel: 'warning' });

await writeFile(path.join(out, 'index.html'), `<!DOCTYPE html>
<html lang="en" style="background:#111214">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">
  <title>bTerminalX</title>
  <meta name="description" content="Your wallet and your files, typed.">
  <meta name="theme-color" content="#000000">
  <script src="/early.js"></script>
  <link rel="manifest" href="/manifest.json">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="apple-touch-icon" href="/icon-full-192.png">
  <link rel="preload" href="/space-grotesk-700.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/style.css">
</head>
<body>
  <div id="app"></div>
  <noscript>bTerminalX needs JavaScript.</noscript>
  <script defer src="/office-menu.js"></script>
  <script defer src="/connect.js"></script>
  <script type="module" src="/app.js"></script>
</body>
</html>
`);
await writeFile(path.join(out, 'manifest.json'), JSON.stringify({
  name: 'bTerminalX', short_name: 'bTerminalX', description: 'Your wallet and your files, typed.', id: '/', start_url: `${ORIGIN}/`, scope: `${ORIGIN}/`, display: 'standalone', background_color: '#000000', theme_color: '#000000', categories: ['productivity'],
  metanet: { groupPermissions: { description: 'bTerminalX shows what you ask for. Every payment asks you first.', protocolPermissions: [{ protocolID: [1, 'identity key retrieval'], description: 'See your public identity key, to know who is typing' }] } },
  icons: ['icon', 'icon-full'].flatMap((name) => [192, 512].map((n) => ({ src: `${ORIGIN}/${name}-${n}.png`, sizes: `${n}x${n}`, type: 'image/png', purpose: name === 'icon' ? 'any' : 'maskable' }))),
}, null, 2));

// This page can ask a wallet to pay, and has a folder of yours open. Nothing from anyone else runs here, and it can't be shown inside another page.
// connect-src: the wallet pairing relay; the name service (also pairing's web address); and the BSV price.
const policy = ["default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data:", "font-src 'self'", "manifest-src 'self'", "worker-src 'self'",
  "connect-src 'self' wss://relay.bwallet.space https://pay.bwallet.space https://api.whatsonchain.com", "frame-ancestors 'none'", "form-action 'none'", "base-uri 'none'"].join('; ');

// Every file of this build is kept together under one version, so old and new are never mixed.
const files = (await readdir(out)).filter((f) => f !== 'index.html' && !f.endsWith('.txt')).sort(); // the licences are there to read, not to keep offline
const hash = createHash('sha256').update(policy);
for (const f of [...files, 'index.html']) hash.update(await readFile(path.join(out, f)));
const version = hash.digest('hex').slice(0, 12);
await writeFile(path.join(out, 'sw.js'), `const CACHE = 'bterminalx-${version}';
const FILES = ${JSON.stringify(['/', ...files.map((f) => `/${f}`)])};
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then((c) => c.match(url.pathname === '/index.html' ? '/' : url.pathname)).catch(() => null).then((hit) => hit || fetch(e.request)));
});
`);
const header = ([key, value]) => ({ key, value });
await writeFile(path.join(out, 'vercel.json'), JSON.stringify({ headers: [
  { source: '/(.*)', headers: [['Content-Security-Policy', policy], ['X-Content-Type-Options', 'nosniff'], ['Referrer-Policy', 'no-referrer'], ['Permissions-Policy', 'camera=(), microphone=(), geolocation=()'], ['Cross-Origin-Opener-Policy', 'same-origin-allow-popups'], ['Cache-Control', 'no-cache']].map(header) },
  { source: '/(manifest.json|icon-192.png|icon-512.png)', headers: [['Access-Control-Allow-Origin', '*']].map(header) },
] }, null, 2));
console.log(`built dist (${files.length} files, ${version})`);
