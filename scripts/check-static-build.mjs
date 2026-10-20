import { readFileSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
const root = resolve(process.argv[2] ?? 'dist');
for (const [entry, prefix] of [['index.html', '/_app/'], ['admin/index.html', '/admin/assets/']]) {
  const html = readFileSync(join(root, entry), 'utf8');
  const refs = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)].map(m => m[1]);
  if (!refs.length || refs.some(p => !p.startsWith(prefix) || !existsSync(join(root, p.slice(1))))) throw new Error(`Invalid ${entry} resource isolation: ${refs.join(', ')}`);
  if (entry.startsWith('admin/') && /(?:src|href)="\/assets\//.test(html)) throw new Error('Admin refers to root /assets/');
}
console.log('Game and admin static resources are isolated and present.');
