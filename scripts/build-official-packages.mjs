import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { officialArchiveBytes, zip } from './package-zip.mjs';
import { validateV2Requirements } from './v2-package-requirements.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = join(root, 'public/assets/packages');
const check = process.argv.includes('--check');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;

function canonical(data) {
  // Match Go's encoding/json map order and string escaping.
  return JSON.stringify(data, (_, value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    return Object.fromEntries(Object.keys(value).sort(compare).map(key => [key, value[key]]));
  }).replace(/[<>&\u2028\u2029]/g, char => '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'));
}

function put(file, data) {
  const bytes = Buffer.from(data);
  if (existsSync(file) && readFileSync(file).equals(bytes)) return;
  if (check) throw new Error('Missing or changed generated file ' + relative(root, file));
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, bytes);
}

function walk(dir) {
  if (lstatSync(dir).isSymbolicLink()) throw new Error('Linked package directory ' + dir);
  return readdirSync(dir, { withFileTypes: true }).sort((a, b) => compare(a.name, b.name)).flatMap(entry => {
    const file = join(dir, entry.name);
    if (entry.isDirectory()) return walk(file);
    if (!entry.isFile() || entry.isSymbolicLink()) throw new Error('Unsupported package entry ' + file);
    return [file];
  });
}

function sourceList(dir) {
  const ids = JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8'));
  if (!Array.isArray(ids) || ids.some(id => typeof id !== 'string' || !/^[a-z][a-z0-9_-]{0,63}$/.test(id))
      || new Set(ids).size !== ids.length) throw new Error('Invalid source list in ' + dir);
  return ids;
}

for (const dir of [join(root, 'public'), join(root, 'public/assets'), output]) {
  if (existsSync(dir) && lstatSync(dir).isSymbolicLink()) throw new Error('Linked output directory ' + dir);
}
const previousFiles = existsSync(output) ? walk(output) : [];
const previousIndex = join(output, 'index.json');
const previousAssets = new Set();
if (existsSync(previousIndex)) {
  const previous = JSON.parse(readFileSync(previousIndex, 'utf8'));
  for (const row of previous.packages ?? []) {
    if (/^[a-zA-Z][a-zA-Z0-9_.-]+\.mrs-(character|skin)\.zip$/.test(row.filename)) previousAssets.add(row.filename);
  }
  for (const match of JSON.stringify(previous.characters).matchAll(/assets\/packages\/(media\/[a-f0-9]{64}\.[a-z]+)/g)) {
    previousAssets.add(match[1]);
  }
}

const expected = new Set(['index.json']);
const characters = [];
const packages = [];
const providers = new Set();

function publish(name, data) {
  expected.add(name);
  put(join(output, name), data);
}

function permittedSourceFile(name, kind) {
  if (['manifest.json', 'README.md', kind + '.json'].includes(name)) return true;
  if (name.startsWith('assets/')) {
    return /^[a-zA-Z0-9_.\/-]+\.(?:png|jpe?g|webp|ogg)$/.test(name) &&
      name.split('/').every(part => part && part !== '.' && part !== '..');
  }
  if (kind === 'skin') return false;
  return ['voices.json', 'modes.json', 'presentation.json', 'ai.json'].includes(name) ||
    /^(?:skills|skins|tests)\/[a-z][a-z0-9_]{0,63}\.json$/.test(name);
}

