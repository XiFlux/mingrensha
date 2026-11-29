// Use an isolated local database; this test registers players and changes their friendships.
import { chromium } from 'playwright';
import { enterHall } from './game-ui-helpers.mjs';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
if (!process.env.SOCIAL_UI_URL) throw new Error('Set SOCIAL_UI_URL to an isolated local test site');
const root = process.env.SOCIAL_UI_URL.replace(/\/$/, '');
if (!['localhost', '127.0.0.1'].includes(new URL(root).hostname)) throw new Error('Explicit loopback test site required');
const output = 'output/playwright/player-social'; mkdirSync(output, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const contexts = await Promise.all([0, 1, 2].map(() => browser.newContext({ viewport: { width: 1440, height: 1000 }, permissions: ['clipboard-read', 'clipboard-write'] })));
for (const context of contexts) await context.addInitScript(() => Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }));
const [a, b, guest] = await Promise.all(contexts.map(c => c.newPage())), errors = [], checks = [];
for (const page of [a, b, guest]) { page.setDefaultTimeout(20000); page.on('pageerror', e => errors.push(e.message)); }
const record = text => { checks.push(text); console.log(text); };
const suffix = randomBytes(4).toString('hex'), password = randomBytes(20).toString('hex'), nickname = `海上牌友${suffix}`;
async function register(context, name, nick) {
  const response = await context.request.post(`${root}/api/v1/auth/register`, { data: { username: name, nickname: nick, password } });
  assert.equal(response.status(), 201); const { user } = await response.json(); assert.match(user.uid, /^[1-9][0-9]{7}$/); return { ...user, password };
}
async function login(page, user) {
  const dialog = page.getByRole('dialog', { name: '登录牌局', exact: true });
  await dialog.getByLabel('用户名', { exact: true }).fill(user.username); await dialog.getByLabel('密码', { exact: true }).fill(password);
  await dialog.getByRole('button', { name: '登录', exact: true }).click(); await dialog.waitFor({ state: 'hidden' });
}
async function apiAction(context, user, target, action) {
  const me = await (await context.request.get(`${root}/api/v1/me`)).json();
  assert.equal(me.user.uid, user.uid);
  const result = await context.request.post(`${root}/api/v1/friends/${target.uid}`, { headers: { 'X-CSRF-Token': me.csrfToken }, data: { action } });
  assert.equal(result.status(), 200);
}
try {
  const alice = await register(contexts[0], `social_a_${suffix}`, nickname), bob = await register(contexts[1], `social_b_${suffix}`, nickname);
  assert.notEqual(alice.uid, bob.uid);
  record('registration assigns distinct eight-digit public UIDs, including duplicate nicknames');
  await a.goto(root, { waitUntil: 'networkidle' });
  await enterHall(a);
  const friends = a.getByRole('group', { name: '大厅工具' }).getByRole('button', { name: '好友', exact: true });
  assert.ok(await friends.isVisible());
  await a.screenshot({ path: `${output}/hall-desktop.png`, fullPage: true });
  await a.getByRole('button', { name: '登录 / 注册', exact: true }).click(); await login(a, alice);
  await a.getByRole('button', { name: `账号：${nickname}`, exact: true }).click(); await a.getByRole('button', { name: '玩家主页', exact: true }).click();
  await a.getByRole('article', { name: '玩家名片' }).waitFor();
  await a.getByRole('button', { name: '复制 UID', exact: true }).click(); assert.equal(await a.evaluate(() => navigator.clipboard.readText()), alice.uid);
  await a.getByRole('button', { name: '复制邀请链接', exact: true }).click(); const invite = await a.evaluate(() => navigator.clipboard.readText()); assert.equal(invite, `${root}/?player=${alice.uid}`);
  await a.getByRole('button', { name: '分享名片', exact: true }).click(); await a.getByRole('status').filter({ hasText: '名片链接已复制' }).waitFor(); assert.equal(await a.evaluate(() => navigator.clipboard.readText()), invite);
  await a.screenshot({ path: `${output}/profile-desktop.png`, fullPage: true });
  record('Friends is available from the hall toolbar; player homepage copies UID and shares an invitation card link');

  await a.getByRole('navigation', { name: '玩家导航' }).getByRole('button', { name: '好友', exact: true }).click();
  await a.getByRole('navigation', { name: '好友分类' }).getByRole('button', { name: '添加好友', exact: true }).click();
  await a.getByLabel('玩家昵称', { exact: true }).fill(nickname); await a.getByRole('button', { name: '查找玩家', exact: true }).click();
  await a.locator('.friend-list li').nth(1).waitFor(); assert.equal(await a.locator('.friend-list li').count(), 2);
  const bobRow = a.locator('.friend-list li').filter({ hasText: bob.uid });
  await bobRow.getByRole('button', { name: '添加好友', exact: true }).click(); await bobRow.getByText('等待对方同意', { exact: true }).waitFor();
  await a.screenshot({ path: `${output}/friends-search-desktop.png`, fullPage: true });
  record('nickname search shows duplicate names with separate UIDs and sends a pending request');

  await b.goto(invite, { waitUntil: 'networkidle' });
  await b.getByRole('article', { name: '玩家名片' }).waitFor();
  await b.getByRole('button', { name: '添加好友', exact: true }).click(); await login(b, bob);
  await b.getByRole('button', { name: '同意申请', exact: true }).click(); await b.getByText('已是好友', { exact: true }).waitFor();
  await a.getByRole('navigation', { name: '好友分类' }).getByRole('button', { name: '好友列表', exact: true }).click();
  await a.locator('.friend-list li').filter({ hasText: bob.uid }).waitFor();
  record('a public invitation survives login; only the recipient accepts and both players see the friendship');

  await a.reload({ waitUntil: 'networkidle' }); await a.locator('.friend-list li').filter({ hasText: bob.uid }).waitFor();
  await a.getByRole('button', { name: '解除好友', exact: true }).click(); await a.getByText('还没有好友，去添加一位牌友吧。', { exact: true }).waitFor();
  await b.reload({ waitUntil: 'networkidle' }); await b.getByRole('button', { name: '添加好友', exact: true }).click();
  await a.getByRole('navigation', { name: '好友分类' }).getByRole('button', { name: '收到的申请', exact: true }).click();
  await a.getByRole('button', { name: '拒绝', exact: true }).click(); await a.getByText('暂时没有收到好友申请。', { exact: true }).waitFor();
  await a.getByRole('navigation', { name: '好友分类' }).getByRole('button', { name: '添加好友', exact: true }).click();
  await a.getByLabel('查找方式', { exact: true }).selectOption('uid'); await a.getByLabel('玩家 UID', { exact: true }).fill(bob.uid); await a.getByRole('button', { name: '查找玩家', exact: true }).click();
  await a.locator('.friend-list li').filter({ hasText: bob.uid }).waitFor(); assert.equal(await a.locator('.friend-list li').count(), 1);
  await a.locator('.friend-list').getByRole('button', { name: '添加好友', exact: true }).click(); await a.getByRole('button', { name: '撤回申请', exact: true }).click();
  await a.locator('.friend-list').getByRole('button', { name: '添加好友', exact: true }).waitFor();
  record('friend removal is mutual; incoming requests can be rejected and UID requests withdrawn');

  await guest.goto(invite, { waitUntil: 'networkidle' }); await guest.getByRole('article', { name: '玩家名片' }).waitFor();
  const publicResponse = await guest.request.get(`${root}/api/v1/players/${alice.uid}`), card = await publicResponse.json();
  assert.deepEqual(Object.keys(card.player).sort(), ['createdAt', 'nickname', 'uid']);
  assert.equal((await guest.request.get(`${root}/api/v1/friends`)).status(), 401);
  await guest.setViewportSize({ width: 390, height: 844 }); await guest.screenshot({ path: `${output}/profile-mobile.png`, fullPage: true });
  assert.equal(await guest.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await a.setViewportSize({ width: 390, height: 844 }); await a.screenshot({ path: `${output}/friends-mobile.png`, fullPage: true });
  assert.equal(await a.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await guest.getByRole('button', { name: '返回大厅', exact: true }).click(); await guest.goBack(); await guest.getByRole('article', { name: '玩家名片' }).waitFor();
  record('public cards expose only UID/nickname/join date; mobile pages fit and browser Back restores the card');

  await a.setViewportSize({ width: 1440, height: 1000 }); await a.goto(`${root}/?mode=demo6`, { waitUntil: 'domcontentloaded' });
  await a.locator('.stage').waitFor();
  await a.getByRole('button',{name:'保留手牌',exact:true}).click();
  await a.locator('.opening-hand-scrim').waitFor({state:'detached'});
  await a.getByRole('button', { name: '设置', exact: true }).click();
  const settings = a.getByRole('dialog', { name: '设置', exact: true }), restart = settings.getByRole('button', { name: '重新开局', exact: true });
  const geometry = await restart.evaluate(el => { const range = document.createRange(); range.selectNodeContents(el); return { lines: range.getClientRects().length, whiteSpace: getComputedStyle(el).whiteSpace, top: el.getBoundingClientRect().top, actionsTop: el.parentElement.getBoundingClientRect().top }; });
  assert.equal(geometry.whiteSpace, 'nowrap'); assert.equal(geometry.lines, 1); assert.ok(Math.abs(geometry.top - geometry.actionsTop) < 2);
  await a.screenshot({ path: `${output}/restart-single-line.png` });
  record('Restart stays on one line in the first action row with the original button frame');

  await apiAction(contexts[0], alice, bob, 'request'); await apiAction(contexts[1], bob, alice, 'accept');
  writeFileSync('.tools/social-restart-profile.json', JSON.stringify({ alice, bob, root }, null, 2));
  assert.deepEqual(errors, []);
  writeFileSync('output/checks/player-social-ui.json', JSON.stringify({ checks, errors }, null, 2));
} catch (error) { await a.screenshot({ path: `${output}/failure.png`, fullPage: true }).catch(() => {}); throw error; }
finally { await browser.close(); }
