import { chromium } from 'playwright';
import { enterHall } from './game-ui-helpers.mjs';
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

if (!process.env.ADMIN_URL || !process.env.ADMIN_CREDENTIALS_FILE) throw new Error('Use an isolated local database and set ADMIN_URL and ADMIN_CREDENTIALS_FILE explicitly');
const root = process.env.ADMIN_URL.replace(/\/$/, '');
if (!['localhost', '127.0.0.1', '[::1]'].includes(new URL(root).hostname)) throw new Error('This check only runs against an explicit loopback test site');
const credentials = JSON.parse(readFileSync(process.env.ADMIN_CREDENTIALS_FILE, 'utf8').replace(/^\uFEFF/, ''));
const out = 'output/playwright/backend-admin';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const errors = [], checks = [];
try {
  const owner = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  owner.on('pageerror', error => errors.push(error.message));
  await owner.goto(`${root}/admin/`);
  await owner.getByRole('heading', { name: '登录管理室' }).waitFor();
  for (const path of ['/.env', '/data/initial-setup.key', '/backend/go.mod']) {
    const privateFile = await owner.request.get(`${root}${path}`);
    assert.ok([403, 404].includes(privateFile.status()));
  }
  checks.push('configuration, setup credentials and backend source are not publicly served');
  await owner.screenshot({ path: `${out}/login.png`, fullPage: true });
  await owner.getByLabel('用户名', { exact: true }).fill(credentials.username);
  await owner.getByLabel('密码', { exact: true }).fill(credentials.password);
  await owner.getByRole('button', { name: '登录', exact: true }).click();
  await owner.getByRole('heading', { name: '注册玩家' }).waitFor();
  checks.push('administrator login');

  const player = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  player.on('pageerror', error => errors.push(error.message));
  const username = `ui_${randomBytes(6).toString('hex')}`, password = randomBytes(18).toString('hex');
  await player.goto(root);
  // A fresh production browser downloads the versioned art pack before the hall mounts.
  await enterHall(player, {timeout:180_000});
  await player.getByRole('button', { name: '登录 / 注册', exact: true }).click();
  await player.getByRole('button', { name: '还没有账号？注册' }).click();
  const playerDialog=player.getByRole('dialog');
  await playerDialog.getByLabel('用户名', { exact: true }).fill(username);
  await playerDialog.getByLabel('昵称', { exact: true }).fill('界面测试玩家');
  await playerDialog.getByLabel('密码', { exact: true }).fill(password);
  await playerDialog.getByLabel('确认密码', { exact: true }).fill(password);
  await playerDialog.getByRole('button', { name: '注册账号', exact: true }).click();
  await player.getByRole('status').filter({ hasText: '注册成功' }).waitFor();
  await playerDialog.getByLabel('密码', { exact: true }).fill(password);
  await playerDialog.getByRole('button', { name: '登录', exact: true }).click();
  await player.getByRole('button', {name:'账号：界面测试玩家',exact:true}).waitFor();
  await player.goto(`${root}/admin/`);
  await player.getByRole('heading', { name: '登录管理室' }).waitFor();
  await player.getByRole('alert').filter({hasText:'请使用管理员账号'}).waitFor();
  assert.equal(await player.getByRole('button', { name: '玩家管理', exact: true }).count(), 0);
  checks.push('player registration and game login; administrator interface rejected');

  await owner.getByLabel('搜索玩家', { exact: true }).fill(username);
  await owner.getByRole('button', { name: '搜索', exact: true }).click();
  const row = owner.getByRole('row').filter({ hasText: username });
  await row.waitFor();
  await row.getByRole('button', { name: '编辑' }).click();
  const editor = owner.getByRole('region', { name: '编辑玩家' });
  await editor.getByLabel('昵称', { exact: true }).fill('修改后的玩家');
  await editor.getByLabel('账号状态', { exact: true }).selectOption('banned');
  await editor.getByLabel('操作原因', { exact: true }).fill('浏览器验收：封禁与会话撤销');
  await editor.getByRole('button', { name: '保存变更' }).click();
  await owner.getByRole('status').filter({ hasText: '玩家资料已更新' }).waitFor();
  await row.getByText('已封禁', { exact: true }).waitFor();
  await player.reload();
  await player.getByRole('heading', { name: '登录管理室' }).waitFor();
  assert.equal((await player.request.get(`${root}/api/v1/me`)).status(),401);
  checks.push('nickname edit, ban and active session revocation');

  await row.getByRole('button', { name: '编辑' }).click();
  await editor.getByLabel('账号状态', { exact: true }).selectOption('active');
  assert.equal(await editor.getByLabel('权限', { exact: true }).count(),0);
  await editor.getByLabel('操作原因', { exact: true }).fill('浏览器验收：解封玩家且不能提升为管理员');
  await editor.getByRole('button', { name: '保存变更' }).click();
  await row.getByText('正常', { exact: true }).waitFor();
  await owner.screenshot({ path: `${out}/players-desktop.png`, fullPage: true });
  await owner.setViewportSize({ width: 390, height: 844 });
  assert.ok(await owner.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await owner.screenshot({ path: `${out}/players-mobile.png`, fullPage: true });
  checks.push('unban, fixed player permission and mobile layout');

  await owner.getByRole('button', { name: '卡牌目录', exact: true }).click();
  await owner.getByRole('heading', { name: '当前卡牌目录' }).waitFor();
  await owner.locator('.admin-card-list article').first().waitFor();
  assert.equal(await owner.locator('.admin-card-list article').count(), 20);
  checks.push('imported catalog displays 20 card types');
  await owner.getByRole('button', { name: '退出登录' }).click();
  await owner.getByRole('heading', { name: '登录管理室' }).waitFor();
  checks.push('logout');

  const game = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  game.on('pageerror', error => errors.push(error.message));
  await game.goto(root);
  await enterHall(game, {timeout:180_000});
  await game.locator('.mode-hall').waitFor();
  await game.screenshot({ path: `${out}/original-menu-baseline.png`, fullPage: true });
  checks.push('existing game home remains accessible');
  assert.deepEqual(errors, []);
  writeFileSync('output/checks/backend-admin-ui.json', JSON.stringify({ passed: true, checks, errors }, null, 2));
  console.log(JSON.stringify({ passed: true, checks: checks.length }));
} catch (error) {
  for (const [i, context] of browser.contexts().entries()) {
    for (const [j, page] of context.pages().entries()) await page.screenshot({ path: `${out}/failure-${i}-${j}.png`, fullPage: true }).catch(() => {});
  }
  throw error;
} finally { await browser.close(); }
