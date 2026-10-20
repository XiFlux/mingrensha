// 【杀】指向光束逐帧截图：本人对胡蝶出杀，连续截取光束生长到淡出
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

// fxslow=4 与下方 0.25 倍动画速率配合，把光束放慢 4 倍逐帧检查
const URL = process.env.URL ?? 'http://localhost:5180/?mode=demo6&fxslow=4';
const OUT = process.env.OUT ?? 'docs/screenshots/aimfx';
const [W, H] = (process.env.SIZE ?? '1920x1080').split('x').map(Number);
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: process.env.CHANNEL ?? 'msedge' });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(URL);
await page.waitForTimeout(2200);

const cdp = await page.context().newCDPSession(page);
await cdp.send('Animation.enable');
await cdp.send('Animation.setPlaybackRate', { playbackRate: 0.25 });
await page.locator('.hand-card', { has: page.locator('.kind-sha') }).first().click();
await page.locator(`.slot-${process.env.TARGET ?? 'top'} .seat-target`).click();
await page.waitForTimeout(250);
await page.getByRole('button', { name: '出牌' }).click();
const t0 = Date.now();
const times = [];
for (let i = 0; i < 8; i++) {
  await page.screenshot({ path: `${OUT}/aim-${i}.jpg`, type: 'jpeg', quality: 70 });
  times.push(Date.now() - t0);
  await page.waitForTimeout(250);
}
console.log(JSON.stringify({ times, errors }));
await browser.close();
