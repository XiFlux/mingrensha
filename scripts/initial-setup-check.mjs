import { chromium } from 'playwright';
import { enterHall } from './game-ui-helpers.mjs';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

if (!process.env.SETUP_UI_URL || !process.env.SETUP_UI_PROFILE) throw new Error('Use a fresh isolated database and set SETUP_UI_URL and SETUP_UI_PROFILE');
const root = process.env.SETUP_UI_URL.replace(/\/$/, '');
if (!['localhost', '127.0.0.1'].includes(new URL(root).hostname)) throw new Error('Local isolated test site required');
const profile = JSON.parse(readFileSync(process.env.SETUP_UI_PROFILE, 'utf8').replace(/^\uFEFF/, ''));
const key = readFileSync(profile.keyFile, 'utf8').trim(), output = 'output/playwright/initial-setup';
mkdirSync(output, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const ownerContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } }), visitorContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
const owner = await ownerContext.newPage(), visitor = await visitorContext.newPage(), checks = [], errors = [];
for (const page of [owner, visitor]) { page.setDefaultTimeout(30000); page.on('pageerror', e => errors.push(e.message)); }
const record = text => { checks.push(text); console.log(text); };
try {
  assert.equal((await (await owner.request.get(`${root}/api/v1/setup`)).json()).required, true);
  await owner.goto(root, { waitUntil: 'networkidle' });
  await visitor.goto(root, { waitUntil: 'networkidle' });
  const setup = owner.getByRole('dialog', { name: '创建管理员账号', exact: true });
  await setup.waitFor(); await visitor.getByRole('dialog', { name: '创建管理员账号', exact: true }).waitFor();
  await owner.keyboard.press('Escape'); assert.equal(await setup.isVisible(), true);
  await owner.screenshot({ path: `${output}/setup-desktop.png` }); await visitor.screenshot({ path: `${output}/setup-mobile.png` });
  record('fresh site opens the one-time setup dialog on desktop and mobile; Escape cannot skip it');

  await setup.getByLabel('初始化密钥', { exact: true }).fill('incorrect-key');
  await setup.getByLabel('管理员用户名', { exact: true }).fill(profile.username);
  await setup.getByLabel('管理员昵称', { exact: true }).fill('安装管理员');
  await setup.getByLabel('管理员密码', { exact: true }).fill(profile.password);
  await setup.getByLabel('确认管理员密码', { exact: true }).fill(profile.password);
  await setup.getByRole('button', { name: '创建管理员并进入游戏', exact: true }).click();
  await setup.getByRole('alert').filter({ hasText: '初始化密钥不正确' }).waitFor();
  await setup.getByLabel('初始化密钥', { exact: true }).fill(key);
  await setup.getByRole('button', { name: '创建管理员并进入游戏', exact: true }).click();
  await setup.waitFor({ state: 'hidden' });
  assert.equal(existsSync(profile.keyFile), false);
  assert.equal((await (await owner.request.get(`${root}/api/v1/setup`)).json()).required, false);
  assert.equal((await owner.request.post(`${root}/api/v1/setup`, { data: { setupToken: key, username: 'second_owner', nickname: 'other', password: profile.password } })).status(), 409);
  record('server key creates one administrator, removes the private key and permanently closes setup');

  for (const page of [owner, visitor]) {
    await page.reload({ waitUntil: 'networkidle' });
    await enterHall(page);
    assert.equal(await page.getByRole('dialog').count(), 0);
  }
  await ownerContext.clearCookies(); await owner.evaluate(() => localStorage.clear()); await owner.reload({ waitUntil: 'networkidle' });
  assert.equal(await owner.getByRole('dialog').count(), 0);
  record('returning administrator, fresh visitor and cleared browser storage see the game without setup');

  const playerName = `setup_player_${randomBytes(4).toString('hex')}`, playerPassword = randomBytes(16).toString('hex');
  await visitor.getByRole('button', { name: '登录 / 注册', exact: true }).click();
  await visitor.getByRole('button', { name: '还没有账号？注册' }).click();
  const playerDialog = visitor.getByRole('dialog');
  await playerDialog.getByLabel('用户名', { exact: true }).fill(playerName); await playerDialog.getByLabel('昵称', { exact: true }).fill('普通玩家');
  await playerDialog.getByLabel('密码', { exact: true }).fill(playerPassword); await playerDialog.getByLabel('确认密码', { exact: true }).fill(playerPassword);
  await playerDialog.getByRole('button', { name: '注册账号', exact: true }).click();
  await playerDialog.getByRole('status').filter({ hasText: '注册成功' }).waitFor();
  await playerDialog.getByLabel('密码', { exact: true }).fill(playerPassword); await playerDialog.getByRole('button', { name: '登录', exact: true }).click();
  await visitor.getByRole('button', { name: '账号：普通玩家', exact: true }).waitFor();
  await visitor.goto(`${root}/admin/`, { waitUntil: 'networkidle' });
  await visitor.getByRole('heading', { name: '登录管理室', exact: true }).waitFor();
  await visitor.getByRole('alert').filter({ hasText: '请使用管理员账号' }).waitFor();
  assert.equal((await visitor.request.get(`${root}/api/v1/admin/users`)).status(), 403);
  record('ordinary players still register and log into the game; the admin UI and APIs reject them');

  await owner.goto(`${root}/admin/`, { waitUntil: 'networkidle' });
  await owner.getByLabel('用户名', { exact: true }).fill(profile.username); await owner.getByLabel('密码', { exact: true }).fill(profile.password);
  await owner.getByRole('button', { name: '登录', exact: true }).click(); await owner.getByRole('heading', { name: '注册玩家', exact: true }).waitFor();
  const me = await (await owner.request.get(`${root}/api/v1/me`)).json();
  for (const patch of [{ role: 'player' }, { status: 'banned' }]) assert.equal((await owner.request.patch(`${root}/api/v1/admin/users/${me.user.id}`, { headers: { 'X-CSRF-Token': me.csrfToken }, data: { ...patch, reason: 'UI protection test' } })).status(), 409);
  await owner.getByLabel('搜索玩家', { exact: true }).fill(profile.username); await owner.getByRole('button', { name: '搜索', exact: true }).click();
  await owner.getByRole('row').filter({ hasText: profile.username }).getByRole('button', { name: '编辑', exact: true }).click();
  const editor = owner.getByRole('region', { name: '编辑玩家', exact: true });
  assert.equal(await editor.getByLabel('账号状态', { exact: true }).isDisabled(), true); assert.equal(await editor.getByRole('button', { name: '删除', exact: true }).count(), 0);
  await editor.getByRole('button', { name: '取消', exact: true }).click();
  record('the original administrator logs in while demotion, banning and deletion controls remain protected');

  const secondDevice = await browser.newContext();
  assert.equal((await secondDevice.request.post(`${root}/api/v1/auth/login`, { data: { username: profile.username, password: profile.password } })).status(), 200);
  await owner.getByRole('button', { name: '账号设置', exact: true }).click();
  const settings = owner.getByRole('region', { name: '管理员账号设置', exact: true });
  await owner.screenshot({ path: `${output}/password-desktop.png`, fullPage: true });
  await settings.getByLabel('当前密码', { exact: true }).fill('incorrect-password');
  await settings.getByLabel('新密码', { exact: true }).fill(profile.newPassword); await settings.getByLabel('确认新密码', { exact: true }).fill(profile.newPassword);
  await settings.getByRole('button', { name: '修改管理员密码', exact: true }).click(); await settings.getByRole('alert').filter({ hasText: '当前密码错误' }).waitFor();
  await settings.getByLabel('当前密码', { exact: true }).fill(profile.password);
  await settings.getByRole('button', { name: '修改管理员密码', exact: true }).click();
  await owner.getByRole('status').filter({ hasText: '管理员密码已修改' }).waitFor();
  assert.equal((await secondDevice.request.get(`${root}/api/v1/me`)).status(), 401);
  assert.equal((await visitor.request.get(`${root}/api/v1/me`)).status(), 200);
  record('password change checks the old password, revokes every administrator device and keeps player sessions');

  await owner.getByLabel('密码', { exact: true }).fill(profile.password); await owner.getByRole('button', { name: '登录', exact: true }).click();
  await owner.getByRole('alert').filter({ hasText: '用户名或密码错误' }).waitFor();
  await owner.getByLabel('密码', { exact: true }).fill(profile.newPassword); await owner.getByRole('button', { name: '登录', exact: true }).click();
  await owner.getByRole('button', { name: '账号设置', exact: true }).click();
  await owner.setViewportSize({ width: 390, height: 844 }); assert.ok(await owner.evaluate(() => document.documentElement.scrollWidth<=innerWidth));
  await owner.screenshot({ path: `${output}/password-mobile.png`, fullPage: true });
  assert.equal(await owner.getByLabel('管理员用户名', { exact: true }).inputValue(), profile.username);
  await owner.getByRole('button', { name: '退出登录', exact: true }).click(); await owner.goto(root, { waitUntil: 'networkidle' }); assert.equal(await owner.getByRole('dialog').count(), 0);
  record('old password is rejected, new password logs in with the same account and setup never returns');
  assert.deepEqual(errors, []);
  writeFileSync(process.env.SETUP_UI_PROFILE, JSON.stringify({ ...profile, password: profile.newPassword }, null, 2));
  writeFileSync('output/checks/initial-setup-ui.json', JSON.stringify({ passed: true, checks, errors }, null, 2));
} catch (error) {
  await owner.screenshot({ path: `${output}/failure.png` }).catch(() => {});
  writeFileSync('output/checks/initial-setup-ui.json', JSON.stringify({ passed: false, checks, errors, failure: error.message }, null, 2)); throw error;
} finally { await browser.close(); }
