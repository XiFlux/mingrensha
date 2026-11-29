import {currentGameHint,lastGameLog} from './game-ui-helpers.mjs';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';

const out = 'output/playwright/skills';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge' });
const report = [];
const base = 'http://127.0.0.1:5180/scripts/fixtures/legacy.html';
const visible = async l => l.isVisible().catch(() => false);
const uiLayout = page => page.evaluate(() => {
  const rects = [...document.querySelectorAll('.seat-slot')].map(el => ({ pid: el.dataset.pid, r: el.getBoundingClientRect() }));
  const overlaps = [];
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
    const a = rects[i].r, b = rects[j].r;
    if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) overlaps.push([rects[i].pid, rects[j].pid]);
  }
  const outside = rects.filter(({ r }) => r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight).map(x => x.pid);
  const handOutside = [...document.querySelectorAll('.hand-card')].filter(el => { const r = el.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth || r.bottom > innerHeight + 1; }).length;
  const smallButtons = [...document.querySelectorAll('.btn-row button')].filter(el => el.getBoundingClientRect().height < 44).length;
  const buttonsTouchCards = [...document.querySelectorAll('.btn-row button')].some(b => [...document.querySelectorAll('.hand-card')].some(c => {
    const a = b.getBoundingClientRect(), r = c.getBoundingClientRect();
    return a.left < r.right && r.left < a.right && a.top < r.bottom && r.top < a.bottom;
  }));
  return { overlaps, outside, handOutside, smallButtons, buttonsTouchCards };
});
const check = layout => { assert.deepEqual(layout.overlaps, []); assert.deepEqual(layout.outside, []); assert.equal(layout.handOutside, 0); assert.equal(layout.smallButtons, 0); assert.equal(layout.buttonsTouchCards, false); };

try {
  for (const [width, height] of (process.env.ALLY_ONLY ? [] : [[1920, 1080], [1366, 768], [1280, 720]])) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${base}?mode=jiang`);
    await page.locator('.hand-card').first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(1800);
    const before = await uiLayout(page); check(before);
    await page.screenshot({ path: `${out}/${width}x${height}-1-initial.png` });
    await page.locator('.hand-card', { has: page.locator('.kind-sha') }).first().press('Enter');
    await page.locator('[data-pid="2"] .seat-target').click();
    await page.waitForTimeout(250);
    const selected = await uiLayout(page); check(selected);
    await page.screenshot({ path: `${out}/${width}x${height}-2-target.png` });
    await page.getByRole('button', { name: '出牌', exact: true }).click();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${out}/${width}x${height}-3-resolved.png` });
    const handCounts = page.locator('.hand-chip b');
    assert.equal(await handCounts.count(), 6);
    const beforeDraw = await handCounts.evaluateAll(els => els.reduce((sum, el) => sum + Number(el.textContent), 0));
    await page.locator('.hand-card', { has: page.locator('.kind-wuzhong') }).first().press('Enter');
    await page.getByRole('button', { name: '出牌', exact: true }).click();
    await page.waitForTimeout(1600);
    const afterDraw = await handCounts.evaluateAll(els => els.reduce((sum, el) => sum + Number(el.textContent), 0));
    assert.equal(afterDraw - beforeDraw, 7); // 使用一张牌，四名目标各摸两张
    await page.getByRole('button', { name: '毁堤 · 限定', exact: true }).click();
    assert.equal(await page.getByRole('button', { name: '毁堤 · 已用', exact: true }).isDisabled(), true);
    await page.screenshot({ path: `${out}/${width}x${height}-4-huidi.png` });
    const after = await uiLayout(page); check(after);
    assert.deepEqual(errors, []);
    report.push({ width, height, initial: before, selected, after, multiTargetWuzhongCardsGained: afterDraw - beforeDraw, errors });
    await page.close();
  }
  // 盟友视角：按真实操作推进至冲淹与余祸，不注入对局状态。
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(`${base}?mode=jiang&seat=ally`);
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await page.getByText('对手快速行动', { exact: true }).click();
  await page.getByRole('button', { name: '关闭', exact: true }).click();
  const seen = { offer: false, modify: false, flood: false, aftermath: false };
  const btn = name => page.getByRole('button', { name, exact: true });
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline && !seen.aftermath) {
    if (await visible(btn('助摸一张 · 获得盟'))) {
      if (!seen.offer) await page.screenshot({ path: `${out}/ally-1-offer.png` });
      seen.offer = true; await btn('助摸一张 · 获得盟').click();
    } else if (await visible(btn('保持不变'))) {
      if (!seen.modify) {
        const add = btn('增加目标'), remove = btn('移除目标');
        if (await remove.isEnabled()) await remove.click(); else await add.click();
        const target = page.locator('.seat.is-targetable .seat-target').first();
        await target.click();
        await page.keyboard.press('Escape');
        assert.ok(await btn('确认调整').isDisabled());
        await target.click();
        await page.screenshot({ path: `${out}/ally-2-modify.png` });
        const layout = await uiLayout(page); check(layout);
        await btn('确认调整').click(); seen.modify = true;
      } else await btn('保持不变').click();
    } else if (await visible(btn('确认保留，弃置其余'))) {
      for (const area of await page.locator('.flood-area').all()) {
        if (await area.locator('button').count()) await area.locator('button').first().click();
      }
      await page.screenshot({ path: `${out}/ally-3-chongyan.png` });
      await btn('确认保留，弃置其余').click(); seen.flood = true;
    } else if (await visible(btn('响应'))) {
      const usable = page.locator('.hand-card.usable').first();
      if (await usable.count()) { await usable.press('Enter'); await btn('响应').click(); }
      else await btn('放弃').click();
    } else if (await visible(btn('使用桃'))) {
      if (await btn('使用桃').isEnabled()) await btn('使用桃').click(); else await btn('不救').click();
    } else if (await visible(btn('确认弃牌'))) {
      if (await btn('确认弃牌').isEnabled()) await btn('确认弃牌').click();
      else await page.locator('.hand-card:not(.selected)').first().press('Enter');
    } else if (await visible(btn('结束回合'))) {
      if ((await page.locator('.tb-phase').innerText()).includes('第 3 轮')) {
        seen.aftermath = true;
        await page.waitForTimeout(800);
        assert.equal(await page.locator('.hurt-num').count(), 0);
        await page.screenshot({ path: `${out}/ally-4-yuhuo.png` });
        break;
      }
      const peach = page.locator('.hand-card.usable', { has: page.locator('.kind-tao') }).first();
      if (await peach.count()) { await peach.press('Enter'); await btn('出牌').click(); }
      else await btn('结束回合').click();
    } else if (await visible(page.locator('.result-panel'))) break;
    await page.waitForTimeout(100);
  }
  if (!seen.aftermath) {
    await page.screenshot({ path: `${out}/ally-failure.png` });
    console.log(JSON.stringify({ seen, phase: await page.locator('.tb-phase').innerText(), hint: await currentGameHint(page), result: await page.locator('.result-panel').count(), log: await lastGameLog(page) }));
  }
  assert.deepEqual(seen, { offer: true, modify: true, flood: true, aftermath: true });
  assert.deepEqual(errors, []);
  await page.close();
  writeFileSync(`${out}/report.json`, JSON.stringify({ report, ally: seen }, null, 2));
  console.log(JSON.stringify({ report, ally: seen }, null, 2));
} finally { await browser.close(); }
