// 评审修改的界面验收：选将技能摘要、卡牌详情区、点击自己头像看技能与装备
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const OUT = process.env.OUT ?? 'docs/screenshots/review-fixes';
const [W, H] = (process.env.SIZE ?? '1920x1080').split('x').map(Number);
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: process.env.CHANNEL ?? 'msedge' });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const r = {};

// 1. 选将：找一个含蒋介石或戴笠的种子
for (const seed of [11, 23, 37, 41, 59, 73, 89, 97, 101, 131]) {
  await page.goto(`http://localhost:5180/?mode=identity5&seed=${seed}`);
  await page.waitForTimeout(700);
  const txt = await page.locator('.cand-row').innerText();
  if (/联谋|暗流/.test(txt)) {
    r.pickSeed = seed;
    break;
  }
}
await page.locator('.cand').first().hover();
await page.waitForTimeout(200);
r.pickSkills = (await page.locator('.cand-skills').allInnerTexts()).map((s) => s.replace(/\s+/g, ' '));
await page.screenshot({ path: `${OUT}/${W}x${H}-1-pick.png` });

// 2. 卡牌详情：戴笠试演，悬停一张【杀】
await page.goto('http://localhost:5180/?mode=daili&equipdemo=1');
await page.waitForTimeout(2500);
await page.locator('.hand-card', { has: page.locator('.kind-wuzhong') }).first().hover();
await page.waitForTimeout(250);
r.detailWuzhong = (await page.locator('.card-detail').innerText()).replace(/\s+/g, ' ');
await page.screenshot({ path: `${OUT}/${W}x${H}-2-detail.png` });
await page.locator('.hand-card', { has: page.locator('.kind-sha') }).first().hover();
await page.waitForTimeout(250);
r.detailSha = (await page.locator('.card-detail').innerText()).replace(/\s+/g, ' ');

// 3. 点击自己的头像：技能与装备
await page.mouse.move(5, 5);
await page.locator('.slot-self .seat-info-btn').click();
await page.waitForTimeout(250);
r.selfCard = (await page.locator('.skill-card').innerText()).replace(/\s+/g, ' ');
await page.screenshot({ path: `${OUT}/${W}x${H}-3-selfcard.png` });

r.errors = errors;
console.log(JSON.stringify(r, null, 1));
await browser.close();
