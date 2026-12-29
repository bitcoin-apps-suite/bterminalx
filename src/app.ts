/** bTerminalX: the top row, a folder on the left, the open file above, and the command line. */
import { h, icon, type Icon } from './dom.ts';
import { files } from './files.ts';
import { firstSize, install, isApp } from './install.ts';
import { terminal, type Terminal } from './terminal.ts';
import { connect, connecting, disconnect, extension, finishReturn, identity } from './wallet.ts';
import { shortKey } from './words.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const button = (label: string, name: Icon, act: () => void, cls = 'tool') => h('button', { type: 'button', class: cls, title: label, 'aria-label': label, onclick: act }, icon(name));
let timer = 0;
function toast(words: string) { const t = $('toast'); t.textContent = words; t.classList.add('on'); clearTimeout(timer); timer = window.setTimeout(() => t.classList.remove('on'), 5500); }
// ---------- one or several terminals ----------
/** Simple: only terminals. Full: files and an editor as well. Choosing a folder or opening a file brings the files out by itself. */
type Mode = 'simple' | 'full';
let mode: Mode = (() => { try { return localStorage.getItem('bterminalx-mode') === 'full' ? 'full' : 'simple'; } catch { return 'simple'; } })();
const f = files((words, bad) => (bad ? term.say(words, 'bad') : toast(words)), () => { if (mode === 'simple') { setMode('full'); toast('Your files are out. Simple puts them away again.'); } });
type One = { n: number; it: Terminal };
let all: One[] = [], count = 0, term: Terminal;
const host = h('section', { id: 'host', 'aria-label': 'Terminals' }), strip = h('div', { id: 'strip', role: 'tablist', 'aria-label': 'Terminals' });
function show(t: Terminal) { term = t; host.replaceChildren(strip, t.el); drawStrip(); t.el.scrollTop = t.el.scrollHeight; t.focus(); }
function more() { const one: One = { n: ++count, it: terminal(f, drawWho) }; all.push(one); hello(one.it); show(one.it); }
function less(one: One) {
  if (one.it.busy()) { toast('That terminal is still busy. Finish or stop what it’s doing first.'); return; } // a payment could be waiting in it
  const i = all.indexOf(one);
  all = all.filter((x) => x !== one);
  if (!all.length) more(); else if (one.it === term) show((all[i] ?? all[i - 1]).it); else drawStrip();
}
function drawStrip() {
  strip.replaceChildren(...all.map((o) => h('span', { class: `term${o.it === term ? ' on' : ''}` }, h('button', { type: 'button', role: 'tab', 'aria-selected': String(o.it === term), onclick: () => show(o.it) }, `Terminal ${o.n}`), all.length > 1 && h('button', { type: 'button', class: 'shut', title: 'Close', 'aria-label': `Close Terminal ${o.n}`, onclick: () => less(o) }, icon('close')))),
    button('New terminal', 'add', more, 'tool small'), h('span', { class: 'gap' }), button('New window', 'window', () => void window.open(location.href.split('#')[0], '_blank', 'popup,width=820,height=520'), 'tool small'));
}
function setMode(to: Mode) {
  mode = to;
  try { localStorage.setItem('bterminalx-mode', to); } catch { /* this visit only */ }
  document.body.classList.toggle('simple', to === 'simple');
  document.body.classList.remove('side-open');
  for (const b of document.querySelectorAll('#modes button')) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.m === to));
}

/** Logging out in one terminal forgets for all of them. */
addEventListener('forget', () => { for (const o of all) { o.it.reset(); hello(o.it); } });
function drawWho() { const k = identity(), b = $('connect'); b.replaceChildren(h('img', { src: '/wallet.svg', width: '14', height: '19', alt: '' }), h('span', {}, connecting() ? 'Connecting…' : k ? shortKey(k) : 'Connect')); b.title = k ? 'Connected. Press to disconnect.' : 'Connect a wallet'; }
async function onConnect() {
  if (identity()) { await disconnect(); for (const o of all) { o.it.reset(); hello(o.it); } drawWho(); toast('Disconnected. What was typed and shown here is gone. The keys of people you’ve paid stay, to notice a swap.'); return; }
  const asked = connect(); drawWho();
  try { if (await asked) toast('Wallet connected'); } catch (e) { toast((e as Error)?.message || 'The wallet didn’t connect. Try again.'); }
  drawWho(); term.focus();
}
/** Your wallet beside the app; pressed again, it closes (wallets up to 5.2.82 only ever open). A page can only ask, and only on a tap. */
async function showWallet() {
  try { const how = await extension()?.openWallet?.({ toggle: true }); if (how?.opened === 'panel' && isApp()) toast('Your wallet can’t open beside this app yet. Look for it in your Chrome window, or press its button there.'); } catch (e) { toast(/just opened/i.test((e as Error)?.message ?? '') ? 'Your wallet is opening.' : 'Your wallet couldn’t open from here. Use its button in Chrome’s toolbar.'); }
}
const hello = (t: Terminal) => t.say('Type help to see what you can do. No money goes anywhere without your wallet asking you first.', 'dim');

