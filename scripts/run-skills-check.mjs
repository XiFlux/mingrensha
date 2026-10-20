import { build } from 'esbuild';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { mkdirSync } from 'node:fs';
mkdirSync('output/checks', { recursive: true });
await build({ entryPoints: ['scripts/skills-check.ts'], bundle: true, platform: 'node', format: 'esm', outfile: 'output/checks/skills-check.mjs' });
await import(pathToFileURL(resolve('output/checks/skills-check.mjs')).href);
