/** The desktop page: real terminals in tabs and, in Full, your files and an editor, which are the web app's own. */
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { Terminal } from '@xterm/xterm';
import { h, icon, type Icon } from '../src/dom.ts';
import { files } from '../src/files.ts';
import { plain } from '../src/words.ts';
import { type Agent, ask as newAgent, bits, changes, list, type Look, type One as Row, row } from './agents.ts';
import { ANSWER, status } from './status.ts';

type Said<T> = Promise<{ ok: T } | { no: string }>;
type Message = { t: 'out'; n: number; text: string } | { t: 'exit'; n: number; code: number; why?: string } | { t: 'front'; n: number; what: string | null } | { t: 'menu'; what: string } | { t: 'whole'; on: boolean };
declare const desk: {
  open(n: number, cols: number, rows: number, folder: string | null, copy: string | null): Said<string | false>; close(n: number): Said<boolean>; type(n: number, text: string): void; size(n: number, cols: number, rows: number): void; drawn(n: number, count: number): void;
  choose(): Said<{ id: string; name: string } | null>; list(id: string, at: string): Said<{ name: string; kind: 'file' | 'directory' }[]>; read(id: string, at: string): Said<{ size: number; at: number; bytes: Uint8Array | null }>; write(id: string, at: string, text: string): Said<void>;
  place(): Said<{ id: string; name: string } | null>; about(folder: string): Said<{ copy: boolean; free: number | null; near: string[]; odd: boolean; shell: string }>; look(n: number): Said<Look | { no: string }>; diff(n: number): Said<string | null>; waiting(count: number): void;
  link(url: string): void; window(): void; on(then: (m: Message) => void): void;
};
const got = async <T>(p: Said<T>): Promise<T> => { const r = await p; if ('no' in r) throw new Error(r.no); return r.ok; };
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const keep = (k: string, v?: string) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { /* this time only */ } return null; };
const button = (label: string, name: Icon, act: () => void, cls = 'tool') => h('button', { type: 'button', class: cls, title: label, 'aria-label': label, onclick: act }, icon(name));
let timer = 0;
function toast(words: string) { const t = $('toast'); t.textContent = words; t.classList.add('on'); clearTimeout(timer); timer = window.setTimeout(() => t.classList.remove('on'), 5500); }

// ---------- files: the web app's own, given the same kind of folder a browser gives ----------
let folder: { id: string; name: string } | null = null;
const file = (id: string, name: string, at: string) => ({
  kind: 'file', name, requestPermission: async () => 'granted',
  getFile: async () => { const f = await got(desk.read(id, at)); return { size: f.size, lastModified: f.at, arrayBuffer: async () => { if (!f.bytes) throw new Error('That file is too big to open here.'); return f.bytes.slice().buffer; } }; },
  createWritable: async () => { let text = ''; return { write: async (t: string) => { text = t; }, close: () => got(desk.write(id, at, text)), abort: async () => {} }; },
});
const dir = (id: string, name: string, at: string): object => ({
  kind: 'directory', name,
  async *entries() { for (const x of await got(desk.list(id, at))) { const full = at ? `${at}/${x.name}` : x.name; yield [x.name, x.kind === 'directory' ? dir(id, x.name, full) : file(id, x.name, full)]; } },
});
Object.defineProperty(window, 'showDirectoryPicker', { value: async () => { const d = await got(desk.choose()); if (!d) throw new DOMException('', 'AbortError'); folder = d; return dir(d.id, d.name, ''); } });
type Mode = 'simple' | 'full' | 'agents';
const MODES: Mode[] = ['simple', 'full', 'agents'];
let mode: Mode = MODES.find((m) => m === keep('bterminalx-mode')) ?? 'simple';
const f = files((words) => toast(words), () => { if (mode !== 'full') setMode('full'); });
const openFolder = () => f.choose().then((name) => { if (name) toast(`New terminals now start in ${plain(name, 60)}.`); }, (e) => toast((e as Error).message));