function build() {
  const grip = h('div', { id: 'grip', role: 'separator', 'aria-orientation': 'horizontal', 'aria-label': 'Drag to resize', hidden: true });
  $('app').replaceChildren(
    h('header', { id: 'top' }, button('Files', 'menu', () => document.body.classList.toggle('side-open'), 'tool only-narrow'),
      h('button', { type: 'button', id: 'brand', title: 'Command line', 'aria-label': 'bTerminalX. Go to the command line', onclick: () => term.focus() }, h('i', { class: 'first' }), h('span', {}, 'Terminal', h('b', {}, 'X'))), h('span', { class: 'gap' }),
      h('div', { id: 'modes', role: 'group', 'aria-label': 'View' }, ...(['simple', 'full'] as Mode[]).map((m) => h('button', { type: 'button', 'data-m': m, title: m === 'simple' ? 'Only the terminal' : 'Files, an editor and the terminal', onclick: () => { setMode(m); term.focus(); } }, m === 'simple' ? 'Simple' : 'Full'))),
      h('button', { type: 'button', id: 'install', class: 'tool words', onclick: async () => { const how = await install().catch(() => null); if (how) toast(how); } }, icon('install'), h('span', {}, 'Install')),
      h('button', { type: 'button', id: 'theme', class: 'tool', title: 'Light or dark', 'aria-label': 'Light or dark', onclick: () => { const l = document.documentElement.classList.toggle('light'); try { localStorage.setItem('bterminalx-theme', l ? 'light' : 'dark'); } catch { /* this visit only */ } dispatchEvent(new Event('theme')); } }, icon('sun'), icon('moon')),
      h('button', { type: 'button', id: 'connect', onclick: () => void onConnect() }), button('Open your wallet', 'wallet', () => void showWallet(), 'tool wallet')),
    h('nav', { id: 'side', 'aria-label': 'Files' }, f.side), h('div', { id: 'shade', onclick: () => document.body.classList.remove('side-open') }), h('main', { id: 'main' }, f.pane, grip, host), h('div', { id: 'toast', role: 'status' }));
  (window as unknown as { officeMenu?(bar: HTMLElement, here: string): void }).officeMenu?.($('top'), 'bTerminalX');
  $('install').hidden = isApp();
  const opener = document.querySelector<HTMLElement>('#top .wallet')!, look = () => { opener.hidden = !extension()?.openWallet; };
  look(); for (const ms of [300, 1500]) setTimeout(look, ms); addEventListener('focus', look);
  addEventListener('app-installed', () => { $('install').hidden = true; toast('bTerminalX is installed. Open it from your Dock or your apps.'); });
  addEventListener('pane', () => { grip.hidden = f.pane.hidden; });
  // How tall the command line is under an open file.
  const main = $('main'), tall = (px: number) => main.style.setProperty('--tall', `${Math.max(110, Math.min(main.clientHeight - 140, px))}px`);
  grip.addEventListener('pointerdown', (e) => { grip.setPointerCapture(e.pointerId); const go = (m: PointerEvent) => tall(main.getBoundingClientRect().bottom - m.clientY); grip.addEventListener('pointermove', go); grip.addEventListener('pointerup', () => grip.removeEventListener('pointermove', go), { once: true }); });
}
firstSize(); build(); setMode(mode); drawWho(); more();
finishReturn().then((done) => { if (done) { drawWho(); toast('Wallet connected'); } }, (e) => toast((e as Error)?.message || 'The wallet didn’t connect. Try again.'));
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('/sw.js').catch(() => {});
