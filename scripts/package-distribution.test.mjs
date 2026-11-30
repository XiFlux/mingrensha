import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../', import.meta.url));

test('official publishing prunes retired packages and refuses unlisted private files', t => {
  const tmp = mkdtempSync(join(tmpdir(), 'mrs-official-distribution-'));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const target = join(tmp, 'public/assets/packages');
  const names = ['du', 'huang'];
  mkdirSync(join(tmp, 'scripts'), { recursive: true });
  mkdirSync(join(tmp, 'content/official'), { recursive: true });
  mkdirSync(join(tmp, 'content/skins'), { recursive: true });
  for (const script of ['build-official-packages.mjs', 'package-zip.mjs']) {
    cpSync(join(repo, 'scripts', script), join(tmp, 'scripts', script));
  }
  for (const name of names) cpSync(join(repo, 'content/official', name), join(tmp, 'content/official', name), { recursive: true });
  const setOfficial = ids => writeFileSync(join(tmp, 'content/official/index.json'), JSON.stringify(ids));
  const build = (...args) => spawnSync(process.execPath, ['scripts/build-official-packages.mjs', ...args], { cwd: tmp, encoding: 'utf8' });
  setOfficial(names);
  writeFileSync(join(tmp, 'content/skins/index.json'), '[]');

  assert.equal(build().status, 0);
  assert.equal(build('--check').status, 0);
  const index = JSON.parse(readFileSync(join(target, 'index.json'), 'utf8'));
  const skillPath = join(tmp, 'content/official/du/skills/yanli.json');
  const skill = readFileSync(skillPath, 'utf8').replace(/\r\n/g, '\n');
  for (const newline of ['\n', '\r\n']) {
    writeFileSync(skillPath, skill.replaceAll('\n', newline));
    assert.equal(build('--check').status, 0, 'line endings must preserve published ZIP checksums');
  }
  const archived = join(target, index.packages[1].filename);
  assert.ok(existsSync(archived));
  const privateInput = join(tmp, 'content/official/du/private-notes.txt');
  writeFileSync(privateInput, 'private');
  assert.match(build().stderr, /Unsupported source file/);
  rmSync(privateInput);

  setOfficial(['du']);
  assert.equal(build().status, 0);
  assert.ok(!existsSync(archived));
  const stray = join(target, 'private.mrs-character.zip');
  writeFileSync(stray, 'private');
  assert.match(build().stderr, /Unrecognized file/);
  assert.equal(readFileSync(stray, 'utf8'), 'private');
});
