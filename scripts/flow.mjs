// 交互流程巡检：结束回合 → 电脑行动 → 本人响应/放弃 → 受伤反馈 → 回到本人回合
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const URL = process.env.URL ?? 'http://localhost:5180/?mode=demo6';
const OUT = process.env.OUT ?? 'docs/screenshots';
const [W, H] = (process.env.SIZE ?? '1920x1080').split('x').map(Number);
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: process.env.CHANNEL ?? 'msedge' });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(URL);
await page.waitForTimeout(2000);

const seen = { respond: false, hurt: false, gaveUp: false, responded: false };
for (let step = 0; step < 400; step++) {
  const respond = page.getByRole('button', { name: '响应', exact: true });
  const end = page.getByRole('button', { name: '结束回合' });
  const confirmDiscard = page.getByRole('button', { name: '确认弃牌' });
  if (await confirmDiscard.isVisible().catch(() => false)) {
    // 弃牌阶段：从左到右逐张选，直到按钮可用
    const cards = page.locator('.hand-card');
    for (let i = 0; (await confirmDiscard.isDisabled()) && i < (await cards.count()); i++) await cards.nth(i).click();
    await confirmDiscard.click();
  } else if (await respond.isVisible().catch(() => false)) {
    if (!seen.respond) {
      await page.screenshot({ path: `${OUT}/${W}x${H}-4-respond.png` });
      seen.respond = true;
    }
    const shan = page.locator('.hand-card', { has: page.locator('.kind-shan') }).first();
    if (!seen.gaveUp || !(await shan.count())) {
      await page.getByRole('button', { name: '放弃' }).click();
      seen.gaveUp = true;
      await page.waitForTimeout(160);
      if (!seen.hurt) {
        await page.screenshot({ path: `${OUT}/${W}x${H}-5-hurt.png` });
        seen.hurt = true;
      }
    } else {
      await shan.click();
      await page.waitForTimeout(200);
      await respond.click();
      seen.responded = true;
    }
  } else if (await end.isVisible().catch(() => false)) {
    if (seen.hurt && seen.responded) break;
    // 若受伤且有桃，演示使用桃
    const tao = page.locator('.hand-card.usable', { has: page.locator('.kind-tao') }).first();
    if (seen.hurt && (await tao.count())) {
      await tao.click();
      await page.getByRole('button', { name: '出牌' }).click();
      await page.waitForTimeout(900);
      await page.screenshot({ path: `${OUT}/${W}x${H}-6-tao.png` });
    }
    await end.click();
  }
  await page.waitForTimeout(250);
}
// 状态一致性：座位手牌数 = 手牌区张数（本人），日志条数 = 计数徽标
const check = await page.evaluate(() => {
  const selfCount = Number(document.querySelector('.slot-self .seat-hand')?.textContent);
  const handCards = document.querySelectorAll('.hand-card').length;
  return { selfCount, handCards };
});
await page.getByRole('button', { name: /战报/ }).click();
await page.waitForTimeout(300);
await page.screenshot({ path: `${OUT}/${W}x${H}-7-log.png` });
console.log(JSON.stringify({ seen, check, errors }, null, 2));
await browser.close();
