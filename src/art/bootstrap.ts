import './bootstrap.css';

type ArtProgress = {
  type: 'progress';
  completed: number;
  total: number;
  loaded: number;
  totalBytes: number;
};

type ArtRoute = { type: 'scan'; count: number } | { type: 'source'; name: string };
type ArtMessage = ArtProgress | ArtRoute | { type: 'pending' | 'ready' } | { type: 'error'; message: string };

// The build selects the preferred route. The worker can fall back to the other.
const delivery = import.meta.env.VITE_MRS_ART_DELIVERY === 'local' ? 'local-v1' : 'github-v1';
const workerRevision = document.querySelector<HTMLMetaElement>('meta[name="mrs-art-worker"]')?.content;
const workerQuery = new URLSearchParams({delivery});
if (workerRevision) workerQuery.set('v', workerRevision);
// A new page must wait for the updated worker, even when the delivery mode is unchanged.
const workerPath = '/art-worker.js?' + workerQuery;
const setupTimeout = 30_000;

async function getController(): Promise<ServiceWorker> {
  if (!window.isSecureContext) {
    throw new Error('请使用 HTTPS 地址打开此站点。本地测试可使用 localhost。');
  }
  if (!('serviceWorker' in navigator) || !window.indexedDB) {
    throw new Error('请使用支持 Service Worker 和站点存储的浏览器，并允许本站保存数据。');
  }

  const service = navigator.serviceWorker;
  const expectedURL = new URL(workerPath, location.origin).href;
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => fail(new Error('资源服务启动超时，请检查网络后重试。')), setupTimeout);
    const cleanup = () => {
      clearTimeout(timer);
      service.removeEventListener('controllerchange', check);
    };
    const fail = (error: unknown) => {
      cleanup();
      reject(error);
    };
    const check = () => {
      const active = service.controller;
      if (active?.scriptURL === expectedURL) {
        cleanup();
        resolve(active);
      }
    };

    service.addEventListener('controllerchange', check);
    // An installed controller also works when a background update cannot reach the server.
    void service.register(workerPath, { scope: '/', updateViaCache: 'none' }).then(check, fail);
    check();
  });
}

function prepare(worker: ServiceWorker, manifest: string, onUpdate: (value: ArtProgress | ArtRoute) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const { port1, port2 } = new MessageChannel();
    let idleTimer: number;
    const cleanup = () => {
      clearTimeout(idleTimer);
      navigator.serviceWorker.removeEventListener('controllerchange', changed);
      port1.close();
    };
    const fail = (error: unknown) => {
      cleanup();
      reject(error);
    };
    const changed = () => {
      if (navigator.serviceWorker.controller !== worker) fail(new Error('资源服务已更新，请重试以继续准备资源。'));
    };
    const watch = () => {
      clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => fail(new Error('资源下载长时间没有进展，请检查网络和浏览器剩余空间后重试。')), 150_000);
    };
    port1.onmessage = ({ data }: MessageEvent<ArtMessage>) => {
      switch (data.type) {
        case 'pending':
          watch();
          break;
        case 'scan':
        case 'source':
        case 'progress':
          watch();
          onUpdate(data);
          break;
        case 'ready':
          cleanup();
          resolve();
          break;
        case 'error':
          fail(new Error(data.message));
          break;
      }
    };
    port1.onmessageerror = () => fail(new Error('无法读取下载进度，请重试。'));
    navigator.serviceWorker.addEventListener('controllerchange', changed);
    watch();
    try {
      if (navigator.serviceWorker.controller !== worker) changed();
      else worker.postMessage({ type: 'prepare-art', delivery, manifest }, [port2]);
    } catch (error) {
      fail(error);
    }
  });
}

function formatSize(bytes: number) {
  return bytes < 1_000_000 ? (bytes / 1_000).toFixed(0) + ' KB' : (bytes / 1_000_000).toFixed(1) + ' MB';
}

export async function startWithArt(startApp: () => Promise<unknown>): Promise<void> {
  const manifest = document.querySelector<HTMLMetaElement>('meta[name="mrs-art-manifest"]')?.content;
  const status = document.getElementById('art-status')!;
  const progress = document.getElementById('art-progress') as HTMLProgressElement;
  const detail = document.getElementById('art-detail')!;
  const retry = document.getElementById('art-retry') as HTMLButtonElement;
  let source = '';
  const onUpdate = (update: ArtProgress | ArtRoute) => {
    if (update.type === 'scan') {
      status.textContent = '正在测速，检测 ' + update.count + ' 条 GitHub 下载线路…';
      progress.removeAttribute('value');
      progress.removeAttribute('aria-valuetext');
      detail.textContent = '';
      return;
    }
    if (update.type === 'source') {
      source = update.name;
      status.textContent = '正在同步游戏资源 · ' + source;
      return;
    }
    const { completed, total, loaded, totalBytes } = update;
    const caption = total ? '正在同步游戏资源' + (source ? ' · ' + source : '') : '本地资源已就绪';
    if (status.textContent !== caption) status.textContent = caption;
    const percent = totalBytes ? Math.min(100, Math.floor(loaded / totalBytes * 100)) : 100;
    progress.max = totalBytes || 1;
    progress.value = totalBytes ? loaded : 1;
    detail.textContent = total
      ? percent + '% · ' + formatSize(loaded) + ' / ' + formatSize(totalBytes) + ' · ' + completed + ' / ' + total + ' 项'
      : '';
    progress.setAttribute('aria-valuetext', percent + '%');
  };

  let openingApp = false;
  try {
    if (manifest) {
      status.textContent = '正在检查本地资源…';
      progress.hidden = false;
      progress.removeAttribute('value');
      progress.removeAttribute('aria-valuetext');
      retry.hidden = true;
      detail.textContent = '';
      const controller = await getController();
      await prepare(controller, manifest, onUpdate);
    }
    openingApp = true;
    status.textContent = '正在打开页面…';
    await startApp();
  } catch (error) {
    status.textContent = openingApp ? '页面加载失败' : '资源准备未完成';
    detail.textContent = error instanceof Error ? error.message : '请检查网络后重试。';
    progress.hidden = true;
    retry.hidden = false;
    retry.onclick = () => {
      retry.hidden = true;
      // A failed JavaScript module import can remain cached until navigation.
      if (openingApp) location.reload();
      else void startWithArt(startApp);
    };
  }
}
