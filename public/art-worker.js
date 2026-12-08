// Only packaged media is handled here. The HTML pins a manifest for each page.
importScripts('/art-sources-v1.js');
const manifestPath = /^\/_art\/manifests\/([a-f0-9]{64})\.json$/;
const hexHash = /^[a-f0-9]{64}$/;
const inMemory = new Map();
let database;

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function openDatabase() {
  if (!database) {
    const request = indexedDB.open('mingrensha-art-v1', 1);
    request.onupgradeneeded = () => {
      for (const name of ['objects', 'manifests', 'pages', 'state']) request.result.createObjectStore(name);
    };
    database = requestResult(request).catch(error => {
      database = undefined;
      throw error;
    });
  }
  return database;
}

async function read(store, key) {
  const db = await openDatabase();
  return requestResult(db.transaction(store).objectStore(store).get(key));
}

async function allKeys(store) {
  const db = await openDatabase();
  return requestResult(db.transaction(store).objectStore(store).getAllKeys());
}

async function write(stores, enqueue) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, 'readwrite');
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || new Error('本地资源写入中断'));
    enqueue(tx);
  });
}

async function sha256(bytes) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
    n => n.toString(16).padStart(2, '0')).join('');
}

// Limit time without incoming bytes, including the wait for response headers.
// A slow connection that is making progress can finish a large video.
async function download(path, limit, {report = () => {}, idleMs = 45000, deadlineMs} = {}) {
  const controller = new AbortController();
  let timer;
  const watchdog = () => {
    clearTimeout(timer);
    timer = setTimeout(() => controller.abort(), idleMs);
  };
  const deadline = deadlineMs && setTimeout(() => controller.abort(), deadlineMs);
  watchdog();
  try {
    const response = await fetch(path, {signal: controller.signal, mode: 'cors', credentials: 'omit',
      referrerPolicy: 'no-referrer', cache: 'no-store'});
    if (!response.ok || !response.body) throw new Error('下载失败（HTTP ' + response.status + '），请重试');
    const reader = response.body.getReader();
    const chunks = [];
    let length = 0;
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      watchdog();
      length += value.byteLength;
      if (length > limit) throw new Error('资源大小与版本清单不符');
      chunks.push(value);
      report(value.byteLength);
    }
    const result = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
      result.set(chunk, offset);
      offset += chunk.length;
    }
    return result;
  } finally {
    clearTimeout(timer);
    clearTimeout(deadline);
    controller.abort();
  }
}

async function verifiedManifest(url, version, options) {
  const bytes = await download(url, 8 * 1024 * 1024, options);
  if (await sha256(bytes) !== version) throw new Error('资源清单校验失败，请刷新页面重试');
  return bytes;
}

async function scanMirrors(version, port) {
  const candidates = artSources(version);
  port.postMessage({type: 'scan', count: candidates.length});
  const probes = await Promise.allSettled(candidates.map(async source => {
    const start = performance.now();
    const bytes = await verifiedManifest(source.base + 'manifest.json', version, {deadlineMs: 5000});
    return {source, bytes, elapsed: performance.now() - start};
  }));
  const valid = probes.filter(result => result.status === 'fulfilled').map(result => result.value);
  valid.sort((a, b) => a.elapsed - b.elapsed);
  if (!valid.length) throw new Error('所有 GitHub 下载线路均未取得有效的本版资源清单，请检查网络后重试');
  return {bytes: valid[0].bytes, sources: valid.map(result => result.source)};
}

async function scanOrigin(version) {
  const bytes = await verifiedManifest('/_art/manifests/' + version + '.json', version, {deadlineMs: 5000});
  return {bytes, sources: [{base: '/_art/', name: '游戏服务器', idleMs: 45000}]};
}

function getArtRoute(version, port, github) {
  const mirror = () => scanMirrors(version, port);
  const origin = () => scanOrigin(version);
  const [primary, secondary] = github ? [mirror, origin] : [origin, mirror];
  let selection, fallback;
  const trySecondary = () => (fallback ??= secondary());
  const select = async () => {
    try {
      return {...await primary(), trySecondary};
    } catch (first) {
      try {
        return await trySecondary();
      } catch (second) {
        throw new Error('GitHub 下载线路和游戏服务器均未取得有效的本版资源清单。' + first.message + '；' + second.message);
      }
    }
  };
  return () => (selection ??= select());
}

