import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';

const out = process.env.OUT ?? 'output/playwright/polish';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge' });
const sizes = [[1920, 1080], [1366, 768], [1280, 720], [1068, 871]];
const report = [];
const base = 'http://127.0.0.1:5180/';
const settle = async page => {
  await page.evaluate(() => document.fonts.ready);
  await page.locator('.health-gun').first().waitFor();
  await page.waitForFunction(() => [...document.querySelectorAll('.seat img')].every(i => i.complete && i.naturalWidth > 0));
  await page.waitForTimeout(500);
};
const layout = page => page.evaluate(() => {
  const items = [...document.querySelectorAll('.seat-slot')].map(el => ({ pid: el.dataset.pid, r: el.getBoundingClientRect() }));
  const outside = items.filter(({ r }) => r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight).map(x => x.pid);
  const overlaps = [];
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const a = items[i].r, b = items[j].r;
    if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) overlaps.push([items[i].pid, items[j].pid]);
  }
  const health = [...document.querySelectorAll('.seat-slot .health-rail')].map(el => {
    const r = el.getBoundingClientRect(), frame = el.closest('.seat').querySelector('.seat-frame').getBoundingClientRect();
    return { rightOfFrame: r.left >= frame.right + 3, inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, count: el.children.length, text: el.textContent.trim() };
  });
  const smallButtons = [...document.querySelectorAll('.btn-row button,.seat-role-button')].filter(el => el.getBoundingClientRect().height < 44).length;
  const nestedButtons = document.querySelectorAll('button button').length;
  const details = [...document.querySelectorAll('.seat')].map(el => {
    const frame = el.querySelector('.seat-frame'), f = frame.getBoundingClientRect();
    const handStyle = getComputedStyle(el.querySelector('.seat-hand'));
    const plate = el.querySelector('.seat-plate').getBoundingClientRect();
    const name = el.querySelector('.seat-name').getBoundingClientRect();
    const role = el.querySelector('.seat-role-button,.seat-role-static');
    const badge = role?.getBoundingClientRect();
    const hand = el.querySelector('.seat-hand').getBoundingClientRect();
    const skills = el.querySelector('.seat-skills')?.getBoundingClientRect();
    const h = el.querySelector('.health-rail').getBoundingClientRect();
    const equip = [...el.querySelectorAll('.seat-equips li')].map(x => x.getBoundingClientRect());
    return {
      framed: parseFloat(getComputedStyle(frame).borderLeftWidth) > 0,
      bareHandCount: handStyle.borderTopWidth === '0px' && handStyle.backgroundColor === 'rgba(0, 0, 0, 0)' && handStyle.boxShadow === 'none',
      fourEquipSlots: equip.length === 4 && equip.every(r => r.left >= plate.left && r.right <= plate.right + 1 && r.top >= plate.top && r.bottom <= plate.bottom + 1),
      nameAboveEquipment: name.bottom <= plate.top + 1,
      outsideBadge: !badge || badge.x < f.x && badge.y < f.y && badge.width >= 90 && badge.height >= 44 && badge.x >= 0 && badge.y >= 0 && badge.right <= innerWidth && !(badge.left < hand.right && hand.left < badge.right && badge.top < hand.bottom && hand.top < badge.bottom),
      badgeAspect: !role || getComputedStyle(role.querySelector('img')).objectFit === 'contain',
      sideSkills: !skills || skills.left > f.right && skills.top >= h.bottom + 3 && skills.bottom <= innerHeight,
    };
  });
  return { outside, overlaps, health, smallButtons, nestedButtons, details };
});
const checkLayout = data => {
  assert.deepEqual(data.outside, []);
  assert.deepEqual(data.overlaps, []);
  assert.equal(data.smallButtons, 0);
  assert.equal(data.nestedButtons, 0);
  assert.ok(data.health.every(h => h.rightOfFrame && h.inside && h.text === '' && h.count >= 4));
  assert.ok(data.details.every(d => Object.values(d).every(Boolean)), JSON.stringify(data.details));
};
const phaseAndHand = async page => ({ phase: await page.locator('.tb-phase').innerText(), hand: await page.locator('.seat-hand').allTextContents(), selected: await page.locator('.seat.is-targeted').count() });

