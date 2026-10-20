// 特效巡检：身份场里自动对局，抓拍群体锦囊多道指向光束、弃牌展示两种瞬间
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE ?? 'http://localhost:5180/';
const OUT = process.env.OUT ?? 'docs/screenshots/fx';
const [W, H] = (process.env.SIZE ?? '1920x1080').split('x').map(Number);
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: process.env.CHANNEL ?? 'msedge' });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`${BASE}?mode=identity5&seed=${process.env.SEED ?? '424242'}`);
await page.waitForTimeout(1200);
await page.locator('.cand').first().click();
await page.getByRole('button', { name: '确认出战' }).click();
await page.waitForTimeout(2200);

const got = { aoe: 0, discard: 0, seal: false };
const btn = (name) => page.getByRole('button', { name, exact: true });
const vis = (l) => l.isVisible().catch(() => false);
await page.screenshot({ path: `${OUT}/${W}x${H}-seal.png`, clip: { x: 0, y: 0, width: W, height: Math.round(H * 0.55) } });

for (let i = 0; i < 2500 && (got.aoe < 1 || got.discard < 1); i++) {
  if (!got.aoe && (await page.locator('svg.aim').count()) >= 3) {
    await page.waitForTimeout(260);
    await page.screenshot({ path: `${OUT}/${W}x${H}-aoe.png` });
    got.aoe++;
  }
  if (!got.discard && (await page.locator('.discard-note').count())) {
    await page.waitForTimeout(150);
    await page.screenshot({ path: `${OUT}/${W}x${H}-discard.png` });
    got.discard++;
  }
  if (await vis(page.locator('.result-panel'))) break;
  // 本人只做最简单的推进：响应能出就出、濒死不救、弃牌从左选、出牌回合优先打群体锦囊
  if (await vis(btn('不救'))) await btn('不救').click();
  else if (await vis(btn('确认弃牌'))) {
    const cards = page.locator('.hand-card');
    for (let k = 0; (await btn('确认弃牌').isDisabled()) && k < (await cards.count()); k++) await cards.nth(k).click();
    await btn('确认弃牌').click();
  } else if (await vis(btn('响应'))) {
    const c = page.locator('.hand-card.usable').first();
    if (await c.count()) {
      await c.click();
      await btn('响应').click();
    } else await btn('放弃').click();
  } else if (await vis(page.locator('.target-card-picker:not([inert])'))) {
    await page.locator('.target-card-picker .target-choice-card').first().click();
    await page.getByRole('button', { name: /^确认(获得|弃置)$/ }).click();
  } else if (await vis(btn('结束回合'))) {
    const aoe = page.locator('.hand-card.usable', { has: page.locator('.kind-nanman, .kind-wanjian') }).first();
    if (await aoe.count()) {
      await aoe.click();
      await btn('出牌').click();
    } else await btn('结束回合').click();
  }
  await page.waitForTimeout(60);
}
console.log(JSON.stringify({ got, errors }));
await browser.close();
