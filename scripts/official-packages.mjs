import { createHash } from 'node:crypto';

const prefix = '/assets/packages/';

// Only the checked-in official collection may enter a public distribution.
// The admin database, upload directory and draft catalog are separate inputs.
export function checkPublishedPackages(indexBytes, entries) {
  const index = JSON.parse(indexBytes.toString('utf8'));
  if (index.formatVersion !== 2 || !Array.isArray(index.packages) || !Array.isArray(index.characters)) {
    throw new Error('Unsupported official character package index');
  }
  const byPath = new Map(entries.map(entry => [entry.path, entry]));
  const declared = new Set();
  for (const pack of index.packages) {
    const file = pack.filename;
    if (typeof file !== 'string' || !/^[a-zA-Z0-9_.-]+\.mrs-(?:character|skin)\.zip$/.test(file) || declared.has(file)) {
      throw new Error('Invalid or duplicate package archive in official index: ' + file);
    }
    const entry = byPath.get(prefix + file);
    if (!entry || entry.mime !== 'application/zip' || entry.hash !== pack.sha256 || entry.bytes < 22) {
      throw new Error('Official package missing or changed after indexing: ' + file);
    }
    declared.add(file);
  }
  for (const entry of entries) {
    if (entry.path.startsWith(prefix) && entry.path.endsWith('.zip') && !declared.has(entry.path.slice(prefix.length))) {
      throw new Error('Unlisted archive in official resource release: ' + entry.path);
    }
  }
  const hash = createHash('sha256').update(indexBytes).digest('hex');
  if (byPath.get(prefix + 'index.json')?.hash !== hash) throw new Error('Official package index digest mismatch');
  return declared.size;
}
