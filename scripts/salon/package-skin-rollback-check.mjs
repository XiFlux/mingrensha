import assert from 'node:assert/strict';

export async function checkSkinRollback(browser, url, bundled, skinFile) {
  const ownerId = 'lanping';
  const otherPackages = bundled.packages.filter(p => p.characterId !== ownerId || p.kind !== 'skin');
  // Only the imported ZIP can supply this skin, including after the owner is restored.
  const withOwner = {...bundled, id: 'skin-test-with-owner', packages: otherPackages,
    characters: bundled.characters.map(c => c.id === ownerId ? {...c, skins: c.skins.filter(s => s.id !== 'stage')} : c)};
  const withoutOwner = {...withOwner, id: 'skin-test-without-owner',
    packages: otherPackages.filter(p => p.characterId !== ownerId),
    characters: withOwner.characters.filter(c => c.id !== ownerId)};
  let published = withOwner;
  const page = await browser.newPage({reducedMotion: 'reduce'});
  const codex = new URL('?mode=codex', url).href;
  const openManager = () => page.getByRole('button', {name: '角色包', exact: true}).click();
  const closeManager = () => page.getByRole('button', {name: '关闭角色包'}).click();
  const skinPicker = page.getByLabel('蓝萍外观');
  const row = page.getByRole('listitem').filter({hasText: '舞台旧影'});
  async function rollback() {
    published = withoutOwner;
    await page.goto(url);
    await page.getByRole('button', {name: '点击开始游戏'}).waitFor();
    await page.goto(codex);
    await openManager();
    await row.getByText(/已停用（缺少所属角色）/u).waitFor();
  }
  async function restore() {
    published = withOwner;
    await page.reload();
    await page.getByRole('button', {name: '查看蓝萍', exact: true}).click();
  }
  try {
    await page.route('**/api/v1/catalog/current', r => r.fulfill({json: {releaseId: published.id}}));
    await page.route('**/api/v1/catalog/releases/*/manifest', r =>
      r.fulfill(r.request().url().endsWith('/' + published.id + '/manifest') ? {json: published} : {status: 404}));
    await page.goto(codex);
    await openManager();
    await page.getByLabel('角色或外观 ZIP').setInputFiles(skinFile);
    await page.getByText('已安装舞台旧影', {exact: true}).waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem('mrs.package.skins.v2')), null);
    withoutOwner.rulesDigest = await page.evaluate(async characters => {
      const rules = await (await fetch('/assets/rules/standard.json')).json();
      const response = JSON.parse(window.__mrsLocalEngineCall(JSON.stringify({
        protocol: 1, method: 'package/validate-catalog', args: [characters, rules],
      })));
      if (response.error) throw Error(response.error);
      return response.value;
    }, withoutOwner.characters);

    await rollback();
    await restore();
    assert.equal(await skinPicker.inputValue(), 'default');
    await skinPicker.selectOption('stage');
    assert.match(await page.locator('.codex-hero .portrait img').getAttribute('src'), /^blob:/);
    await rollback();
    await restore();
    assert.equal(await skinPicker.inputValue(), 'stage');
    assert.match(await page.locator('.codex-hero .portrait img').getAttribute('src'), /^blob:/);

    await rollback();
    await row.getByRole('button', {name: '移除舞台旧影'}).click();
    await page.getByText('已移除舞台旧影', {exact: true}).waitFor();
    await page.reload();
    await openManager();
    assert.equal(await row.count(), 0);
    await page.getByLabel('角色或外观 ZIP').setInputFiles(skinFile);
    await page.getByRole('alert').filter({hasText: '请先安装此外观所属的角色。'}).waitFor();
    await closeManager();
    await restore();
    assert.equal(await skinPicker.count(), 0);
  } finally {
    await page.close();
  }
}
