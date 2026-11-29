import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

export async function checkDecisionPrediction(page, kind) {
  const {cards,windowId}=await page.evaluate(()=>roomTest.openDecision());
  const hand=id=>page.locator('.hand-card[data-card="'+id+'"]');
  const counts=()=>page.evaluate(()=>roomTest.commands.length);
  const selected=id=>hand(id).evaluate(e=>e.classList.contains('selected'));
  const waitSelection=(id,on)=>page.waitForFunction(({id,on})=>{
    const el=document.querySelector('.hand-card[data-card="'+CSS.escape(id)+'"]');
    return el?.classList.contains('selected')===on;
  },{id,on});
  const submit=kind==='respond'?page.getByRole('button',{name:/^打出【闪】/}):page.getByRole('button',{name:'确认弃牌',exact:true});
  const rows=[];
  async function clickCard(id,wanted) {
    const node=hand(id);
    await node.waitFor();
    await node.evaluate((el,on)=>{
      const r=window.roomTest.clickTiming={};
      el.addEventListener('click',()=>{
        r.delivered=true;
        const start=performance.now();
        const judge=()=>{
          if(r.dom!==undefined||el.classList.contains('selected')!==on)return;
          r.dom=performance.now()-start;obs.disconnect();
          requestAnimationFrame(()=>{r.frame=performance.now()-start;});
        };
        const obs=new MutationObserver(judge);obs.observe(el,{attributes:true});
        queueMicrotask(judge);
      },{once:true,capture:true});
    },wanted);
    const locate=()=>node.evaluate(el=>{
      const b=el.getBoundingClientRect();
      for(const x of [.1,.3,.55,.8])for(const y of [.15,.4,.8]){
        const clientX=b.left+b.width*x,clientY=b.top+b.height*y;
        if(el.contains(document.elementFromPoint(clientX,clientY)))return {x:clientX,y:clientY};
      }
    });
    const beforeHover=await locate();
    assert.ok(beforeHover,'A visible card should have a clickable area');
    await page.mouse.move(beforeHover.x,beforeHover.y);
    await page.waitForTimeout(220); // The hovered hand card lifts before pointer-down.
    const point=await locate();
    assert.ok(point,'Hovered card should remain clickable');
    await page.mouse.click(point.x,point.y);
    try { await waitSelection(id,wanted); }
    catch(error) {
      const state=await page.evaluate(id=>({
        hand:document.querySelector('.hand-card[data-card="'+CSS.escape(id)+'"]')?.className,
        selected:document.querySelectorAll('.hand-card.selected').length,
        actions:document.querySelector('.actions')?.textContent?.slice(0,160),
        commands:roomTest.commands.map(c=>c.action?.type),
        clicks:roomTest.clickTiming
      }),id);
      throw Error('Draft '+kind+' click '+(rows.length+1)+' expected selected='+wanted+' '+JSON.stringify(state),{cause:error});
    }
    await page.waitForFunction(()=>Number.isFinite(roomTest.clickTiming.frame));
    rows.push(await page.evaluate(()=>roomTest.clickTiming));
  }
  const [first,second,third]=cards;
  if(kind==='respond') {
    await waitSelection(first,true); // The game initially highlights the first legal dodge.
    await clickCard(first,false);
  }
  // There are no network responses until explicitly released below.
  const repeats=Number(process.env.PREDICTION_SAMPLES||12);
  const ackDelay=Number(process.env.PREDICTION_ACK_DELAY_MS??400);
  assert.ok(Number.isInteger(repeats)&&repeats>=2&&repeats%2===0,'PREDICTION_SAMPLES should be a positive even integer');
  assert.ok(Number.isFinite(ackDelay)&&ackDelay>=0,'PREDICTION_ACK_DELAY_MS must be a nonnegative duration');
  for(let i=0;i<repeats;i++){
    if(kind==='respond') await clickCard(i%2===0?second:first,true);
    else await clickCard(first,i%2===0);
  }
  assert.equal(await counts(),0,'Editing the decision draft must send no command');
  let submitted;
  if(kind==='discard'){
    await clickCard(first,true);await clickCard(second,true);
    await page.evaluate(id=>roomTest.replaceCard(id),second);
    await hand(second).waitFor({state:'detached'});
    assert.ok(await selected(first),'A still-legal card must stay selected across a newer snapshot');
    assert.equal(await submit.isDisabled(),true,'The missing card must be replaced');
    await clickCard(third,true);
    submitted=[first,third];
  }else submitted=[first];
  const output='output/playwright/online-prediction-v16';
  await mkdir(output,{recursive:true});
  await page.locator('.dock').screenshot({path:output+'/'+kind+'-draft.png'});
  await submit.click();
  await page.waitForFunction(()=>roomTest.commands.length===1);
  const cmd=await page.evaluate(()=>roomTest.commands[0]);
  assert.deepEqual(cmd.decisionSelection,{windowId,cardIds:submitted});
  assert.equal(cmd.action.type,kind==='respond'?'RESPOND':'CONFIRM_DISCARD');
  await page.waitForTimeout(ackDelay);
  assert.equal(await counts(),1,'A delayed response must not fire the same intent twice');
  if(kind==='discard'){
    await page.evaluate(()=>roomTest.finish('reject'));
    await page.waitForFunction(()=>!document.querySelector('.hand-card.is-committing'));
    await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(el=>el.textContent.trim()==='确认弃牌'&&!el.disabled));
    assert.ok(await selected(first)&&await selected(third),'A rejected submission must keep valid choices');
    await submit.click();
    await page.waitForFunction(()=>roomTest.commands.length===2);
  }
  const applied=await page.evaluate(()=>{const v=roomTest.acceptDecision();roomTest.laterView();roomTest.push();return v;});
  assert.deepEqual(applied.remaining,[],'Authoritative fixture should consume submitted cards: '+JSON.stringify(applied));
  for(const id of submitted) await hand(id).waitFor({state:'detached'});
  await page.evaluate(()=>roomTest.finish('ack'));
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  assert.equal(await counts(),kind==='discard'?2:1);
  const round=n=>+n.toFixed(1);
  const p95=k=>round(rows.map(r=>r[k]).sort((a,b)=>a-b)[Math.ceil(rows.length*.95)-1]);
  console.log('PASS prediction-'+kind,JSON.stringify({
    mouseEdits:rows.length,domMs:rows.map(r=>round(r.dom)),nextFrameMs:rows.map(r=>round(r.frame)),
    p95DomMs:p95('dom'),p95NextFrameMs:p95('frame'),heldConfirmationMs:ackDelay,editPosts:0
  }));
}