// ---------- terminals ----------
type One = Row & { x: Terminal; fit: FitAddon; told: number; note: HTMLElement; head: HTMLElement; place: string | null; copy: string | null; first: ((shell: string) => string) | null };
let all: One[] = [], on: One, count = 0, ids = 0, letters = Math.min(28, Math.max(9, Number(keep('bterminalx-letters')) || 13));
const byId = new Map<number, One>(), host = h('section', { id: 'host', 'aria-label': 'Terminals' }), strip = h('div', { id: 'strip', role: 'tablist', 'aria-label': 'Terminals' });
const isLight = () => document.documentElement.classList.contains('light');
const colours = () => (isLight() ? { background: '#ffffff', foreground: '#1b1a19', cursor: '#000000', cursorAccent: '#ffffff', selectionBackground: 'rgba(0,0,0,.16)' } : { background: '#000000', foreground: '#eceae8', cursor: '#ffffff', cursorAccent: '#000000', selectionBackground: 'rgba(255,255,255,.24)' });

/** Asked inside the tab, where nothing a program prints can reach. */
function ask(o: One, words: string, yes: string, go: () => void) {
  const end = () => { o.note.hidden = true; o.x.focus(); };
  o.note.replaceChildren(h('span', {}, words), h('button', { type: 'button', onclick: () => { end(); go(); } }, yes), h('button', { type: 'button', onclick: end }, 'Cancel'));
  o.note.hidden = false; o.note.querySelector('button')!.focus();
}
const address = (raw: string) => { try { const u = new URL(raw); return /^https?:$/.test(u.protocol) && !u.username && !u.password ? u.href : null; } catch { return null; } };
/** ⌘-click opens a link. One whose words can differ from its address says the address first. */
function follow(o: One, e: MouseEvent, raw: string, hidden: boolean) {
  if (!e.metaKey) return;
  const at = address(raw);
  if (!at) { toast('Only ordinary web links open from here.'); return; }
  if (hidden) ask(o, `Open ${plain(at, 300)}`, 'Open', () => desk.link(at)); else desk.link(at);
}
/** Pasting can't smuggle keys in, and lines that would run at once are asked about. */
function paste(o: One, raw: string) {
  // eslint-disable-next-line no-control-regex
  const text = raw.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, ''), lines = text.replace(/\n$/, '').split('\n').length;
  if (!text) return;
  if (text.includes('\n') && !o.x.modes.bracketedPasteMode) ask(o, `Paste ${lines === 1 ? 'a line that runs' : `${lines} lines that run`} straight away? It starts: ${plain(text.trim().split('\n')[0], 120)}`, 'Paste', () => o.x.paste(text));
  else o.x.paste(text);
}
async function start(o: One) {
  byId.delete(o.n); o.n = ++ids; byId.set(o.n, o); o.done = false; o.title = '';
  o.st.clear(); o.front = null; o.printed = Date.now();
  const shell = await got(desk.open(o.n, o.x.cols, o.x.rows, o.place ?? folder?.id ?? null, o.first ? o.copy : null)).catch(() => false as const);
  if (shell && o.first) { const words = o.first(shell), n = o.n, since = Date.now(); o.first = null; const wait = setInterval(() => { if (o.n !== n || o.done) return clearInterval(wait); if ((o.printed > since && Date.now() - o.printed > 500) || Date.now() - since > 6000) { clearInterval(wait); if (/^[^\u0000-\u001f\u007f-\u009f]+$/.test(words)) desk.type(n, `${words}\r`); } }, 100); } // once the prompt is there
  if (!shell) { o.done = true; o.x.write('\r\n\x1b[2mA shell couldn’t be started. Press Return to try again.\x1b[0m\r\n'); }
  drawStrip();
}
function more(a?: { agent: Agent; place: string; copy: string | null; first: (shell: string) => string }) {
  let o: One;
  const x = new Terminal({ allowProposedApi: false, cursorBlink: true, fontFamily: "ui-monospace, 'SF Mono', Menlo, monospace", fontSize: letters, lineHeight: 1.25, scrollback: 10_000, minimumContrastRatio: 4.5, theme: colours(), linkHandler: { allowNonHttpProtocols: false, activate: (e, url) => follow(o, e, url, true), hover: (_e, url) => tip(url), leave: () => tip('') } });
  const box = h('div', { class: 'xt' }), note = h('div', { class: 'note', role: 'alert', hidden: true }), head = h('button', { type: 'button', class: 'cell', onclick: () => { wall = false; show(o); } }), el = h('div', { class: 'one', role: 'tabpanel', onfocusin: () => { if (wall && on !== o) { on = o; draw(); } } }, head, note, box), fit = new FitAddon();
  o = { no: ++count, n: 0, title: '', done: false, x, fit, el, note, head, st: status(), told: 0, front: null, printed: Date.now(), agent: a?.agent ?? null, look: null, why: '', place: a?.place ?? null, copy: a?.copy ?? null, first: a?.first ?? null };
  x.loadAddon(fit); x.loadAddon(new WebLinksAddon((e, url) => follow(o, e, url, false), { hover: (_e, url) => tip(url), leave: () => tip('') }));
  // What a program prints can't fill the clipboard, or make the terminal type back something the program chose.
  x.parser.registerOscHandler(52, () => true); x.parser.registerDcsHandler({ intermediates: '$', final: 'q' }, () => true); x.parser.registerDcsHandler({ intermediates: '+', final: 'q' }, () => true); x.parser.registerCsiHandler({ final: 't' }, () => true);
  x.parser.registerOscHandler(7501, (d) => { if (d.trim() === '?') { if (Date.now() - o.told > 300) { o.told = Date.now(); desk.type(o.n, ANSWER); } } else if (o.st.read(d)) { draw(); if (!o.front) setTimeout(() => { if (!o.front && o.st.ended()) draw(); }, 1600); } return true; }); // said while nothing is running, by a file you printed for instance: it doesn't last
  x.parser.registerEscHandler({ final: 'c' }, () => { o.st.clear(); draw(); return false; });
  x.onTitleChange((t) => { o.title = plain(t, 40).trim(); drawStrip(); });
  x.onKey(() => { if (o.st.seen()) draw(); });
  x.onData((d) => { if (!o.done) desk.type(o.n, d); else if (d === '\r') { x.reset(); void start(o); } });
  x.onResize(({ cols, rows }) => { if (!o.done && o.n) desk.size(o.n, cols, rows); });
  box.addEventListener('paste', (e) => { e.preventDefault(); e.stopPropagation(); paste(o, e.clipboardData?.getData('text/plain') ?? ''); }, true);
  new ResizeObserver(() => { if (box.clientWidth) fit.fit(); }).observe(box);
  all.push(o); host.append(el); if (a) wall = false; show(o); x.open(box); fit.fit(); x.focus();
  void start(o);
}
function show(o: One) { on = o; shut(); place(); drawStrip(); o.x.focus(); }
const place = () => { const w = wall && mode === 'agents'; for (const x of all) x.el.hidden = !w && x !== on; document.body.classList.toggle('wall', w); };
async function less(o: One) {
  if (!(await got(desk.close(o.n)).catch(() => false)) || !all.includes(o)) return;
  const i = all.indexOf(o);
  all = all.filter((x) => x !== o); byId.delete(o.n); o.x.dispose(); o.el.remove();
  if (!all.length) window.close(); else if (o === on) show(all[i] ?? all[i - 1]); else { place(); drawStrip(); }
}
/** A program can name its tab, but only after ours. */
function drawStrip() {
  draw();
  strip.replaceChildren(...all.map((o) => h('span', { class: `term${o === on ? ' on' : ''}` }, h('button', { type: 'button', role: 'tab', 'aria-selected': String(o === on), onclick: () => show(o) }, row(o).group === 'you' && h('i', { class: 'st', title: 'Needs you' }), `Terminal ${o.no}`, o.title && h('small', {}, o.title)), h('button', { type: 'button', class: 'shut', title: 'Close', 'aria-label': `Close Terminal ${o.no}`, onclick: () => void less(o) }, icon('close')))),
    button('New terminal', 'add', () => more(), 'tool small'), h('span', { class: 'gap' }), h('span', { id: 'tip' }), button('New window', 'window', () => desk.window(), 'tool small'));
}
function tip(url: string) { const at = url && address(url), t = $('tip'); if (t) t.textContent = at ? `⌘-click opens ${plain(at, 200)}` : ''; }

