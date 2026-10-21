import {currentGameHint,lastGameLog} from './game-ui-helpers.mjs';
// 戴笠【暗流】验收：开启暗流 → 任选一张牌 → 选两名目标 → 出牌，检查两人各掉 1 点体力
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const OUT = process.env.OUT ?? 'docs/screenshots/daili';
const [W, H] = (process.env.SIZE ?? '1920x1080').split('x').map(Number);
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: process.env.CHANNEL ?? 'msedge' });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto('http://localhost:5180/?mode=daili');
await page.waitForTimeout(2500);

const hp = () => page.$$eval('.seat-slot', (els) => els.map((e) => e.querySelector('.hp-count')?.textContent));
const before = await hp();
await page.getByRole('button', { name: '暗流' }).click();
await page.waitForTimeout(200);
await page.locator('.hand-card', { has: page.locator('.kind-shan') }).first().click();
await page.waitForTimeout(200);
const targets = page.locator('.seat-target');
await targets.nth(0).click();
await targets.nth(2).click();
await page.waitForTimeout(250);
const hint = await currentGameHint(page);
await page.screenshot({ path: `${OUT}/${W}x${H}-1-targets.png` });
await page.getByRole('button', { name: '出牌' }).click();
await page.waitForTimeout(450);
await page.screenshot({ path: `${OUT}/${W}x${H}-2-beams.png` });
await page.waitForTimeout(1800);
await page.screenshot({ path: `${OUT}/${W}x${H}-3-resolved.png` });
const after = await hp();
const again = await page.getByRole('button', { name: /暗流/ }).first().innerText();
const log = await lastGameLog(page);
console.log(JSON.stringify({ hint, before, after, again, log, errors }, null, 1));
await browser.close();
