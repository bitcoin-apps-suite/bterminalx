/** What the programs in one terminal say they're doing: the Program Status Protocol (OSC 7501, revision 0.4). Everything in a report comes from a program, so a report that breaks a limit is dropped whole. */
import { plain } from '../src/words.ts';

export type State = 'idle' | 'working' | 'done' | 'blocked' | 'error';
export type Report = { state: State; kind: 'permission' | 'question' | 'auth' | null; app: string; title: string; msg: string; at: number };
export const ANSWER = '\x1b]7501;?\x1b\\';
const STATES = new Set(['idle', 'working', 'done', 'blocked', 'error', 'clear']), KINDS = new Set(['permission', 'question', 'auth']), URGENT: State[] = ['idle', 'working', 'done', 'error', 'blocked'];
const SEGMENT = /^[A-Za-z0-9_.+-]{1,32}$/, MOST = 64;

function text(raw: string | undefined, encoded: number, decoded: number): string | null {
  if (raw === undefined) return '';
  if (raw.length > encoded) return null;
  try {
    const bytes = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0)), t = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    // eslint-disable-next-line no-control-regex
    return bytes.length > decoded || /[\u0000-\u001f\u007f-\u009f]/.test(t) ? null : plain(t, 160);
  } catch { return null; }
}

export function status() {
  const records = new Map<string, Report>();
  return {
    /** True when something changed. */
    read(body: string, now = Date.now()): boolean {
      if (body.length > 4080) return false;
      const p = new Map<string, string>();
      for (const pair of body.split(':')) { const i = pair.indexOf('='), k = pair.slice(0, i).trim(), v = pair.slice(i + 1).trim(); if (i > 0 && /^[a-z]+$/.test(k) && /^[A-Za-z0-9_.,+/=-]*$/.test(v)) { if (k.length > 16) return false; p.set(k, v); } }
      const state = p.get('state') ?? '', id = p.get('id') ?? '';
      if (!STATES.has(state)) return false;
      if (p.has('id') && (id.length > 128 || id.split('/').length > 8 || !id.split('/').every((s) => SEGMENT.test(s)))) return false;
      if (state === 'clear') { let any = false; for (const k of [...records.keys()]) if (!id || k === id || k.startsWith(`${id}/`)) { records.delete(k); any = true; } return any; }
      const msg = text(p.get('msg'), 2732, 2048), title = text(p.get('title'), 256, 192), app = p.get('app') ?? '', kind = p.get('kind') ?? '';
      if (msg === null || title === null || (app && !SEGMENT.test(app))) return false;
      const was = records.get(id), same = was?.state === state;
      records.delete(id); records.set(id, { state: state as State, kind: state === 'blocked' && KINDS.has(kind) ? kind as Report['kind'] : null, app, title, msg, at: same ? was!.at : now });
      if (records.size > MOST) records.delete(records.keys().next().value!);
      return true;
    },
    /** The one to show: whatever needs you most, and the latest of those. */
    top(): Report | null { let best: Report | null = null; for (const r of records.values()) if (!best || URGENT.indexOf(r.state) >= URGENT.indexOf(best.state)) best = r; return best && { ...best, app: best.app || records.get('')?.app || '' }; },
    /** You've pressed a key there, so you've seen what was finished. */
    seen(): boolean { let any = false; for (const [k, r] of records) if (r.state === 'done' || r.state === 'error') { records.set(k, { ...r, state: 'idle', at: Date.now() }); any = true; } return any; },
    /** The program is gone. What it finished stays until you've seen it. */
    ended(): boolean { let any = false; for (const [k, r] of [...records]) if (r.state !== 'done' && r.state !== 'error') { records.delete(k); any = true; } return any; },
    clear() { records.clear(); },
  };
}

/** The command for a new agent, as it will be typed. Your words are one quoted argument on one line; other shells quote differently, so there you type them yourself. */
export function command(o: { agent: 'claude' | 'codex'; task: string; shell: string; copy: { slug: string; folder: string } | null }): string {
  // A folder's name can hold a line break, which would press Return.
  // eslint-disable-next-line no-control-regex
  if (o.copy && (/[\u0000-\u001f\u007f-\u009f]/.test(o.copy.folder) || !/^[a-z0-9][a-z0-9-]*$/.test(o.copy.slug))) throw new Error('That folder’s name can’t be used for a copy.');
  const q = (s: string) => `'${s.replaceAll("'", `'\\''`)}'`, known = /^(zsh|bash)$/.test(o.shell), task = known ? plain(o.task, 4000) : '';
  const go = o.agent + (task ? ` -- ${q(task)}` : ''), at = o.copy && `../${o.copy.folder}`;
  return o.copy && known ? `git -c core.hooksPath=/dev/null worktree add -b ${o.copy.slug} ${q(at!)} && cd ${q(at!)} && ${go}` : go;
}
export const slug = (task: string, agent: string) => (task.toLowerCase().normalize('NFKD').replace(/['’\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').split('-').filter((w) => w && !['the', 'a', 'an', 'and', 'to', 'of', 'in', 'on', 'for', 'please'].includes(w)).slice(0, 5).join('-').slice(0, 40).replace(/-+$/, '') || agent);
