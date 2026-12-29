/** bTerminalX for the desktop. This process opens windows, chooses folders and reads files inside them. Shells run in host.cjs, the page in a sandbox. There is no wallet here, on purpose: see docs/DESKTOP.md. */
const { app, BrowserWindow, Menu, dialog, ipcMain, protocol, session, shell, utilityProcess } = require('electron');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { folders } = require('./files.cjs'), git = require('./git.cjs'), { execFile } = require('node:child_process');
const test = app.isPackaged ? null : global.bTerminalXTest; // only a copy run from its source can be tested
const AT = 'app://bterminalx/', PAGE = path.join(__dirname, 'page'), TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', svg: 'image/svg+xml', woff2: 'font/woff2' };
const POLICY = ["default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data:", "font-src 'self'", "connect-src 'none'", "frame-ancestors 'none'", "form-action 'none'", "base-uri 'none'", "require-trusted-types-for 'script'", "trusted-types 'none'"].join('; ');
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true } }]);

const all = new Map(); // webContents id -> its window
let quitting = false;
const ask = (win, message, detail, yes) => test?.ask ? test.ask(message) : dialog.showMessageBox(win, { type: 'warning', message, detail, buttons: [yes, 'Cancel'], defaultId: 0, cancelId: 1 }).then((r) => r.response === 0);
let opened = [];
function outside(url) {
  let u; try { u = new URL(url); } catch { return; }
  if (String(url).length > 4096 || !['https:', 'http:'].includes(u.protocol) || u.username || u.password) return;
  const now = Date.now(); opened = opened.filter((t) => now - t < 2000); if (opened.length >= 4) return; opened.push(now); // a flood of links can't bury the browser
  if (test) test.links.push(u.href); else void shell.openExternal(u.href);
}
function lang() { const l = app.getSystemLocale().replace('-', '_'); return /^[a-z]{2}_[A-Z]{2}$/.test(l) && fs.existsSync(`/usr/share/locale/${l}.UTF-8`) ? `${l}.UTF-8` : 'en_US.UTF-8'; }

// ---------- the shells of one window ----------
function host(w) {
  if (w.host) return w.host;
  const p = w.host = utilityProcess.fork(path.join(__dirname, 'host.cjs'), [], { serviceName: 'bTerminalX shells', stdio: 'ignore' });
  p.on('message', (m) => {
    if (m.t === 'busy') { w.asks.get(m.ask)?.(m.what); w.asks.delete(m.ask); return; }
    if (m.t === 'exit') { w.shells.delete(m.n); w.agents.delete(m.n); }
    w.say(m);
  });
  p.on('exit', () => { if (w.host === p) w.host = null; for (const go of w.asks.values()) go([]); w.asks.clear(); for (const n of w.shells) w.say({ t: 'exit', n, code: -1 }); w.shells.clear(); });
  return p;
}
const busy = (w, n) => new Promise((go) => { if (!w.host) return go([]); const id = ++w.asked; w.asks.set(id, go); setTimeout(() => { if (w.asks.delete(id)) go(['Something']); }, 1500); w.host.postMessage({ t: 'busy', ask: id, n }); });
const still = async (w, n) => { const l = await busy(w, n); return !l.length || ask(w.win, l.length === 1 ? `“${l[0].slice(0, 60)}” is still running.` : `${l.length} programs are still running.`, 'Closing stops it.', 'Close'); };

function make() {
  if (all.size >= 30) return;
  const last = BrowserWindow.getFocusedWindow()?.getPosition();
  const win = new BrowserWindow({
    width: 900, height: 580, minWidth: 480, minHeight: 260, ...(last ? { x: last[0] + 26, y: last[1] + 26 } : {}), show: !test, title: 'bTerminalX', backgroundColor: '#000000', titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 16, y: 19 }, ...(test?.window ?? {}),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false, devTools: !app.isPackaged, spellcheck: false, navigateOnDragDrop: false, ...(test ? { offscreen: true } : {}) },
  });
  const c = win.webContents, key = c.id, w = { win, host: null, shells: new Set(), folders: folders(), places: folders(), agents: new Map(), waiting: 0, asks: new Map(), asked: 0, sure: false, say: (m) => { if (!win.isDestroyed()) c.send('say', m); } };
  all.set(key, w);
  c.setWindowOpenHandler(({ url }) => { outside(url); return { action: 'deny' }; });
  for (const e of ['will-navigate', 'will-frame-navigate', 'will-redirect', 'will-attach-webview']) c.on(e, (x) => x.preventDefault());
  c.on('will-prevent-unload', (e) => { // a file with changes that aren't saved
    const go = test ? test.unsaved : dialog.showMessageBoxSync(win, { type: 'warning', message: 'You have changes that aren’t saved.', buttons: ['Keep open', 'Close without saving'], defaultId: 0, cancelId: 0 }) === 1;
    if (go) e.preventDefault(); else { w.sure = false; quitting = false; }
  });
  win.on('close', (e) => {
    if (w.sure) return;
    e.preventDefault();
    void still(w).then((yes) => { if (!yes) { quitting = false; return; } w.sure = true; win.close(); });
  });
  win.on('closed', () => { all.delete(key); w.folders.clear(); w.places.clear(); badge(); w.host?.kill(); if (quitting) app.quit(); });
  win.on('enter-full-screen', () => w.say({ t: 'whole', on: true })); win.on('leave-full-screen', () => w.say({ t: 'whole', on: false }));
  c.on('render-process-gone', () => { w.sure = true; win.destroy(); });
  void win.loadURL(`${AT}index.html`);
  return w;
}

