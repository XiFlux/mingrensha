import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';

const out = 'output/playwright/card-zone-redesign';
mkdirSync(out, { recursive: true });
mkdirSync('output/checks', { recursive: true });
const browser = await chromium.launch({ channel: 'msedge' });
const errors = [], report = [];
let reducedResult;
const context = await browser.newContext({ reducedMotion: 'reduce' });
const page = await context.newPage();
page.on('pageerror', e => errors.push(e.message));
const dialog = page.locator('.target-card-picker');
const count = async selector => page.locator(selector).count();
const ready = async (mode = 'reduce') => {
  // Forty deterministic cards include both dismantle/steal and leave equipment in the deck.
  await page.emulateMedia({ reducedMotion: mode });
  await page.goto(`http://localhost:5180/scripts/fixtures/legacy.html?mode=daili&handdemo=40&equipdemo=1${mode === 'no-preference' ? '&fxslow=4' : ''}`);
  await page.locator('.slot-self .hand-chip').waitFor();
  await page.waitForTimeout(160);
};
const open = async kind => {
  await page.locator('.hand-card').filter({ hasText: kind }).first().press('Enter');
  await page.locator('[data-pid="1"] .seat-target').click();
  await page.getByRole('button', { name: '出牌', exact: true }).click();
  await dialog.waitFor();
};
const state = async () => ({
  own: await page.locator('.slot-self .hand-chip').innerText(),
  target: await page.locator('[data-pid="1"] .hand-chip').innerText(),
  weapon: await count('[data-pid="1"] .eq-weapon'),
  deck: (await page.locator('.pile-label').allTextContents()).filter(t=>t.startsWith('牌堆')),
});
const shoot = async name => {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${out}/${name}.png` });
};
const checkLayout = async () => {
  const r = await dialog.evaluate(el => {
    const rect = n => { const r = n.getBoundingClientRect(); return { x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height }; };
    return { panel:rect(el), footer:rect(el.querySelector('footer')), head:rect(el.querySelector('header')),
      buttons:[...el.querySelectorAll('footer button')].map(rect), body:rect(el.querySelector('.target-picker-body')),
      scroll:el.querySelector('.target-picker-body').scrollHeight, viewport:[innerWidth,innerHeight] };
  });
  for (const box of [r.panel,r.head,r.footer,...r.buttons]) {
    assert.ok(box.x>=0 && box.y>=0 && box.right<=r.viewport[0]+1 && box.bottom<=r.viewport[1]+1, JSON.stringify(r));
  }
  assert.ok(r.buttons.every(b=>b.height>=44));
  assert.ok(r.body.height>70);
  return r;
};

try {
  for (const [width,height] of [[1920,1080],[1366,768],[1280,720],[1068,871]]) {
    await page.setViewportSize({width,height}); await ready();
    await shoot(`initial-${width}x${height}`);
    await open('顺手牵羊');
    assert.equal(await page.locator('.target-hand-grid .neutral-card-back').count(),4);
    assert.equal(await page.locator('.target-equip-slot').count(),4);
    const before = await state(), confirm = page.getByRole('button',{name:'确认获得',exact:true});
    assert.ok(await confirm.isDisabled());
    assert.equal(await page.locator('.stage').evaluate(el=>el.inert),true);
    await page.locator('.target-picker-overlay').click({position:{x:2,y:2}});assert.ok(await dialog.isVisible());
    const hand = page.locator('[data-picker-slot="hand-2"]');
    const raw = await page.locator('.target-hand-zone').innerHTML();
    assert.ok(!/data-card=|card-face|card-index|card-art|title=|ink|data-id=/.test(raw));
    await hand.hover(); assert.ok(await confirm.isDisabled());
    await hand.click(); assert.equal(await hand.getAttribute('aria-pressed'),'true');
    await page.locator('[data-picker-slot="hand-0"]').click();
    await hand.click(); assert.equal(await page.locator('[aria-pressed="true"]').count(),1);
    assert.deepEqual(await state(),before);
    await page.keyboard.press('Escape'); assert.ok(await confirm.isDisabled());
    await hand.click(); await page.getByRole('button',{name:'清除选择',exact:true}).click(); assert.ok(await confirm.isDisabled());
    await hand.click(); await confirm.focus(); await page.keyboard.press('Tab');
    assert.ok(await page.locator('[data-picker-slot="hand-0"]').evaluate(el=>el===document.activeElement));
    await page.keyboard.press('Shift+Tab'); assert.ok(await confirm.evaluate(el=>el===document.activeElement));
    const layout = await checkLayout(); await shoot(`selected-${width}x${height}`);
    await confirm.click(); await dialog.waitFor({state:'detached'});
    assert.equal(await count('.card-transfer-flight'),0);
    const after = await state(); assert.equal(Number(after.own),Number(before.own)+1); assert.equal(Number(after.target),Number(before.target)-1);
    reducedResult=await page.locator('.hand-card').evaluateAll(els=>els.map(el=>el.dataset.card).sort());
    assert.deepEqual(after.deck,before.deck); assert.equal(after.weapon,before.weapon);
    await shoot(`settled-${width}x${height}`);
    report.push({case:'desktop',width,height,layout,anonymous:true,selectionOnly:true,keyboard:true,reducedImmediate:true});
  }

  for (const [kind,verb,area] of [['顺手牵羊','获得','hand-2'],['顺手牵羊','获得','weapon'],['过河拆桥','弃置','hand-2'],['过河拆桥','弃置','weapon']]) {
    await page.setViewportSize({width:1366,height:768}); await ready('no-preference'); await open(kind);
    const before=await state();
    const targetArea = area==='weapon'?'.eq-weapon':'.hand-chip';
    const anchor=await page.locator(`[data-pid="1"] ${targetArea}`).evaluate(el=>{const r=el.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};});
    await page.locator(`[data-picker-slot="${area}"]`).click();
    await page.getByRole('button',{name:`确认${verb}`,exact:true}).click();
    const flight=page.locator(`.card-transfer-flight[data-reason="${verb==='获得'?'gain':'discard'}"]`);
    await flight.waitFor({state:'attached'});
    assert.equal(await flight.getAttribute('data-from-pid'),'1');
    assert.equal(await flight.getAttribute('data-from-area'),area==='weapon'?'weapon':'hand');
    assert.equal(await flight.getAttribute('data-to-area'),verb==='获得'?'hand':'discard');
    assert.ok(Math.abs(Number(await flight.getAttribute('data-origin-x'))-anchor.x)<1);
    assert.ok(Math.abs(Number(await flight.getAttribute('data-origin-y'))-anchor.y)<1);
    assert.equal(await count('.card-transfer-flight[data-from-area="deck"]'),0);
    if(area.startsWith('hand')) assert.equal(await flight.locator('.card-face').count(),0);
    else assert.equal(await flight.locator('.card-face').count(),1);
    if(verb==='获得') assert.equal(await count('.hand-card[data-arriving="true"]'),1);
    await page.waitForTimeout(650); await shoot(`${kind}-${area}-source-slow`);
    await page.setViewportSize({width:1280,height:720});
    await flight.waitFor({state:'detached',timeout:6000});
    assert.equal(await count('.hand-card[data-arriving="true"]'),0);
    assert.equal(await count('.card-transfer-flight'),0);
    const after=await state(); assert.deepEqual(after.deck,before.deck);
    if(kind==='顺手牵羊'&&area==='hand-2')assert.deepEqual(await page.locator('.hand-card').evaluateAll(els=>els.map(el=>el.dataset.card).sort()),reducedResult);
    if(area==='weapon') assert.equal(after.weapon,before.weapon-1);
    else assert.equal(Number(after.target),Number(before.target)-1);
    if(verb==='获得')assert.equal(Number(after.own),Number(before.own)+1);
    else assert.equal(Number(after.own),Number(before.own));
    await shoot(`${kind}-${area}-settled`);
    report.push({case:'real-motion',kind,area,origin:anchor,resize:true,singleFlight:true,noDeckOrigin:true});
  }
  await ready('no-preference');
  await page.locator('.hand-card').filter({hasText:'无中生有'}).first().press('Enter');
  await page.getByRole('button',{name:'出牌',exact:true}).click();
  await page.locator('.card-transfer-flight[data-reason="draw"]').first().waitFor({state:'attached'});
  assert.equal(await count('.card-transfer-flight[data-from-area="deck"]'),2);
  await shoot('true-draw-from-deck');
  await page.locator('.card-transfer-flight').first().waitFor({state:'detached',timeout:6000});
  await page.waitForTimeout(400); assert.equal(await count('.card-transfer-flight'),0);
  report.push({case:'draw',count:2,from:'deck'});

  for (const [width,height,cards,equip] of [[375,812,30,1],[1068,871,30,1],[1280,520,30,1],[1280,720,1,0],[1280,720,0,1]]) {
    await page.setViewportSize({width,height});
    await page.goto(`http://localhost:5180/scripts/fixtures/card-zone.html?cards=${cards}&equip=${equip}`);
    await dialog.waitFor();
    assert.equal(await count('.target-hand-grid .neutral-card-back'),cards);
    const layout=await checkLayout();
    await page.locator('.target-picker-body').evaluate(el=>{el.scrollTop=el.scrollHeight;});
    if(equip) {
      await page.locator('[data-picker-slot="weapon"]').click();
      assert.ok((await page.locator('.target-equipment-description').innerText()).length>4);
      assert.ok(await page.locator('.target-equip-slot img').evaluate(img=>img.complete&&img.naturalWidth>0));
    } else await page.locator('[data-picker-slot="hand-0"]').click();
    await shoot(`edge-${width}x${height}-cards${cards}`);
    await page.getByRole('button',{name:'确认获得',exact:true}).click();
    assert.equal(await page.locator('#fixture-result').innerText(),'1');
    report.push({case:'edge-layout',width,height,cards,equip,layout});
  }
  // 放大正文后长装备说明和固定确认区仍可读。
  await page.setViewportSize({width:1068,height:871});
  await page.goto('http://localhost:5180/scripts/fixtures/card-zone.html?cards=1&equip=1&long=1'); await dialog.waitFor();
  await page.addStyleTag({content:'.target-picker-body h3{font-size:25px}.target-picker-body p,.target-equip-caption{font-size:20px}.target-picker-footer strong{font-size:21px}'});
  await page.locator('[data-picker-slot="armor"]').click(); await checkLayout(); await shoot('large-text-equipment');
  assert.ok((await page.locator('.target-equipment-description').innerText()).includes('伤害来源'));
  report.push({case:'large-text-long-equipment',name:'伸治背包',fixedFooter:true});
  await page.goto('http://localhost:5180/scripts/fixtures/card-zone.html?cards=4&weian=1');await dialog.waitFor();
  assert.ok((await dialog.getAttribute('aria-label')).startsWith('危安·二'));
  assert.ok(!(await dialog.innerText()).includes('过河拆桥'));
  await page.locator('[data-picker-slot="hand-1"]').click();
  await page.getByRole('button',{name:'确认弃置',exact:true}).click();
  report.push({case:'weian-context',name:'危安·二',operation:'弃置'});

  // 在真实动效组件中采样权限，规则层仍由 card-zone-check 覆盖。
  await page.emulateMedia({reducedMotion:'no-preference'});
  for(const [name,query,expected] of [['ink-self','ink=1','ink'],['ink-shinji','ink=1&shinji=1','face'],['ai-hidden','ai=1','back'],['ai-public-equipment','ai=1&public=1','back']]){
    await page.goto(`http://localhost:5180/scripts/fixtures/card-zone.html?flight=1&fxslow=5&${query}`);
    await page.getByRole('button',{name:'开始转移',exact:true}).click();
    await page.locator('.card-transfer-flight').waitFor();
    for(let i=0;i<7;i++){
      if(name==='ink-self'||name==='ai-hidden')assert.equal(await count('.card-transfer-flight .kind-tao'),0);
      await page.waitForTimeout(200);
    }
    await page.waitForTimeout(250);
    const flight=page.locator('.card-transfer-flight');
    assert.equal(await flight.count(),1);
    assert.equal(await flight.locator(expected==='ink'?'.card-ink-hidden':expected==='face'?'.kind-tao':'.neutral-card-back').count(),1);
    await shoot(`permission-${name}`);await flight.waitFor({state:'detached'});
    report.push({case:'permission-animation',name,expected});
  }
  await page.goto('http://localhost:5180/scripts/fixtures/card-zone.html?flight=1&fxslow=5');
  await page.getByRole('button',{name:'连续获得',exact:true}).click();
  assert.equal(await count('.card-transfer-flight'),2);
  await page.getByRole('button',{name:'移除到达牌',exact:true}).click();
  assert.equal(await count('.card-transfer-flight'),0);
  await page.getByRole('button',{name:'开始转移',exact:true}).click();
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForTimeout(150);assert.equal(await count('.card-transfer-flight'),0);
  assert.equal(await count('.hand-card[data-arriving="true"]'),0);
  report.push({case:'interruption',rapidEvents:true,removedCardCleanup:true,reducedDuringFlight:true});
  // The current salon adds a counterspell window before the card-zone picker.
  await page.setViewportSize({width:1366,height:768});
  await page.goto('http://localhost:5180/?mode=daili&handdemo=40&equipdemo=1');
  await page.locator('.hand-card').filter({hasText:'顺手牵羊'}).first().press('Enter');
  await page.locator('[data-pid="1"] .seat-target').click();
  await page.getByRole('button',{name:'出牌',exact:true}).click();
  await page.getByRole('button',{name:'不响应',exact:true}).click();
  await page.getByText(/用【无懈可击】恢复效果/).first().waitFor();
  await page.locator('.hand-card.usable').filter({hasText:'无懈可击'}).first().press('Enter');
  await page.getByRole('button',{name:'响应',exact:true}).click();
  const salonPicker=page.getByRole('dialog');
  await salonPicker.locator('[data-picker-slot="hand-0"]').click();
  const handSize=await count('.hand-card');
  await salonPicker.getByRole('button',{name:'确认获得'}).click();
  await salonPicker.waitFor({state:'detached'});
  assert.equal(await count('.hand-card'),handSize+1);
  report.push({case:'salon-counter-counterspell-then-steal'});
  assert.deepEqual(errors,[]);
  writeFileSync('output/checks/card-zone-ui-report.json',JSON.stringify({passed:report,errors},null,2));
  console.log(JSON.stringify({passed:report.length,errors,screenshots:out},null,2));
} finally { await browser.close(); }