try {
  for (const [width, height] of sizes) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${base}?mode=jiang`);
    await settle(page);
    const initial = await layout(page); checkLayout(initial);
    assert.equal(await page.locator('.seat-slot').count(), 6);
    assert.equal(await page.locator('.seat .health-gun.full').count(), 24);
    assert.equal(await page.locator('.seat-hp,.hp-num').count(), 0);
    assert.deepEqual(await page.locator('.slot-self .seat-skill').allTextContents(), ['联谋', '毁堤']);
    assert.equal(await page.locator('.seat:not(.seat-self) .seat-skill').count(), 0);
    await page.screenshot({ path: `${out}/${width}x${height}-1-initial.png` });
    await page.locator('.hand-card', { has: page.locator('.kind-sha') }).first().press('Enter');
    await page.locator('[data-pid="2"] .seat-target').click();
    const selected = await layout(page); checkLayout(selected);
    await page.screenshot({ path: `${out}/${width}x${height}-2-target.png` });
    await page.getByRole('button', { name: '出牌', exact: true }).click();
    await page.waitForTimeout(1800);
    assert.ok(await page.locator('.health-gun.empty').count() > 0);
    const resolved = await layout(page); checkLayout(resolved);
    await page.screenshot({ path: `${out}/${width}x${height}-3-resolved.png` });
    await page.locator('.hand-card', { has: page.locator('.kind-sniper') }).press('Enter');
    await page.getByRole('button', { name: '出牌', exact: true }).click();
    await page.locator('.slot-self .seat-equips .eq-weapon.eq-filled').waitFor();
    assert.equal(await page.locator('.slot-self .seat-equips .eq-weapon span').innerText(), '狙击枪');
    assert.equal(await page.locator('.slot-self .seat-equips .eq-empty').count(), 3);
    checkLayout(await layout(page));
    await page.screenshot({ path: `${out}/${width}x${height}-equipment.png` });

    await page.goto(`${base}?mode=jiang&seat=ally`);
    await page.getByRole('button', { name: '助摸一张 · 获得盟', exact: true }).waitFor();
    await settle(page);
    assert.equal(await page.locator('[data-pid="1"] .health-gun.full').count(), 5);
    assert.equal(await page.locator('.seat-role-static').count(), 2);
    assert.equal(await page.locator('.seat-role-button').count(), 3);
    const allyLayout = await layout(page); checkLayout(allyLayout);
    const unchanged = await phaseAndHand(page);
    const role = page.locator('[data-pid="2"] .seat-role-button');
    await role.click();
    const popup = page.getByRole('dialog', { name: /标注.*身份/ });
    const rect = await popup.boundingBox();
    assert.ok(rect.x >= 0 && rect.y >= 0 && rect.x + rect.width <= width && rect.y + rect.height <= height);
    await page.getByRole('button', { name: '猜测为参谋', exact: true }).click();
    assert.match(await role.getAttribute('aria-label'), /当前猜测参谋/);
    assert.equal(await role.locator('.role-guess-mark').innerText(), '疑');
    await role.click();
    await page.getByRole('button', { name: '猜测为特务', exact: true }).click();
    assert.match(await role.getAttribute('aria-label'), /当前猜测特务/);
    assert.deepEqual(await phaseAndHand(page), unchanged);
    await page.locator('[data-pid="4"] .seat-role-button').click();
    await page.screenshot({ path: `${out}/${width}x${height}-4-guess.png` });
    await page.keyboard.press('Escape');
    assert.equal(await popup.count(), 0);
    assert.ok(await page.locator('[data-pid="4"] .seat-role-button').evaluate(el => el === document.activeElement));
    await role.click();
    await page.getByRole('button', { name: '清除猜测', exact: true }).click();
    assert.match(await role.getAttribute('aria-label'), /尚未猜测/);
    assert.equal(await role.locator('.role-guess-mark').count(), 0);
    assert.deepEqual(await phaseAndHand(page), unchanged);

    // 在实际联谋目标选择中操作身份名牌：不能误选目标或清空已有选择。
    await page.getByRole('button', { name: '助摸一张 · 获得盟', exact: true }).click();
    await page.getByRole('button', { name: '保持不变', exact: true }).waitFor();
    const add = page.getByRole('button', { name: '增加目标', exact: true });
    if (await add.isEnabled()) await add.click();
    else await page.getByRole('button', { name: '移除目标', exact: true }).click();
    await page.locator('.seat.is-targetable .seat-target').first().click();
    const targetState = await phaseAndHand(page);
    const hint = await page.locator('.hint').innerText();
    assert.equal(targetState.selected, 1);
    await role.click();
    await page.getByRole('button', { name: '猜测为叛徒', exact: true }).click();
    assert.deepEqual(await phaseAndHand(page), targetState);
    assert.equal(await page.locator('.hint').innerText(), hint);
    assert.ok(await page.getByRole('button', { name: '确认调整', exact: true }).isEnabled());
    await role.click();
    await page.keyboard.press('Escape');
    assert.deepEqual(await phaseAndHand(page), targetState);
    assert.deepEqual(errors, []);
    report.push({ width, height, initial, selected, resolved, allyLayout, guess: 'set/change/clear/Escape/focus; target preserved', errors });
    await page.close();
  }
  writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report.map(({ width, height, guess, errors }) => ({ width, height, guess, errors })), null, 2));
} finally { await browser.close(); }