function parseManifest(bytes) {
  const manifest = JSON.parse(new TextDecoder().decode(bytes));
  if (manifest.schema !== 1 || !Array.isArray(manifest.files) || atob(manifest.key).length !== 32) {
    throw new Error('资源清单格式不兼容，请刷新页面重试');
  }
  const paths = new Set();
  for (const entry of manifest.files) {
    if (!entry.path.startsWith('/assets/') || new URL(entry.path, self.location.origin).pathname !== entry.path ||
        paths.has(entry.path) || !hexHash.test(entry.hash) || !Number.isSafeInteger(entry.bytes) ||
        entry.bytes < 0 || typeof entry.mime !== 'string') throw new Error('无效的美术资源清单');
    paths.add(entry.path);
  }
  return manifest;
}

function importKey(manifest) {
  return crypto.subtle.importKey('raw', Uint8Array.from(atob(manifest.key), c => c.charCodeAt(0)),
    'AES-GCM', false, ['decrypt']);
}

function decrypt(key, packed) {
  return crypto.subtle.decrypt({name: 'AES-GCM', iv: packed.subarray(0, 12)}, key, packed.subarray(12));
}

function objectId(manifest, entry) {
  return manifest.key + '/' + entry.hash;
}

async function loadObject(entry, key, route, progress, notify, port) {
  // Progress counts each byte position once, including when a partial transfer switches mirrors.
  let furthest = 0;
  let lastError;
  const tried = new Set();
  async function downloadFrom(sources) {
    for (;;) {
      // Stay on the last verified source across objects and concurrent lanes.
      const source = [route.preferred, ...sources].find(candidate => !tried.has(candidate.base));
      if (!source) return;
      tried.add(source.base);
      let received = 0;
      try {
        const packed = await download(source.base + 'blobs/' + entry.hash + '.bin', entry.bytes + 28, {
          idleMs: source.idleMs ?? 12000,
          report(size) {
            received += size;
            if (received > furthest) {
              progress.loaded += received - furthest;
              furthest = received;
              notify(false);
            }
          },
        });
        if (packed.length !== entry.bytes + 28 || await sha256(await decrypt(key, packed)) !== entry.hash) {
          throw new Error('资源内容校验失败');
        }
        // A slow result from an older lane cannot undo a newer failover.
        if (route.preferred !== source && tried.has(route.preferred.base)) {
          route.preferred = source;
          port.postMessage({type: 'source', name: source.name});
        }
        return packed;
      } catch (error) {
        lastError = error;
      }
    }
  }
  const packed = await downloadFrom(route.sources);
  if (packed) return packed;
  if (route.trySecondary) {
    try {
      const {sources} = await route.trySecondary();
      const backup = await downloadFrom(sources);
      if (backup) return backup;
    } catch {
      // The final object download error is more specific than an absent backup manifest.
    }
  }
  throw lastError;
}

async function installObjects(manifest, port, getRoute) {
  const stored = new Set(await allKeys('objects'));
  const missing = manifest.files.filter(entry => {
    const id = objectId(manifest, entry);
    if (stored.has(id)) return false;
    stored.add(id);
    return true;
  });
  const key = await importKey(manifest);
  const progress = {type: 'progress', completed: 0, total: missing.length, loaded: 0,
    totalBytes: missing.reduce((sum, entry) => sum + entry.bytes + 28, 0)};
  let lastUpdate = 0;
  function notify(force) {
    const now = performance.now();
    if (force || now - lastUpdate >= 100) {
      port.postMessage(progress);
      lastUpdate = now;
    }
  }
  notify(true);
  if (!missing.length) return;
  const selection = await getRoute();
  const route = {...selection, preferred: selection.sources[0]};
  port.postMessage({type: 'source', name: route.preferred.name});
  let next = 0;
  let failure;
  async function lane() {
    while (!failure && next < missing.length) {
      const entry = missing[next++];
      try {
        const packed = await loadObject(entry, key, route, progress, notify, port);
        await write(['objects'], tx => tx.objectStore('objects').put(packed, objectId(manifest, entry)));
        progress.completed++;
        notify(true);
      } catch (error) {
        failure ??= error;
      }
    }
  }
  await Promise.all(Array.from({length: Math.min(4, missing.length)}, lane));
  if (failure) throw failure;
}

