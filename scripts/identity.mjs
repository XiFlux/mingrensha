import {currentGameHint} from './game-ui-helpers.mjs';
// 五人身份场验收：主菜单 → 选将 → 开局 → 自动打到结算，沿途截取关键状态
// 用法：SIZE=1920x1080 SEED=12345 node scripts/identity.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE ?? 'http://localhost:5180/';
const OUT = process.env.OUT ?? 'docs/screenshots/identity';
const [W, H] = (process.env.SIZE ?? '1920x1080').split('x').map(Number);
const SEED = process.env.SEED ?? '20261018';
mkdirSync(OUT, { recursive: true });
const tag = `${W}x${H}`;

const browser = await chromium.launch({ channel: process.env.CHANNEL ?? 'msedge' });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

// 主菜单
await page.goto(BASE);
await page.waitForTimeout(1500);
await page.screenshot({ path: `${OUT}/${tag}-0-menu.png` });

// 选将
await page.goto(`${BASE}?mode=identity5&seed=${SEED}`);
await page.waitForTimeout(1200);
const myRole = await page.locator('.pick-role .role-seal').getAttribute('aria-label');
await page.locator('.cand').first().click();
await page.waitForTimeout(250);
await page.screenshot({ path: `${OUT}/${tag}-1-pick.png` });
await page.getByRole('button', { name: '确认出战' }).click();
await page.waitForTimeout(2500);
await page.screenshot({ path: `${OUT}/${tag}-2-start.png` });
// 打开“对手快速行动”缩短验收时间
await page.getByRole('button', { name: '设置' }).click();
await page.getByText('对手快速行动').click();
await page.getByRole('button', { name: '关闭' }).click();

const seen = { rangeNote: false, dying: false, saved: false, respond: false, played: {} };
const btn = (name) => page.getByRole('button', { name, exact: true });
const visible = (l) => l.isVisible().catch(() => false);

let steps = 0;
const MAX = Number(process.env.STEPS ?? 1500);
for (; steps < MAX; steps++) {
  if (await visible(page.locator('.result-panel'))) break;
  if (await visible(btn('助摸一张 · 获得盟'))) {
    await btn('助摸一张 · 获得盟').click();
  } else if (await visible(btn('保持不变'))) {
    await btn('保持不变').click();
  } else if (await visible(btn('确认保留，弃置其余'))) {
    for (const area of await page.locator('.flood-area').all()) if (await area.locator('button').count()) await area.locator('button').first().click();
    await btn('确认保留，弃置其余').click();
  } else if (await visible(btn('使用桃'))) {
    if (!seen.dying) {
      await page.screenshot({ path: `${OUT}/${tag}-4-dying.png` });
      seen.dying = true;
    }
    if (await btn('使用桃').isEnabled()) {
      await btn('使用桃').click();
      seen.saved = true;
    } else await btn('不救').click();
  } else if (await visible(btn('确认弃牌'))) {
    const cards = page.locator('.hand-card');
    for (let i = 0; (await btn('确认弃牌').isDisabled()) && i < (await cards.count()); i++) await cards.nth(i).click();
    await btn('确认弃牌').click();
  } else if (await visible(page.locator('.target-card-picker:not([inert])'))) {
    // 过河拆桥 / 顺手牵羊选牌
    if (!seen.pick) await page.screenshot({ path: `${OUT}/${tag}-7-pick.png` });
    seen.pick = (seen.pick ?? 0) + 1;
    await page.locator('.target-card-picker .target-choice-card').first().click();
    await page.getByRole('button', { name: /^确认(获得|弃置)$/ }).click();
  } else if (await visible(btn('响应'))) {
    seen.respond = true;
    const hint = await currentGameHint(page);
    if (!seen.trickAsk && /帮派火并|乱枪齐发|决斗/.test(hint)) {
      await page.screenshot({ path: `${OUT}/${tag}-6-trick.png` });
      seen.trickAsk = hint;
    }
    const card = page.locator('.hand-card.usable').first();
    if (await card.count()) {
      await card.click();
      await btn('响应').click();
    } else await btn('放弃').click();
  } else if (await visible(btn('结束回合'))) {
    if (await visible(btn('毁堤 · 限定'))) { await btn('毁堤 · 限定').click(); continue; }
    // 本人回合：依次尝试可用的牌（装备、锦囊、酒、杀），需要目标时选第一个可选目标
    const usable = page.locator('.hand-card.usable');
    let played = false;
    const n = await usable.count();
    for (let i = 0; i < n && !played; i++) {
      const c = usable.nth(i);
      const kind = (await c.locator('.card-face').getAttribute('class')).replace('card-face kind-', '');
      await c.click();
      await page.waitForTimeout(120);
      if (kind === 'sha' && !seen.rangeNote && (await page.locator('.seat-note').count())) {
        await page.screenshot({ path: `${OUT}/${tag}-3-range.png` });
        seen.rangeNote = true;
      }
      const target = page.locator('.seat.is-targetable .seat-target').first();
      if (await target.count()) await target.click();
      if (await btn('出牌').isEnabled()) {
        await btn('出牌').click();
        seen.played[kind] = (seen.played[kind] ?? 0) + 1;
        played = true;
        await page.waitForTimeout(500);
      } else await btn('取消选牌').click().catch(() => {});
    }
    if (!played) await btn('结束回合').click();
  }
  await page.waitForTimeout(200);
}
if (MAX < 1500) await page.screenshot({ path: `${OUT}/${tag}-mid.png` });
if (MAX >= 1500) await page.locator('.result-panel').waitFor({ timeout: 180000 }).catch(() => {});
await page.waitForTimeout(400);
await page.screenshot({ path: `${OUT}/${tag}-5-result.png` });
const result = await page.locator('.result-panel').innerText().catch(() => '(未结束)');
const seats = await page.locator('.seat-slot').count();
const round = await page.locator('.tb-phase').innerText().catch(() => '');
console.log(JSON.stringify({ myRole, seats, round: round.split('\n')[0], steps, seen, result: result.replace(/\s+/g, ' ').slice(0, 200), errors }, null, 1));
await browser.close();
