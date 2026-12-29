import { build } from 'esbuild';
import path from 'node:path';
/** The pretend wallet and name service, as one script that stands in for connect.js. */
export default async () => (await build({ entryPoints: [path.join(import.meta.dirname, 'pretend.ts')], bundle: true, write: false, format: 'iife', platform: 'browser', target: 'es2022', logLevel: 'warning' })).outputFiles[0].text;
