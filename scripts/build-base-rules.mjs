import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const file = path => fileURLToPath(new URL('../' + path, import.meta.url));
const source = readFileSync(file('content/base/standard.json'));
const definition = JSON.parse(source);
if (definition.formatVersion !== 1 || !definition.profiles || !definition.victories) {
  throw new Error('Invalid standard gameplay definition');
}
for (const target of ['backend/internal/basepack/standard.json', 'public/assets/rules/standard.json']) {
  const path = file(target);
  if (process.argv.includes('--check')) {
    if (!readFileSync(path).equals(source)) throw new Error('Stale base rules: ' + target);
  } else {
    mkdirSync(dirname(path), {recursive: true});
    if (!existsSync(path) || !readFileSync(path).equals(source)) writeFileSync(path, source);
  }
}
