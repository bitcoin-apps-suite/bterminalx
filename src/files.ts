/** A folder on this computer, chosen by you: its files on the left, and the ones you open in tabs. Nothing in it is ever sent anywhere. */
import { h, icon } from './dom.ts';
import type { Editor } from './editor.ts';
import { plain } from './words.ts';

type Dir = FileSystemDirectoryHandle; type Leaf = FileSystemFileHandle;
type Entry = { name: string; folder: boolean; handle: Dir | Leaf };
type Tab = { path: string; handle: Leaf; editor: Editor; dirty: boolean; at: number };
export type Files = { side: HTMLElement; pane: HTMLElement; choose(): Promise<string | null>; list(path: string): Promise<Entry[]>; open(path: string): Promise<void>; known(): string[]; unsaved(): boolean };
const BIG = 2_000_000;
const pick = () => (window as unknown as { showDirectoryPicker?(o: object): Promise<Dir> }).showDirectoryPicker;
const order = (a: Entry, b: Entry) => Number(b.folder) - Number(a.folder) || a.name.localeCompare(b.name, undefined, { numeric: true });

export function files(say: (words: string, bad?: boolean) => void, seen: () => void): Files {
  let root: Dir | null = null, tabs: Tab[] = [], on: Tab | null = null, known: string[] = [];
  const tree = h('div', { class: 'tree', role: 'tree', 'aria-label': 'Files' }), title = h('b', {}), again = h('button', { type: 'button', class: 'tool', title: 'Look again', 'aria-label': 'Look again', onclick: () => void draw() }, icon('refresh'));
  const head = h('div', { class: 'where', hidden: true }, icon('folder'), title, again);
  const press = h('button', { type: 'button', id: 'new', onclick: () => void choose().catch(oops) }, icon('folder'), h('span', {}, 'Open a folder'));
  const about = h('p', { class: 'about' }, pick() ? 'Choose a folder to read and change its files here. They stay on this computer.' : 'This browser can’t open folders. Chrome and Edge on a computer can.');
  if (!pick()) press.hidden = true;
  const side = h('div', { class: 'files' }, press, about, head, tree);
  const bar = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Open files' }), place = h('div', { class: 'place' }), note = h('div', { class: 'note', role: 'alert', hidden: true }), pane = h('section', { id: 'pane', 'aria-label': 'Editor', hidden: true }, bar, note, place);
  const oops = (e: unknown) => { if ((e as Error)?.name !== 'AbortError') say((e as Error)?.message || 'That didn’t work.', true); };

  async function entries(d: Dir): Promise<Entry[]> {
    const l: Entry[] = [];
    try { for await (const [name, handle] of (d as unknown as { entries(): AsyncIterable<[string, Dir | Leaf]> }).entries()) { l.push({ name, folder: handle.kind === 'directory', handle }); if (l.length >= 5000) break; } } catch { throw new Error('This folder can’t be read any more. Open it again.'); }
    return l.sort(order);
  }
  async function find(path: string): Promise<Dir | Leaf> {
    if (!root) throw new Error('No folder is open. Type folder to choose one.');
    let at: Dir | Leaf = root;
    for (const part of path.split('/').filter((x) => x && x !== '.')) {
      const next: Entry | undefined = part === '..' || at.kind !== 'directory' ? undefined : (await entries(at as Dir)).find((x) => x.name === part);
      if (!next) throw new Error(`There’s no ${plain(path, 120)} in this folder.`);
      at = next.handle;
    }
    return at;
  }
  function row(x: Entry, path: string, depth: number): HTMLElement {
    const full = path ? `${path}/${x.name}` : x.name, kids = x.folder ? h('div', { role: 'group', hidden: true }) : null;
    known.push(x.folder ? `${full}/` : full);
    const b = h('button', { type: 'button', role: 'treeitem', class: 'leaf', style: `--in:${depth}`, title: plain(x.name, 300), 'data-path': full, 'aria-expanded': x.folder ? 'false' : null, onclick: async () => {
      if (!kids) { void show(full, x.handle as Leaf).catch(oops); return; }
      if (kids.hidden && !kids.childElementCount) try { const l = await entries(x.handle as Dir); kids.replaceChildren(...(l.length ? l.map((y) => row(y, full, depth + 1)) : [h('p', { class: 'empty', style: `--in:${depth + 1}` }, 'Empty')])); } catch (e) { oops(e); return; }
      kids.hidden = !kids.hidden; b.setAttribute('aria-expanded', String(!kids.hidden));
    } }, x.folder ? icon('chevron') : h('span', { class: 'i' }), icon(x.folder ? 'folder' : 'file'), h('span', {}, plain(x.name, 200)));
    return h('div', {}, b, kids);
  }
  async function draw() {
    if (!root) return;
    known = [];
    try { const l = await entries(root); tree.replaceChildren(...l.map((x) => row(x, '', 0))); } catch (e) { oops(e); }
    title.textContent = plain(root.name, 80); head.hidden = false; about.hidden = true; press.classList.add('quiet'); press.querySelector('span')!.textContent = 'Open another folder';
  }
  async function choose(): Promise<string | null> {
    const p = pick();
    if (!p) throw new Error('This browser can’t open folders. Chrome and Edge on a computer can.');
    if (tabs.some((t) => t.dirty)) throw new Error('Save or close your open files first.');
    let d: Dir;
    try { d = await p.call(window, { id: 'bterminalx', mode: 'read' }); } catch (e) { if ((e as Error).name === 'AbortError') return null; throw e; }
    root = d;
    for (const t of tabs) t.editor.destroy();
    tabs = []; on = null; drawTabs();
    await draw(); seen();
    return d.name;
  }

  function drawTabs() {
    pane.hidden = !on; note.hidden = true;
    bar.replaceChildren(...tabs.map((t) => h('span', { class: `tab${t === on ? ' on' : ''}` }, h('button', { type: 'button', role: 'tab', 'aria-selected': String(t === on), title: plain(t.path, 300), onclick: () => { on = t; drawTabs(); t.editor.focus(); } }, t.dirty && h('i', { title: 'Not saved' }), plain(t.path.split('/').pop(), 60)), h('button', { type: 'button', class: 'shut', title: 'Close', 'aria-label': `Close ${plain(t.path, 100)}`, onclick: () => close(t) }, icon('close')))),
      h('span', { class: 'gap' }), h('button', { type: 'button', id: 'save', disabled: !on?.dirty, title: 'Save (⌘S)', onclick: () => void save().catch(oops) }, icon('save'), h('span', {}, 'Save')));
    if (on) { if (place.firstChild !== on.editor.el) place.replaceChildren(on.editor.el); } else place.replaceChildren();
    for (const b of tree.querySelectorAll<HTMLElement>('[data-path]')) b.toggleAttribute('data-on', b.dataset.path === on?.path);
    dispatchEvent(new Event('pane'));
  }
  const ask = (words: string, ...choices: [string, () => void][]) => { note.replaceChildren(h('span', {}, words), ...choices.map(([w, go]) => h('button', { type: 'button', onclick: () => { note.hidden = true; go(); } }, w))); note.hidden = false; note.querySelector('button')?.focus(); };
  function drop(t: Tab) { const i = tabs.indexOf(t); t.editor.destroy(); tabs = tabs.filter((x) => x !== t); if (on === t) on = tabs[i] ?? tabs[i - 1] ?? null; drawTabs(); }
  function close(t: Tab) {
    if (!t.dirty) return drop(t);
    on = t; drawTabs();
    ask(`${plain(t.path.split('/').pop(), 60)} has changes that aren’t saved.`, ['Save', () => void save().then((ok) => { if (ok) drop(t); }).catch(oops)], ['Don’t save', () => drop(t)], ['Keep open', () => t.editor.focus()]);
  }
  async function save(over = false): Promise<boolean> {
    const t = on;
    if (!t?.dirty) return true;
    const h_ = t.handle as Leaf & { requestPermission?(o: object): Promise<string> };
    if (h_.requestPermission && (await h_.requestPermission({ mode: 'readwrite' })) !== 'granted') { say('The browser wasn’t allowed to change this file, so it isn’t saved.', true); return false; }
    const now = await t.handle.getFile().catch(() => null);
    if (!over && now && now.lastModified !== t.at) { ask('Something else changed this file since you opened it.', ['Save mine over it', () => void save(true).catch(oops)], ['Keep both for now', () => t.editor.focus()]); return false; }
    const text = t.editor.text(), w = await t.handle.createWritable();
    try { await w.write(text); await w.close(); } catch (e) { await w.abort?.().catch(() => {}); throw new Error('The file couldn’t be written, so it isn’t saved. Your changes are still here.'); }
    t.at = (await t.handle.getFile()).lastModified; t.dirty = t.editor.text() !== text; drawTabs(); t.editor.focus();
    return true;
  }
  async function show(path: string, handle: Leaf) {
    seen();
    const have = tabs.find((t) => t.path === path);
    if (have) { on = have; drawTabs(); have.editor.focus(); return; }
    const f = await handle.getFile().catch(() => null);
    if (!f) throw new Error('This file can’t be read any more.');
    if (f.size > BIG) throw new Error('That file is over 2 MB, which is too big to open here.');
    const bytes = new Uint8Array(await f.arrayBuffer());
    let text: string;
    try { if (bytes.subarray(0, 8000).includes(0)) throw 0; text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes); } catch { throw new Error('That isn’t a text file, so it can’t be opened here.'); }
    const { editor } = await import('./editor.ts');
    if (tabs.some((t) => t.path === path)) return;
    const t: Tab = { path, handle, at: f.lastModified, dirty: false, editor: await editor(text, path, () => { if (!t.dirty) { t.dirty = true; drawTabs(); } }) };
    tabs.push(t); on = t; drawTabs(); t.editor.focus();
    document.body.classList.remove('side-open');
  }
  addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 's') { e.preventDefault(); void save().catch(oops); } });
  addEventListener('beforeunload', (e) => { if (tabs.some((t) => t.dirty)) e.preventDefault(); });
  return {
    side, pane, choose, known: () => known, unsaved: () => tabs.some((t) => t.dirty),
    list: async (p) => { const d = await find(p); if (d.kind !== 'directory') throw new Error('That’s a file. Type open to see it.'); return entries(d as Dir); },
    open: async (p) => { const f = await find(p); if (f.kind !== 'file') throw new Error('That’s a folder. Type ls to see what’s in it.'); await show(p.split('/').filter((x) => x && x !== '.').join('/'), f as Leaf); },
  };
}
