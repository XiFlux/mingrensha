import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const browser = await chromium.launch(process.env.PW_CHROMIUM_EXECUTABLE_PATH
  ? { executablePath: process.env.PW_CHROMIUM_EXECUTABLE_PATH }
  : { channel: process.platform === 'win32' ? 'msedge' : 'chromium' });
const key = 'mrs.local.match.v2.state';
const page = await browser.newPage({ reducedMotion:'reduce', viewport:{width:1366,height:800} });
const errors = [];
page.on('pageerror',e=>errors.push(e.message));
page.setDefaultTimeout(12000);
try {
  await page.route('**/api/v1/catalog/current',r=>r.fulfill({status:404}));
  await page.addInitScript(key=>{
    const next=sessionStorage.getItem('wang.test.next');
    if(next) sessionStorage.setItem(key,next);
    sessionStorage.removeItem('wang.test.next');
  },key);
  const btn=name=>page.getByRole('button',{name,exact:true});
  await page.goto(new URL('?mode=codex',process.env.SALON_URL??'http://127.0.0.1:5180/').href);
  await btn('同盟会').click();
  await btn('查看王亚樵').click();
  await page.getByRole('img',{name:'起始体力3，体力上限3，初始护甲0'}).waitFor();
  await btn('王亚樵技能试演').click();
  await page.waitForFunction(k=>!!sessionStorage.getItem(k),key);
  async function loadFixture(death){
    await page.evaluate(({key,death})=>{
      function native(method,...args){
        const response=JSON.parse(window.__mrsLocalEngineCall(JSON.stringify({protocol:1,method:'salon/'+method,args})));
        if(response.error)throw Error(response.error);
        return response.value;
      }
      const saved=JSON.parse(sessionStorage.getItem(key));
      let s=native('createGame',{mode:'team4',seed:872,chars:['wangyq','du','caiyp','xixi'],humanIds:[0]});
      if(death){
        s=native('reducer',s,{type:'PACKAGE_CHOOSE',windowId:s.skillPrompt.windowId,choices:[]});
        for(const p of s.players){p.hand=[];p.equips={};p.armorPoints=0;}
        s.players[0].hp=1;
        s=native('reducer',{...s,turn:1,phase:'resolving',pending:{type:'sha',source:1,target:0,dmg:1,black:false}},{type:'RESOLVE'});
        if(s.phase==='respond')s=native('reducer',s,{type:'GIVE_UP'});
        for(let i=0;i<15&&['resolving','dying'].includes(s.phase);i++)
          s=native('reducer',s,s.phase==='resolving'?{type:'RESOLVE'}:native('defaultDecision',s,0));
        if(s.skillPrompt?.skill!=='shouxi') throw Error('missing shouxi '+JSON.stringify([s.phase,s.skillPrompt,s.dying]));
      }
      sessionStorage.setItem('wang.test.next',JSON.stringify({...saved,state:s}));
    },{key,death});
    await page.reload();
  }
  await loadFixture(false);
  const choice=page.locator('.board-choice-actions');
  await choice.waitFor();
  for(const i of [0,1]) await page.locator('.hand-card').nth(i).press('Enter');
  await choice.getByText('确定').click();
  for(const pid of [1,2]){
    await page.locator('[data-pid="'+pid+'"] .seat-target').click();
    await choice.getByText('确定').click();
  }
  await choice.waitFor({state:'hidden'});
  await btn('除奸').first().waitFor();
  assert.equal(await btn('置奸').count(),0);
  await page.waitForFunction(k=>[1,2].every(i=>JSON.parse(sessionStorage.getItem(k)).state.players[i].jian?.length===1),key);
  await loadFixture(true);
  await btn('发动受袭').waitFor();
  assert.equal(await btn('继续旁观').count(),0);
  await btn('发动受袭').click();
  await btn('继续旁观').waitFor();
  assert.deepEqual(errors,[]);
  console.log('PASS 王亚樵图鉴、读档分配两张奸、死亡选择先于旁观');
} catch(e) {
  console.error(errors,(await page.locator('body').innerText()).slice(-320)); throw e;
} finally { await browser.close(); }
