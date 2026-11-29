import { chromium } from 'playwright';
import { enterHall } from './game-ui-helpers.mjs';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

if (!process.env.PLAYER_ACCOUNT_URL || !process.env.PLAYER_ACCOUNT_CREDENTIALS_FILE) throw new Error('Use an isolated UI database; set PLAYER_ACCOUNT_URL and PLAYER_ACCOUNT_CREDENTIALS_FILE');
const root = process.env.PLAYER_ACCOUNT_URL.replace(/\/$/, '');
if (!['localhost', '127.0.0.1', '[::1]'].includes(new URL(root).hostname)) throw new Error('This check only runs against an explicit local test site');
const admin = JSON.parse(readFileSync(process.env.PLAYER_ACCOUNT_CREDENTIALS_FILE, 'utf8').replace(/^\uFEFF/, ''));
const username = `ui_account_${randomBytes(5).toString('hex')}`, password = `account-${randomBytes(16).toString('hex')}`, nickname = '牌桌来客';
const output = 'output/playwright/player-account';
mkdirSync(output, { recursive: true }); mkdirSync('output/checks', { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage(), checks = [], errors = [];
page.setDefaultTimeout(30000);
page.on('pageerror', error => errors.push(error.message));
const record = message => { checks.push(message); console.log(message); };
const entry = () => page.getByRole('button', { name: '登录 / 注册', exact: true });
const account = name => page.getByRole('button', { name: `账号：${name}`, exact: true });
const dialog = () => page.getByRole('dialog');
try {
  await page.goto(root, { waitUntil: 'networkidle' });
  await enterHall(page);
  const entryBox = await entry().boundingBox(), settingsBox = await page.getByRole('button', { name: '设置', exact: true }).boundingBox();
  assert.ok(entryBox && settingsBox && entryBox.x + entryBox.width <= settingsBox.x);
  assert.ok(await page.getByRole('group', {name:'大厅工具'}).getByRole('button', {name:'登录 / 注册'}).isVisible());
  await page.screenshot({ path: `${output}/home-desktop.png`, fullPage: true });
  record('login/register entry sits directly left of settings in the original hall');

  await entry().click();
  await page.getByRole('dialog', { name: '登录牌局' }).waitFor();
  assert.equal(await dialog().getByLabel('用户名', { exact: true }).evaluate(el => el === document.activeElement), true);
  for (let i = 0; i < 9; i++) { await page.keyboard.press('Tab'); assert.equal(await page.evaluate(() => !!document.activeElement?.closest('dialog')), true); }
  await page.screenshot({ path: `${output}/login-desktop.png` });
  await page.keyboard.press('Escape');
  assert.equal(await dialog().isVisible(), true);
  await page.mouse.click(5, 5);
  assert.equal(await dialog().isVisible(), true);
  await dialog().getByRole('button',{name:'关闭账号窗口',exact:true}).click();
  await dialog().waitFor({ state: 'hidden' });
  assert.equal(await entry().evaluate(el => el === document.activeElement), true);
  record('native modal contains keyboard focus, ignores backdrop and Escape, and restores focus only after explicit close');

  await entry().click(); await page.getByRole('button', { name: '还没有账号？注册' }).click();
  await dialog().getByLabel('用户名',{exact:true}).fill(username);
  await page.mouse.click(5,5);await page.keyboard.press('Escape');
  assert.equal(await dialog().isVisible(),true);
  assert.equal(await dialog().getByLabel('用户名',{exact:true}).inputValue(),username);
  await dialog().getByLabel('用户名', { exact: true }).fill(username);
  await dialog().getByLabel('昵称', { exact: true }).fill(nickname);
  await dialog().getByLabel('密码', { exact: true }).fill(password);
  await dialog().getByLabel('确认密码', { exact: true }).fill('different-password');
  await dialog().getByRole('button', { name: '注册账号', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: '两次输入的密码不一致' }).waitFor();
  await dialog().getByLabel('确认密码', { exact: true }).fill(password);
  await dialog().getByRole('button', { name: '注册账号', exact: true }).click();
  await page.getByRole('status').filter({ hasText: '注册成功，请登录' }).waitFor();
  assert.equal(await dialog().getByLabel('密码', { exact: true }).inputValue(), '');
  record('registration validates confirmation, saves a real player and clears the password');

  await page.getByRole('button', { name: '还没有账号？注册' }).click();
  await dialog().getByLabel('密码', { exact: true }).fill(password); await dialog().getByLabel('确认密码', { exact: true }).fill(password);
  await dialog().getByRole('button', { name: '注册账号', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: '用户名已存在' }).waitFor();
  await page.getByRole('button', { name: '已有账号，返回登录' }).click();
  await dialog().getByLabel('密码', { exact: true }).fill('incorrect-password');
  await dialog().getByRole('button', { name: '登录', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: '用户名或密码错误' }).waitFor();
  await dialog().getByLabel('密码', { exact: true }).fill(password);
  await dialog().getByRole('button', { name: '登录', exact: true }).click();
  await account(nickname).waitFor(); await dialog().waitFor({ state: 'hidden' });
  record('duplicate usernames and incorrect passwords show server errors; valid login shows nickname');

  const cookies = await context.cookies(root), sessionCookie = cookies.find(cookie => cookie.name === 'mrs_session');
  assert.ok(sessionCookie?.httpOnly); assert.equal(sessionCookie.sameSite, 'Strict');
  assert.ok(!(await page.evaluate(() => document.cookie)).includes('mrs_session'));
  const storage = await page.evaluate(() => JSON.stringify(localStorage));
  assert.ok(!storage.includes(password) && !storage.includes(sessionCookie.value));
  await page.reload({ waitUntil: 'networkidle' }); await enterHall(page); await account(nickname).waitFor();
  await account(nickname).click(); await page.getByRole('dialog', { name: '我的账号' }).waitFor();
  assert.equal(await dialog().getByRole('link', { name: '管理后台' }).count(), 0);
  assert.equal(await dialog().getByText(username, { exact: true }).count(), 1);
  record('HttpOnly session survives refresh, credentials stay out of localStorage and players have no admin link');

  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.ok((await dialog().boundingBox()).width <= 390 - 32);
  await page.screenshot({ path: `${output}/account-mobile.png` });
  await dialog().getByRole('button', { name: '退出登录', exact: true }).click(); await entry().waitFor();
  assert.equal((await page.request.get(`${root}/api/v1/me`)).status(), 401);
  await entry().click(); await page.getByRole('button', { name: '还没有账号？注册' }).click();
  await page.screenshot({ path: `${output}/register-mobile.png` });
  record('narrow layout remains inside the viewport and logout revokes the server session');

  await page.route('**/api/v1/auth/register', route => route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: { code: 'REGISTRATION_CLOSED', message: '当前未开放注册' } }) }));
  await dialog().getByLabel('用户名', { exact: true }).fill(username);
  await dialog().getByLabel('昵称', { exact: true }).fill(nickname);
  await dialog().getByLabel('密码', { exact: true }).fill(password); await dialog().getByLabel('确认密码', { exact: true }).fill(password);
  await dialog().getByRole('button', { name: '注册账号', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: '当前未开放注册' }).waitFor();
  await page.unroute('**/api/v1/auth/register');
  await page.getByRole('button', { name: '已有账号，返回登录' }).click();
  await page.route('**/api/v1/auth/login', route => route.abort());
  await dialog().getByLabel('密码', { exact: true }).fill(password);
  await dialog().getByRole('button', { name: '登录', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: '账号服务暂时无法连接' }).waitFor();
  await page.unroute('**/api/v1/auth/login'); await dialog().getByRole('button',{name:'关闭账号窗口',exact:true}).click();
  record('closed registration and unavailable service responses remain readable and recoverable');

  await page.route('**/api/**', route => route.abort());
  await page.reload({ waitUntil: 'networkidle' });
  await enterHall(page);
  await page.getByRole('button', { name: '进入选角' }).click(); await page.locator('.pick-screen').waitFor();
  await page.unroute('**/api/**');
  record('local game still enters character selection with the account service offline');

  await page.setViewportSize({ width: 1440, height: 1000 }); await page.goto(root, { waitUntil: 'networkidle' });
  await enterHall(page);
  await entry().click();
  await dialog().getByLabel('用户名', { exact: true }).fill(admin.username); await dialog().getByLabel('密码', { exact: true }).fill(admin.password);
  await dialog().getByRole('button', { name: '登录', exact: true }).click();
  await page.locator('.hall-account-entry[aria-label^="账号："]').waitFor();
  const me = await (await page.request.get(`${root}/api/v1/me`)).json();
  await account(me.user.nickname).click(); await dialog().getByRole('link', { name: '管理后台', exact: true }).click();
  await page.getByRole('heading', { name: '海上管理室', exact: true }).waitFor();
  await page.getByRole('button', { name: '玩家管理', exact: true }).waitFor();
  assert.equal(new URL(page.url()).origin, new URL(root).origin);
  await page.getByRole('button', { name: '退出登录', exact: true }).click();
  record('authorized administrator opens the existing admin app with the same origin and session');

  assert.deepEqual(errors, []);
  writeFileSync('output/checks/player-account-ui.json', JSON.stringify({ passed: true, checks, errors }, null, 2));
} catch (error) {
  await page.screenshot({ path: `${output}/failure.png` }).catch(() => {});
  writeFileSync('output/checks/player-account-ui.json', JSON.stringify({ passed: false, checks, errors, failure: error.message }, null, 2));
  throw error;
} finally { await browser.close(); }