// ---------- what the page may ask ----------
const whole = (n, from, to) => Number.isInteger(n) && n >= from && n <= to;
const id = (n) => whole(n, 1, 1e9), size = (m) => whole(m.cols, 1, 2000) && whole(m.rows, 1, 2000), rel = (m) => typeof m.id === 'string' && m.id.length === 36 && typeof m.at === 'string';
/** Only our own page, in the window's own frame, saying something of the right shape. */
function from(e, m, right) {
  const w = all.get(e.sender.id), f = e.senderFrame;
  if (!w || !f || f !== e.sender.mainFrame || !f.url.startsWith(AT)) return null;
  return !right || (m && typeof m === 'object' && right(m)) ? w : null;
}
/** Answers are { ok } or { no: words }: an error's own text could name a path. */
const answer = (name, right, go) => ipcMain.handle(name, async (e, m) => {
  const w = from(e, m, right);
  if (!w) return { no: 'That can’t be done.' };
  try { return { ok: await go(w, m) }; } catch (x) { return { no: x?.ours ? x.message : 'That didn’t work.' }; }
});
const hear = (name, right, go) => ipcMain.on(name, (e, m) => { const w = from(e, m, right); if (w) go(w, m); });

answer('shell:open', (m) => id(m.n) && size(m) && (m.folder == null || typeof m.folder === 'string') && (m.copy == null || (typeof m.copy === 'string' && /^[a-z0-9][a-z0-9-]{0,47}$/.test(m.copy))), async (w, m) => {
  if (w.shells.has(m.n) || w.shells.size >= 40) return false;
  let cwd = null, agent = false; if (m.folder) try { cwd = w.folders.where(m.folder); } catch { try { cwd = w.places.where(m.folder); agent = true; } catch { /* it starts at home */ } }
  w.shells.add(m.n);
  if (agent) w.agents.set(m.n, { at: m.copy ? besides(cwd, m.copy) : cwd, from: await git.head(cwd) }); // what has changed is counted from here
  host(w).postMessage({ t: 'open', n: m.n, cols: m.cols, rows: m.rows, cwd, lang: lang() });
  return path.basename(os.userInfo().shell || 'zsh');
});
answer('shell:close', (m) => id(m.n), async (w, m) => { if (!w.shells.has(m.n)) return true; if (!(await still(w, m.n))) return false; w.host?.postMessage({ t: 'close', n: m.n }); return true; });
hear('shell:in', (m) => id(m.n) && typeof m.text === 'string' && m.text.length <= 4_000_000, (w, m) => { if (w.shells.has(m.n)) w.host?.postMessage({ t: 'in', n: m.n, text: m.text }); });
hear('shell:size', (m) => id(m.n) && size(m), (w, m) => { if (w.shells.has(m.n)) w.host?.postMessage({ t: 'size', n: m.n, cols: m.cols, rows: m.rows }); });
hear('shell:drawn', (m) => id(m.n) && whole(m.count, 1, 1e8), (w, m) => { if (w.shells.has(m.n)) w.host?.postMessage({ t: 'drawn', n: m.n, count: m.count }); });
answer('files:choose', null, async (w) => {
  const p = test ? test.folder : (await dialog.showOpenDialog(w.win, { properties: ['openDirectory', 'createDirectory'], buttonLabel: 'Open' })).filePaths[0];
  return p ? w.folders.add(p) : null;
});
answer('files:list', rel, (w, m) => w.folders.list(m.id, m.at));
answer('files:read', rel, (w, m) => w.folders.read(m.id, m.at));
answer('files:write', (m) => rel(m) && typeof m.text === 'string', (w, m) => w.folders.write(m.id, m.at, m.text));
// ---------- agents ----------
const besides = (root, copy) => path.join(path.dirname(root), `${path.basename(root)}-${copy}`);
const badge = () => { const n = [...all.values()].reduce((a, w) => a + w.waiting, 0); app.dock?.setBadge(n ? String(n) : ''); };
answer('agents:place', null, async (w) => { const p = test ? test.folder : (await dialog.showOpenDialog(w.win, { properties: ['openDirectory'], buttonLabel: 'Choose' })).filePaths[0]; return p ? w.places.add(p, true) : null; });
/** The folder picked for a new agent: is it a git project, and is there memory for one more? */
answer('agents:about', (m) => typeof m.folder === 'string', async (w, m) => {
  const free = await new Promise((go) => execFile('/usr/sbin/sysctl', ['-n', 'kern.memorystatus_level'], { timeout: 2000 }, (e, t) => go(e ? null : Number(t))));
  const at = w.places.where(m.folder), a = await git.about(at);
  const near = (await fs.promises.readdir(path.dirname(at)).catch(() => [])).filter((x) => x.startsWith(`${path.basename(at)}-`)).slice(0, 2000); // names already used
  return { shell: path.basename(os.userInfo().shell || 'zsh'), near, odd: !!a.no, copy: !!a.git && !!a.top && !a.no && at !== '/' && !/[\u0000-\u001f\u007f-\u009f]/.test(path.basename(at)) && (await git.head(at)) !== '4b825dc642cb6eb9a060e54bf8d69288fbee4904', free: Number.isFinite(free) ? free : null };
});
const agent = async (w, m) => { const a = w.agents.get(m.n); if (!a) throw Object.assign(new Error('This terminal wasn’t started as an agent, so its folder isn’t known.'), { ours: true }); const at = await fs.promises.realpath(a.at).catch(() => null); if (at !== a.at) throw Object.assign(new Error('Its folder isn’t there yet.'), { ours: true }); return a; };
answer('agents:look', (m) => id(m.n), async (w, m) => { const a = await agent(w, m); return git.look(a.at, a.from); });
answer('agents:diff', (m) => id(m.n), async (w, m) => { const a = await agent(w, m); return git.diff(a.at, a.from); });
hear('agents:waiting', (m) => whole(m.count, 0, 99), (w, m) => { if (w.waiting !== m.count) { w.waiting = m.count; badge(); } });
hear('link:open', (m) => typeof m.url === 'string', (_w, m) => outside(m.url));
hear('window:new', null, () => make());

