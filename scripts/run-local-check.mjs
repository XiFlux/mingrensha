import {build} from 'esbuild';
import {mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import './load-check-engine.mjs';
const entry=process.argv[2];if(!entry||!/^scripts\/(?:salon\/)?[a-z0-9-]+\.ts$/.test(entry))throw new Error('Provide a scripts/*-check.ts entry');
mkdirSync('output/checks',{recursive:true});
const out=resolve('output/checks',entry.slice(8).replaceAll('/','-').replace(/\.ts$/,'.wasm-check.mjs'));
await build({entryPoints:[entry],bundle:true,platform:'node',format:'esm',outfile:out,logLevel:'warning'});
try {
  await import(pathToFileURL(out).href);
  process.exit(process.exitCode ?? 0);
} catch (error) {
  console.error(error);
  process.exit(1);
}
