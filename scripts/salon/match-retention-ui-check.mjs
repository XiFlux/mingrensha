import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const base = process.env.SALON_URL ?? 'http://127.0.0.1:5180/';
const table = new URL('?mode=demo6&seed=47', base).href;
const lobby = new URL('?mode=codex', base).href;
const browser = await chromium.launch(process.env.PW_CHROMIUM_EXECUTABLE_PATH
  ? {executablePath: process.env.PW_CHROMIUM_EXECUTABLE_PATH}
  : {channel: process.platform === 'win32' ? 'msedge' : 'chromium'});
const context = await browser.newContext({reducedMotion: 'reduce'});
await context.route('**/api/**', route => route.fulfill({status: 404}));

// Only inspect keys: each snapshot can contain the installed package's media blobs.
function matchKeys(page) {
  return page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('mrs-role-packages-v2', 2);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise((resolve, reject) => {
        const request = db.transaction('matches').objectStore('matches').getAllKeys();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    } finally { db.close(); }
  });
}

async function waitKeys(page, expected) {
  const deadline = Date.now() + 15_000;
  do {
    const observed = await matchKeys(page);
    if (observed.join() === [...expected].sort().join()) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  } while (Date.now() < deadline);
  assert.deepEqual(await matchKeys(page), [...expected].sort());
}

async function snapshot(page, used) {
  await page.waitForFunction(used => {
    const state = JSON.parse(sessionStorage.getItem('mrs.local.match.v2.state') ?? 'null');
    return state?.state.mulligan?.used === used && document.querySelector('.opening-hand-count')?.textContent === (5 - used) + '/5';
  }, used);
  return page.evaluate(() => {
    const {id, state} = JSON.parse(sessionStorage.getItem('mrs.local.match.v2.state'));
    return {id, hand: state.players[0].hand.map(card => card.id), used: state.mulligan.used};
  });
}

async function openTable(owner = context) {
  const page = await owner.newPage();
  await page.goto(table);
  await page.getByRole('button', {name: '刷牌'}).waitFor();
  return page;
}

async function quitCopy(source, expected) {
  // Restore a copied session using the browser's own opener clone and reload pathways.
  const owner = source.context();
  await owner.route('**/__copy_match', route => route.fulfill({contentType: 'text/html', body: '<title>Copy</title>'}));
  const copyPromise = owner.waitForEvent('page');
  await source.evaluate(() => { window.open('/__copy_match', '_blank'); });
  const copy = await copyPromise;
  await copy.waitForURL('**/__copy_match');
  await copy.evaluate(url => history.replaceState(null, '', url), table);
  await copy.reload();
  assert.deepEqual(await snapshot(copy, expected.used), expected);
  await copy.getByRole('button', {name: '保留手牌'}).click();
  await copy.getByRole('button', {name: '设置', exact: true}).click();
  await copy.getByRole('button', {name: '主菜单', exact: true}).click();
  await copy.locator('[data-screen="menu"]').waitFor();
  await copy.close();
}

try {
  const closed = [];
  for (let i = 0; i < 3; i++) {
    const page = await openTable();
    closed.push((await snapshot(page, 0)).id);
    await waitKeys(page, closed);
    await page.close();
  }
  const [one, two] = await Promise.all([openTable(), openTable()]);
  await Promise.all([one, two].map(page => page.getByRole('button', {name: '刷牌'}).click()));
  await snapshot(two, 1);
  await two.getByRole('button', {name: '刷牌'}).click();
  const [a, b] = await Promise.all([snapshot(one, 1), snapshot(two, 2)]);
  const live = [a.id, b.id];
  assert.equal(new Set([...closed, ...live]).size, 5);
  await waitKeys(one, [...closed, ...live]);

  // window.open clones the opener's sessionStorage. A fresh navigation must leave the source intact.
  const popupPromise = context.waitForEvent('page');
  await one.evaluate(url => { window.open(url, '_blank'); }, lobby);
  const popup = await popupPromise;
  await popup.getByRole('heading', {name: '名人图鉴'}).waitFor();
  assert.equal(await popup.evaluate(() => sessionStorage.getItem('mrs.local.match.v2')), null);
  await waitKeys(popup, [...closed, ...live]);
  await popup.close();

  await quitCopy(one, a);
  await waitKeys(one, [...closed, ...live]);

  const cleaner = await context.newPage();
  // Advance only the cleanup tab's wall clock; both real table tabs stay alive and asleep as usual.
  const now = Date.now();
  await cleaner.addInitScript(({time}) => { Date.now = () => time; }, {time: now + 3 * 60_000});
  await cleaner.goto(lobby);
  await cleaner.getByRole('heading', {name: '名人图鉴'}).waitFor();
  await waitKeys(cleaner, live);
  await Promise.all([one.reload(), two.reload()]);
  assert.deepEqual(await Promise.all([snapshot(one, 1), snapshot(two, 2)]), [a, b]);
  await waitKeys(cleaner, live);
  console.log('Three closed tables reclaimed; two same-seed tables resumed their own hands and redraw counts.');

  // A snapshot from an older version has no lease. Discover it first, then exercise its upgrade grace.
  const old = 'offline-old-client-0';
  await cleaner.evaluate(id => new Promise((resolve, reject) => {
    const request = indexedDB.open('mrs-role-packages-v2', 2);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('matches', 'readwrite');
      tx.objectStore('matches').put({id, media: [], skins: {}});
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
    request.onerror = () => reject(request.error);
  }), old);
  await cleaner.reload();
  await cleaner.waitForFunction(id => !!localStorage.getItem('mrs.local.match.lease.' + id), old);
  await waitKeys(cleaner, [...live, old]);
  const later = await context.newPage();
  await later.addInitScript(({time}) => { Date.now = () => time; }, {time: now + 8 * 24 * 60 * 60_000});
  await later.goto(lobby);
  await later.getByRole('heading', {name: '名人图鉴'}).waitFor();
  await waitKeys(later, live);
  console.log('An unclaimed legacy snapshot received a grace period and expired; active tables survived.');

  const fallback = await browser.newContext({reducedMotion: 'reduce'});
  await fallback.route('**/api/**', route => route.fulfill({status: 404}));
  await fallback.addInitScript(() => Object.defineProperty(navigator, 'locks', {value: undefined}));
  const orphan = await openTable(fallback);
  const orphanId = (await snapshot(orphan, 0)).id;
  await waitKeys(orphan, [orphanId]);
  await orphan.close();
  const survivor = await openTable(fallback);
  const survivorSave = await snapshot(survivor, 0);
  const survivorId = survivorSave.id;
  await quitCopy(survivor, survivorSave);
  await waitKeys(survivor, [orphanId, survivorId]);
  const fallbackNow = Date.now() + 8 * 24 * 60 * 60_000;
  await survivor.evaluate(time => {
    Date.now = () => time;
    window.dispatchEvent(new PageTransitionEvent('pageshow'));
  }, fallbackNow);
  const fallbackCleaner = await fallback.newPage();
  await fallbackCleaner.addInitScript(time => { Date.now = () => time; }, fallbackNow);
  await fallbackCleaner.goto(lobby);
  await fallbackCleaner.getByRole('heading', {name: '名人图鉴'}).waitFor();
  await waitKeys(fallbackCleaner, [survivorId]);
  console.log('Without Web Locks the seven-day fallback removed the closed table and retained the renewed table.');
} finally {
  await browser.close();
}