function menu() {
  const say = (what) => () => { const w = BrowserWindow.getFocusedWindow(); if (w) all.get(w.webContents.id)?.say({ t: 'menu', what }); else if (what === 'tab') make(); };
  const item = (label, accelerator, what) => ({ label, accelerator, click: say(what) }), line = { type: 'separator' };
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'bTerminalX', submenu: [{ role: 'about' }, line, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, line, { role: 'quit' }] },
    { label: 'Shell', submenu: [{ label: 'New Window', accelerator: 'Cmd+N', click: () => make() }, item('New Terminal', 'Cmd+T', 'tab'), item('New Agent…', 'Shift+Cmd+T', 'agent'), line, item('Open Folder…', 'Cmd+O', 'folder'), item('Save', 'Cmd+S', 'save'), line, item('Close Terminal', 'Cmd+W', 'close'), { label: 'Close Window', accelerator: 'Shift+Cmd+W', role: 'close' }] },
    { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, line, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }, line, item('Clear', 'Cmd+K', 'clear')] },
    { label: 'View', submenu: [item('Simple', 'Cmd+1', 'simple'), item('Full', 'Cmd+2', 'full'), item('Agents', 'Cmd+3', 'agents'), line, item('Bigger Text', 'Cmd+Plus', 'bigger'), item('Smaller Text', 'Cmd+-', 'smaller'), item('Usual Size', 'Cmd+0', 'usual'), line, { role: 'togglefullscreen' }] },
    { role: 'windowMenu' },
  ]));
}
if (!test && !app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => make());
  app.on('before-quit', () => { quitting = true; });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
  app.on('activate', () => { if (!all.size) make(); });
  app.whenReady().then(() => {
    const s = session.defaultSession, served = new Set(fs.readdirSync(PAGE));
    s.setPermissionRequestHandler((_c, _p, then) => then(false)); s.setPermissionCheckHandler(() => false); s.setDevicePermissionHandler(() => false);
    s.webRequest.onBeforeRequest((d, go) => go({ cancel: !d.url.startsWith(AT) && !/^(data|blob|devtools):/.test(d.url) })); // this page never goes online
    protocol.handle('app', (r) => {
      const u = new URL(r.url), name = u.pathname.slice(1);
      if (r.method !== 'GET' || u.host !== 'bterminalx' || !served.has(name)) return new Response('', { status: 404 });
      return new Response(fs.readFileSync(path.join(PAGE, name)), { headers: { 'Content-Type': TYPES[name.split('.').pop()] ?? 'application/octet-stream', 'Content-Security-Policy': POLICY, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' } });
    });
    menu();
    const w = make();
    test?.ready?.(w, { make, all });
  });
}
