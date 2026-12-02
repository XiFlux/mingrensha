import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { officialArchiveBytes, zip } from '../package-zip.mjs';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const json = value => Buffer.from(JSON.stringify(value, null, 2) + '\n');

async function readEntries(dir, prefix = '') {
  const entries = [];
  for (const item of await readdir(dir, {withFileTypes: true})) {
    const name = prefix + item.name;
    if (item.isDirectory()) entries.push(...await readEntries(join(dir, item.name), name + '/'));
    else entries.push([name, officialArchiveBytes(name, await readFile(join(dir, item.name)))]);
  }
  return entries.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
}

// Produce a genuinely installable, presentation-only update using the same ZIP
// format and checksums as a published official character. Never edits the source pack.
export async function createCharacterUpdate(repo, indexBytes, characterId) {
  const index = JSON.parse(indexBytes);
  const pack = index.packages.find(p => p.kind === 'character' && p.characterId === characterId);
  const character = index.characters.find(c => c.id === characterId);
  assert.ok(pack && character);
  const original = {...pack};
  const entries = new Map(await readEntries(join(repo, 'content/official', characterId)));
  assert.equal(digest(zip([...entries])), original.sha256, 'Fixture starts with the shipped archive');
  entries.delete('checksums.sha256');
  const manifest = JSON.parse(entries.get('manifest.json'));
  const [major, minor, patch] = manifest.version.split('.').map(Number);
  const version = [major,minor,patch + 1].join('.');
  entries.set('manifest.json', json({...manifest, version}));
  const hero = JSON.parse(entries.get(manifest.entry));
  hero.brief += '（资源更新验收）';
  entries.set(manifest.entry, json(hero));
  entries.set('checksums.sha256', Buffer.from([...entries].map(([k,b]) => digest(b) + '  ' + k + '\n').join('')));
  const archive = zip([...entries]);
  Object.assign(pack, {version, filename: pack.id + '-' + version + '.mrs-character.zip', sha256: digest(archive)});
  character.brief = hero.brief;
  character.packageRef = {id: pack.id,version,checksum:pack.sha256};
  const sortKeys = (_, value) => value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]])) : value;
  index.id = 'official-' + digest(JSON.stringify(index.packages,sortKeys)).slice(0,16);
  return {original, pack, archive, index:json(index), rulesDigest:index.rulesDigest};
}
