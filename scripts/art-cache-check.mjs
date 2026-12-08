import assert from 'node:assert/strict';
import { createCipheriv, createHash, randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createCharacterUpdate } from './fixtures/character-package-update.mjs';
import { checkPublishedPackages } from './official-packages.mjs';

const repo = fileURLToPath(new URL('../', import.meta.url));
const dist = path.resolve(process.argv[2] ?? path.join(repo, 'dist'));
const output = path.join(repo, 'output/playwright/art-cache');
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const blobPath = hash => '/_art/blobs/' + hash + '.bin';
const manifestPath = bytes => '/_art/manifests/' + sha256(bytes) + '.json';

const html = await readFile(path.join(dist, 'index.html'), 'utf8');
const adminHTML = await readFile(path.join(dist, 'admin/index.html'), 'utf8');
const worker = await readFile(path.join(dist, 'art-worker.js'), 'utf8');
const legacyWorker = process.env.LEGACY_ART_WORKER
  ? await readFile(process.env.LEGACY_ART_WORKER, 'utf8')
  : worker + '\nasync function scanOrigin() { throw new Error("Legacy worker has no origin fallback"); }';
const revision = html.match(/<meta name="mrs-art-worker" content="([a-f0-9]{64})">/)?.[1];
assert.ok(revision && adminHTML.includes(revision), 'Game and admin must identify the same worker revision');
const originalPath = html.match(/\/_art\/manifests\/[0-9a-f]{64}\.json/)?.[0];
assert.ok(originalPath && adminHTML.includes(originalPath), 'Build the web and admin frontends first');
const manifestBytes = await readFile(path.join(dist, originalPath));
assert.equal(manifestPath(manifestBytes), originalPath);
const manifest = JSON.parse(manifestBytes);
const source = name => readFile(path.join(repo, 'public', decodeURIComponent(name)));

async function inventory(directory, prefix) {
  const paths = [];
  for (const item of await readdir(directory, {withFileTypes: true})) {
    const publicPath = prefix + '/' + encodeURIComponent(item.name);
    if (item.isDirectory()) paths.push(...await inventory(path.join(directory, item.name), publicPath));
    else if (item.isFile()) paths.push(publicPath);
  }
  return paths;
}

assert.deepEqual(manifest.files.map(file => file.path).sort(),
  (await inventory(path.join(repo, 'public/assets'), '/assets')).sort(), 'Manifest covers all shipped media');
const objects = [...new Set(manifest.files.map(file => file.hash))];
const changed = manifest.files.find(file => file.mime === 'image/jpeg');
const removed = manifest.files.find(file => file.path.endsWith('.ico'));
const video = manifest.files.find(file => file.mime === 'video/webm');
assert.ok(changed && removed && video, 'Expected a JPEG, icon and gameplay video');
const imageBytes = await source(changed.path);
const videoBytes = await source(video.path);
const overrides = new Map();

