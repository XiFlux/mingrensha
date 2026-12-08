import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

// Run against the dev server after building the current Go/Wasm engine.
const base=process.argv[2] ?? 'http://localhost:5180';
const out='output/checks/yince-duel';
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'msedge'});
try {
  for (const test of ['win','tie','loss','legacy-win','legacy-tie','legacy-loss']) {
    const legacy = test.startsWith('legacy-');
    const scenario = test.replace('legacy-','');
    const reduced=scenario==='tie';
    const page=await browser.newPage({viewport:{width:1280,height:720},reducedMotion:reduced?'reduce':'no-preference'});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(({scenario,reduced,legacy})=>{
      localStorage.setItem('mrs.reduced',String(reduced));
      // Only seed the opening state. The normal reducer settles the choice under test.
      let bridge;
      Object.defineProperty(window,'__mrsLocalEngineCall',{get:()=>bridge,set:native=>{
        bridge=request=>{
          const result=native(request);
          const method=JSON.parse(request).method;
          if (legacy && method==='salon/reducer') {
            const reply=JSON.parse(result);
            for (const cue of reply.value?.boardCues ?? []) if (cue.kind==='yince') delete cue.contest;
            return JSON.stringify(reply);
          }
          if (method!=='salon/createGame') return result;
          const call=(method,...args)=>JSON.parse(native(JSON.stringify({protocol:1,method:'salon/'+method,args}))).value;
          const envelope=JSON.parse(result);
          let s=envelope.value;
          const opening=s.skillPrompt;
          s=call('reducer',s,opening?.type==='package' && opening.optional
            ? {type:'PACKAGE_CHOOSE',windowId:opening.windowId,choices:[]} : {type:'CAI_PASS'});
          s.players=s.players.map(p=>({...p,hand:[],equips:{},hp:p.maxHp}));
          s.players[3].hp=1;
          const face=(id,kind,rank)=>({id,kind,rank,suit:'heart'});
          s.players[0].hand=[face('cai-demo-1','sha',5)];
          s.players[1].equips.armor=face('cai-demo-2','vest',13);
          if (scenario==='win') s.players[0].hand.push(face('cai-demo-3','tao',2));
          if (scenario==='loss') s.players[1].hand.push(face('cai-demo-4','shan',6));
          s=call('reducer',{...s,phase:'resolving',pending:{type:'sha',source:1,target:3,dmg:1,black:false,wx:true}},{type:'RESOLVE'});
          if(s.phase==='respond') s=call('reducer',{...s,viewerId:3},{type:'GIVE_UP'});
          envelope.value={...s,viewerId:0};
          return JSON.stringify(envelope);
        };
      }});
    },{scenario,reduced,legacy});
    await page.goto(base+'/?mode=caiyp');
    const decision=page.getByRole('dialog',{name:/隐恻/});
    await decision.getByRole('button',{name:/红桃/}).click();
    await decision.getByRole('button',{name:'确定',exact:true}).click();
    const duel=page.locator('.yince-duel');
    await duel.waitFor();
    const invokingSeat=page.locator('[data-pid="0"] .skill-flash strong');
    await invokingSeat.filter({hasText:/^隐恻$/}).waitFor();
    assert.equal(await page.locator('[data-pid="1"] .skill-flash, [data-pid="3"] .skill-flash').count(),0);
    if (legacy) {
      const text=await duel.innerText();
      assert.ok(text.includes('红桃') && text.includes('蔡元培弃 '+(scenario==='win'?2:1)+' 张') &&
        text.includes('伤害来源弃 '+(scenario==='loss'?2:1)+' 张'));
      assert.ok(text.includes(scenario==='win'?'蔡元培胜 · 体力 +1':scenario==='tie'?'平局 · 未回复体力':'伤害来源胜 · 未回复体力'));
      assert.equal(await duel.locator('.yince-card').count(),0);
    } else {
      assert.equal(await duel.locator('h3').first().textContent(),'蔡元培');
      if (!reduced) assert.equal(await duel.locator('.yince-card').count(),0);
      await duel.locator('.yince-card').first().waitFor();
      assert.equal(await duel.locator('.yince-card').count(),reduced?2:3);
      if (reduced) {
        assert.equal(await duel.locator('.yince-vs').textContent(),'平局');
        assert.equal(await duel.locator('.yince-seal').count(),0);
        assert.equal(await duel.locator('.yince-card').first().evaluate(el=>getComputedStyle(el).animationName),'none');
      } else {
        const side=scenario==='win'?0:1;
        await duel.locator('.yince-contestant').nth(side).locator('.yince-seal').waitFor();
      }
    }
    await page.screenshot({path:out+'/'+test+'.png'});
    await duel.waitFor({state:'detached'});
    if(scenario==='win') await page.locator('[data-pid="3"] .yince-heal').waitFor();
    else assert.equal(await page.locator('.yince-heal').count(),0);
    assert.deepEqual(errors,[]);
    await page.close();
    console.log('PASS yince duel '+test);
  }
} finally {await browser.close();}
