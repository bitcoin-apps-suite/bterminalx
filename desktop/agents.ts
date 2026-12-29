/** The Agents view: who needs you, who's working, who has finished. Rows say what programs report, in our words first. Nothing here answers for you: that's done in the terminal. */
import { h, type Icon, icon } from '../src/dom.ts';
import { plain, secret } from '../src/words.ts';
import { command, type Report, slug, type status } from './status.ts';

export type Look = { branch: string; total: number; files: { path: string; add: number; del: number; fresh: boolean }[] };
export type Agent = { kind: 'claude' | 'codex'; task: string; folder: string };
export type One = { no: number; n: number; title: string; done: boolean; el: HTMLElement; st: ReturnType<typeof status>; front: string | null; printed: number; agent: Agent | null; look: Look | null; why: string };
type Group = 'you' | 'on' | 'done' | 'rest' | 'plain';
const NAMES: Record<string, string> = { claude: 'Claude Code', 'claude.exe': 'Claude Code', 'claude-code': 'Claude Code', codex: 'Codex' };
const GROUPS: [Group, string][] = [['you', 'Needs you'], ['on', 'Working'], ['done', 'Finished'], ['rest', 'Ready for more'], ['plain', 'Terminals']];

/** What a terminal is doing, as one row. */
export function row(o: One, now = Date.now()): { group: Group; title: string; words: string; name: string; at: number } {
  const r: Report | null = o.st.top(), app = o.agent ? NAMES[o.agent.kind] : NAMES[r?.app ?? ''] ?? NAMES[o.front ?? ''] ?? (r ? plain(r.app, 32) || 'A program' : '');
  const title = o.agent?.task ? plain(o.agent.task, 70) : (o.title && o.title !== app ? plain(o.title, 70) : app ? `${app}, Terminal ${o.no}` : `Terminal ${o.no}`), base = { title, name: app || (o.front ? plain(o.front, 40) : 'Shell'), at: r?.at ?? o.printed };
  const more = (first: string) => (r?.msg ? `${first}: ${r.msg}` : first);
  if (r?.state === 'blocked') return { ...base, group: 'you', words: more(r.kind === 'question' ? 'Has a question' : r.kind === 'auth' ? 'Needs you to sign in' : r.kind === 'permission' ? 'Asks for your OK' : 'Is waiting for you') };
  if (r?.state === 'error') return { ...base, group: 'you', words: more('Stopped with a problem') };
  if (r?.state === 'done') return { ...base, group: 'done', words: more('Ready for you to look at') };
  if (!app) return { ...base, group: 'plain', words: o.front ? `Running ${plain(o.front, 40)}` : 'At the prompt' };
  if (o.done || !o.front) return { ...base, group: 'rest', words: o.done ? 'Its shell has ended' : 'Not running. Back at the prompt' };
  if (r?.state === 'working') return { ...base, group: 'on', words: r.msg || 'Working' };
  if (r) return { ...base, group: 'rest', words: 'Waiting for what’s next' };
  return now - o.printed < 5000 ? { ...base, group: 'on', words: 'Working' } : { ...base, group: 'rest', words: 'Gone quiet. It may be waiting for you' }; // it doesn't report, so that's all we know
}
const ago = (at: number) => { const m = Math.floor((Date.now() - at) / 60000); return m < 1 ? 'now' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h`; };
const count = (n: number) => (n ? `${n} ${n === 1 ? 'file' : 'files'} changed` : 'nothing changed');
export const bits = (...l: (string | null | false | undefined)[]) => l.filter(Boolean).flatMap((x, i) => (i ? [h('s', {}), x as string] : [x as string]));

export function list(all: One[], on: One, show: (o: One) => void, add: () => void): { side: Node[]; waiting: number } {
  const rows = all.map((o) => ({ o, r: row(o) })), side: Node[] = [h('button', { type: 'button', id: 'add', onclick: add }, icon('add'), h('span', {}, 'New agent'))];
  for (const [g, name] of GROUPS) {
    const l = rows.filter((x) => x.r.group === g);
    if (!l.length) continue;
    side.push(h('h4', {}, name, g === 'you' && h('em', {}, String(l.length))), ...l.map(({ o, r }) => h('button', { type: 'button', class: `ag ${g}${o === on ? ' pick' : ''}`, 'data-n': String(o.no), 'aria-current': o === on ? 'true' : null, onclick: () => show(o) }, h('i', { class: 'st' }), h('span', {}, h('b', {}, r.title), h('span', { class: 'p' }, r.words), g !== 'plain' && h('small', {}, ...bits(o.agent?.folder ?? `Terminal ${o.no}`, o.look && count(o.look.total), ago(r.at)))))));
  }
  return { side, waiting: rows.filter((x) => x.r.group === 'you').length };
}

/** The box for starting one. It shows the exact command before anything is typed. */
export function ask(tools: { place(): Promise<{ id: string; name: string } | null>; about(id: string): Promise<{ copy: boolean; free: number | null; near: string[]; odd: boolean; shell: string }>; go(a: Agent, id: string, copy: string | null, typed: (shell: string) => string): void }, last: { id: string; name: string } | null, taken: Set<string>) {
  let at = last, kind: Agent['kind'] = 'claude', can = false, shell = 'zsh';
  const known = () => /^(zsh|bash)$/.test(shell); // others quote differently, so there only the agent's name is typed
  const folder = h('button', { type: 'button', class: 'pickf', onclick: () => void tools.place().then((p) => { if (p) { at = p; void look(); } }).catch(() => {}) }, icon('folder'), h('span', {})), task = h('textarea', { rows: '3', maxlength: '4000', 'aria-label': 'What should it do?', placeholder: 'You can leave this empty and tell it yourself.', oninput: () => draw() }), own = h('input', { type: 'checkbox', onchange: () => draw() }), why = h('small', {}), note = h('p', { class: 'warn', role: 'status', hidden: true }), will = h('code', {}), start = h('button', { type: 'submit', class: 'go' }, 'Start');
  const kinds = (['claude', 'codex'] as const).map((k) => h('button', { type: 'button', 'data-k': k, onclick: () => { kind = k; draw(); } }, NAMES[k]));
  const name = () => { const s = slug(task.value, kind); let x = s, i = 2; while (taken.has(`${at?.name}-${x}`)) x = `${s}-${i++}`; return x; };
  const copy = () => (own.checked && can ? name() : null);
  /** Everything is fixed here, so what's typed later is what you saw. */
  const typed = () => { const c = copy(), o = { agent: kind, task: task.value, copy: c && at ? { slug: c, folder: `${at.name}-${c}` } : null }; return (shell: string) => command({ ...o, shell }); };
  function draw() {
    for (const b of kinds) b.setAttribute('aria-pressed', String(b.dataset.k === kind));
    folder.lastElementChild!.textContent = at ? plain(at.name, 80) : 'Choose a folder'; own.disabled = !can;
    const bad = secret(task.value); start.disabled = !at || bad; will.textContent = bad ? 'That looks like recovery words or a private key. Never give those to an agent.' : at ? typed()(shell) : '';
  }
  async function look() { can = false; draw(); if (!at) return; const a = await tools.about(at.id).catch(() => ({ copy: false, free: null, near: [] as string[], odd: false, shell: '' })); shell = a.shell; can = a.copy && known(); task.disabled = !known(); if (!known()) { task.value = ''; task.placeholder = `Your shell is ${plain(shell, 20) || 'unknown'}, so tell the agent yourself once it’s running.`; } for (const x of a.near) taken.add(x); own.checked = can; why.textContent = can ? 'On its own branch beside the folder, so agents don’t get in each other’s way.' : !known() ? 'Only with zsh or bash. It will work in the folder itself.' : a.odd ? 'Not here: this project’s own git settings could run programs. Make a copy yourself if you trust it.' : 'Only for the top folder of a git project with something saved in it.'; note.hidden = a.free === null || a.free >= 25; note.textContent = `Your Mac is low on memory (${a.free}% free). Another agent could slow it right down. Close something first if you can.`; draw(); }
  const box = h('dialog', { class: 'newagent', 'aria-label': 'New agent' }, h('form', { method: 'dialog', onsubmit: (e: Event) => { e.preventDefault(); if (start.disabled || !at) return; const c = copy(), f = at; tools.go({ kind, task: task.value.trim(), folder: f.name }, f.id, c, typed()); box.close(); } },
    h('h2', {}, 'New agent'), h('label', {}, 'Folder'), folder, h('label', {}, 'Agent'), h('div', { class: 'kinds', role: 'group' }, ...kinds), h('label', {}, 'What should it do?'), task, h('label', { class: 'own' }, own, h('span', {}, 'Give it its own copy of the project', why)), note, h('label', {}, 'This is typed for you'), will, h('footer', {}, h('button', { type: 'button', class: 'btn', onclick: () => box.close() }, 'Cancel'), start)));
  box.addEventListener('close', () => box.remove());
  document.body.append(box); box.showModal(); task.focus(); void look();
}

/** Everything changed since it started, as plain text. */
export function changes(o: One, diff: string | null, close: () => void): HTMLElement {
  const l = o.look, by = new Map<string, HTMLElement>(), lines = (diff ?? '').split('\n'), body = h('div', { class: 'diff', tabindex: '0', 'aria-label': 'Changes' }); let at: HTMLElement | null = null, i = 0;
  for (const s of lines) {
    if (s.startsWith('diff --git ')) { const f = l?.files.filter((x) => !x.fresh)[i++]; at = h('section', {}, h('h5', {}, plain(f?.path ?? s.slice(11), 300))); if (f) by.set(f.path, at); body.append(at); continue; }
    if (!at || /^(index |--- |\+\+\+ |new file|deleted file|old mode|new mode)/.test(s)) continue;
    at.append(h('div', { class: s[0] === '+' ? 'g' : s[0] === '-' ? 'r' : s[0] === '@' ? 'd' : '' }, s || ' '));
  }
  if (diff === null) body.append(h('p', {}, 'There’s too much to show here. Type git diff in the terminal.'));
  const fresh = l?.files.filter((x) => x.fresh) ?? [];
  if (fresh.length) body.append(h('section', {}, h('h5', {}, 'New files'), ...fresh.map((f) => h('div', { class: 'g' }, `+ ${plain(f.path, 300)}`))));
  return h('div', { class: 'changes' }, h('nav', { 'aria-label': 'Changed files' }, h('button', { type: 'button', class: 'btn', onclick: close }, icon('chevron' as Icon), 'Back to the terminal'), ...(l?.files ?? []).map((f) => h('button', { type: 'button', class: 'leaf', title: plain(f.path, 300), onclick: () => by.get(f.path)?.scrollIntoView() }, h('span', {}, plain(f.path, 200)), f.fresh ? h('small', { class: 'g' }, 'new') : h('small', {}, h('span', { class: 'g' }, `+${f.add}`), ' ', h('span', { class: 'r' }, `−${f.del}`)))), !l?.total && h('p', { class: 'empty' }, 'Nothing has changed yet.')), body);
}
