/** What an agent has changed. Git can be told by a folder to run programs, so a folder that tries gets no answer, and everything else that could is switched off. See docs/AGENTS.md. */
const { execFile } = require('node:child_process'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const GIT = ['/opt/homebrew/bin/git', '/usr/local/bin/git', '/Library/Developer/CommandLineTools/usr/bin/git', '/Applications/Xcode.app/Contents/Developer/usr/bin/git'].find((p) => fs.existsSync(p)); // never /usr/bin/git: without Apple's tools it opens an installer
// The only settings a project may have of its own. Anything else could be git's way of running a program, and git keeps adding ways, so the list is of what's safe. Add to it only when a real project needs it.
// core.hookspath is here because OFF always overrides it.
const SAFE = /^(core\.(repositoryformatversion|filemode|bare|logallrefupdates|ignorecase|precomposeunicode|symlinks|autocrlf|eol|safecrlf|hookspath)|remote\..*\.(url|fetch|pushurl|gh-resolved)|branch\..*\.(remote|merge|rebase|pushremote|description|vscode-merge-base|gh-merge-base|gk-last-accessed|gk-last-modified)|user\.(name|email)|init\.defaultbranch|push\.(default|autosetupremote)|pull\.(rebase|ff)|extensions\.(objectformat|worktreeconfig))$/i;
const OFF = ['core.fsmonitor=false', 'core.hooksPath=/dev/null', 'submodule.recurse=false', 'core.quotePath=false', 'color.ui=false', 'protocol.allow=never', 'log.showSignature=false'].flatMap((x) => ['-c', x]);
const ENV = { HOME: os.homedir(), PATH: '/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin:/usr/local/bin', LANG: 'en_US.UTF-8', GIT_CONFIG_NOSYSTEM: '1', GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', GIT_NO_LAZY_FETCH: '1', GIT_LITERAL_PATHSPECS: '1', GIT_PAGER: 'cat', PAGER: 'cat', GIT_ASKPASS: '/usr/bin/false' };
const EMPTY = '4b825dc642cb6eb9a060e54bf8d69288fbee4904'; // git's name for nothing at all, for a project with no commits yet
// Checking a project's settings and then running git leaves a moment for an agent to change them, and an agent may be in a sandbox of its own that this process isn't. So git runs in one too: it can start nothing but itself, write nothing and reach no network.
const REAL = GIT && fs.realpathSync(GIT), PROFILE = `(version 1)(allow default)(deny process-exec*)(allow process-exec (literal ${JSON.stringify(REAL)}))(deny file-write*)(allow file-write* (literal "/dev/null"))(deny network*)(deny file-read* (subpath ${JSON.stringify(path.join(os.homedir(), '.ssh'))}) (subpath ${JSON.stringify(path.join(os.homedir(), 'Library/Keychains'))}))`;
const run = (cwd, ...a) => new Promise((go) => { if (!GIT) return go(null); execFile('/usr/bin/sandbox-exec', ['-p', PROFILE, REAL, '--no-pager', ...OFF, ...a], { cwd, env: ENV, timeout: 5000, maxBuffer: 2_000_000, encoding: 'utf8' }, (e, out) => go(e ? (e.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' ? 'BIG' : null) : out)); });
const DIFF = ['diff', '--no-ext-diff', '--no-textconv', '--no-color', '--no-renames', '--ignore-submodules=all', '--relative'];

/** Is this a project, is it the top of it, and may we look? */
async function about(cwd) {
  const [where, own] = await Promise.all([run(cwd, 'rev-parse', '--is-inside-work-tree', '--show-prefix'), run(cwd, 'config', '--list', '--show-scope', '--name-only', '-z')]); // git itself finds the settings, whatever .git points at
  if (where === null && (await run(cwd, '--version')) === null) return { git: true, top: false, no: GIT ? 'The macOS sandbox that git runs in isn’t working on this Mac, so changes can’t be shown.' : 'Git isn’t installed on this Mac, so changes can’t be shown.' };
  if (!where?.startsWith('true')) return { git: false };
  const top = where.trim() === 'true', l = own?.split('\0') ?? [], odd = [];
  for (let i = 0; i + 1 < l.length; i += 2) if (/^(local|worktree)$/.test(l[i])) { if (!SAFE.test(l[i + 1])) odd.push(l[i + 1]); } else if (!/^(global|command)$/.test(l[i])) odd.push('?');
  if (!own || odd.length) return { git: true, top, no: `This project has a git setting of its own that isn’t on our safe list (${(odd[0] ?? 'unreadable').slice(0, 60)}), so its changes aren’t shown here. Use git in the terminal.` };
  return { git: true, top: where.trim() === 'true' };
}
async function head(cwd) { const a = await about(cwd), h = a.git && !a.no ? (await run(cwd, 'rev-parse', '--verify', '--quiet', 'HEAD'))?.trim() : ''; return /^[0-9a-f]{40}([0-9a-f]{24})?$/.test(h ?? '') ? h : EMPTY; }
async function look(cwd, from) {
  const a = await about(cwd);
  if (!a.git || a.no) return { no: a.no ?? 'This folder isn’t a git project, so changes can’t be shown.' };
  const [branch, tracked, added] = await Promise.all([run(cwd, 'symbolic-ref', '--quiet', '--short', 'HEAD'), run(cwd, ...DIFF, '--numstat', '-z', '--end-of-options', from, '--', '.'), run(cwd, 'ls-files', '--others', '--exclude-standard', '-z', '--', '.')]);
  if (tracked === null || added === null) return { no: 'Git couldn’t answer.' };
  if (tracked === 'BIG' || added === 'BIG') return { no: 'There are too many changes to show here.' };
  const files = [...tracked.split('\0').filter(Boolean).map((l) => { const [p, m, ...n] = l.split('\t'); return { path: n.join('\t'), add: Number(p) || 0, del: Number(m) || 0, fresh: false }; }), ...added.split('\0').filter(Boolean).map((path) => ({ path, add: 0, del: 0, fresh: true }))];
  return { branch: (branch ?? '').trim(), total: files.length, files: files.slice(0, 500) };
}
async function diff(cwd, from) {
  const a = await about(cwd);
  if (!a.git || a.no) return null;
  const t = await run(cwd, ...DIFF, '--end-of-options', from, '--', '.');
  return t === 'BIG' ? null : t;
}
module.exports = { about, head, look, diff, run };
