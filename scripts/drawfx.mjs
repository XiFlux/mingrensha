// 摸牌动效逐帧截图：本人使用【无中生有】摸两张，以及对手回合开始摸牌
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

// fxslow=5 让三维抽牌放慢 5 倍，与下方二维动画 0.2 倍播放速率对齐
const URL = process.env.URL ?? 'http://localhost:5180/?mode=demo6&fxslow=5';
const OUT = process.env.OUT ?? 'docs/screenshots/drawfx';
const [W, H] = (process.env.SIZE ?? '1920x1080').split('x').map(Number);
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: process.env.CHANNEL ?? 'msedge' });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(URL);
await page.waitForTimeout(2200);

// 截图本身较慢：把二维动画放慢到 0.2 倍便于逐帧检查（三维部分不受影响）
const cdp = await page.context().newCDPSession(page);
await cdp.send('Animation.enable');
await cdp.send('Animation.setPlaybackRate', { playbackRate: Number(process.env.RATE ?? 0.2) });
await page.locator('.hand-card', { has: page.locator('.kind-wuzhong') }).first().click();
await page.getByRole('button', { name: '出牌' }).click();
// 出牌飞行 380ms + 结算 260ms 后摸牌；之后每 110ms 截一帧
await page.waitForTimeout(700);
for (let i = 0; i < 10; i++) {
  await page.screenshot({ path: `${OUT}/self-${String(i).padStart(2, '0')}.png`, clip: { x: 0, y: H * 0.25, width: W, height: H * 0.75 } });
  await page.waitForTimeout(250);
}
const handCount = await page.locator('.hand-card').count();

// 对手摸牌：结束回合（先处理弃牌），截黄金荣回合开始
await page.getByRole('button', { name: '结束回合' }).click();
await page.waitForTimeout(200);
const confirm = page.getByRole('button', { name: '确认弃牌' });
if (await confirm.isVisible()) {
  const cards = page.locator('.hand-card');
  for (let i = 0; (await confirm.isDisabled()) && i < (await cards.count()); i++) await cards.nth(i).click();
  await confirm.click();
}
for (let i = 0; i < 6; i++) {
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${OUT}/opp-${i}.png` });
}
console.log(JSON.stringify({ handCount, errors }));
await browser.close();
