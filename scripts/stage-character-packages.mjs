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

const official = fileURLToPath(new URL('../public/assets/packages/', import.meta.url));
const index = JSON.parse(readFileSync(join(official, 'index.json'), 'utf8'));
copyFileSync(join(official, 'index.json'), join(destination, 'index.json'));
for (const {filename} of index.packages) {
  if (filename !== basename(filename) || !/^[a-z0-9_.-]+\.mrs-(character|skin)\.zip$/.test(filename)) {
    throw new Error('Invalid official archive filename');
  }
  copyFileSync(join(official, filename), join(destination, filename));
}
