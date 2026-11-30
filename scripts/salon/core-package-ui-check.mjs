import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { preview } from 'vite';
import { chromium } from 'playwright';

const dir = resolve('output/framework-core');
const installed = JSON.parse(await readFile(resolve(dir, 'assets/packages/index.json'), 'utf8'));
assert.deepEqual(installed.characters, []);
assert.deepEqual(await readdir(resolve(dir, 'assets/packages')), ['index.json']);
const server = await preview({configFile: false, logLevel: 'error', build: {outDir: dir},
  preview: {host: '127.0.0.1', port: 0, open: false}});
let browser;
try {
  const { port } = server.httpServer.address();
  const url = 'http://127.0.0.1:' + port + '/?mode=codex';
  browser = await chromium.launch(process.env.PW_CHROMIUM_EXECUTABLE_PATH
    ? {executablePath: process.env.PW_CHROMIUM_EXECUTABLE_PATH}
    : {channel: process.platform === 'win32' ? 'msedge' : 'chromium'});
  const page = await browser.newPage({reducedMotion: 'reduce'});
  const errors = [];
  const archives = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (r.url().includes('/assets/packages/') && r.url().endsWith('.zip')) archives.push(r.url()); });
  await page.goto(url);
  await page.getByRole('button', {name:'角色包', exact:true}).click();
  assert.match(await page.locator('.pkg-total').innerText(), /0 位/u);
  await page.getByLabel('角色或外观 ZIP').setInputFiles(resolve('examples/firstguest-1.0.0.mrs-character.zip'));
  await page.getByText('已安装试演来客').waitFor();
  await page.reload();
  await page.getByRole('button', {name:'查看试演来客', exact:true}).waitFor();
  assert.equal(await page.locator('.codex-card').count(), 1);
  assert.deepEqual(archives, []);
  assert.deepEqual(errors, []);
  console.log('Core started with zero characters. First local ZIP survives reload, without an official archive request.');
} finally {
  if (browser) await browser.close();
  await new Promise((done, fail) => server.httpServer.close(error => error ? fail(error) : done()));
}
