import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

const root = process.env.ADMIN_URL ?? 'http://localhost:5180';
const credentials = JSON.parse(readFileSync(process.env.ADMIN_CREDENTIALS_FILE ?? '.tools/local-admin.json', 'utf8').replace(/^\uFEFF/, ''));
const out = 'output/playwright/backend-admin';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const errors = [], checks = [];
try {
  const owner = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  owner.on('pageerror', error => errors.push(error.message));
  await owner.goto(`${root}/admin/`);
  await owner.getByRole('heading', { name: '登录管理室' }).waitFor();
  const privateFile = await owner.request.get(`${root}/.tools/local-admin.json`);
  assert.ok([403, 404].includes(privateFile.status()));
  checks.push('local credentials are not served by Vite');
  await owner.screenshot({ path: `${out}/login.png`, fullPage: true });
  await owner.getByLabel('用户名', { exact: true }).fill(credentials.username);
  await owner.getByLabel('密码', { exact: true }).fill(credentials.password);
  await owner.getByRole('button', { name: '登录', exact: true }).click();
  await owner.getByRole('heading', { name: '注册玩家' }).waitFor();
  checks.push('administrator login');

  const player = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  player.on('pageerror', error => errors.push(error.message));
  const username = `ui_${randomBytes(6).toString('hex')}`, password = randomBytes(18).toString('hex');
  await player.goto(`${root}/admin/`);
  await player.getByRole('button', { name: '注册玩家账号' }).click();
  await player.getByLabel('用户名', { exact: true }).fill(username);
  await player.getByLabel('昵称', { exact: true }).fill('界面测试玩家');
  await player.getByLabel('密码', { exact: true }).fill(password);
  await player.getByRole('button', { name: '注册账号', exact: true }).click();
  await player.getByRole('status').filter({ hasText: '注册成功' }).waitFor();
  await player.getByRole('button', { name: '登录', exact: true }).click();
  await player.getByRole('heading', { name: '当前卡牌目录' }).waitFor();
  assert.equal(await player.locator('.admin-card-list article').count(), 20);
  assert.equal(await player.getByRole('button', { name: '玩家管理', exact: true }).count(), 0);
  checks.push('player registration and restricted catalog view');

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
  checks.push('nickname edit, ban and active session revocation');

  await row.getByRole('button', { name: '编辑' }).click();
  await editor.getByLabel('账号状态', { exact: true }).selectOption('active');
  await editor.getByLabel('权限', { exact: true }).selectOption('content_admin');
  await editor.getByLabel('操作原因', { exact: true }).fill('浏览器验收：解封及内容权限');
  await editor.getByRole('button', { name: '保存变更' }).click();
  await row.getByText('内容管理员', { exact: true }).waitFor();
  await owner.screenshot({ path: `${out}/players-desktop.png`, fullPage: true });
  await owner.setViewportSize({ width: 390, height: 844 });
  assert.ok(await owner.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await owner.screenshot({ path: `${out}/players-mobile.png`, fullPage: true });
  checks.push('unban, role edit and mobile layout');

  await owner.getByRole('button', { name: '卡牌目录', exact: true }).click();
  await owner.getByRole('heading', { name: '当前卡牌目录' }).waitFor();
  assert.equal(await owner.locator('.admin-card-list article').count(), 20);
  checks.push('imported catalog displays 20 card types');
  await owner.getByRole('button', { name: '退出登录' }).click();
  await owner.getByRole('heading', { name: '登录管理室' }).waitFor();
  checks.push('logout');

  const game = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  game.on('pageerror', error => errors.push(error.message));
  await game.goto(root);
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
