// 弃牌阶段验收：开局 6 张手牌、体力 4 → 结束回合须弃 2 张，由玩家选择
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

const r = {};
const selfCount = () => page.locator('.slot-self .seat-hand').innerText().then(Number);
const confirm = page.getByRole('button', { name: '确认弃牌' });

r.before = await selfCount();
await page.getByRole('button', { name: '结束回合' }).click();
await page.waitForTimeout(300);
r.phase = await page.locator('.tb-phase').innerText();
r.hint0 = await page.locator('.hint').innerText();
r.confirmDisabled0 = await confirm.isDisabled();
await page.screenshot({ path: `${OUT}/${W}x${H}-8-discard.png` });

const cards = page.locator('.hand-card');
await cards.nth(0).click();
await cards.nth(1).click();
await cards.nth(2).click(); // 已满 2 张，第三张不应被选中
await page.waitForTimeout(250);
r.selected = await page.locator('.hand-card.selected').count();
r.hint2 = await page.locator('.hint').innerText();
r.confirmDisabled2 = await confirm.isDisabled();
await page.screenshot({ path: `${OUT}/${W}x${H}-9-discard-picked.png` });

// 取消其中一张再换选
await cards.nth(1).click();
await cards.nth(3).click();
await page.waitForTimeout(200);
r.selectedAfterSwap = await page.locator('.hand-card.selected').count();

await confirm.click();
await page.waitForTimeout(400);
r.after = await selfCount();
r.turnAfter = await page.locator('.tb-turn').innerText();
r.lastLogs = await page.evaluate(() => document.querySelector('.log-last')?.textContent);
await page.getByRole('button', { name: /战报/ }).click();
await page.waitForTimeout(200);
r.discardLog = await page.locator('.log-list li').filter({ hasText: '弃牌阶段弃置' }).first().innerText();
r.errors = errors;
console.log(JSON.stringify(r, null, 2));
await browser.close();
