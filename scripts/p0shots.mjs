// P0 美术验收截图：五人身份场第 1 轮，本人（司令）先对一名角色出杀，结算后截图
// 用法：OUT=目录 TAG=before|after node scripts/p0shots.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const OUT = process.env.OUT ?? 'docs/screenshots/p0';
const TAG = process.env.TAG ?? 'after';
const SIZES = (process.env.SIZES ?? '1920x1080,1366x768,1280x720').split(',').map((s) => s.split('x').map(Number));
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: process.env.CHANNEL ?? 'msedge' });
const report = [];
for (const [W, H] of SIZES) {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // 种子 11：本人为司令、先行动；选第二名候选（白板），避免联谋询问打断
  await page.goto('http://localhost:5180/?mode=identity5&seed=11');
  await page.waitForTimeout(900);
  await page.locator('.cand').nth(1).click();
  await page.getByRole('button', { name: '确认出战' }).click();
  await page.waitForTimeout(2600);
  const sha = page.locator('.hand-card.usable', { has: page.locator('.kind-sha') });
  let hit = false;
  if (await sha.count()) {
    await sha.first().click();
    await page.waitForTimeout(150);
    const t = page.locator('.seat-target');
    if (await t.count()) {
      await t.first().click();
      await page.getByRole('button', { name: '出牌' }).click();
      await page.waitForTimeout(1600);
      hit = true;
    }
  }
  await page.mouse.move(W / 2, 40);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/p0-${TAG}-${W}x${H}.png` });
  // 8 张以上手牌：调试参数补足手牌
  await page.goto('http://localhost:5180/?mode=daili&handdemo=6');
  await page.waitForTimeout(2600);
  const hand = await page.locator('.hand-card').count();
  const out = await page.evaluate(() => [...document.querySelectorAll('.hand-card')].filter((c) => { const r = c.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth; }).length);
  await page.screenshot({ path: `${OUT}/p0-${TAG}-${W}x${H}-hand.png` });
  report.push({ size: `${W}x${H}`, shaPlayed: hit, hand, handOut: out, errors });
  await page.close();
}
await browser.close();
console.log(JSON.stringify(report));
