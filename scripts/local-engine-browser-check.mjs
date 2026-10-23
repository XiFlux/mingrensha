import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
const base=process.env.LOCAL_BROWSER_URL??'http://127.0.0.1:5180';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw new Error('Use a loopback test server');
const out='output/playwright/local-engine-browser';mkdirSync(out,{recursive:true});
const browser=await chromium.launch({channel:'msedge',headless:true});const checks=[],errors=[],metrics=[];
try{
 const context=await browser.newContext({viewport:{width:844,height:390},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
 await context.route('**/api/**',route=>route.abort());
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'/?mode=jiang',{waitUntil:'domcontentloaded'});await page.locator('.stage .seat').first().waitFor();
 assert.equal(await page.evaluate(()=>typeof globalThis.__mrsLocalEngineCall),'function');
 const sha=page.locator('.hand-card:has(.kind-sha)').first();await sha.tap();await page.locator('.seat-target').first().tap();await page.getByRole('button',{name:'出牌',exact:true}).tap();
 await page.waitForTimeout(700);await page.getByRole('button',{name:/^战报/}).tap();await page.locator('.log-panel:visible').waitFor();
 checks.push('Go/Wasm local match loads and plays while all backend API requests are blocked');
 metrics.push(await page.evaluate(async()=>{
  const engine=await import('/src/local-engine/adapter.ts'),presets=await import('/src/local-engine/presets.ts');
  const state=engine.createGame(presets.JIANG_DEMO_CONFIG);engine.markLocalSnapshot(state);const start=performance.now();
  for(let i=0;i<30;i++){engine.handLimit(state,0);engine.cardUsability(state,0,state.players[0].hand[0]);engine.legalTargets(state,0,state.players[0].hand[0]);}
  const queryMs=performance.now()-start;
  const stepStart=performance.now();for(let i=0;i<20;i++)engine.reducer(state,{type:'SELECT_CARD',cardId:state.players[0].hand[0].id});
  return {queries:90,queryMs,actions:20,actionMs:performance.now()-stepStart};
 }));
 await page.screenshot({path:out+'/api-unavailable-local.png',animations:'disabled'});await context.close();
 const packages=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:'reduce'});await packages.route('**/api/**',route=>route.abort());
 const p=await packages.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(base,{waitUntil:'domcontentloaded'});
 const chosen=await p.evaluate(async()=>{
  const catalog=await import('/src/content/catalog.ts'),client=await import('/src/local-engine/client.ts'),engine=await import('/src/local-engine/adapter.ts');
  await client.prepareLocalEngine();const list=structuredClone(catalog.builtinCharacters),alias=structuredClone(list.find(c=>c.id==='daili'));
  alias.id='browser_package_alias';alias.name='移植测试角色';alias.skills.find(s=>s.id==='anliu').id='river_alias';Object.assign(alias.skills.find(s=>s.id==='river_alias'),{name:'角色包暗流',implementation:{type:'native',handler:'builtin/anliu@1'}});
  alias.skills.push({id:'package_draw',name:'额外摸牌',tag:'锁定技',text:'开局额外摸两张牌。',implementation:{type:'template',handler:'template/start_draw@1'},params:{amount:2}});
  alias.modeProfiles={'local.identity5':{enabled:true,initialHp:3,maxHp:4}};list.push(alias);catalog.installCatalog(list);
  for(let seed=1;seed<1000;seed++){const plan=engine.localCall('identityPickPlan',seed);if(plan.roles[0]==='commander'&&plan.mine.includes(alias.id)){history.pushState(null,'',`?mode=identity5&seed=${seed}`);dispatchEvent(new PopStateEvent('popstate'));return {seed,id:alias.id};}}
  throw new Error('Could not find a deterministic package draft seed '+JSON.stringify({pool:engine.localCall('modePool','identity5'),candidate:catalog.localCharacter(alias.id),generation:catalog.catalogGeneration()}));
 });
 assert.ok(chosen.seed);await p.getByRole('radio',{name:'选择移植测试角色',exact:true}).click();await p.getByRole('button',{name:'确认出战',exact:true}).click();
 await p.locator('.stage .seat-big').waitFor();assert.equal(await p.locator('.hand-card').count(),8);assert.match(await p.locator('.seat-big .health-rail').innerText(),/4\/5/);
 await p.getByRole('button',{name:'查看移植测试角色的技能与装备',exact:true}).click();await p.getByText('角色包暗流',{exact:true}).last().waitFor();await p.getByRole('button',{name:'查看移植测试角色的技能与装备',exact:true}).click();
 await p.getByRole('button',{name:'暗流',exact:true}).click();await p.locator('.hand-card').first().click();await p.locator('.seat-target').first().click();await p.getByRole('button',{name:'出牌',exact:true}).click();
 await p.waitForTimeout(300);assert.equal(await p.locator('.hand-card').count(),7);await p.screenshot({path:out+'/custom-package.png',animations:'disabled'});await packages.close();
 checks.push('new character ID reuses native skill alias, local HP override and start-draw template through the real draft and game UI');
 assert.deepEqual(errors,[]);
}finally{writeFileSync(out+'/report.json',JSON.stringify({checks,metrics,errors},null,2));await browser.close();}
console.log(JSON.stringify({checks,metrics,errors},null,2));
