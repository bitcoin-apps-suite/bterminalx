// The last build on this computer only, with the headers it will have when live. Stops by itself after three hours.
//   node serve.mjs            port 4911: your real wallet, the real network, REAL MONEY.
//   node serve.mjs pretend    port 4912: a pretend wallet, pretend names and pretend money.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
const pretend = process.argv[2] === 'pretend', port = Number(process.env.PORT) || (pretend ? 4912 : 4911), here = `http://localhost:${port}`, dist = path.join(import.meta.dirname, 'dist');
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', json: 'application/json' }, headers = JSON.parse(await readFile(path.join(dist, 'vercel.json'), 'utf8')).headers[0].headers;
const play = pretend ? await (await import('./test/pretend-build.mjs')).default() : null;
createServer(async (q, r) => {
  try {
    const u = new URL(q.url, here);
    if (u.host !== `localhost:${port}` || q.headers.host !== `localhost:${port}`) return r.writeHead(400).end();
    const file = path.join(dist, path.normalize(u.pathname).replace(/\/$/, '/index.html'));
    let body = play && u.pathname === '/connect.js' ? play : pretend && u.pathname === '/sw.js' ? '' : await readFile(file);
    if (file.endsWith('manifest.json')) body = body.toString().replaceAll('https://app.bterminalx.com', here);
    for (const h of headers) r.setHeader(h.key, h.value);
    r.setHeader('content-type', types[path.extname(file).slice(1)] ?? 'text/plain');
    r.end(body);
  } catch (e) { r.writeHead(e.code === 'ENOENT' ? 404 : 500).end(); }
}).listen(port, '127.0.0.1', () => console.log(here));
setTimeout(() => process.exit(0), 3 * 3600_000);
