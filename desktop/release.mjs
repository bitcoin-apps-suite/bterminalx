// A copy for other people. It refuses anything that isn't signed, hardened and notarised. It publishes nothing; somebody else reads what it prints first.
// Notarising uses electron-builder's own variables (a keychain profile, or an App Store Connect key), set by whoever runs it.
import { execFileSync, spawnSync } from 'node:child_process';
import { readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
const here = import.meta.dirname, out = path.join(here, 'release'), stop = (why) => { rmSync(out, { recursive: true, force: true }); console.error(`Not a release: ${why}`); process.exit(1); };
const run = (cmd, ...a) => { const r = spawnSync(cmd, a, { cwd: here, encoding: 'utf8' }); return { ok: r.status === 0, text: `${r.stdout}${r.stderr}` }; };
if (!process.env.APPLE_KEYCHAIN_PROFILE && !process.env.APPLE_API_KEY_ID) stop('notarising isn’t set up (APPLE_KEYCHAIN_PROFILE, or APPLE_API_KEY and its two companions)');
rmSync(out, { recursive: true, force: true });
execFileSync('node', ['build.mjs'], { cwd: here, stdio: 'inherit' });
try { execFileSync('node_modules/.bin/electron-builder', ['--mac', 'dmg', '--publish', 'never', '-c.directories.output=release', '-c.forceCodeSigning=true', '-c.mac.notarize=true'], { cwd: here, stdio: 'inherit' }); } catch { stop('it didn’t build, sign or notarise'); }
const app = path.join(out, readdirSync(out).find((f) => f.startsWith('mac')) ?? '', 'bTerminalX.app'), helper = path.join(app, 'Contents/Resources/app.asar.unpacked/node_modules/node-pty/prebuilds/darwin-arm64/spawn-helper');
for (const f of [app, helper]) {
  const s = run('codesign', '-dv', '--verbose=2', '--entitlements', '-', f); console.log(s.text);
  if (!s.ok || !/Authority=Developer ID Application/.test(s.text)) stop(`${path.basename(f)} isn’t signed with a Developer ID`);
  if (!/flags=0x[0-9a-f]+\([^)]*runtime/.test(s.text)) stop(`${path.basename(f)} hasn’t got the hardened runtime`);
}
for (const [cmd, ...a] of [['codesign', '--verify', '--deep', '--strict', app], ['xcrun', 'stapler', 'validate', app], ['spctl', '-a', '-t', 'exec', '-vv', app]]) { const r = run(cmd, ...a); console.log(r.text); if (!r.ok) stop(`${cmd} says no`); }
const fuses = run('node', path.join(here, 'fuses.mjs'), app); console.log(fuses.text); if (!fuses.ok) stop('a fuse is wrong');
console.log('Signed, hardened and notarised. Have somebody else read all of the above before anyone gets it.');
