import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import path from 'node:path';
import {chromium} from 'playwright';

const [previous, candidate] = process.argv.slice(2).map(folder => path.resolve(folder));
if (!previous || !candidate) {
  throw new Error('Pass the v0.1.5.18 and candidate portable game directories.');
}

const relativeRules = 'assets/rules/standard.json';
const originalRules = JSON.parse(await readFile(path.join(previous, relativeRules), 'utf8'));
assert.equal(originalRules.cards.browning.equip.range, 2);
let previousRules;

const mime = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css',
  '.wasm':'application/wasm', '.json':'application/json', '.webp':'image/webp',
  '.jpg':'image/jpeg', '.png':'image/png', '.woff2':'font/woff2', '.ogg':'audio/ogg'};
let directory = previous;
const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const file = path.resolve(directory, pathname === '/' ? 'index.html' : '.'+pathname);
    assert.ok(file.startsWith(directory+path.sep));
    const bytes = directory === previous && pathname === '/'+relativeRules
      ? JSON.stringify(previousRules)
      : await readFile(file);
    response.writeHead(200, {'Content-Type':mime[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control':'no-store'});
    response.end(bytes);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));

const saveKey = 'mrs.local.match.v2';
async function checkUpgrade(browser, {name,effectRange,omitDisplay=false}) {
  directory = previous;
  previousRules = structuredClone(originalRules);
  if (effectRange === undefined) delete previousRules.effects.browning.range;
  else previousRules.effects.browning.range = effectRange;
  if (omitDisplay) delete previousRules.cards.browning.equip;
  const expectedRange = effectRange ?? 1;
  const page = await browser.newPage({viewport:{width:1440,height:900}, reducedMotion:'reduce'});
  const readSave = () => page.evaluate(key => JSON.parse(sessionStorage.getItem(key+'.state')), saveKey);
  await page.goto('http://127.0.0.1:'+server.address().port+'/?mode=team4&seed=13');
  await page.locator('.draft-pool [role="radio"]:not(:disabled)').first().click();
  await page.getByRole('button',{name:'确认选将',exact:true}).click();
  await page.getByRole('button',{name:'进入牌局',exact:true}).click();
  await page.clock.install();
  await page.getByRole('button',{name:'保留手牌',exact:true}).click();
  const weapon = page.getByRole('button',{name:/勃朗宁/}).and(page.locator('.hand-card.usable:not(.is-inert)'));
  const pass = page.getByRole('button',{name:/^(不发动|放弃|继续结算|承受 .* 点伤害|不救|不救援|不参与|不判定|不替换|保持不变)$/}).filter({visible:true});
  for (let step = 0; step < 30 && !await weapon.count(); step++) {
    if (await pass.count() && await pass.first().isEnabled()) await pass.first().click();
    await page.clock.runFor(1_200);
  }
  const opening = await readSave();
  assert.ok(await weapon.count(), JSON.stringify({phase:opening.state.phase,turn:opening.state.turn,
    own:opening.state.players.find(player=>player.isHuman).hand, prompt:opening.state.skillPrompt,
    buttons:await page.getByRole('button').allTextContents()}));
  await weapon.first().press('Enter');
  await page.getByRole('button',{name:omitDisplay?'出牌':'装备【勃朗宁】',exact:true}).click();
  await page.waitForFunction(key => JSON.parse(sessionStorage.getItem(key+'.state'))?.state.players
    .some(player => player.isHuman && player.equips?.weapon?.kind==='browning'), saveKey);

  const before = await readSave();
  const owner = before.state.players.find(player => player.isHuman).id;
  const equip = before.state.players[owner].equips.weapon;
  const range = () => page.evaluate(({key,owner}) => {
    const {state} = JSON.parse(sessionStorage.getItem(key+'.state'));
    const reply = JSON.parse(window.__mrsLocalEngineCall(JSON.stringify({protocol:1,method:'salon/attackRange',args:[state,owner]})));
    if (reply.error) throw Error(reply.error);
    return reply.value;
  }, {key:saveKey,owner});
  assert.equal(await range(), expectedRange);

  const frozen = value => page.evaluate(async ({id,value}) => {
    const db = await new Promise((resolve,reject)=>{
      const request = indexedDB.open('mrs-role-packages-v2',2);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise((resolve,reject)=>{
        const tx = db.transaction('matches',value?'readwrite':'readonly');
        const store = tx.objectStore('matches');
        const request = value ? store.put(value) : store.get(id);
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = () => reject(tx.error);
      });
    } finally { db.close(); }
  }, {id:before.id,value});
  const original = await frozen();
  assert.equal(original.catalog.baseRules.cards.browning.equip?.range, omitDisplay?undefined:2);
  assert.equal(original.catalog.baseRules.effects.browning.range, effectRange);
  await page.reload();
  await page.locator('.stage.mode-team4').waitFor();
  assert.equal(await range(), expectedRange);

  directory = candidate;
  const confirmResume = async () => {
    await page.locator('.stage.mode-team4').waitFor();
    const {id,state} = await readSave();
    assert.equal(id, before.id);
    assert.deepEqual(state.players[owner].equips.weapon, equip);
    assert.equal(await range(), expectedRange);
  };
  await page.reload();
  await confirmResume();
  assert.deepEqual(await frozen(), original, 'Migration must leave the archived catalog untouched');

  // An unsupported frozen effect must keep the state, continue marker and catalog for a retry.
  const unsupported = structuredClone(original);
  unsupported.catalog.baseRules.effects.browning.use = 'unsupported';
  await frozen(unsupported);
  const readRawSave = () => page.evaluate(key => [sessionStorage.getItem(key),sessionStorage.getItem(key+'.state')], saveKey);
  const raw = await readRawSave();
  await page.reload();
  await page.getByRole('alert').filter({hasText:'原存档已保留'}).waitFor();
  assert.deepEqual(await readRawSave(), raw);
  assert.deepEqual(await frozen(), unsupported);
  await frozen(original);
  await page.getByRole('button',{name:'重试',exact:true}).click();
  await confirmResume();
  const [,beforeTurn] = await readRawSave();
  await page.getByRole('button',{name:'结束回合',exact:true}).click();
  await page.waitForFunction(({key,before}) => sessionStorage.getItem(key+'.state') !== before,
    {key:saveKey,before:beforeTurn});
  assert.equal((await readSave()).id, before.id);
  await page.close();
  console.log('PASS · v0.1.5.18 四人组队种子 13，'+name+'时原档仍可续局，勃朗宁射程 '+expectedRange+'，已执行结束回合。');
}

let browser;
try {
  browser = await chromium.launch(process.env.PW_CHROMIUM_EXECUTABLE_PATH
    ? {executablePath:process.env.PW_CHROMIUM_EXECUTABLE_PATH} : {channel:process.platform==='win32'?'msedge':'chromium'});
  for (const scenario of [
    {name:'自定义效果射程',effectRange:3},
    {name:'省略效果射程'},
    {name:'省略武器展示资料',effectRange:2,omitDisplay:true},
  ]) await checkUpgrade(browser, scenario);
} finally {
  await browser?.close();
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
}
