import assert from 'node:assert/strict';
import { createCipheriv, createHash, randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const repo = fileURLToPath(new URL('../', import.meta.url));
const dist = path.join(repo, 'dist');
const output = path.join(repo, 'output/playwright/art-cache');
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const blobPath = hash => '/_art/blobs/' + hash + '.bin';
const manifestPath = bytes => '/_art/manifests/' + sha256(bytes) + '.json';

const html = await readFile(path.join(dist, 'index.html'), 'utf8');
const adminHTML = await readFile(path.join(dist, 'admin/index.html'), 'utf8');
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
function newJPEG(name, suffix) {
  const plain = Buffer.concat([imageBytes, Buffer.from(suffix)]);
  const hash = sha256(plain);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(manifest.key, 'base64'), iv);
  const packed = Buffer.concat([iv, cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
  overrides.set(blobPath(hash), packed);
  return {path: name, mime: changed.mime, bytes: plain.length, hash};
}

const replacement = newJPEG(changed.path, 'changed');
const addition = newJPEG('/assets/testing/new-card.jpg', 'added');
const updated = {...manifest, files: [
  replacement, ...manifest.files.filter(file => file !== removed && file !== changed), addition,
]};
const updatedBytes = Buffer.from(JSON.stringify(updated));
const updatedPath = manifestPath(updatedBytes);
overrides.set(updatedPath, updatedBytes);

const requests = [];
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
const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const pathname = new URL(req.url, 'http://localhost').pathname;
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
    let bytes;
    if (pathname === '/' || pathname === '/admin/') {
      res.setHeader('Content-Type', 'text/html');
      bytes = (pathname === '/' ? html : adminHTML).replace(originalPath, current);
    } else {
      const file = path.resolve(dist, '.' + decodeURIComponent(pathname));
      assert.ok(file.startsWith(dist + path.sep));
      bytes = overrides.get(pathname) ?? await readFile(file);
      res.setHeader('Content-Type', mime[path.extname(file)] ?? 'application/octet-stream');
    }
    if (pathname === heldBlob) await lastObjectGate;
    if (pathname === blobPath(addition.hash) && corrupt) bytes = bytes.subarray(0, bytes.length - 1);
    res.end(bytes);
  } catch {
    res.writeHead(404);
    res.end();
  }
});

function blobsSince(offset) {
  return requests.slice(offset).filter(item => item.startsWith('/_art/blobs/')).sort();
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
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const gameURL = base + '/?mode=demo6';
  context = await launch();
  const first = await context.newPage();
  await first.goto(gameURL, {waitUntil: 'domcontentloaded'});
  await first.waitForFunction(() => {
    const bar = document.querySelector('#art-progress');
    return bar && bar.value > 0 && bar.value < bar.max;
  });
  await first.getByRole('progressbar').waitFor();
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
  assert.deepEqual(blobsSince(0), objects.map(blobPath).sort(), 'Two simultaneous cold opens share every download');
  await checkPlayback(first);
  report.firstInstall = {simultaneousTabs: 2, paths: manifest.files.length, blobs: objects.length,
    downloadBytes: manifest.files.filter((f,i,a) => a.findIndex(other => other.hash === f.hash) === i)
      .reduce((total, file) => total + file.bytes + 28, 0)};
  await context.close();
  context = undefined;

  const warmStart = requests.length;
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
  assert.deepEqual(blobsSince(warmStart), [], 'Restart and admin share persisted artwork');
  report.repeatVisit = {blobs: 0, browserRestart: true, imageDecoded: true, videoRange: 206, apiResponses: counters};

  const upgradeStart = requests.length;
  current = updatedPath;
  const next = await context.newPage();
  await next.goto(gameURL, {waitUntil: 'domcontentloaded'});
  const retry = next.getByRole('button', {name: /重试|重新/});
  await retry.waitFor();
  assert.equal(await next.locator('.stage .seat').count(), 0);
  assert.deepEqual(blobsSince(upgradeStart), [blobPath(replacement.hash), blobPath(addition.hash)].sort(),
    'Upgrade transfers only changed and added files');
  assert.equal(await digestAt(previous, changed.path), changed.hash, 'Failed upgrade preserves the open match');
  await next.screenshot({path: path.join(output, 'interrupted-update.png'), animations: 'disabled'});

  const oldStart = requests.length;
  current = originalPath;
  const oldTab = await context.newPage();
  await oldTab.goto(gameURL, {waitUntil: 'domcontentloaded'});
  await gameReady(oldTab);
  assert.equal(await digestAt(oldTab, changed.path), changed.hash);
  assert.deepEqual(blobsSince(oldStart), [], 'Opening the old release reuses the installed files');
  await oldTab.close();

  const retryStart = requests.length;
  current = updatedPath;
  corrupt = false;
  await retry.click();
  await gameReady(next);
  assert.deepEqual(blobsSince(retryStart), [blobPath(addition.hash)], 'Retry only fetches the failed object');
  assert.equal(await digestAt(next, changed.path), replacement.hash);
  assert.equal(await digestAt(next, addition.path), addition.hash);
  assert.equal(await next.evaluate(async url => (await fetch(url)).status, removed.path), 404);
  assert.equal(await digestAt(previous, changed.path), changed.hash, 'Open page keeps its old artwork');
  assert.equal(await digestAt(previous, removed.path), removed.hash, 'Removed artwork remains readable by the old page');
  await checkPlayback(next);
  report.upgrade = {newOrChanged: 2, retried: 1, removed: 1, oldMatchPreserved: true,
    oldReleaseOpenedBetweenRetries: true};
  assert.deepEqual(requests.filter(url => /^\/(?:assets|admin\/media)\//.test(url)), [], 'No plaintext media requests reached the server');
  assert.deepEqual(pageErrors, []);
  report.plaintextRequests = 0;
  await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
} finally {
  releaseLast();
  await context?.close();
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
  const actualProfile = await realpath(profile);
  assert.equal(path.dirname(actualProfile), tempRoot);
  assert.ok(path.basename(actualProfile).startsWith('mrs-art-check-'));
  await rm(actualProfile, {recursive: true, force: true, maxRetries: 3, retryDelay: 250});
}
