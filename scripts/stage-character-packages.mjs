import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('../output/character-packages/', import.meta.url));
const destination = process.argv[2];
const { packages } = JSON.parse(readFileSync(join(source, 'collection.json'), 'utf8'));
const files = ['collection.json', 'builtin-characters.mrs-collection.zip'];
for (const { filename } of packages) {
  if (filename !== basename(filename) || !filename.endsWith('.mrs-character.zip')) {
    throw new Error('Invalid filename in character package collection');
  }
  files.push(filename);
}

// Both release builders supply a new directory for this specific release.
mkdirSync(destination);
for (const file of files) {
  copyFileSync(join(source, file), join(destination, file));
}