desk.on((m) => {
  if (m.t === 'out') { const o = byId.get(m.n), n = m.text.length; if (o) { o.printed = Date.now(); o.x.write(m.text, () => desk.drawn(m.n, n)); } }
  else if (m.t === 'exit') { const o = byId.get(m.n); if (!o) return; o.done = true; o.front = null; o.st.ended(); draw(); o.x.write('\r\n\x1b[2mThis shell has ended. Press Return for a new one.\x1b[0m\r\n'); }
  else if (m.t === 'front') { const o = byId.get(m.n); if (!o) return; o.front = m.what; if (!m.what) { o.st.ended(); o.x.write('\x1b[?1000l\x1b[?1002l\x1b[?1003l\x1b[?1004l\x1b[?1006l'); } draw(); } // the shell is back: a program that died can't leave the mouse switched on
  else if (m.t === 'whole') document.body.classList.toggle('whole', m.on);
  else ({ tab: () => more(), agent: () => openAgent(), agents: () => setMode('agents'), close: () => void less(on), folder: () => void openFolder(), save: () => dispatchEvent(new KeyboardEvent('keydown', { key: 's', metaKey: true })), clear: () => on.x.clear(), simple: () => setMode('simple'), full: () => setMode('full'), bigger: () => size(letters + 1), smaller: () => size(letters - 1), usual: () => size(13) } as Record<string, () => void>)[m.what]?.();
});
function size(to: number) { letters = Math.min(28, Math.max(9, to)); keep('bterminalx-letters', String(letters)); for (const o of all) { o.x.options.fontSize = letters; if (!o.el.hidden) o.fit.fit(); } }
// ---------- agents ----------
let wall = false, waiting = -1, drawn = 0, lastPlace: { id: string; name: string } | null = null, sheet: HTMLElement | null = null;
const crew = h('div', { id: 'crew' }), bar = h('div', { id: 'bar' }), needs = h('div', { id: 'needs', role: 'status', hidden: true }, h('i', { class: 'st' }), h('span', {}));
/** Drawn at most every tenth of a second, however fast a program reports. */
function draw() { drawn ||= window.setTimeout(() => { drawn = 0; paint(); }, 100); }
function paint() {
  if (!on) return;
  const l = list(all, on, (o) => { wall = false; show(o as One); }, openAgent), em = document.querySelector<HTMLElement>('#modes em')!;
  if (l.waiting !== waiting) { waiting = l.waiting; em.textContent = String(waiting); em.hidden = !waiting; desk.waiting(Math.min(99, waiting)); drawStrip(); }
  if (mode !== 'agents') return;
  const back = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('#crew [data-n]')?.dataset.n;
  crew.replaceChildren(...l.side); if (back) crew.querySelector<HTMLElement>(`[data-n="${back}"]`)?.focus();
  const r = row(on), seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Show' }, ...([['One at a time', 'menu', false], ['All at once', 'wall', true]] as const).map(([words, i, w]) => h('button', { type: 'button', title: words, 'aria-label': words, 'aria-pressed': String(wall === w), onclick: () => { wall = w; shut(); place(); draw(); } }, icon(i))));
  bar.replaceChildren(...[wall ? h('div', {}, h('b', {}, 'Everything open'), h('small', {}, ...bits(`${all.length} ${all.length === 1 ? 'terminal' : 'terminals'}`, waiting > 0 && `${waiting} ${waiting === 1 ? 'needs' : 'need'} you`))) : h('div', {}, h('b', {}, r.title), h('small', {}, ...bits(r.name, on.agent?.folder, on.look?.branch))), h('span', { class: 'gap' }),
    !wall && on.agent && h('button', { type: 'button', class: 'btn', id: 'see', title: on.why || 'What has changed since it started', disabled: !on.look, onclick: () => void see() }, icon('diff'), 'See changes', on.look && h('em', {}, String(on.look.total))), !wall && button('Close', 'close', () => void less(on)), seg].filter((x): x is HTMLElement => !!x));
  needs.hidden = wall || !!sheet || r.group !== 'you'; needs.lastElementChild!.textContent = `${r.words}. Answer below.`;
  for (const o of all) { const x = row(o); o.el.dataset.group = x.group; o.head.replaceChildren(h('i', { class: 'st' }), h('b', {}, x.title), h('span', { class: 'gap' }), h('small', {}, x.words)); }
}
function openAgent() { setMode('agents'); newAgent({ place: () => got(desk.place()).then((p) => { if (p) lastPlace = p; return p; }), about: (f) => got(desk.about(f)), go: (agent, place, copy, first) => { if (copy) keepNames.add(`${agent.folder}-${copy}`); more({ agent, place, copy, first }); } }, lastPlace, keepNames); }
const keepNames = new Set<string>();
function shut() { sheet?.remove(); sheet = null; document.body.classList.remove('seeing'); }
async function see() { const o = on; await look(o); const d = await got(desk.diff(o.n)).catch(() => null); if (o !== on) return; shut(); sheet = changes(o, d, () => { shut(); draw(); o.x.focus(); }); document.body.classList.add('seeing'); host.append(sheet); draw(); }
async function look(o: One) { const l = await got(desk.look(o.n)).catch((e) => ({ no: (e as Error).message })); o.why = 'no' in l ? l.no : ''; o.look = 'no' in l ? null : l; }
// How many files each has changed: one at a time, and only while you're looking.
void (async () => { for (;;) { await new Promise((r) => setTimeout(r, 4000)); if (mode !== 'agents' || document.hidden) continue; for (const o of [...all]) if (o.agent && !o.done) await look(o); draw(); } })();
function setMode(to: Mode) {
  mode = to; keep('bterminalx-mode', to);
  document.body.classList.toggle('simple', to === 'simple'); document.body.classList.toggle('agents', to === 'agents'); shut(); if (on) { place(); draw(); } document.body.classList.remove('side-open');
  for (const b of document.querySelectorAll('#modes button')) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.m === to));
}