// Only prune after a complete install, retaining every manifest used by a live tab.
async function prune(currentVersion) {
  const clients = await self.clients.matchAll({type: 'window', includeUncontrolled: true});
  const live = new Set(clients.map(client => client.id));
  const db = await openDatabase();
  const pages = db.transaction('pages').objectStore('pages');
  const [ids, versions] = await Promise.all([requestResult(pages.getAllKeys()), requestResult(pages.getAll())]);
  const keep = new Set([currentVersion]);
  const pending = await read('state', 'pending');
  if (pending) keep.add(pending);
  ids.forEach((id, i) => { if (live.has(id)) keep.add(versions[i]); });
  const references = new Set();
  for (const version of keep) {
    const manifest = await read('manifests', version);
    for (const file of manifest?.files || []) references.add(objectId(manifest, file));
  }
  const [manifests, objects] = await Promise.all([allKeys('manifests'), allKeys('objects')]);
  await write(['pages', 'manifests', 'objects'], tx => {
    for (const id of ids) if (!live.has(id)) tx.objectStore('pages').delete(id);
    for (const version of manifests) if (!keep.has(version)) {
      tx.objectStore('manifests').delete(version);
      inMemory.delete(version);
    }
    for (const id of objects) if (!references.has(id)) tx.objectStore('objects').delete(id);
  });
}

async function prepare(clientId, version, port, github) {
  const getRoute = getArtRoute(version, port, github);
  let manifest = await read('manifests', version);
  let pending = await read('state', 'pending');
  if (!manifest) {
    const {bytes} = await getRoute();
    manifest = parseManifest(bytes);
    // A visit to the existing release must preserve the verified part of an interrupted update.
    pending = version;
    await write(['manifests', 'state'], tx => {
      tx.objectStore('manifests').put(manifest, version);
      tx.objectStore('state').put(version, 'pending');
    });
  }
  await installObjects(manifest, port, getRoute);
  // A previously bound page can continue reading the old version until this commits.
  await write(['pages', 'state'], tx => {
    tx.objectStore('pages').put(version, clientId);
    if (pending === version) tx.objectStore('state').delete('pending');
  });
  port.postMessage({type: 'ready'});
  await prune(version).catch(error => console.warn('未能清理旧版美术资源', error));
}

self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
let queue = Promise.resolve();
self.addEventListener('message', event => {
  const port = event.ports[0];
  const version = manifestPath.exec(event.data?.manifest)?.[1];
  if (event.data?.type !== 'prepare-art' || !port || !event.source?.id || !version) return;
  // Another tab can be downloading its first large pack over a slow connection.
  const waiting = setInterval(() => port.postMessage({type: 'pending'}), 30000);
  const run = () => {
    clearInterval(waiting);
    return prepare(event.source.id, version, port, event.data.delivery === 'github-v1');
  };
  queue = queue.then(() => self.navigator.locks ? self.navigator.locks.request('mingrensha-art-install', run) : run())
    .catch(error => {
      const message = error?.name === 'QuotaExceededError' ? '浏览器存储空间不足，请释放空间后重试' :
        error?.name === 'OperationError' ? '资源解密校验失败，请重试' :
        error?.name === 'AbortError' ? '资源下载超时，请检查连接后重试' : (error?.message || '美术资源准备失败');
      port.postMessage({type: 'error', message});
    }).finally(() => {
      clearInterval(waiting);
      port.close();
    });
  event.waitUntil(queue);
});

async function indexFor(version) {
  if (!inMemory.has(version)) {
    const manifest = await read('manifests', version);
    if (!manifest) throw new Error('本地资源清单缺失');
    inMemory.set(version, {manifest, key: await importKey(manifest),
      entries: new Map(manifest.files.map(file => [file.path, file]))});
  }
  return inMemory.get(version);
}

