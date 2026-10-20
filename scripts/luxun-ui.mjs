// 鲁迅、张啸林界面验收：虚拟牌样式、帮主、附敌询问
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const OUT = process.env.OUT ?? 'docs/screenshots/luxun';
const [W, H] = (process.env.SIZE ?? '1920x1080').split('x').map(Number);
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: process.env.CHANNEL ?? 'msedge' });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto('http://localhost:5180/?mode=luxun');
await page.waitForTimeout(2500);
// 选第一张杀，对二号位使用
const sha = page.locator('.hand-card', { hasText: '杀' }).first();
await sha.click();
await page.locator('.seat-slot[data-pid="1"] .seat-target').click();
await page.getByRole('button', { name: '出牌', exact: true }).click();
await page.waitForTimeout(500);
for (let i = 0; i < 20; i++) {
  if (await page.getByRole('button', { name: '结束回合' }).isVisible().catch(() => false)) break;
  await page.waitForTimeout(300);
}
await page.waitForTimeout(800);
await page.screenshot({ path: `${OUT}/${W}x${H}-1-virtual.png` });
const virt = await page.locator('.hand-card.is-virtual').count();
await page.goto('http://localhost:5180/?mode=zhangxl');
await page.waitForTimeout(2500);
await page.getByRole('button', { name: '帮主', exact: true }).click();
await page.waitForTimeout(700);
await page.screenshot({ path: `${OUT}/${W}x${H}-2-bangzhu.png` });
// 继续推进，等待附敌询问
await page.getByRole('button', { name: '设置' }).click();
await page.getByText('对手快速行动').click();
await page.getByRole('button', { name: '关闭' }).click();
let fudi = false;
for (let i = 0; i < 300 && !fudi; i++) {
  if (await page.getByRole('button', { name: '附敌 · 交出' }).isVisible().catch(() => false)) { fudi = true; break; }
  for (const n of ['结束回合', '放弃', '不判定', '不救']) {
    const b = page.getByRole('button', { name: n, exact: true });
    if (await b.isVisible().catch(() => false) && await b.isEnabled().catch(() => false)) { await b.click(); break; }
  }
  if (await page.getByRole('button', { name: '确认弃牌' }).isVisible().catch(() => false)) {
    const cards = page.locator('.hand-card');
    for (let k = 0; (await page.getByRole('button', { name: '确认弃牌' }).isDisabled()) && k < (await cards.count()); k++) await cards.nth(k).click();
    await page.getByRole('button', { name: '确认弃牌' }).click();
  }
  await page.waitForTimeout(150);
}
if (fudi) {
  await page.locator('.hand-card').first().click();
  const t = page.locator('.seat-target').first();
  await t.click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/${W}x${H}-3-fudi.png` });
  await page.getByRole('button', { name: '附敌 · 交出' }).click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/${W}x${H}-4-fudi-mark.png` });
}
console.log(JSON.stringify({ virt, fudi, errors }));
await browser.close();
