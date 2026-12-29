import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
const git = createRequire(import.meta.url)('../desktop/git.cjs');

test('even past the check, git can start nothing and write nothing', async () => {
  const d = realpathSync(mkdtempSync(path.join(tmpdir(), 'bt-git-'))), g = (...a: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { cwd: d }), ran = path.join(d, 'ran');
  g('init', '-q'); writeFileSync(path.join(d, 'a'), 'one\n'); g('add', '.'); g('commit', '-qm', 'a'); const from = await git.head(d);
  writeFileSync(path.join(d, 'a'), 'two\n'); assert.deepEqual((await git.look(d, from)).files, [{ path: 'a', add: 1, del: 1, fresh: false }]); assert.match(await git.diff(d, from), /\+two/);
  g('config', 'filter.x.clean', `touch ${ran}; cat`); writeFileSync(path.join(d, '.gitattributes'), '* filter=x\n'); assert.match((await git.look(d, from)).no, /safe list \(filter\.x\.clean\)/); assert.equal(await git.diff(d, from), null);
  await git.run(d, 'diff', from); assert.equal(existsSync(ran), false, 'the filter ran'); // what a change in that moment would have done
  execFileSync('git', ['diff', from], { cwd: d }); assert.equal(existsSync(ran), true, 'and it would have, without the sandbox');
  await git.run(d, 'update-ref', 'refs/heads/new', 'HEAD'); assert.throws(() => g('rev-parse', '--verify', '--quiet', 'refs/heads/new'));
});
