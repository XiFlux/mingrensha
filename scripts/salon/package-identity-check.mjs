import assert from 'node:assert/strict';

export async function checkPinnedIdentityRoles(browser, url, bundled) {
  const standard = await (await fetch(new URL('assets/rules/standard.json', url))).json();
  const custom = structuredClone(standard);
  custom.profiles.identity5.roles = ['commander', 'staff', 'staff', 'agent', 'rebel'];
  custom.profiles.identity8.roles = ['commander', 'staff', 'staff', 'staff', 'agent', 'rebel', 'rebel', 'rebel'];
  const release = { ...bundled, id: 'custom-identity-test', baseRules: custom };
  const rollback = { ...bundled, id: 'default-identity-test', baseRules: standard };
  let published = release;
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  await context.route('**/api/v1/catalog/current', route => route.fulfill({ json: { releaseId: published.id } }));
  await context.route('**/api/v1/catalog/releases/*/manifest', route => {
    const match = [release, rollback].find(r => route.request().url().endsWith('/' + r.id + '/manifest'));
    return route.fulfill(match ? { json: match } : { status: 404 });
  });
  async function enterTable(mode, base) {
    const page = await context.newPage();
    await page.goto(new URL('?mode=' + mode + '&seed=1229', url).href);
    await page.getByRole('radio', { name: /^选择/u }).first().click();
    if (mode === 'identity8') await page.getByRole('button', { name: '确认选将' }).click();
    await page.getByRole('button', { name: mode === 'identity5' ? '确认出战' : '进入牌局' }).click();
    const roles = await savedRoles(page);
    assert.deepEqual([...roles].sort(), [...base.profiles[mode].roles].sort());
    return { page, roles };
  }
  async function savedRoles(page) {
    await page.locator('[data-pid="0"] [data-character]').first().waitFor();
    await page.waitForFunction(() => !!sessionStorage.getItem('mrs.local.match.v2.state'));
    return page.evaluate(() => JSON.parse(sessionStorage.getItem('mrs.local.match.v2.state')).state.players.map(p => p.role));
  }
  try {
    const five = await enterTable('identity5', custom);
    await enterTable('identity8', custom);
    published = rollback;
    await five.page.reload();
    assert.deepEqual(await savedRoles(five.page), five.roles);
    await enterTable('identity5', standard);
  } finally {
    await context.close();
  }
}
