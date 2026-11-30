import { checkPublishedPackages } from './official-packages.mjs';
import { spawnSync } from 'node:child_process';
import { createDecipheriv, createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const project = fileURLToPath(new URL('../', import.meta.url));
const { values } = parseArgs({ options: {
  publish: { type: 'boolean', default: false },
  dist: { type: 'string', default: join(project, 'dist') },
  remote: { type: 'string', default: 'origin' },
} });
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

// A tag always names the same parentless commit regardless of who builds it or when.
const identity = {
  GIT_AUTHOR_NAME: 'Mingrensha Art', GIT_AUTHOR_EMAIL: 'art@mingrensha.invalid',
  GIT_COMMITTER_NAME: 'Mingrensha Art', GIT_COMMITTER_EMAIL: 'art@mingrensha.invalid',
  GIT_AUTHOR_DATE: '2000-01-01T00:00:00Z', GIT_COMMITTER_DATE: '2000-01-01T00:00:00Z',
};
function git(cwd, args, input, authentication = {}) {
  const result = spawnSync('git', args, {
    cwd, input, encoding: 'utf8', windowsHide: true, env: { ...process.env, ...identity, ...authentication },
  });
  // A configured push URL may contain credentials. Never echo command lines or remote output.
  if (result.error || result.status !== 0) {
    throw new Error('git ' + args[0] + ' failed' + (result.error ? ': ' + result.error.code : ' (exit ' + result.status + ')'));
  }
  return result.stdout.trim();
}

function stageMedia(dist, stage) {
  const html = readFileSync(join(dist, 'index.html'), 'utf8');
  const version = html.match(/<meta name="mrs-art-manifest" content="\/_art\/manifests\/([a-f0-9]{64})\.json"/)?.[1];
  if (!version) throw new Error('Build the production game first: missing pinned art manifest');
  const manifestBytes = readFileSync(join(dist, '_art/manifests', version + '.json'));
  if (sha256(manifestBytes) !== version) throw new Error('Art manifest SHA-256 mismatch');
  const manifest = JSON.parse(manifestBytes);
  const key = Buffer.from(manifest.key, 'base64');
  if (manifest.schema !== 1 || key.length !== 32 || !manifest.files?.length) throw new Error('Invalid art manifest');

  mkdirSync(join(stage, 'blobs'));
  writeFileSync(join(stage, 'manifest.json'), manifestBytes);
  const indexHash = manifest.files.find(file => file.path === '/assets/packages/index.json')?.hash;
  let indexBytes;
  const objects = new Map();
  for (const { hash, bytes } of manifest.files) {
    if (!/^[a-f0-9]{64}$/.test(hash) || !Number.isSafeInteger(bytes) || bytes < 0) throw new Error('Invalid art entry');
    if (objects.has(hash)) {
      if (objects.get(hash) !== bytes) throw new Error('Inconsistent size for ' + hash);
      continue;
    }
    const name = hash + '.bin';
    const encrypted = readFileSync(join(dist, '_art/blobs', name));
    if (encrypted.length !== bytes + 28) throw new Error('Invalid ciphertext length for ' + name);
    const decipher = createDecipheriv('aes-256-gcm', key, encrypted.subarray(0, 12));
    decipher.setAuthTag(encrypted.subarray(-16));
    const plain = Buffer.concat([decipher.update(encrypted.subarray(12, -16)), decipher.final()]);
    if (sha256(plain) !== hash) throw new Error('Art file SHA-256 mismatch for ' + name);
    if (hash === indexHash) indexBytes = plain;
    writeFileSync(join(stage, 'blobs', name), encrypted);
    objects.set(hash, bytes);
  }
  if (!indexBytes) throw new Error('Production build is missing the official package index');
  const packages = checkPublishedPackages(indexBytes, manifest.files);
  return { version, packages, names: [...objects.keys()].sort().map(hash => hash + '.bin') };
}

function createSnapshot(stage, version, names) {
  git(stage, ['init', '--quiet', '--template=', '--object-format=sha1']);
  const paths = ['manifest.json', ...names.map(name => 'blobs/' + name)];
  const [manifestId, ...blobIds] = git(stage, ['hash-object', '-w', '--no-filters', '--stdin-paths'],
    paths.join('\n') + '\n').split(/\r?\n/);
  const blobs = git(stage, ['mktree'], names.map((name, i) => '100644 blob ' + blobIds[i] + '\t' + name + '\n').join(''));
  const tree = git(stage, ['mktree'], '040000 tree ' + blobs + '\tblobs\n100644 blob ' + manifestId + '\tmanifest.json\n');
  return git(stage, ['commit-tree', tree, '-m', 'Art assets ' + version]);
}

function publish(stage, ref, commit) {
  if (!/^[a-zA-Z0-9_][a-zA-Z0-9._-]*$/.test(values.remote)) throw new Error('Expected a configured Git remote name');
  const url = git(project, ['remote', 'get-url', '--push', '--all', values.remote]);
  if (!url || /[\r\n]/.test(url)) throw new Error('Expected exactly one destination for the art tag');
  const authentication = {};
  if (process.env.MRS_GITHUB_TOKEN) {
    if (new URL(url).origin !== 'https://github.com') throw new Error('GitHub token requires an HTTPS GitHub remote');
    const basic = Buffer.from('x-access-token:' + process.env.MRS_GITHUB_TOKEN).toString('base64');
    const n = Number(process.env.GIT_CONFIG_COUNT || 0);
    authentication.GIT_CONFIG_COUNT = String(n + 1);
    authentication['GIT_CONFIG_KEY_' + n] = 'http.https://github.com/.extraheader';
    authentication['GIT_CONFIG_VALUE_' + n] = 'AUTHORIZATION: basic ' + basic;
  }
  const remoteRef = () => git(stage, ['ls-remote', '--refs', '--', url, ref], undefined, authentication).split(/\s/)[0];
  const existing = remoteRef();
  if (existing === commit) return;
  if (existing) throw new Error('The remote tag already points to a different snapshot: ' + ref);
  try {
    git(stage, ['push', '--no-follow-tags', '--', url, commit + ':' + ref], undefined, authentication);
  } catch (error) {
    // A lost acknowledgement or a concurrent publisher may have created the same tag.
    if (remoteRef() === commit) return;
    throw error;
  }
  if (remoteRef() !== commit) throw new Error('Remote tag verification failed: ' + ref);
}

const parent = resolve(tmpdir());
const stage = mkdtempSync(join(parent, 'mingrensha-art-publish-'));
try {
  const { version, names, packages } = stageMedia(resolve(values.dist), stage);
  const commit = createSnapshot(stage, version, names);
  const tag = 'art-' + version;
  if (values.publish) publish(stage, 'refs/tags/' + tag, commit);
  console.log(JSON.stringify({ tag, commit, objects: names.length, packages, remoteVerified: values.publish }));
} finally {
  if (dirname(stage) !== parent || !basename(stage).startsWith('mingrensha-art-publish-')) throw new Error('Invalid temporary directory');
  rmSync(stage, { recursive: true, force: true, maxRetries: 3 });
}