const grip = h('div', { id: 'grip', role: 'separator', 'aria-orientation': 'horizontal', 'aria-label': 'Drag to resize', hidden: true });
$('app').replaceChildren(
  h('header', { id: 'top' }, button('Files', 'menu', () => document.body.classList.toggle('side-open'), 'tool only-narrow'),
    h('button', { type: 'button', id: 'brand', title: 'Terminal', 'aria-label': 'bTerminalX. Go to the terminal', onclick: () => on.x.focus() }, h('i', { class: 'first' }), h('span', {}, 'Terminal', h('b', {}, 'X'))), h('span', { class: 'gap' }),
    h('div', { id: 'modes', role: 'group', 'aria-label': 'View' }, ...MODES.map((m) => h('button', { type: 'button', 'data-m': m, title: { simple: 'Only the terminal', full: 'Files, an editor and the terminal', agents: 'Every agent, and which ones need you' }[m], onclick: () => { setMode(m); on.x.focus(); } }, { simple: 'Simple', full: 'Full', agents: 'Agents' }[m], m === 'agents' && h('em', { hidden: true })))),
    h('button', { type: 'button', id: 'theme', class: 'tool', title: 'Light or dark', 'aria-label': 'Light or dark', onclick: () => { keep('bterminalx-theme', document.documentElement.classList.toggle('light') ? 'light' : 'dark'); for (const o of all) o.x.options.theme = colours(); dispatchEvent(new Event('theme')); } }, icon('sun'), icon('moon')),
    h('button', { type: 'button', id: 'wallet', class: 'tool words', title: 'Wallet commands, in your browser', onclick: () => desk.link('https://app.bterminalx.com/') }, icon('wallet'), h('span', {}, 'Wallet'))),
  h('nav', { id: 'side', 'aria-label': 'Files and agents' }, f.side, crew), h('div', { id: 'shade', onclick: () => document.body.classList.remove('side-open') }), h('main', { id: 'main' }, f.pane, grip, host), h('div', { id: 'toast', role: 'status' }));
host.append(strip, bar, needs);
(window as unknown as { officeMenu?(bar: HTMLElement, here: string): void }).officeMenu?.($('top'), 'bTerminalX');
addEventListener('pane', () => { grip.hidden = f.pane.hidden; });
const main = $('main'), tall = (px: number) => main.style.setProperty('--tall', `${Math.max(110, Math.min(main.clientHeight - 140, px))}px`);
grip.addEventListener('pointerdown', (e) => { grip.setPointerCapture(e.pointerId); const go = (m: PointerEvent) => tall(main.getBoundingClientRect().bottom - m.clientY); grip.addEventListener('pointermove', go); grip.addEventListener('pointerup', () => grip.removeEventListener('pointermove', go), { once: true }); });
for (const e of ['dragover', 'drop']) addEventListener(e, (x) => x.preventDefault());
setMode(mode); more();