// Valid JPEG decoders ignore bytes after the end marker. The two fixtures therefore
// have fresh hashes and can still be used by real browser image elements.
function newObject(name, mime, plain) {
  const hash = sha256(plain);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(manifest.key, 'base64'), iv);
  const packed = Buffer.concat([iv, cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
  overrides.set(blobPath(hash), packed);
  return {path: name, mime, bytes: plain.length, hash};
}
function newJPEG(name, suffix) {
  return newObject(name, changed.mime, Buffer.concat([imageBytes, Buffer.from(suffix)]));
}

const replacement = newJPEG(changed.path, 'changed');
const addition = newJPEG('/assets/testing/new-card.jpg', 'added');
const updated = {...manifest, files: [
  replacement, ...manifest.files.filter(file => file !== removed && file !== changed), addition,
]};
const updatedBytes = Buffer.from(JSON.stringify(updated));
const updatedPath = manifestPath(updatedBytes);
overrides.set(updatedPath, updatedBytes);

const indexURL = '/assets/packages/index.json';
const oldIndex = await source(indexURL);
const fixture = await createCharacterUpdate(repo, oldIndex, 'caiyp');
const allPackages = checkPublishedPackages(oldIndex, manifest.files);
const archivePrefix = '/assets/packages/';
const newArchive = newObject(archivePrefix + fixture.pack.filename, 'application/zip', fixture.archive);
const newIndex = newObject(indexURL, 'application/json', fixture.index);
const oldArchive = archivePrefix + fixture.original.filename;
const packageFiles = [...updated.files.filter(f => f.path !== oldArchive && f.path !== indexURL), newIndex, newArchive];
assert.equal(checkPublishedPackages(fixture.index, packageFiles), allPackages);
const packageBytes = Buffer.from(JSON.stringify({...manifest,files:packageFiles}));
const packagePath = manifestPath(packageBytes);
overrides.set(packagePath, packageBytes);
function extendRelease(files, name) {
  const entry = newJPEG('/assets/testing/' + name + '.jpg', name);
  files = [...files, entry];
  const bytes = Buffer.from(JSON.stringify({...manifest, files}));
  const url = manifestPath(bytes);
  overrides.set(url, bytes);
  return {entry, url, files};
}
const originDown = extendRelease(packageFiles, 'origin-503');
const primaryDown = extendRelease(originDown.files, 'primary-503');
const allMirrorsDown = extendRelease(primaryDown.files, 'mirrors-503');
const primaryObjectDown = extendRelease(allMirrorsDown.files, 'object-503');
const afterWorkerUpgrade = extendRelease(primaryObjectDown.files, 'worker-upgrade-404');
const preOutage = Array.from({length: 4}, (_, i) => {
  const name = 'pre-outage-' + i;
  return newJPEG('/assets/testing/' + name + '.jpg', name);
});
const preOutageObjects = new Set(preOutage.map(entry => blobPath(entry.hash)));
const persistentOutage = Array.from({length: 20}, (_, i) => {
  const name = 'outage-' + i;
  return newJPEG('/assets/testing/' + name + '.jpg', name);
});
const outageBytes = Buffer.from(JSON.stringify({...manifest, files:[...afterWorkerUpgrade.files, ...preOutage, ...persistentOutage]}));
const outageManifest = manifestPath(outageBytes);
overrides.set(outageManifest, outageBytes);
const outageObjects = new Set(persistentOutage.map(entry => blobPath(entry.hash)));
const originManifests = new Set([originalPath, allMirrorsDown.url, primaryObjectDown.url, afterWorkerUpgrade.url, outageManifest]);
const originObjects = new Set([blobPath(allMirrorsDown.entry.hash), blobPath(afterWorkerUpgrade.entry.hash), ...outageObjects]);
let legacyPage = false;
let damagePackage = true;
const requests = [];
const mirrorLog = [];
const privateHeadersSent = new Set();
const pageErrors = [];
const report = {};
let current = originalPath;
let corrupt = true;
let releaseLast;
const lastObjectGate = new Promise(resolve => { releaseLast = resolve; });
const heldBlob = blobPath(objects.at(-1));
const mime = {
  '.bin': 'application/octet-stream', '.css': 'text/css', '.html': 'text/html',
  '.js': 'application/javascript', '.json': 'application/json', '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json', '.woff': 'font/woff', '.woff2': 'font/woff2',
};
// Even the valid mirrors run on different origins. Edge applies CORS and follows
// redirects exactly as it does when the remote serves GitHub-hosted resources.
const mirrorNames = ['slow', 'html', 'no-cors', 'bad-digest', 'fast', 'manifest-503'];
const mirrors = mirrorNames.map(name => createServer(async (req, res) => {
  for (const header of ['cookie', 'authorization', 'referer']) {
    if (req.headers[header]) privateHeadersSent.add(header);
  }
  res.setHeader('Cache-Control', 'no-store');
  if (name !== 'no-cors') res.setHeader('Access-Control-Allow-Origin', '*');
  const url = new URL(req.url, 'http://localhost');
  const pathname = url.pathname;
  const match = /^\/art-([a-f0-9]{64})\/(manifest\.json|blobs\/[a-f0-9]{64}\.bin)$/.exec(pathname);
  if (!match) return res.writeHead(404).end();
  const [, version, file] = match;
  const manifestURL = '/_art/manifests/' + version + '.json';
  if (manifestURL !== originalPath && !overrides.has(manifestURL)) return res.writeHead(404).end();
  try {
    if (file === 'manifest.json') {
      mirrorLog.push({name, event: 'probe'});
      if (manifestURL === afterWorkerUpgrade.url) return res.writeHead(404).end();
      if (name === 'manifest-503' || manifestURL === allMirrorsDown.url || (name === 'fast' && manifestURL === primaryDown.url)) {
        mirrorLog.push({name, event: 'probe-finished', status: 503});
        return res.writeHead(503).end();
      }
      let bytes = manifestURL === originalPath ? manifestBytes : overrides.get(manifestURL);
      if (name === 'html') bytes = Buffer.from('<html>mirror landing page</html>');
      if (name === 'bad-digest') bytes = Buffer.concat([bytes, Buffer.from('\n')]);
      res.setHeader('Content-Type', name === 'html' ? 'text/html' : 'application/json');
      // Slow sends headers immediately. Only timing the body distinguishes it from fast.
      if (name === 'slow') {
        res.write(bytes.subarray(0, 8));
        await delay(600);
        bytes = bytes.subarray(8);
      } else if (name === 'fast') {
        await delay(35);
      }
      mirrorLog.push({name, event: 'probe-finished'});
      return res.end(bytes);
    }
    const resource = '/_art/' + file;
    if (name === 'fast' && resource === blobPath(objects[0]) && !url.searchParams.has('body')) {
      return res.writeHead(302, {Location: pathname + '?body=1'}).end();
    }
    mirrorLog.push({name, event: 'blob', resource});
    if (outageObjects.has(resource)) return res.writeHead(503).end();
    if (resource === heldBlob) await lastObjectGate;
    if (name === 'fast' && resource === blobPath(replacement.hash)) return res.writeHead(404).end();
    if (name === 'fast' && resource === blobPath(primaryObjectDown.entry.hash)) return res.writeHead(503).end();
    let bytes = overrides.get(resource) ?? await readFile(path.join(dist, resource));
    if ((resource === blobPath(addition.hash) && (corrupt || name === 'fast')) || (resource === blobPath(newArchive.hash) && damagePackage)) {
      // Return a normal 200 of the expected length with a bad authentication tag.
      bytes = Buffer.from(bytes);
      bytes[bytes.length - 1] ^= 1;
    }
    res.setHeader('Content-Type', 'application/octet-stream');
    return res.end(bytes);
  } catch {
    return res.writeHead(500).end();
  }
}));

const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const url = new URL(req.url, 'http://localhost');
  const {pathname} = url;
  requests.push(pathname);
  try {
    if (pathname === '/api/__art_check') return res.end(String(requests.filter(item => item === pathname).length));
    if (pathname.startsWith('/api/')) {
      res.writeHead(401, {'Content-Type': 'application/json'});
      return res.end('{"error":{"message":"test server"}}');
    }
    if (pathname.startsWith('/assets/') || pathname.startsWith('/admin/media/')) {
      res.writeHead(404);
      return res.end('Plaintext is unavailable');
    }
    if (pathname === '/art-worker.js' && !url.searchParams.has('v')) {
      res.setHeader('Content-Type', 'application/javascript');
      return res.end(legacyWorker);
    }
    if (pathname === '/art-sources-v1.js') {
      const sources = mirrors.map((mirror, i) => ({
        name: mirrorNames[i], base: 'http://127.0.0.1:' + mirror.address().port + '/art-',
      }));
      res.setHeader('Content-Type', 'application/javascript');
      return res.end('function artSources(version) { return ' + JSON.stringify(sources) +
        '.map(source => ({ name: source.name, base: source.base + version + "/" })); }');
    }
    if (pathname.startsWith('/_art/manifests/') && !originManifests.has(pathname)) return res.writeHead(503).end();
    if (pathname.startsWith('/_art/blobs/') && !originObjects.has(pathname)) return res.writeHead(404).end();
    let bytes;
    if (pathname === '/' || pathname === '/admin/') {
      res.setHeader('Content-Type', 'text/html');
      bytes = (pathname === '/' ? html : adminHTML).replace(originalPath, current);
      if (legacyPage) bytes = bytes.replace(/<meta name="mrs-art-worker"[^>]*>/, '');
    } else {
      const file = path.resolve(dist, '.' + decodeURIComponent(pathname));
      assert.ok(file.startsWith(dist + path.sep));
      bytes = overrides.get(pathname) ?? await readFile(file);
      res.setHeader('Content-Type', mime[path.extname(file)] ?? 'application/octet-stream');
    }
    res.end(bytes);
  } catch {
    res.writeHead(404);
    res.end();
  }
});

