import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {runInThisContext} from 'node:vm';

// Node checks use the same generated Wasm and support runtime as the browser.
const assets = JSON.parse(readFileSync('output/local-engine/assets.json', 'utf8'));
runInThisContext(readFileSync(resolve('public', assets.runtime.slice(1)), 'utf8'), {filename: assets.runtime});
const go = new globalThis.Go();
const {instance} = await WebAssembly.instantiate(readFileSync(resolve('public', assets.wasm.slice(1))), go.importObject);
void go.run(instance);
if (typeof globalThis.__mrsLocalEngineCall !== 'function') throw new Error('Go/Wasm did not initialize');
