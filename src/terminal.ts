/** The lines, and the place you type. Everything is put in as text. What you typed is kept in memory only. */
import { h } from './dom.ts';
import { commands, forget, type Command, type Out, type Tone } from './commands.ts';
import type { Files } from './files.ts';
import { parse, plain, secret } from './words.ts';

export type Terminal = { el: HTMLElement; busy(): boolean; focus(): void; run(line: string): Promise<void>; say(text: string, tone?: Tone): void; reset(): void };
const MAX = 2000;

export function terminal(files: Files, changed: () => void): Terminal {
  const all = commands(files), lines = h('div', { class: 'lines', role: 'log', 'aria-live': 'polite', tabindex: '-1' });
  const mark = h('span', { class: 'mark', 'aria-hidden': 'true' }, '$');
  const input = h('input', { type: 'text', id: 'type', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', enterkeyhint: 'go', 'aria-label': 'Command', placeholder: 'help', maxlength: '500' }), form = h('form', { class: 'entry' }, mark, input);
  const el = h('section', { id: 'terminal', 'aria-label': 'Command line' }, lines, form);
  let typed: string[] = [], recall = 0, busy = false, asking: ((v: string | null) => void) | null = null;

  const put = (...kids: (Node | string)[]) => { const line = h('div', {}, ...kids); lines.append(line); while (lines.childElementCount > MAX) lines.firstChild!.remove(); el.scrollTop = el.scrollHeight; return line; };
  const say = (text: string, tone?: Tone) => { put(text).className = tone ?? ''; };
  const clear = () => lines.replaceChildren();
  const out: Out = {
    say, clear,
    row: (left, right) => { put(h('span', {}, left), h('span', {}, right)).className = 'row'; },
    link: (text, href) => { put(h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text)); },
    ask: (question) => new Promise((done) => {
      say(question, 'strong');
      mark.textContent = '?'; form.classList.add('asking'); input.placeholder = 'yes, or Esc to stop'; input.disabled = false; input.focus();
      asking = (v) => { asking = null; mark.textContent = '$'; form.classList.remove('asking'); input.placeholder = ''; input.value = ''; if (v !== null) put(h('span', { class: 'mark' }, '? '), v).className = 'typed'; done(v); };
    }),
  };
  const refuse = () => { input.value = ''; say('That looks like recovery words or a private key, so it wasn’t run, shown or kept. A payment’s id looks the same, and isn’t needed here. Never type recovery words into any website or app but your own wallet. Nobody honest asks for them.', 'bad'); };

  async function run(line: string) {
    const text = line.trim();
    if (!text || busy) return;
    if (secret(text)) return refuse();
    put(h('span', { class: 'mark' }, '$ '), text).className = 'typed';
    const [word, ...args] = parse(text), name = word.toLowerCase(), command: Command | null = Object.hasOwn(all, name) ? all[name] : null;
    if (!command) { say(`There’s no command called ${plain(word, 40)}. Type help to see them all.`, 'bad'); return; }
    busy = true; el.setAttribute('aria-busy', 'true');
    try { await command.run(args, out); } catch (e) { say(plain((e as Error)?.message || 'That didn’t work. Try again.', 400), 'bad'); } finally {
      busy = false; el.removeAttribute('aria-busy');
      if (name === 'logout') { typed = []; recall = 0; forget(); }
      changed(); el.scrollTop = el.scrollHeight;
    }
  }
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = input.value;
    if (secret(text)) { asking?.(null); return refuse(); }
    if (asking) return asking(text);
    if (busy) return;
    input.value = ''; input.placeholder = '';
    if (text.trim() && typed.at(-1) !== text) typed = [...typed, text].slice(-200);
    recall = typed.length;
    void run(text);
  });
  // Pasting never runs anything: a single line box takes no Enter, and only the first line goes in.
  input.addEventListener('paste', (e) => {
    const text = e.clipboardData?.getData('text/plain') ?? '';
    if (secret(text)) { e.preventDefault(); return refuse(); }
    if (!/[\r\n]/.test(text.trim())) return;
    e.preventDefault();
    const first = text.trim().split(/[\r\n]+/)[0].slice(0, 500);
    input.setRangeText(first, input.selectionStart ?? 0, input.selectionEnd ?? 0, 'end');
    say('Only the first line was pasted. Press Enter to run it.', 'dim');
  });
  input.addEventListener('drop', (e) => e.preventDefault());
  input.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if ((e.key === 'Escape' || (e.ctrlKey && e.key === 'c' && input.selectionStart === input.selectionEnd)) && asking) { e.preventDefault(); asking(null); return; }
    if (e.ctrlKey && e.key === 'c' && input.selectionStart === input.selectionEnd) { e.preventDefault(); input.value = ''; return; }
    if ((e.ctrlKey && e.key === 'l') || (e.metaKey && e.key === 'k')) { e.preventDefault(); clear(); return; }
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !asking) { e.preventDefault(); recall = Math.max(0, Math.min(typed.length, recall + (e.key === 'ArrowUp' ? -1 : 1))); input.value = typed[recall] ?? ''; return; }
    if (e.key === 'Tab' && !e.shiftKey && !asking && input.value) {
      const words = input.value.split(' '), last = words.at(-1)!, from = words.length === 1 ? Object.keys(all) : ['open', 'ls'].includes(words[0]) ? files.known() : words[0] === 'help' ? Object.keys(all) : [];
      const fit = last ? from.filter((w) => w.startsWith(last)) : [];
      if (!last) return;
      e.preventDefault();
      if (!fit.length) return;
      let same = fit[0]; for (const w of fit) while (!w.startsWith(same)) same = same.slice(0, -1);
      input.value = [...words.slice(0, -1), same].join(' ') + (fit.length === 1 && !same.endsWith('/') ? ' ' : '');
      if (fit.length > 1 && same === last) say(fit.slice(0, 40).map((w) => plain(w, 80)).join('   '), 'dim');
    }
  });
  el.addEventListener('click', (e) => { if (!getSelection()?.toString() && !(e.target as HTMLElement).closest('a')) input.focus({ preventScroll: true }); });
  return { el, run, say, busy: () => busy, focus: () => input.focus(), reset: () => { asking?.(null); typed = []; recall = 0; forget(); clear(); } };
}
