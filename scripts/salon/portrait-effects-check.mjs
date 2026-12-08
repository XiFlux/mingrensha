import assert from 'node:assert/strict';

export async function checkPortraitEffects(page) {
  const seat = id => page.locator('[data-pid="' + id + '"]');
  const guard = seat(1).locator('.cloud-veil');
  const frame = seat(2).locator('.verdict-frame');
  const push = state => page.evaluate(data => window.roomTest.portraitState(data), state);
  const tiers = panel => panel.locator('.verdict-slot').evaluateAll(nodes => nodes.map(el => Number(el.dataset.tier)));

  // Newly connected seats settle immediately. The first live application closes the four rails.
  assert.equal(await frame.locator('.shackle').count(),0);
  await push({guard:false,levels:[]});
  await frame.waitFor({state:'detached'});
  await push({guard:true,levels:[1,2,3],cast:[1,'ruojing']});
  await guard.locator('.cloud-bank').first().waitFor();
  assert.equal(await frame.locator('.shackle').count(),4);
  assert.equal(await seat(1).locator('.seat-tokens [data-seat-mark$="/ruojing/guard"]').count(),0);
  for (const side of ['west','east']) {
    assert.equal(await guard.locator('.stream-'+side).evaluate(el=>getComputedStyle(el).animationName),'mist-enter-'+side);
  }
  const banner = seat(1).locator('.skill-flash').filter({hasText:'若境'});
  assert.equal(await banner.count(),0);
  const mistArt = await guard.locator('.cloud-bank img').evaluateAll(images => images.map(img => img.src));
  assert.equal(mistArt.length,4);
  assert.equal(new Set(mistArt).size,1);
  assert.equal(await seat(1).locator('.invocation-seal').count(),0);
  assert.deepEqual(await tiers(frame), [1,2,3]);
  assert.equal(await seat(0).locator('.verdict-frame').count(),0);
  assert.equal(await seat(2).locator('.seat-tokens .seat-token').count(),0);
  assert.equal(await frame.locator('.jewel-star').count(),0);
  await page.waitForFunction(() => [...document.querySelectorAll('.cloud-veil img,.verdict-frame img')].every(el => el.complete && el.naturalWidth > 0));
  await frame.locator('.shackle').first().waitFor({state:'detached'});
  const nameBox = await seat(2).locator('.seat-name').boundingBox();
  for (const id of [0,1,2]) {
    const name = await seat(id).locator('.seat-name').boundingBox();
    const portrait = await seat(id).locator('.seat-frame').boundingBox();
    const hand = await seat(id).locator('.seat-side .hand-chip').boundingBox();
    const hp = await seat(id).locator('.health-rail').boundingBox();
    assert.ok(Math.abs((name.x+name.width/2)-(portrait.x+portrait.width/2))<1);
    assert.ok(Math.abs((portrait.y+portrait.height-name.y-name.height)/portrait.height-.144)<.02);
    assert.ok(hand.y >= hp.y+hp.height-1 && hand.x >= portrait.x+portrait.width-2);
  }
  const positions = await frame.locator('.verdict-slot').evaluateAll(nodes=>nodes.map(el=>{const b=el.getBoundingClientRect();return {x:b.x+b.width/2,y:b.top};}));
  assert.ok(positions.every(pos=>pos.y>=nameBox.y+nameBox.height-1),'Jewels sit below the name');
  assert.ok(Math.abs(positions[0].x+positions[2].x-2*positions[1].x)<1 && Math.abs(positions[0].y-positions[2].y)<1,'Outer petals mirror each other');
  await frame.locator('[data-slot="2"] .seat-token').click();
  const detail = page.getByRole('dialog',{name:/罚2.*效果/});
  await detail.waitFor();
  assert.match(await detail.innerText(),/当前 2 层/);
  await detail.getByRole('button',{name:'关闭标记详情'}).click();

  await push({guard:true,levels:[3,4,5],extra:[[2,0,0],[2,0,0]]});
  await frame.locator('[data-slot="2"][data-tier="4"]').waitFor();
  assert.deepEqual(await tiers(frame),[3,4,4]);
  assert.deepEqual(await tiers(seat(1).locator('.verdict-frame')),[2,0,0]);
  await seat(1).locator('.verdict-slot[data-slot="1"] .seat-token').click();
  const multiple = page.getByRole('dialog',{name:'罚1效果'});
  assert.equal((await multiple.innerText()).match(/记录：/g).length,2);
  await multiple.getByRole('button',{name:'关闭标记详情'}).click();
  const halo = frame.locator('[data-slot="2"] .jewel-halo');
  assert.equal(await halo.evaluate(el=>getComputedStyle(el).animationName),'jewel-breathe');
  const before = await guard.locator('.bank-near').evaluate(el=>el.getAnimations()[0].currentTime);
  await push({guard:true,levels:[2,2,2]});
  await frame.locator('[data-slot="1"][data-tier="2"]').waitFor();
  assert.ok(await guard.locator('.bank-near').evaluate(el=>el.getAnimations()[0].currentTime) >= before);
  assert.equal(await frame.locator('.jewel-star').count(),0);

  const cardId = await page.evaluate(()=>roomTest.card);
  await page.locator('.hand-card[data-card="'+cardId+'"]').press('Enter');
  await frame.locator('.verdict-sight').waitFor();
  const target = seat(2).locator('.seat-target');
  const stone = await frame.locator('[data-slot="2"]').boundingBox();
  await page.mouse.click(stone.x+stone.width/2,stone.y+stone.height/2);
  assert.equal(await target.getAttribute('aria-pressed'),'true');

  await push({guard:false,levels:[],cast:[0,'chengjie']});
  await seat(0).locator('.skill-flash[data-preset="astral-writ"]').waitFor();
  await frame.waitFor({state:'detached'});
  await guard.waitFor({state:'detached'});

  assert.equal(await seat(1).locator('.mist-burst').count(),0);
  await push({guard:true,levels:[]});
  await guard.waitFor();
  await push({guard:false,levels:[],cast:[1,'ruojing'],guardBroken:true});
  const burst = seat(1).locator('.mist-burst');
  await burst.waitFor();
  assert.equal(await burst.locator('.mist-pane').count(),9);
  assert.equal(await banner.count(),0);
  await burst.waitFor({state:'detached'});
  await push({guard:false,levels:[]});
  assert.equal(await burst.count(),0);
  await page.emulateMedia({reducedMotion:'reduce'});
  await push({guard:true,levels:[4,1,0]});
  await guard.locator('.bank-near').waitFor();
  assert.equal(await guard.locator('.bank-near').evaluate(el=>getComputedStyle(el).animationName),'none');
  assert.equal(await frame.locator('.jewel-star').evaluate(el=>getComputedStyle(el).animationName),'none');
  assert.deepEqual(await tiers(frame),[4,1,0]);
  await push({guard:false,levels:[4,1,0],alive:false});
  await frame.waitFor({state:'detached'});
  await guard.waitFor({state:'detached'});
}

