import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { command, slug, status } from '../desktop/status.ts';
const b = (s: string) => Buffer.from(s).toString('base64');

test('what Claude Code and Codex really send', () => {
  const s = status();
  assert.ok(s.read('state=blocked:app=claude-code:kind=permission:msg=dHJ1c3QgdGhpcyBmb2xkZXI=')); assert.deepEqual([s.top()!.state, s.top()!.kind, s.top()!.msg], ['blocked', 'permission', 'trust this folder']);
  assert.ok(s.read('state=clear')); assert.equal(s.top(), null); assert.ok(s.read('state=done:app=codex')); assert.equal(s.top()!.app, 'codex');
  assert.equal(s.ended(), false); assert.equal(s.top()!.state, 'done'); assert.ok(s.seen()); assert.equal(s.top()!.state, 'idle'); assert.ok(s.ended()); assert.equal(s.top(), null);
});
test('the most urgent wins, children clear with their parent, a report replaces the last', () => {
  const s = status(); s.read('state=working:app=deploy'); s.read(`state=blocked:id=eu/west:msg=${b('OK?')}`); s.read('state=done:id=us');
  assert.deepEqual([s.top()!.state, s.top()!.app], ['blocked', 'deploy']); s.read('state=clear:id=eu'); assert.equal(s.top()!.state, 'done'); s.read('state=working:id=us'); assert.equal(s.top()!.msg, '');
});
test('bad reports change nothing', () => {
  const s = status(); s.read('state=working:msg=' + b('fine'));
  for (const x of ['', '?', 'state=', 'state=approved', 'msg=' + b('x'), 'state=done:msg=' + b('a\nb'), 'state=done:msg=' + b('\u009b1m'), 'state=done:msg=!!!', 'state=done:msg=/w==', 'state=done:id=a//b', 'state=done:id=' + 'a'.repeat(33), 'state=done:id=1/2/3/4/5/6/7/8/9', 'state=done:app=' + 'a'.repeat(33), 'state=done:msg=' + 'A'.repeat(2736), 'state=done:title=' + b('x'.repeat(193)), 'state=done:' + 'x'.repeat(5000)]) if (!x.includes('!!!')) assert.equal(s.read(x), false, x.slice(0, 40));
  assert.deepEqual([s.top()!.state, s.top()!.msg], ['working', 'fine']); s.read('state=done:new=thing:msg=' + b('yes\u202e\u200b no')); assert.equal(s.top()!.msg, 'yes no');
  for (let i = 0; i < 500; i++) s.read(`state=working:id=t${i}`); assert.ok(s.top());
});
test('a real shell passes the words on exactly', () => {
  for (const sh of ['zsh', 'bash']) for (const words of ["it's", '\\', "\\'", '$(echo no)', '`echo no`', '!!', '日本語 🙂', '-rf', '--', '"', '$HOME', '*', '~', 'a; echo no', '#x', "'''"]) assert.equal(execFileSync(`/bin/${sh}`, ['-c', command({ agent: 'claude', task: words, shell: sh, copy: null }).replace('claude --', 'printf %s')], { encoding: 'utf8' }), words, `${sh} ${words}`);
});
test('the command that gets typed', () => {
  assert.equal(command({ agent: 'claude', task: 'fix it', shell: 'zsh', copy: null }), "claude -- 'fix it'"); assert.equal(command({ agent: 'codex', task: '', shell: 'zsh', copy: null }), 'codex');
  assert.equal(command({ agent: 'claude', task: "it's $(rm) `x` !! \\ \u001b[201~\r\nrm", shell: 'bash', copy: null }), "claude -- 'it'\\''s $(rm) `x` !! \\ [201~ rm'"); assert.equal(command({ agent: 'claude', task: '--dangerous', shell: 'zsh', copy: null }), "claude -- '--dangerous'");
  assert.equal(command({ agent: 'claude', task: 'x', shell: 'zsh', copy: { slug: 'x', folder: "sam's-x" } }), "git -c core.hooksPath=/dev/null worktree add -b x '../sam'\\''s-x' && cd '../sam'\\''s-x' && claude -- 'x'"); assert.equal(command({ agent: 'claude', task: "it's", shell: 'fish', copy: null }), 'claude');
  for (const folder of ['a\nrm x', 'a\rb', 'a\u001bb']) assert.throws(() => command({ agent: 'claude', task: 'x', shell: 'zsh', copy: { slug: 'x', folder } })); assert.throws(() => command({ agent: 'claude', task: 'x', shell: 'zsh', copy: { slug: '-x', folder: 'a' } }));
  assert.equal(slug('Fix the double booking, please!', 'claude'), 'fix-double-booking'); assert.equal(slug('日本語', 'codex'), 'codex');
});
