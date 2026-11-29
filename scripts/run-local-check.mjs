import {build} from 'esbuild';
import {readFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {runInThisContext} from 'node:vm';

// Run the existing TS assertions against the production Go/Wasm bridge, never
// against a second rules implementation hidden in the test bundle.
const assets=JSON.parse(readFileSync('output/local-engine/assets.json','utf8'));
runInThisContext(readFileSync(resolve('public',assets.runtime.slice(1)),'utf8'),{filename:assets.runtime});
const go=new globalThis.Go();
const {instance}=await WebAssembly.instantiate(readFileSync(resolve('public',assets.wasm.slice(1))),go.importObject);
void go.run(instance);
if(typeof globalThis.__mrsLocalEngineCall!=='function')throw new Error('Go/Wasm did not initialize');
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
