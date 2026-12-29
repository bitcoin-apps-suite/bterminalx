// Reads the fuses back out of a built app, and fails if one isn't as it should be.
import { createRequire } from 'node:module';
import { realpathSync } from 'node:fs';
import path from 'node:path';
const at = createRequire(createRequire(realpathSync(path.join(import.meta.dirname, 'node_modules/electron-builder/package.json'))).resolve('app-builder-lib'));
const { getCurrentFuseWire, FuseV1Options: F } = at('@electron/fuses'), got = await getCurrentFuseWire(process.argv[2]);
const want = { RunAsNode: 0, EnableCookieEncryption: 1, EnableNodeOptionsEnvironmentVariable: 0, EnableNodeCliInspectArguments: 0, EnableEmbeddedAsarIntegrityValidation: 1, OnlyLoadAppFromAsar: 1, GrantFileProtocolExtraPrivileges: 0 };
for (const [k, v] of Object.entries(want)) { const on = got[F[k]] === 49; console.log(k, on ? 'on' : 'off'); if (on !== !!v) { console.error(`${k} is wrong`); process.exitCode = 1; } }