function blobRequestsSince(offset) {
  return mirrorLog.slice(offset).filter(record => record.event === 'blob');
}

async function digestAt(page, url) {
  return page.evaluate(async url => {
    const res = await fetch(url);
    if (!res.ok) throw new Error('Local asset unavailable: ' + url + ' ' + res.status);
    const digest = await crypto.subtle.digest('SHA-256', await res.arrayBuffer());
    return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('');
  }, url);
}

async function checkPlayback(page) {
  const result = await page.evaluate(async ({image, movie}) => {
    const img = new Image();
    img.src = image;
    await img.decode();
    const response = await fetch(movie, {headers: {Range: 'bytes=31-46'}});
    return {width: img.naturalWidth, status: response.status, range: response.headers.get('Content-Range'),
      mime: response.headers.get('Content-Type'), bytes: [...new Uint8Array(await response.arrayBuffer())]};
  }, {image: changed.path, movie: video.path});
  assert.ok(result.width > 0);
  assert.equal(result.status, 206);
  assert.equal(result.range, 'bytes 31-46/' + video.bytes);
  assert.equal(result.mime, video.mime);
  assert.deepEqual(result.bytes, [...videoBytes.subarray(31, 47)]);
}

await mkdir(output, {recursive: true});
const tempRoot = await realpath(tmpdir());
const profile = await mkdtemp(path.join(tempRoot, 'mrs-art-check-'));
let context;
async function launch() {
  const ctx = await chromium.launchPersistentContext(profile, {channel: 'msedge', headless: true,
    viewport: {width: 1200, height: 700}, reducedMotion: 'reduce'});
  ctx.setDefaultTimeout(45000);
  ctx.on('page', page => page.on('pageerror', error => pageErrors.push(error.message)));
  return ctx;
}
async function gameReady(page) {
  await page.locator('.stage .seat').first().waitFor({timeout: 90000});
}
try {
  await Promise.all([server, ...mirrors].map(host => new Promise((resolve, reject) =>
    host.once('error', reject).listen(0, '127.0.0.1', resolve))));
  const base = 'http://127.0.0.1:' + server.address().port;
  const gameURL = base + '/?mode=demo6';
  context = await launch();
  // Browser cookies apply to the host across these ports. The media fetch must omit them.
  await context.addCookies([{name: 'art-test-cookie', value: 'test', url: base}]);
  const first = await context.newPage();
  await first.goto(gameURL, {waitUntil: 'domcontentloaded'});
  await first.locator('#art-status').filter({hasText: /测速/}).waitFor();
  await first.waitForFunction(() => {
    const bar = document.querySelector('#art-progress');
    return bar && bar.value > 0 && bar.value < bar.max;
  });
  await first.getByRole('progressbar').waitFor();
  assert.match(await first.locator('#art-status').innerText(), /fast/);
  await first.screenshot({path: path.join(output, 'first-download.png'), animations: 'disabled'});
  // Observe the second install request before releasing the first tab's last file.
  // This makes the overlap deterministic even on fast loopback connections.
  const concurrent = await context.newPage();
  await concurrent.addInitScript(() => {
    const send = ServiceWorker.prototype.postMessage;
    ServiceWorker.prototype.postMessage = function (...args) {
      const result = send.apply(this, args);
      if (args[0]?.type === 'prepare-art') window.artPrepareSent = true;
      return result;
    };
  });
  await concurrent.goto(gameURL, {waitUntil: 'domcontentloaded'});
  await concurrent.waitForFunction(() => window.artPrepareSent);
  releaseLast();
  await Promise.all([gameReady(first), gameReady(concurrent)]);
  const firstBlob = mirrorLog.findIndex(record => record.event === 'blob');
  const probes = mirrorLog.slice(0, firstBlob).filter(record => record.event === 'probe-finished');
  assert.deepEqual(probes.map(record => record.name).sort(), [...mirrorNames].sort(), 'Finish all probes before downloading media');
  const coldDownloads = blobRequestsSince(0);
  assert.ok(coldDownloads.every(record => record.name === 'fast'), 'Fastest valid mirror serves every cold-start object');
  assert.deepEqual(coldDownloads.map(record => record.resource).sort(), objects.map(blobPath).sort(),
    'Two simultaneous cold opens share every download');
  assert.ok(mirrorLog.some(record => record.name === 'manifest-503' && record.status === 503), 'A mirror failed its manifest request');
  assert.deepEqual(requests.filter(url => url.startsWith('/_art/')), [], 'Production prefers GitHub even when the bundled origin is up');
  await checkPlayback(first);
  report.firstInstall = {simultaneousTabs: 2, paths: manifest.files.length, blobs: objects.length,
    downloadBytes: manifest.files.filter((f,i,a) => a.findIndex(other => other.hash === f.hash) === i)
      .reduce((total, file) => total + file.bytes + 28, 0)};
  report.mirrorSelection = {probed: probes.map(record => record.name), chosen: 'fast'};
  await context.close();
  context = undefined;

  const warmStart = mirrorLog.length;
  const warmOrigin = requests.length;
  context = await launch();
  const previous = await context.newPage();
  await previous.goto(gameURL, {waitUntil: 'domcontentloaded'});
  await gameReady(previous);
  await checkPlayback(previous);
  const counters = await previous.evaluate(async () => {
    const get = async () => (await fetch('/api/__art_check')).text();
    return [await get(), await get()];
  });
  assert.deepEqual(counters, ['1', '2'], 'Game API traffic remains live after art installation');
  const admin = await context.newPage();
  await admin.goto(base + '/admin/', {waitUntil: 'domcontentloaded'});
  await admin.getByRole('heading', {name: '登录管理室'}).waitFor();
  assert.equal(await digestAt(admin, changed.path.replace('/assets/', '/admin/media/')), changed.hash);
  await admin.close();
  assert.deepEqual(mirrorLog.slice(warmStart), [], 'Restart and admin require neither mirror probes nor artwork downloads');
  assert.deepEqual(requests.slice(warmOrigin).filter(url => url.startsWith('/_art/')), [], 'Restart and admin do not check the origin manifest either');
  report.repeatVisit = {blobs: 0, browserRestart: true, imageDecoded: true, videoRange: 206, apiResponses: counters};

  const upgradeStart = mirrorLog.length;
  current = updatedPath;
  const next = await context.newPage();
  await next.goto(gameURL, {waitUntil: 'domcontentloaded'});
  const retry = next.getByRole('button', {name: /重试|重新/});
  await retry.waitFor();
  assert.equal(await next.locator('.stage .seat').count(), 0);
  const upgradeRequests = blobRequestsSince(upgradeStart);
  assert.deepEqual([...new Set(upgradeRequests.map(record => record.resource))].sort(),
    [blobPath(replacement.hash), blobPath(addition.hash)].sort(), 'Only new and changed hashes are requested');
  assert.deepEqual(upgradeRequests.filter(record => record.resource === blobPath(replacement.hash)).map(record => record.name),
    ['fast', 'slow'], 'Missing object on the fastest mirror is fetched from the next valid mirror');
  assert.equal(await digestAt(previous, changed.path), changed.hash, 'Failed upgrade preserves the open match');
  await next.screenshot({path: path.join(output, 'interrupted-update.png'), animations: 'disabled'});

  const oldStart = mirrorLog.length;
  current = originalPath;
  const oldTab = await context.newPage();
  await oldTab.goto(gameURL, {waitUntil: 'domcontentloaded'});
  await gameReady(oldTab);
  assert.equal(await digestAt(oldTab, changed.path), changed.hash);
  assert.deepEqual(mirrorLog.slice(oldStart), [], 'Opening the old release reuses the installed files');
  await oldTab.close();

  const retryStart = mirrorLog.length;
  current = updatedPath;
  corrupt = false;
  await retry.click();
  await gameReady(next);
  assert.deepEqual(blobRequestsSince(retryStart).map(record => [record.name, record.resource]),
    [['fast', blobPath(addition.hash)], ['slow', blobPath(addition.hash)]],
    'Retry selects fresh mirrors, skips the already verified file and recovers from a corrupt primary');
  assert.equal(await digestAt(next, changed.path), replacement.hash);
  assert.equal(await digestAt(next, addition.path), addition.hash);
  assert.equal(await next.evaluate(async url => (await fetch(url)).status, removed.path), 404);
  assert.equal(await digestAt(previous, changed.path), changed.hash, 'Open page keeps its old artwork');
  assert.equal(await digestAt(previous, removed.path), removed.hash, 'Removed artwork remains readable by the old page');
  await checkPlayback(next);
  report.upgrade = {newOrChanged: 2, retried: 1, removed: 1, oldMatchPreserved: true,
    oldReleaseOpenedBetweenRetries: true};
  const changeStart = mirrorLog.length;
  current = packagePath;
  const changedPackTab = await context.newPage();
  await changedPackTab.goto(gameURL, {waitUntil:'domcontentloaded'});
  const retryPackage = changedPackTab.getByRole('button', {name:/重试|重新/});
  await retryPackage.waitFor();
  assert.equal(await changedPackTab.locator('.stage .seat').count(), 0);
  assert.deepEqual([...new Set(blobRequestsSince(changeStart).map(r => r.resource))].sort(),
    [newIndex.hash, newArchive.hash].map(blobPath).sort(), 'A character update requests only its index and one ZIP');
  assert.equal(await digestAt(next, oldArchive), fixture.original.sha256, 'Running tabs retain their character after an interrupted update');
  assert.equal(await digestAt(next,indexURL), sha256(oldIndex));
  const resumeAt = mirrorLog.length;
  damagePackage = false;
  await retryPackage.click();
  await gameReady(changedPackTab);
  assert.deepEqual(blobRequestsSince(resumeAt).map(r => r.resource),[blobPath(newArchive.hash)],
    'Retry reuses the verified catalog and all unchanged packages');
  assert.equal(await digestAt(changedPackTab,newArchive.path),fixture.pack.sha256);
  assert.equal(await digestAt(changedPackTab,indexURL),newIndex.hash);
  assert.equal(await changedPackTab.evaluate(async url => (await fetch(url)).status,oldArchive),404);
  const released = await changedPackTab.evaluate(async url => (await fetch(url)).json(),indexURL);
  assert.equal(released.characters.find(c => c.id==='caiyp').packageRef.version,fixture.pack.version);
  assert.equal(released.rulesDigest,JSON.parse(oldIndex).rulesDigest);
  const warmPackageAt = mirrorLog.length;
  await changedPackTab.reload({waitUntil:'domcontentloaded'});
  await gameReady(changedPackTab);
  assert.deepEqual(mirrorLog.slice(warmPackageAt),[], 'Reloading an installed character update needs no mirror');
  report.characterUpdate = {character:'caiyp',previous:fixture.original.version,current:fixture.pack.version,
    characters:released.characters.length,archives:allPackages,unchangedArchives:allPackages-1,
    downloadedObjects:2, downloadedBytes:newIndex.bytes + newArchive.bytes + 56, resumeObjects:1,
    warmObjects:0, oldTabPreserved:true, rulesDigestUnchanged:true};
  // If neither route has the HTML's exact release, it cannot install media.
  const unavailableStart = mirrorLog.length;
  current = manifestPath(Buffer.from('unpublished release'));
  const unavailable = await context.newPage();
  await unavailable.goto(gameURL, {waitUntil: 'domcontentloaded'});
  await unavailable.getByRole('button', {name: /重试|重新/}).waitFor();
  assert.match(await unavailable.locator('#art-detail').innerText(), /GitHub/);
  assert.deepEqual(blobRequestsSince(unavailableStart), [], 'No media download starts without a verified manifest');
  assert.equal(await digestAt(next, changed.path), replacement.hash);
  await unavailable.close();
  assert.equal(requests.some(url => url.startsWith('/_art/blobs/')), false, 'No indexed object needed the origin until the dedicated fallback scenario');

  async function checkFallback(release, expectedMirrors, expectedOrigin, localFirst = false) {
    const start = mirrorLog.length;
    const fromOrigin = requests.length;
    current = release.url;
    const page = await context.newPage();
    if (localFirst) {
      // Exercise pages that explicitly prefer the bundle, including old Baota builds.
      await page.addInitScript(() => {
        const post = ServiceWorker.prototype.postMessage;
        ServiceWorker.prototype.postMessage = function (message, ...args) {
          const adapted = message?.type === 'prepare-art' ? {...message, delivery:'local-v1'} : message;
          return post.call(this, adapted, ...args);
        };
      });
    }
    await page.goto(gameURL, {waitUntil:'domcontentloaded'});
    await gameReady(page);
    assert.equal(await digestAt(page, release.entry.path), release.entry.hash);
    assert.deepEqual(blobRequestsSince(start), expectedMirrors.map(name => ({name, event:'blob', resource:blobPath(release.entry.hash)})));
    assert.deepEqual(requests.slice(fromOrigin).filter(url => url.startsWith('/_art/')), expectedOrigin);
    const warmMirror = mirrorLog.length, warmOrigin = requests.length;
    await page.reload({waitUntil:'domcontentloaded'});
    await gameReady(page);
    assert.deepEqual(mirrorLog.slice(warmMirror), []);
    assert.deepEqual(requests.slice(warmOrigin).filter(url => url.startsWith('/_art/')), []);
    await page.close();
  }
  await checkFallback(originDown, ['fast'], [originDown.url], true);
  report.sameOrigin503FallsBackToGitHub = 'fast';
  await checkFallback(primaryDown, ['slow'], []);
  report.fastMirror503UsesNextVerifiedMirror = 'slow';
  await checkFallback(allMirrorsDown, [], [allMirrorsDown.url, blobPath(allMirrorsDown.entry.hash)]);
  report.allMirrorManifests503UseBundledOrigin = 'one changed object';
  await checkFallback(primaryObjectDown, ['fast', 'slow'], []);
  report.fastMirrorObject503UsesNextVerifiedMirror = 'slow';

  // Warm the browser with a worker that has the previous URL and no origin fallback.
  current = primaryObjectDown.url;
  legacyPage = true;
  const upgradedPage = await context.newPage();
  await upgradedPage.goto(gameURL, {waitUntil:'domcontentloaded'});
  await gameReady(upgradedPage);
  const controller = () => upgradedPage.evaluate(() => navigator.serviceWorker.controller?.scriptURL);
  assert.equal(await controller(), base + '/art-worker.js?delivery=github-v1');

  legacyPage = false;
  current = afterWorkerUpgrade.url;
  const upgradeOriginStart = requests.length;
  const upgradeMirrorStart = mirrorLog.length;
  await upgradedPage.reload({waitUntil:'domcontentloaded'});
  await gameReady(upgradedPage);
  assert.equal(await controller(), base + '/art-worker.js?delivery=github-v1&v=' + revision);
  assert.equal(await digestAt(upgradedPage, afterWorkerUpgrade.entry.path), afterWorkerUpgrade.entry.hash);
  assert.deepEqual(blobRequestsSince(upgradeMirrorStart), []);
  assert.deepEqual(requests.slice(upgradeOriginStart).filter(url => url.startsWith('/_art/')),
    [afterWorkerUpgrade.url, blobPath(afterWorkerUpgrade.entry.hash)]);
  await upgradedPage.close();
  report.workerUpgradeWithMirror404 = {newWorkerActive: true, originObjects: 1};

  current = outageManifest;
  const outageOriginStart = requests.length;
  const outageMirrorStart = mirrorLog.length;
  const outagePage = await context.newPage();
  await outagePage.goto(gameURL, {waitUntil:'domcontentloaded'});
  await gameReady(outagePage);
  assert.deepEqual(requests.slice(outageOriginStart).filter(url => outageObjects.has(url)).sort(), [...outageObjects].sort());
  const mirrorAttempts = blobRequestsSince(outageMirrorStart);
  assert.deepEqual(mirrorAttempts.filter(event => preOutageObjects.has(event.resource)).map(event => event.name),
    ['fast', 'fast', 'fast', 'fast'], 'The preferred mirror works before the sustained outage');
  const failed = mirrorAttempts.filter(event => outageObjects.has(event.resource));
  assert.ok(failed.length > 0 && failed.length <= 4 * 2,
    'At most one attempt per failing mirror and concurrent lane, not per object: ' + failed.length);
  for (const entry of persistentOutage) assert.equal(await digestAt(outagePage, entry.path), entry.hash);
  await outagePage.close();
  report.persistentMirror503 = {failedMirrorRequests: failed.length, originObjects: outageObjects.size};

  assert.ok(blobRequestsSince(0).every(record => ['fast', 'slow'].includes(record.name)),
    'Unverified, non-CORS and HTML mirrors are never used for media');
  assert.deepEqual([...privateHeadersSent], [], 'Remote mirrors receive no game-site credentials or referrer');
  assert.deepEqual(requests.filter(url => /^\/(?:assets|admin\/media)\//.test(url)), [], 'No plaintext media requests reached the server');
  assert.deepEqual(pageErrors, []);
  report.plaintextRequests = 0;
  await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
} finally {
  releaseLast();
  await context?.close();
  await Promise.all([server, ...mirrors].filter(host => host.listening).map(host => {
    host.closeAllConnections();
    return new Promise(resolve => host.close(resolve));
  }));
  const actualProfile = await realpath(profile);
  assert.equal(path.dirname(actualProfile), tempRoot);
  assert.ok(path.basename(actualProfile).startsWith('mrs-art-check-'));
  await rm(actualProfile, {recursive: true, force: true, maxRetries: 3, retryDelay: 250});
}
