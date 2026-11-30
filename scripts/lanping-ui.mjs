// 蓝萍觉醒的界面验收：进入试演局，推进到第 3 个回合触发逢共，选择两项后逐帧截取觉醒动画
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const OUT = process.env.OUT ?? 'docs/screenshots/lanping';
const [W, H] = (process.env.SIZE ?? '1920x1080').split('x').map(Number);
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: process.env.CHANNEL ?? 'msedge' });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto('http://localhost:5180/?mode=lanping');
await page.waitForTimeout(2500);
await page.screenshot({ path: `${OUT}/${W}x${H}-1-lanping.png` });
// lpturns=2：本回合即为蓝萍的第 3 个回合，正常摸牌后、出牌阶段开始时觉醒
await page.goto('http://localhost:5180/?mode=lanping&lpturns=2');
await page.waitForTimeout(2500);
await page.getByRole('button', { name: '设置' }).click();
await page.getByText('对手快速行动').click();
await page.getByRole('button', { name: '关闭' }).click();

const btn = (n) => page.getByRole('button', { name: n, exact: true });
const vis = (l) => l.isVisible().catch(() => false);
let found = false;
for (let i = 0; i < 400 && !found; i++) {
  if (await vis(page.locator('.fenggong-panel'))) {
    found = true;
    break;
  }
  if (await vis(btn('确认弃牌'))) {
    const cards = page.locator('.hand-card');
    for (let k = 0; (await btn('确认弃牌').isDisabled()) && k < (await cards.count()); k++) await cards.nth(k).click();
    await btn('确认弃牌').click();
  } else if (await vis(btn('放弃'))) await btn('放弃').click();
  else if (await vis(btn('不救'))) await btn('不救').click();
  else if (await vis(btn('结束回合'))) await btn('结束回合').click();
  await page.waitForTimeout(150);
}
await page.screenshot({ path: `${OUT}/${W}x${H}-2-fenggong.png` });
if (!found || !(await page.locator('.fenggong-option').first().innerText()).includes('失去戏骨，强化危安')) throw new Error('缺少新版逢共选项');
await page.locator('.fenggong-option').nth(1).click();
await page.locator('.fenggong-option').nth(2).click();
await page.waitForTimeout(300);
await page.screenshot({ path: `${OUT}/${W}x${H}-2b-picked.png` });
await page.getByRole('button', { name: /确认觉醒/ }).click();
const t0 = Date.now();
for (let k = 0; k < 7; k++) {
  await page.screenshot({ path: `${OUT}/${W}x${H}-anim-${k}.png`, clip: { x: 0, y: Math.round(H * 0.45), width: Math.round(W * 0.4), height: Math.round(H * 0.55) } });
  await page.waitForTimeout(170);
}
await page.waitForTimeout(800);
await page.screenshot({ path: `${OUT}/${W}x${H}-3-jiangqing.png` });
const name = await page.locator('.slot-self .seat-name').innerText();
console.log(JSON.stringify({ found, name, ms: Date.now() - t0, errors }));
await browser.close();