// Keep a small working set so repeated video range reads do not decrypt the whole file each time.
const decoded = new Map();
let decodedSize = 0;
async function localBytes(index, entry) {
  const id = objectId(index.manifest, entry);
  if (decoded.has(id)) {
    const value = decoded.get(id);
    decoded.delete(id);
    decoded.set(id, value);
    return value;
  }
  const packed = await read('objects', id);
  if (!packed) throw new Error('本地资源已被清除，请刷新补齐');
  let bytes;
  try {
    bytes = await decrypt(index.key, packed);
  } catch {
    await write(['objects'], tx => tx.objectStore('objects').delete(id));
    throw new Error('本地资源损坏，请刷新补齐');
  }
  const budget = 24 * 1024 * 1024;
  if (!decoded.has(id) && bytes.byteLength <= budget) {
    while (decodedSize + bytes.byteLength > budget) {
      const oldest = decoded.keys().next().value;
      decodedSize -= decoded.get(oldest).byteLength;
      decoded.delete(oldest);
    }
    decoded.set(id, bytes);
    decodedSize += bytes.byteLength;
  }
  return bytes;
}

function byteRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header.trim());
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(size - Number(match[2]), 0);
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return start <= end && start < size ? {start, end} : null;
}

async function serve(request, clientId, path) {
  const version = await read('pages', clientId);
  // Old releases, portable packages and development pages do not register a manifest.
  if (!version) return fetch(request);
  const index = await indexFor(version);
  const entry = index.entries.get(path);
  if (!entry) return new Response(null, {status: 404});
  const headers = new Headers({'Content-Type': entry.mime, 'Content-Length': String(entry.bytes),
    'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'});
  const range = request.headers.get('Range');
  if (range) {
    const part = byteRange(range, entry.bytes);
    if (!part) return new Response(null, {status: 416, headers: {'Content-Range': 'bytes */' + entry.bytes}});
    headers.set('Content-Range', 'bytes ' + part.start + '-' + part.end + '/' + entry.bytes);
    headers.set('Content-Length', String(part.end - part.start + 1));
    const body = request.method === 'HEAD' ? null : new Uint8Array(await localBytes(index, entry), part.start, part.end - part.start + 1);
    return new Response(body, {status: 206, headers});
  }
  return new Response(request.method === 'HEAD' ? null : await localBytes(index, entry), {headers});
}

// Server releases stage verified public media by content hash before switching the local manifest.
async function serveReleaseResource(request, digest, fallback = () => fetch(request)) {
  const stored = await caches.match('/_mrs-releases/objects/' + digest, {cacheName: 'mrs-published-releases-v1'});
  if (!stored) return fallback();
  const headers = new Headers(stored.headers);
  headers.set('Accept-Ranges', 'bytes');
  headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  headers.set('ETag', '"' + digest + '"');
  headers.set('X-Content-Type-Options', 'nosniff');
  if (request.headers.get('If-None-Match') === headers.get('ETag')) return new Response(null, {status: 304, headers});
  const range = request.headers.get('Range');
  if (!range) return new Response(request.method === 'HEAD' ? null : stored.body, {headers});
  const size = Number(headers.get('Content-Length'));
  const part = byteRange(range, size);
  if (!part) return new Response(null, {status: 416, headers: {'Content-Range': 'bytes */' + size}});
  headers.set('Content-Range', 'bytes ' + part.start + '-' + part.end + '/' + size);
  headers.set('Content-Length', String(part.end - part.start + 1));
  const body = request.method === 'HEAD' ? null : (await stored.blob()).slice(part.start, part.end + 1);
  return new Response(body, {status: 206, headers});
}

self.addEventListener('fetch', event => {
  const {request, clientId} = event;
  if (!clientId || (request.method !== 'GET' && request.method !== 'HEAD')) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const released = /^\/api\/v1\/(?:package-assets\/[a-f0-9]{64}\/|assets\/|catalog\/releases\/[^/]+\/packages\/)([a-f0-9]{64})$/.exec(url.pathname);
  if (released) {
    event.respondWith(serveReleaseResource(request, released[1]));
    return;
  }
  const path = url.pathname.replace(/^\/admin\/media\//, '/assets/');
  if (!path.startsWith('/assets/')) return;
  const historical = /^\/assets\/packages\/media\/([a-f0-9]{64})\.[a-z0-9]+$/.exec(path);
  const fromBundle = () => serve(request, clientId, path);
  const result = historical ? serveReleaseResource(request, historical[1], fromBundle) : fromBundle();
  event.respondWith(result.catch(error => new Response(error.message, {status: 503})));
});
