import {currentGameHint} from './game-ui-helpers.mjs';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
const base=process.env.SALON_URL ?? 'http://localhost:5180';
const out='output/playwright/song'; mkdirSync(out,{recursive:true});
const browser=await chromium.launch({channel:'msedge'});
const report=[];
const rectCheck=page=>page.evaluate(()=>{
  const elements=[...document.querySelectorAll('.seat-slot,.song-skill-panel,.song-skill-panel footer,.btn-row button')];
  const outside=elements.filter(el=>{const r=el.getBoundingClientRect();return r.left<0||r.top<0||r.right>innerWidth+1||r.bottom>innerHeight+1;}).map(el=>el.className);
  const small=[...document.querySelectorAll('.song-skill-panel button,.btn-row button')].filter(el=>el.getBoundingClientRect().height<44).map(el=>el.textContent);
  const missing=[...document.querySelectorAll('.song-skill-panel img')].filter(i=>!i.complete||!i.naturalWidth).map(i=>i.src);
  return {outside,small,missing};
});
const check=d=>{assert.deepEqual(d.outside,[]);assert.deepEqual(d.small,[]);assert.deepEqual(d.missing,[]);};
try{
  for(const [width,height] of [[1920,1080],[1366,768],[1280,720],[1068,871]]){
    const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'}); const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(base+'/scripts/fixtures/legacy.html?mode=song');
    await page.locator('.hand-card').first().waitFor();await page.evaluate(()=>document.fonts.ready); await page.waitForTimeout(600);
    assert.equal(await page.locator('.slot-self .health-rail').getAttribute('aria-label'),'体力 2/3');
    assert.equal(await page.locator('.slot-self .hp-sun-slot.full').count(),2);assert.equal(await page.locator('.slot-self .hp-sun-slot.empty').count(),1);
    assert.equal(await page.locator('.hand-card').count(),8);
    assert.deepEqual(await page.locator('.slot-self .seat-skill').allTextContents(),['丽质','挽尊','慈幼']);
    check(await rectCheck(page));await page.screenshot({path:`${out}/${width}x${height}-1-initial.png`});
    await page.getByRole('button',{name:'挽尊',exact:true}).click();
    await page.getByRole('dialog',{name:'慈幼选择牌堆位置',exact:true}).waitFor();
    assert.equal(await page.locator('.song-skill-panel strong').innerText(),'5');
    await page.screenshot({path:`${out}/${width}x${height}-2-choose.png`});check(await rectCheck(page));
    await page.getByRole('button',{name:'展示牌底',exact:true}).click();
    await page.getByRole('dialog',{name:'慈幼排列与发放',exact:true}).waitFor();
    await page.waitForFunction(()=>[...document.querySelectorAll('.song-skill-panel img')].every(i=>i.complete&&i.naturalWidth));
    const before=await page.locator('.song-order-item .card-face').evaluateAll(els=>els.map(el=>el.getAttribute('aria-label')));
    const draggable=page.locator('button.song-revealed-card');
    let after=before;
    if(await draggable.count()){
    // 使用真实鼠标拖放，跨多张移动，再反向拖回，验证任意位置排序。
    await draggable.first().dragTo(draggable.last());
    assert.deepEqual(await page.locator('.song-order-item .card-face').evaluateAll(els=>els.map(el=>el.getAttribute('aria-label'))),[...before.slice(1),before[0]]);
    await draggable.last().dragTo(draggable.first());
    assert.deepEqual(await page.locator('.song-order-item .card-face').evaluateAll(els=>els.map(el=>el.getAttribute('aria-label'))),before);
    await draggable.nth(1).dragTo(draggable.first());
    after=await page.locator('.song-order-item .card-face').evaluateAll(els=>els.map(el=>el.getAttribute('aria-label')));
    assert.deepEqual(after,[before[1],before[0],...before.slice(2)]);
    assert.equal(await page.locator('.is-drag-source,.is-drop-target').count(),0);
    if(width===1280){
      await draggable.first().focus();await page.keyboard.press('ArrowRight');
      assert.deepEqual(await page.locator('.song-order-item .card-face').evaluateAll(els=>els.map(el=>el.getAttribute('aria-label'))),before);
      await page.keyboard.press('ArrowLeft');
      assert.deepEqual(await page.locator('.song-order-item .card-face').evaluateAll(els=>els.map(el=>el.getAttribute('aria-label'))),after);
      const a=await draggable.first().boundingBox(),b=await draggable.last().boundingBox();
      await page.mouse.move(a.x+a.width/2,a.y+a.height/2);await page.mouse.down();
      await page.mouse.move(a.x+a.width/2+12,a.y+a.height/2,{steps:3});
      await page.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:8});
      await page.keyboard.press('Escape');await page.mouse.up();
      assert.deepEqual(await page.locator('.song-order-item .card-face').evaluateAll(els=>els.map(el=>el.getAttribute('aria-label'))),after);
      assert.equal(await page.locator('.is-drag-source,.is-drop-target').count(),0);
    }
    }else{assert.match(await page.locator('.song-skill-panel').innerText(),/全部交给|全部收取/);}
    check(await rectCheck(page));await page.screenshot({path:`${out}/${width}x${height}-3-order.png`});
    await page.getByRole('button',{name:/^(确认发放|全部收取)$/}).click();
    assert.equal(await page.locator('.song-skill-panel').count(),0);assert.equal(await page.locator('.hand-card').count(),13);
    assert.deepEqual((await page.locator('.hand-card .card-face').evaluateAll(els=>els.map(el=>el.getAttribute('aria-label')))).slice(-5),after);
    assert.ok(await page.getByRole('button',{name:'挽尊 · 已用',exact:true}).isDisabled());
    await page.screenshot({path:`${out}/${width}x${height}-4-distributed.png`});
    await page.getByRole('button',{name:'结束回合',exact:true}).click();
    assert.ok((await currentGameHint(page)).includes('手牌上限 4'));
    for(let i=0;i<9;i++)await page.locator('.hand-card').nth(i).press('Enter');
    assert.ok(await page.getByRole('button',{name:'确认弃牌',exact:true}).isEnabled());
    await page.getByRole('button',{name:'确认弃牌',exact:true}).click();
    assert.equal(await page.locator('.slot-self .hand-chip b').innerText(),'4');

    // 非宋美龄视角：本人被要求置底时，自选手牌或装备并可清除、改选。
    await page.goto(base+'/scripts/fixtures/legacy.html?mode=song&seat=other&equipdemo=1');
    await page.getByRole('button',{name:'结束回合',exact:true}).waitFor();
    await page.getByRole('button',{name:'结束回合',exact:true}).click();
    if(await page.getByRole('button',{name:'确认弃牌',exact:true}).isVisible()){
      while(await page.getByRole('button',{name:'确认弃牌',exact:true}).isDisabled())await page.locator('.hand-card:not(.selected)').first().press('Enter');
      await page.getByRole('button',{name:'确认弃牌',exact:true}).click();
    }
    await page.getByRole('dialog',{name:'挽尊置底选择',exact:true}).waitFor();
    const panel=page.locator('.song-skill-panel');
    await page.waitForFunction(()=>[...document.querySelectorAll('.song-skill-panel img')].every(i=>i.complete&&i.naturalWidth));
    assert.ok(await page.getByRole('button',{name:'确认置底',exact:true}).isDisabled());
    await panel.locator('.song-donate-card').first().click();await page.keyboard.press('Escape');
    assert.ok(await page.getByRole('button',{name:'确认置底',exact:true}).isDisabled());
    const gear=panel.locator('.song-area').nth(1).locator('.song-donate-card');assert.ok(await gear.count()>0);
    await gear.first().click();await gear.last().click();
    if(await gear.count()===1)await gear.first().click();
    assert.equal(await panel.locator('[aria-pressed=true]').count(),1);
    check(await rectCheck(page));await page.screenshot({path:`${out}/${width}x${height}-5-contribution.png`});
    const handBefore=await page.locator('.hand-card').count();
    await page.getByRole('button',{name:'确认置底',exact:true}).click();
    assert.equal(await page.locator('.song-skill-panel').count(),0);assert.equal(await page.locator('.hand-card').count(),handBefore);
    await page.goto(base+'/scripts/fixtures/legacy.html?mode=codex');
    await page.getByRole('button',{name:'查看宋美龄',exact:true}).click();
    assert.equal(await page.locator('.codex-skill').count(),3);assert.equal(await page.locator('.codex-health-row').getAttribute('aria-label'),'起始体力2，体力上限3');
    await page.screenshot({path:`${out}/${width}x${height}-6-codex.png`});
    assert.deepEqual(errors,[]);report.push({width,height,errors,checks:'2/3 health; eight opening cards; five-card batch; single-recipient batch needs no reorder; multiple recipients support reorder; distributed order matches; 13 cards then four-card limit; other player equipment selection; codex'});
    await page.close();
  }
  const salon=await browser.newPage({viewport:{width:1366,height:768},reducedMotion:'reduce'});
  const salonErrors=[];salon.on('pageerror',error=>salonErrors.push(error.message));
  await salon.goto(base+'/?mode=song');
  const wanzun=salon.getByRole('button',{name:'挽尊',exact:true});
  await wanzun.click();
  assert.equal(await salon.locator('.skill-action-strip .hint').innerText(),'你可以发动【挽尊】，选择至多 2 名角色各将一张牌置于牌堆底（0/2）');
  const submit=salon.locator('.skill-action-strip').getByRole('button',{name:'发动',exact:true});
  assert.ok(await submit.isDisabled());
  assert.equal(await salon.locator('.invitation-book,.dock .skill-plate').count(),0);
  await salon.locator('.seat-target').first().click();
  assert.equal(await salon.locator('.skill-action-strip .hint').innerText(),'你可以发动【挽尊】，选择至多 2 名角色各将一张牌置于牌堆底（1/2）');
  assert.ok(await submit.isEnabled());
  await salon.getByRole('button',{name:'取消',exact:true}).click();
  await wanzun.waitFor();assert.ok(await wanzun.isEnabled());assert.deepEqual(salonErrors,[]);
  await wanzun.click();
  for (const seat of (await salon.locator('.seat-target').all()).slice(0,2)) await seat.click();
  await submit.click();
  const ciyou=salon.getByRole('group',{name:'慈幼选择牌堆位置'});
  await ciyou.waitFor();
  assert.equal(await salon.locator('.song-skill-overlay').count(),0);
  await ciyou.getByRole('button',{name:/展示牌堆底/}).click();
  const order=salon.getByRole('dialog',{name:'慈幼排列与发放'});
  await order.waitFor();
  await order.getByRole('button',{name:/确认发放|全部收取/}).click();
  assert.deepEqual(salonErrors,[]);
  report.push({checks:'salon: select and cancel on the table, submit two recipients, reveal from the bottom inline and distribute'});
  writeFileSync(`${out}/report.json`,JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}finally{await browser.close();}
