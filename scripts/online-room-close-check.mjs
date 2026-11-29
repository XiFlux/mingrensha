// Run against an isolated, same-origin game server. Registers five temporary players.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { chromium } from 'playwright';

const site = new URL(process.env.ONLINE_UI_URL ?? '');
assert(['localhost', '127.0.0.1'].includes(site.hostname), 'Use an isolated loopback fixture');
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const errors = [];
const button = (page, name) => page.getByRole('button', { name, exact: true });

async function player(index) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const credentials = { username: 'close_' + randomBytes(6).toString('hex'), password: randomBytes(20).toString('hex') };
  const registered = await ctx.request.post(new URL('/api/v1/auth/register', site).href, {
    data: { ...credentials, nickname: '关房测试' + (index + 1) },
  });
  assert.equal(registered.status(), 201);
  const login = await ctx.request.post(new URL('/api/v1/auth/login', site).href, { data: credentials });
  assert.equal(login.status(), 200);
  const page = await ctx.newPage();
  page.on('pageerror', error => errors.push(error.message));
  return page;
}

async function create(page, mode) {
  await page.getByLabel('房间玩法').selectOption(mode);
  await button(page, '创建房间').click();
  await page.waitForURL(url => url.searchParams.has('room'));
  await button(page, '准备').waitFor();
  return new URL(page.url()).searchParams.get('room');
}

async function join(page, code) {
  await page.getByLabel('房间号', { exact: true }).fill(code);
  await button(page, '加入房间').click();
  await page.waitForURL(url => url.searchParams.get('room') === code);
  await button(page, '准备').waitFor();
}

async function leave(page, mode) {
  await button(page, '离开房间').click();
  if (mode !== 'identity5') await button(page, '确认离开').click();
}

async function normalExit(page, mode) {
  // Opening or closing another seat's SSE stream can advance the room version.
  for (let attempt = 1; ; attempt++) {
    const result = page.waitForResponse(res => res.url().endsWith('/commands') && res.request().method() === 'POST');
    await leave(page, mode);
    const response = await result;
    if (response.status() === 200) break;
    assert.equal((await response.json()).error.code, 'ROOM_STALE');
    assert(attempt < 3, 'room kept changing while leaving');
  }
  await page.waitForURL(url => !url.searchParams.has('room'));
  await button(page, '创建房间').waitFor();
}

async function closeAndRetry(page, mode, code) {
  const endpoint = new URL('/api/v1/rooms/' + code + '/commands', site).href;
  let firstCommand;
  let release;
  const holdAck = new Promise(resolve => { release = resolve; });
  let firstAck;
  try {
    for (let attempt = 1; ; attempt++) {
      const arrival = Promise.withResolvers();
      await page.route(endpoint, async route => {
        try {
          firstCommand = route.request().postDataJSON();
          const response = await route.fetch();
          const body = await response.json();
          if (response.status() === 409 && body.error?.code === 'ROOM_STALE') {
            await route.fulfill({response});
            arrival.resolve(null);
            return;
          }
          assert.equal(response.status(), 200);
          arrival.resolve(body);
          // Let the real SSE close reach React before dropping the successful HTTP reply.
          await holdAck;
          await route.abort('failed');
        } catch (error) {
          arrival.reject(error);
        }
      }, {times: 1});
      await leave(page, mode);
      firstAck = await arrival.promise;
      if (firstAck) break;
      assert(attempt < 3, 'room kept changing while closing');
    }
    await button(page, '创建房间').waitFor();
    assert.deepEqual(errors, [], 'rendering the closed view');
  } finally {
    release();
  }
  // The server confirmed departure via SSE before the HTTP connection failed.
  // The hall must stay usable. Replay the original bytes through the same session
  // to verify server idempotency without asking a departed player to retry.
  await page.waitForURL(url => !url.searchParams.has('room'));
  assert.equal(await button(page,'重试原操作').count(),0);
  const session=await (await page.request.get(new URL('/api/v1/me',site).href)).json();
  const response=await page.request.post(endpoint,{headers:{'X-CSRF-Token':session.csrfToken},data:firstCommand});
  assert.equal(response.status(), 200);
  assert.equal(firstCommand.kind, 'leave');
  assert.equal(firstAck.duplicate, false);
  const ack = await response.json();
  assert.equal(ack.duplicate, true);
  assert.equal(ack.appliedVersion, firstAck.appliedVersion);
  for (const receipt of [firstAck, ack]) {
    assert.equal(receipt.view.status, 'closed');
    assert.equal(receipt.view.self, -1);
    assert.deepEqual(receipt.view.log, []);
  }
  await page.waitForURL(url => !url.searchParams.has('room'));
}

try {
  const players = [];
  for (let i = 0; i < 5; i++) players.push(await player(i));
  for (const [mode, size] of [['identity5', 5], ['team4', 4], ['landlord3', 3]]) {
    const table = players.slice(0, size);
    for (const page of table) {
      await page.goto(new URL('/?view=online&table=' + mode, site).href, { waitUntil: 'domcontentloaded' });
    }
    const code = await create(table[0], mode);
    for (const page of table.slice(1)) await join(page, code);
    for (const page of table.slice(0, -1)) await normalExit(page, mode);
    const last = table.at(-1);
    await closeAndRetry(last, mode, code);

    const replacement = await create(last, mode);
    await join(table[0], replacement);
    await button(table[0], '准备').click();
    await button(table[0], '取消准备').waitFor();
    await normalExit(table[0], mode);
    await normalExit(last, mode);
    assert.deepEqual(errors, [], mode);
    console.log(mode + ': final leave, lost receipt, retry, new room and join passed');
  }
} finally {
  await browser.close();
}