function readPackage(folder, id, kind) {
  const dir = join(root, 'content', folder, id);
  const entries = walk(dir).map(file => {
    const name = relative(dir, file).replaceAll('\\', '/');
    return [name, officialArchiveBytes(name, readFileSync(file))];
  })
    .filter(([name]) => name !== 'checksums.sha256')
    .sort(([a], [b]) => compare(a, b));
  if (entries.length + 1 > 128) throw new Error('Too many source files in ' + id);
  for (const [name, data] of entries) {
    if (!permittedSourceFile(name, kind)) throw new Error('Unsupported source file ' + id + '/' + name);
    if (name.endsWith('.json') && data.length > 256 * 1024) throw new Error('Oversized package JSON ' + name);
    if (name.startsWith('assets/') && data.length > 5 * 1024 * 1024) throw new Error('Oversized package media ' + name);
  }
  const files = new Map(entries);
  function read(name, fallback) {
    if (!files.has(name) && fallback !== undefined) return fallback;
    try { return JSON.parse(files.get(name).toString('utf8')); }
    catch (err) { throw new Error(id + '/' + name + ' ' + err.message); }
  }

  const manifest = read('manifest.json');
  if (manifest.formatVersion !== 2 || manifest.kind !== kind || manifest.entry !== kind + '.json'
      || !/^[a-z][a-z0-9_.-]{0,95}$/.test(manifest.packageId)
      || !/^([0-9]+\.){2}[0-9]+(?:-[a-zA-Z0-9.-]+)?$/.test(manifest.version)
      || providers.has(manifest.packageId)) throw new Error('Invalid manifest in ' + dir);
  providers.add(manifest.packageId);

  let skills = [];
  if (kind === 'character') {
    const order = manifest.skillOrder ?? [];
    const skillFiles = entries.filter(([name]) => /^skills\/[^/]+\.json$/.test(name));
    if (skillFiles.length !== order.length || new Set(order).size !== order.length) throw new Error('Invalid skill order in ' + id);
    skills = order.map(key => {
      const skill = read('skills/' + key + '.json');
      if (skill.id !== key) throw new Error('Mismatched skill ID ' + key);
      return skill;
    });
  }
  const modes = read('modes.json', {});
  validateV2Requirements(id, manifest, skills, modes);

  const checks = Buffer.from(entries.map(([name, data]) => digest(data) + '  ' + name + '\n').join(''));
  put(join(dir, 'checksums.sha256'), checks);
  entries.push(['checksums.sha256', checks]);
  const bytes = zip(entries);
  const checksum = digest(bytes);
  const filename = manifest.packageId + '-' + manifest.version + '.mrs-' + kind + '.zip';
  const packageRef = { id: manifest.packageId, version: manifest.version, checksum };
  packages.push({ kind, id: manifest.packageId, version: manifest.version, characterId: manifest.characterId, filename, sha256: checksum });

  const used = new Set();
  function media(name) {
    const data = files.get(name);
    if (typeof name !== 'string' || !name.startsWith('assets/') || !data) throw new Error(id + ' missing asset ' + name);
    const dest = 'media/' + digest(data) + extname(name).toLowerCase();
    publish(dest, data);
    used.add(name);
    return 'assets/packages/' + dest;
  }

  function skin(definition) {
    if (definition.portrait) definition.portrait = media(definition.portrait);
    if (definition.fullPortrait) definition.fullPortrait = media(definition.fullPortrait);
    for (const form of Object.values(definition.forms ?? {})) form.portrait = media(form.portrait);
    for (const overrides of [definition.voices, definition.effects]) {
      for (const key of Object.keys(overrides ?? {})) overrides[key] = media(overrides[key]);
    }
    return definition;
  }

  if (kind === 'skin') {
    const parent = characters.find(character => character.id === manifest.characterId);
    if (!parent) throw new Error('Missing skin host ' + manifest.characterId);
    const definition = skin(read(manifest.entry));
    if (parent.skins.some(existing => existing.id === definition.id)) throw new Error('Duplicate skin ' + definition.id);
    parent.skins.push({ ...definition, packageRef, dependencies: manifest.dependencies ?? {} });
  } else {
    const character = read(manifest.entry);
    if (character.id !== id || manifest.characterId !== id) throw new Error('Mismatched character ID ' + id);
    character.portrait = media(character.portrait);
    if (character.awakenedPortrait) character.awakenedPortrait = media(character.awakenedPortrait);
    for (const form of Object.values(character.forms ?? {})) form.portrait = media(form.portrait);

    character.skills = skills;
    character.skins = entries.filter(([name]) => /^skins\/[^/]+\.json$/.test(name)).map(([name]) => skin(read(name)));
    character.voices = read('voices.json', []).map(voice => ({ ...voice, asset: media(voice.asset) }));
    if (files.has('modes.json')) character.modeProfiles = modes;
    for (const [key, file] of [['presentation', 'presentation.json'], ['ai', 'ai.json']]) {
      if (files.has(file)) character[key] = read(file);
    }
    for (const form of Object.values(character.presentation?.forms ?? {})) form.portrait = media(form.portrait);
    for (const effect of Object.values(character.presentation?.effects ?? {})) {
      if (effect.asset) effect.asset = media(effect.asset);
    }
    if (manifest.dependencies) character.dependencies = manifest.dependencies;
    character.packageRef = packageRef;
    characters.push(character);
  }
  for (const name of files.keys()) {
    if (name.startsWith('assets/') && !used.has(name)) throw new Error('Unreferenced source asset ' + id + '/' + name);
  }
  if (bytes.length > 20 * 1024 * 1024) throw new Error('Oversized official package ' + id);
  publish(filename, bytes);
}

for (const id of sourceList(join(root, 'content/official'))) readPackage('official', id, 'character');
for (const id of sourceList(join(root, 'content/skins'))) readPackage('skins', id, 'skin');

function skillRules(skills = []) {
  return skills.map(skill => ({ id: skill.id, derived: skill.derived ?? false, program: skill.program ?? null }));
}

const rules = characters.map(character => ({
  id: character.id,
  hp: character.hp,
  maxHp: character.maxHp,
  initialArmor: character.initialArmor ?? 0,
  female: character.female ?? false,
  faction: character.faction,
  enabled: character.enabled ?? true,
  skills: skillRules(character.skills),
  ai: character.ai ?? {},
  modeProfiles: Object.fromEntries(Object.entries(character.modeProfiles ?? {}).map(([id, profile]) => [
    id, { ...profile, ...(profile.skills ? { skills: skillRules(profile.skills) } : {}) },
  ])),
}));

const index = {
  formatVersion: 2,
  id: 'official-' + digest(canonical(packages)).slice(0, 16),
  rulesDigest: digest(canonical(rules)),
  packages,
  characters,
};

// Prune only artifacts owned by the previous official manifest. Stop before
// exposing a stray administrator archive or discarding a user's unknown file.
for (const file of previousFiles) {
  const name = relative(output, file).replaceAll('\\', '/');
  if (expected.has(name)) continue;
  if (!previousAssets.has(name)) throw new Error('Unrecognized file in official package output: ' + name);
  if (check) throw new Error('Obsolete official package file: ' + name);
  unlinkSync(file);
}
publish('index.json', JSON.stringify(index, null, 2) + '\n');
console.log(JSON.stringify({ formalCharacters: characters.length, archives: packages.length, rulesDigest: index.rulesDigest }));
