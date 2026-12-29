/** One open file. CodeMirror 6 (MIT, codemirror.net), fetched only when the first file is opened. */
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { bracketMatching, defaultHighlightStyle, foldGutter, foldKeymap, indentOnInput, syntaxHighlighting, type LanguageSupport } from '@codemirror/language';
import { Compartment, EditorState } from '@codemirror/state';
import { oneDarkHighlightStyle } from '@codemirror/theme-one-dark';
import { drawSelection, EditorView, highlightActiveLine, highlightActiveLineGutter, highlightSpecialChars, keymap, lineNumbers } from '@codemirror/view';

export type Editor = { el: HTMLElement; text(): string; focus(): void; destroy(): void };
const LANGUAGES: [RegExp, () => Promise<LanguageSupport>][] = [
  [/\.[cm]?tsx?$/i, async () => (await import('@codemirror/lang-javascript')).javascript({ typescript: true, jsx: true })], [/\.[cm]?jsx?$/i, async () => (await import('@codemirror/lang-javascript')).javascript({ jsx: true })],
  [/\.pyi?$/i, async () => (await import('@codemirror/lang-python')).python()], [/\.(html?|vue|svelte|svg|xml)$/i, async () => (await import('@codemirror/lang-html')).html()], [/\.(css|scss|less)$/i, async () => (await import('@codemirror/lang-css')).css()],
  [/\.(json|webmanifest)$/i, async () => (await import('@codemirror/lang-json')).json()], [/\.(md|markdown)$/i, async () => (await import('@codemirror/lang-markdown')).markdown()],
];
const light = () => document.documentElement.classList.contains('light');
const look = EditorView.theme({
  '&': { height: '100%', backgroundColor: 'var(--page)', color: 'var(--ink)', fontSize: '13px' }, '.cm-scroller': { fontFamily: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace", lineHeight: '1.6' }, '.cm-content': { caretColor: 'var(--x)' }, '&.cm-focused': { outline: 'none' },
  '.cm-cursor': { borderLeftColor: 'var(--x)' }, '.cm-gutters': { backgroundColor: 'var(--page)', color: 'var(--faint)', border: '0' }, '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'var(--hover)' },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground': { background: 'var(--pick)' }, '.cm-specialChar': { color: '#ff8f8c' },
});
export async function editor(text: string, path: string, changed: () => void): Promise<Editor> {
  const language = await LANGUAGES.find(([r]) => r.test(path))?.[1]().catch(() => null), colours = new Compartment(), pick = () => syntaxHighlighting(light() ? defaultHighlightStyle : oneDarkHighlightStyle);
  // Files keep the line endings they came with.
  const ends = /\r\n/.test(text) && !/[^\r]\n/.test(text) ? '\r\n' : '\n';
  const view = new EditorView({ state: EditorState.create({ doc: text, extensions: [lineNumbers(), highlightActiveLineGutter(), highlightSpecialChars(), history(), foldGutter(), drawSelection(), indentOnInput(), bracketMatching(), highlightActiveLine(), keymap.of([...defaultKeymap, ...historyKeymap, ...foldKeymap, indentWithTab]), look, colours.of(pick()), EditorView.contentAttributes.of({ 'aria-label': 'File contents', spellcheck: 'false' }), EditorView.updateListener.of((u) => { if (u.docChanged) changed(); }), ...(language ? [language] : [])] }) });
  const again = () => view.dispatch({ effects: colours.reconfigure(pick()) });
  addEventListener('theme', again);
  return { el: view.dom, text: () => view.state.doc.toString().replace(/\n/g, ends), focus: () => view.focus(), destroy: () => { removeEventListener('theme', again); view.destroy(); } };
}
