import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdirSync, writeFileSync} from 'node:fs';

const base = process.env.MRS_REVIEW_URL ?? 'http://127.0.0.1:5180';
const out = 'output/playwright/skill-fx';
const render = process.argv.includes('--render');
mkdirSync(out, {recursive: true});
const browser = await chromium.launch({channel: 'msedge'});
const errors = [];
const report = [];
try {
  const page = await browser.newPage({viewport: {width: 1366, height: 768}});
  page.on('pageerror', error => errors.push(error.message));
  const button = name => page.getByRole('button', {name, exact: true});
  const stage = page.locator('.stage');
  async function open(path) {
    await page.goto(base + path, {waitUntil: 'domcontentloaded'});
  }
  async function checkTable() {
    assert.equal(await page.locator('.skill-cutin').count(), 0);
    assert.equal(await stage.evaluate(el => el.inert), false);
  }
  for (const [entry, legacy] of [['/', false], ['/scripts/fixtures/legacy.html', true]]) {
    await open(entry + '?mode=jiang');
    const action = button(legacy ? '毁堤 · 限定' : '毁堤');
    await action.waitFor();
    await page.evaluate(() => document.fonts.ready);
    await action.click();
    await checkTable();
    assert.ok(await button(legacy ? '毁堤 · 已用' : '毁堤').isDisabled());
    if (!legacy) {
      const flash = page.locator('.slot-self .skill-flash').filter({hasText: '毁堤'});
      await flash.waitFor();
      const centered = await flash.evaluate(el => {
        const card = el.closest('.seat').getBoundingClientRect();
        const badge = el.getBoundingClientRect();
        return Math.abs(badge.left + badge.right - card.left - card.right) < 4
          && Math.abs(badge.top + badge.bottom - card.top - card.bottom) < 4;
      });
      assert.ok(centered, '技能名应出现在发动者角色牌中心');
      await page.screenshot({path: out + '/game-huidi.png'});
      await flash.waitFor({state: 'detached'});
    }
    await open(entry + '?mode=lanping&lpturns=2');
    const options = page.locator('.fenggong-option');
    await options.first().waitFor();
    await checkTable();
    await options.nth(1).click();
    await options.nth(2).click();
    await page.getByRole('button', {name: /确认觉醒/}).click();
    await page.locator('.slot-self .seat-name').filter({hasText: '江青'}).waitFor();
    await checkTable();
    report.push({entry, cases: ['毁堤只发动一次', '逢共直接选择两项并更换立绘']});
  }

  await open('/?mode=junpei');
  await button('雄㚖').click();
  await checkTable();
  await page.locator('.slot-self .skill-flash').filter({hasText: '雄㚖'}).waitFor();
  assert.ok(await button('雄㚖').isDisabled());

  await page.emulateMedia({reducedMotion: 'reduce'});
  await open('/?mode=jiang');
  await button('毁堤').click();
  const flash = page.locator('.slot-self .skill-flash').filter({hasText: '毁堤'});
  await flash.waitFor();
  assert.equal(await flash.evaluate(el => getComputedStyle(el).animationName), 'none');
  await flash.waitFor({state: 'detached'});

  await page.emulateMedia({reducedMotion: 'no-preference'});
  for (const result of ['success', 'fail']) {
    await open('/scripts/fixtures/skill-cutin.html?result=' + result);
    await page.evaluate(() => document.fonts.ready);
    await button('播放任务结局').waitFor();
    await page.clock.install();
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 100)));
    await button('播放任务结局').click();
    const cutin = page.locator('.cutin-chaocuo-' + result);
    await cutin.waitFor();
    if (render) {
      const frames = out + '/chaocuo-' + result + '-frames';
      mkdirSync(frames, {recursive: true});
      for (let i = 0; i < 90; i++) {
        await page.clock.runFor(33);
        await page.screenshot({path: frames + '/' + String(i).padStart(3, '0') + '.png'});
      }
    }
    await page.clock.runFor(3001);
    await cutin.waitFor({state: 'detached'});
    await page.clock.resume();
  }
  assert.deepEqual(errors, []);
  mkdirSync('output/checks', {recursive: true});
  writeFileSync('output/checks/skill-fx-ui-report.json', JSON.stringify({report, errors}, null, 2));
  console.log('技能牌内提示、觉醒选择与任务结局均已通过。');
} finally {
  await browser.close();
}
