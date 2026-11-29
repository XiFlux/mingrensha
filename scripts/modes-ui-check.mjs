import {currentGameHint} from './game-ui-helpers.mjs';
import {chromium} from 'playwright';import assert from 'node:assert/strict';import{mkdirSync,writeFileSync}from'node:fs';
const out='output/playwright/modes';mkdirSync(out,{recursive:true});const b=await chromium.launch({channel:'msedge'}),errors=[],checks=[];
const p=await b.newPage({viewport:{width:1366,height:768},reducedMotion:'reduce'});p.on('pageerror',e=>errors.push(e.message));
async function shot(name){await p.evaluate(()=>document.fonts.ready);await p.screenshot({path:out+'/'+name+'.png',fullPage:false});}
async function noOverflow(){assert.ok(await p.locator('.mode-hall,.mode-pick').evaluate(el=>el.scrollWidth<=el.clientWidth+2));}
async function draft(mode,seed,role='random'){
 await p.goto(`http://localhost:5180/scripts/fixtures/legacy.html?mode=${mode}&seed=${seed}&role=${role}`);await p.locator('.draft-seats').waitFor();
 let captured=false;
 for(let i=0;i<18;i++){
  const ready=p.getByRole('button',{name:'进入牌局',exact:true});if(await ready.count()){await shot(mode+'-ready');await ready.click();await p.locator('.stage').waitFor();return;}
  const opts=p.locator('.draft-pool [role=radio]:not(:disabled)');
  if(await opts.count()){
   const preferred=p.getByRole('radio',{name:'选择戴笠',exact:true});await (await preferred.count()&&await preferred.isEnabled()?preferred:opts.first()).click();
   assert.equal(await p.locator('.draft-pool [aria-checked=true]').count(),1);
   if(!captured){await shot(mode+'-draft');captured=true;await noOverflow();}
   await p.getByRole('button',{name:'确认选将',exact:true}).click();
  }
  await p.waitForTimeout(500);
 }
 throw Error('选角未完成 '+mode);
}
try{
 for(const [w,h]of[[1920,1080],[1366,768],[1280,720],[390,844]]){
  await p.setViewportSize({width:w,height:h});await p.goto('http://localhost:5180/scripts/fixtures/legacy.html');
  for(const name of ['身份暗局','双人协作','斗地主']){await p.getByRole('radio',{name:new RegExp(name)}).click();await noOverflow();await shot(`hall-${name}-${w}`);}
  const boxes=await p.locator('.hall-modes button,.hall-enter .btn,.hall-links button').evaluateAll(els=>els.map(el=>el.getBoundingClientRect().height));assert.ok(boxes.every(h=>h>=44));checks.push({case:'hall layouts',w,h});
 }
 await p.setViewportSize({width:1366,height:768});await p.goto('http://localhost:5180/scripts/fixtures/legacy.html');
 await p.getByRole('radio',{name:/身份暗局/}).click();await p.getByRole('radio',{name:/斗地主/}).hover();assert.equal(await p.getByRole('radio',{name:/身份暗局/}).getAttribute('aria-checked'),'true');
 await p.getByRole('radio',{name:/身份暗局/}).focus();await p.keyboard.press('ArrowRight');assert.equal(await p.getByRole('radio',{name:/双人协作/}).getAttribute('aria-checked'),'true');
 await p.getByRole('button',{name:'完整规则 ↗',exact:true}).click();await p.getByRole('dialog',{name:'模式完整规则'}).waitFor();assert.match(await p.locator('.hall-modal').innerText(),/四号基础起手五张/);await p.keyboard.press('Escape');assert.equal(await p.locator('.hall-modal').count(),0);checks.push({case:'keyboard hover rules'});
 for(const mode of ['team4','landlord3']){
  await draft(mode,mode==='team4'?8:4,mode==='landlord3'?'farmer':'random');
  assert.equal(await p.locator('.seat-slot').count(),mode==='team4'?4:3);assert.equal(await p.locator('.seat-role-button').count(),0);assert.equal(await p.locator('.seat-role-static .team-badge').count(),mode==='team4'?4:3);
  for(const[w,h]of[[1920,1080],[1366,768],[1280,720]]){await p.setViewportSize({width:w,height:h});await shot(`${mode}-battle-${w}`);const boxes=await p.locator('.seat-slot').evaluateAll(els=>els.map(el=>{const r=el.getBoundingClientRect();return{x:r.x,y:r.y,right:r.right,bottom:r.bottom};}));assert.ok(boxes.every(r=>r.x>=0&&r.y>=0&&r.right<=w&&r.bottom<=h));for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){const a=boxes[i],c=boxes[j];assert.ok(a.right<=c.x||c.right<=a.x||a.bottom<=c.y||c.bottom<=a.y);}checks.push({case:'battle viewport',mode,w,h});}
  await p.setViewportSize({width:1366,height:768});await p.getByRole('button',{name:'设置',exact:true}).click();await p.getByText('对手快速行动',{exact:true}).click();await p.getByRole('button',{name:'关闭',exact:true}).click();
  await p.clock.install();
  let over=false;
  for(let i=0;i<450;i++){if(i%50===0)console.log(mode,i,await currentGameHint(p));
   if(await p.locator('.result-panel').count()){over=true;break;}
   const choose=p.locator('.song-donate-card');
   if(await choose.count()){await choose.first().click();await p.getByRole('button',{name:'确认置底',exact:true}).click();}
   else if(await p.locator('.fenggong-panel').count()){await p.locator('.fenggong-option').nth(1).click();await p.locator('.fenggong-option').nth(2).click();await p.getByRole('button',{name:/确认觉醒/}).click();}
   else if(await p.locator('.hand-card.discard-mode').count()){
    const hint=await currentGameHint(p);const match=hint.match(/请选择 (\d+) 张/);const n=match?Number(match[1]):0;
    const cards=p.locator('.hand-card.discard-mode');for(let j=0;j<n;j++)await cards.nth(j).click({force:true});
    const confirm=p.getByRole('button',{name:/确认弃牌/});if(await confirm.count()&&await confirm.isEnabled())await confirm.click();
   }else{
    const labels=['不参与','保持不变','不失去','不发动','不判定','不替换','保留','不发动慈幼','放弃','继续结算','不救','不救援','放弃救援','结束回合','确认保留，弃置其余'];
    const hurt=p.getByRole('button',{name:/^承受 [0-9]+ 点伤害$/});if(await hurt.count())await hurt.click();for(const label of labels){const btn=p.getByRole('button',{name:label,exact:true});if(await btn.count()&&await btn.first().isVisible()&&await btn.first().isEnabled()){await btn.first().click({timeout:1000});break;}}
   }
   await p.clock.runFor(600);await p.waitForTimeout(1);
  }
  if(!over){await shot(mode+'-stalled');throw Error('实际页面对局未结束 '+mode+' '+await currentGameHint(p));}
  await shot(mode+'-result');assert.match(await p.locator('.result-title').innerText(),mode==='team4'?/[甲乙]队获胜/:/[地主农民]+获胜/);
  await p.getByRole('button',{name:'同模式再来一局',exact:true}).click();await p.locator('.draft-seats').waitFor();checks.push({case:'real UI game to result and restart',mode});await p.clock.resume();
  await p.getByRole('button',{name:'返回主页',exact:true}).click();assert.equal(await p.getByRole('radio',{name:new RegExp(mode==='team4'?'双人协作':'斗地主')}).getAttribute('aria-checked'),'true');
 }
 await p.setViewportSize({width:390,height:844});await p.goto('http://localhost:5180/scripts/fixtures/legacy.html?mode=team4&seed=8');await p.locator('.draft-seats').waitFor();await noOverflow();await shot('draft-narrow');checks.push({case:'narrow draft'});
 await p.setViewportSize({width:1366,height:768});await p.goto('http://localhost:5180/');
 await p.getByRole('button',{name:'点击开始游戏'}).click();
 for(const mode of ['identity5','identity8','team4','landlord3']){
  const choice=p.locator('#hall-mode-'+mode);await choice.click();assert.equal(await choice.getAttribute('aria-checked'),'true');
 }
 await p.getByRole('button',{name:'进入选角',exact:true}).click();
 await p.locator('.draft-seats').waitFor();checks.push({case:'current hall mode choices and local draft'});
 assert.deepEqual(errors,[]);writeFileSync('output/checks/modes-ui-report.json',JSON.stringify({checks,errors},null,2));console.log(JSON.stringify({passed:true,checks:checks.length}));
}finally{await b.close();}
