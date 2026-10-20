import { build } from 'esbuild';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { mkdirSync } from 'node:fs';
mkdirSync('output/checks', { recursive: true });
await build({ entryPoints: ['scripts/song-check.ts'], bundle: true, platform: 'node', format: 'esm', outfile: 'output/checks/song-check.mjs' });
await import(pathToFileURL(resolve('output/checks/song-check.mjs')).href);
