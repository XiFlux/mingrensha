import { build } from 'esbuild';
import { mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

mkdirSync('output/checks', { recursive: true });
const outfile = 'output/checks/export-backend.mjs';
await build({ entryPoints: ['scripts/export-backend.ts'], bundle: true, platform: 'node', format: 'esm', packages: 'external', outfile });
await import(pathToFileURL(resolve(outfile)).href);
