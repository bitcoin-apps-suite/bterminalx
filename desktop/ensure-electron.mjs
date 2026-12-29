// Electron's own installer can stop halfway without an error (seen with Node 26: it exits 0 with only a licence
// file unpacked). If that happened, fetch the same release through Electron's downloader, which checks the
// published checksum, and unpack it with the system tool.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const dir = realpathSync(path.dirname(require.resolve('electron/package.json')));
const marker = path.join(dir, 'path.txt');
const ready = () => existsSync(marker) && existsSync(path.join(dir, 'dist', readFileSync(marker, 'utf8')));

if (!ready() && process.platform === 'darwin') {
  console.log('Electron was not fully installed; unpacking it again');
  const fromElectron = createRequire(path.join(dir, 'install.js'));
  const { downloadArtifact } = fromElectron('@electron/get');
  const { version } = fromElectron('./package.json');
  const zip = await downloadArtifact({ version, artifactName: 'electron', platform: 'darwin', arch: process.arch, checksums: fromElectron('./checksums.json') });
  const dist = path.join(dir, 'dist');
  rmSync(dist, { recursive: true, force: true });
  mkdirSync(dist);
  execFileSync('ditto', ['-xk', zip, dist]);
  writeFileSync(marker, 'Electron.app/Contents/MacOS/Electron');
}
if (!ready()) throw new Error('Electron is not installed correctly. Delete node_modules and run pnpm install again.');
