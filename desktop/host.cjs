/** The shells of one window, in a process of their own. It starts your login shell and passes on what is typed and what comes back; nothing else. */
const pty = require('node-pty'), os = require('node:os'), path = require('node:path');
const shells = new Map(), out = process.parentPort;
const HIGH = 400_000, LOW = 100_000; // letters the page hasn't drawn yet: past the first the program waits, below the second it goes on
const OURS = /^(ELECTRON_|NODE_OPTIONS$|npm_|BW_|BTERMINALX|XPC_|__CF|CHROME_|TERM|COLORTERM|ITERM_|LC_TERMINAL)/i;
const running = (s) => { let p = ''; try { p = path.basename(s.pty.process || '').replace(/^-/, ''); } catch { /* it has just ended */ } return p && p !== s.name ? p : null; };

function open({ n, cols, rows, cwd, lang }) {
  const me = os.userInfo(), shell = me.shell || '/bin/zsh', env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !OURS.test(k)));
  if (!env.LANG && !env.LC_ALL && lang) env.LANG = lang;
  Object.assign(env, { TERM: 'xterm-256color', COLORTERM: 'truecolor', TERM_PROGRAM: 'bTerminalX', SHELL: shell, HOME: me.homedir });
  const s = { name: path.basename(shell), pty: pty.spawn(shell, ['-l'], { name: 'xterm-256color', cols, rows, cwd: cwd || me.homedir, env }), front: null, text: '', due: null, waiting: 0, paused: false };
  shells.set(n, s);
  s.watch = setInterval(() => { const f = running(s); if (f !== s.front) { s.front = f; out.postMessage({ t: 'front', n, what: f }); } }, 1000); // what's in front of the shell, or null when it's back
  const send = () => { clearTimeout(s.due); s.due = null; if (!s.text) return; s.waiting += s.text.length; out.postMessage({ t: 'out', n, text: s.text }); s.text = ''; if (!s.paused && s.waiting > HIGH) { s.paused = true; s.pty.pause(); } };
  s.pty.onData((d) => { s.text += d; if (s.text.length > 65536) send(); else s.due ??= setTimeout(send, 6); });
  s.pty.onExit(({ exitCode }) => { clearInterval(s.watch); send(); shells.delete(n); out.postMessage({ t: 'exit', n, code: exitCode }); });
}
out.on('message', ({ data: m }) => {
  const s = shells.get(m.n);
  try {
    if (m.t === 'open') open(m);
    else if (m.t === 'in') s?.pty.write(m.text);
    else if (m.t === 'size') s?.pty.resize(m.cols, m.rows);
    else if (m.t === 'drawn' && s) { s.waiting = Math.max(0, s.waiting - m.count); if (s.paused && s.waiting < LOW) { s.paused = false; s.pty.resume(); } }
    else if (m.t === 'close') s?.pty.kill('SIGHUP');
    else if (m.t === 'busy') out.postMessage({ t: 'busy', ask: m.ask, what: (m.n ? [s] : [...shells.values()]).filter(Boolean).map(running).filter(Boolean) });
  } catch (e) { if (m.t === 'open') out.postMessage({ t: 'exit', n: m.n, code: -1, why: String(e?.message ?? e).slice(0, 200) }); }
});
