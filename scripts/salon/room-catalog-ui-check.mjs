import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const url=process.env.SALON_URL??'http://127.0.0.1:5180/';
const catalog=await (await fetch(new URL('/assets/packages/index.json',url))).json();
const rules=await (await fetch(new URL('/assets/rules/standard.json',url))).json();
assert.equal(rules.cards.browning.equip.range, 2);
rules.effects.browning.range = 3;
const locked={...catalog,id:'room-ui-locked-release',baseRules:rules,characters:catalog.characters.map(c=>c.id==='du'?{...c,name:'锁定版本名人'}:c)};
const browser=await chromium.launch(process.env.PW_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PW_CHROMIUM_EXECUTABLE_PATH}:{channel:process.platform==='win32'?'msedge':'chromium'});
try{
  for(const fullFirst of [false,true]){
    const page=await browser.newPage({reducedMotion:'reduce'}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(({locked,fullFirst})=>{
      const code='356701',native=(method,...args)=>JSON.parse(window.__mrsLocalEngineCall(JSON.stringify({protocol:1,method,args}))).value;
      let roster,room,stream,count=0,connected=false;
      function make(){
        if(room)return room;
        roster=native('package/resolve-release',locked,'identity5');
        if(!roster)throw Error('Room catalog resolution failed');
        const c=roster.characters.find(x=>x.id==='du');
        room={engine:'salon-v4',catalogId:locked.id,salonRulesDigest:roster.rulesDigest,code,host:0,self:0,mode:'identity5',status:'waiting',
          preparation:'choosing',matchId:'test-lock',version:1,serverTime:Date.now(),members:[{uid:'1',nickname:'测席',seat:0,charId:c.id,confirmed:false,ready:true,online:true,role:'commander',hp:4,maxHp:4}],
          characters:roster.characters,capacity:5,hand:[],deckCount:0,discardCount:0,eventSeq:0,events:[],table:[],log:[],deadline:Date.now()+90000};
        return room;
      }
      const json=value=>new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}});
      const orig=window.fetch.bind(window);
      window.fetch=async(input,opts)=>{
        const {pathname}=new URL(typeof input==='string'?input:input.url,location.href);
        if(!pathname.startsWith('/api/'))return orig(input,opts);
        switch(pathname.slice('/api/v1'.length)){
          case '/catalog/releases/current/manifest':return json(locked);
          case '/catalog/releases/'+locked.id+'/manifest':count++;await new Promise(r=>setTimeout(r,70));return json(locked);
          case '/setup':return json({required:false});
          case '/me':return json({user:{id:'1',uid:'1',role:'player',nickname:'测席'},csrfToken:'fixture'});
          case '/rooms/current':return json({code});
          case '/rooms/'+code:{const r=make();return json(fullFirst?{...r,salonCharacters:roster.characters,salonBaseRules:locked.baseRules}:r);}
          case '/rooms':return json({rooms:[]});
          default:return json({});
        }
      };
      window.EventSource=class extends EventTarget{
        static CLOSED=2;readyState=1;
        constructor(url){
          super();stream=this;
          if(new URL(url,location.href).searchParams.get('characterRefs')!=='1')throw Error('missing character reference negotiation');
          setTimeout(()=>{
            if(this.readyState===2)return;
            this.onopen?.({});
            this.dispatchEvent(new MessageEvent('view',{data:JSON.stringify(make())}));
            connected=true;
          },0);
        }
        close(){this.readyState=2;}
      };
      const repeat=()=>stream.dispatchEvent(new MessageEvent('view',{data:JSON.stringify({...room,characters:null})}));
      window.roomCatalogProbe={
        connected:()=>connected,
        count:()=>count,
        setSkin:()=>{
          room={...make(),version:room.version+1,members:[...room.members,{uid:'2',nickname:'同桌',seat:1,charId:'lanping',skinId:'stage',confirmed:false,ready:true,online:true,hp:4,maxHp:4}]};
          repeat();
        },
        push:()=>{room={...make(),version:room.version+1};repeat();},
        wrong:()=>{room={...make(),version:room.version+1,salonRulesDigest:'mismatch'};stream.dispatchEvent(new MessageEvent('view',{data:JSON.stringify(room)}));},
      };
    },{locked,fullFirst});
    await page.goto(new URL('?view=online&room=356701',url).href);
    await page.getByRole('button',{name:'选择角色 锁定版本名人'}).waitFor();
    await page.waitForFunction(()=>document.querySelector('button[aria-label="选择角色 锁定版本名人"]')?.disabled===false);
    const base = await page.evaluate(() => {
      const args = [{mode:'identity5',seed:13,chars:['du','zhang','huang','daili','lanping']}];
      const {value,error} = JSON.parse(window.__mrsLocalEngineCall(JSON.stringify({protocol:1,method:'salon/createGame',args})));
      if(error) throw Error(error);
      return value.baseMode;
    });
    assert.equal(base.effects.browning.range, 3);
    assert.equal(base.cards.browning.equip.range, 3);
    await page.waitForFunction(()=>window.roomCatalogProbe.connected());
    await page.evaluate(()=>{for(let i=0;i<8;i++)window.roomCatalogProbe.push();});
    await page.waitForTimeout(150);
    const requests=await page.evaluate(()=>window.roomCatalogProbe.count());
    assert.equal(requests,fullFirst?0:1);
    await page.evaluate(()=>window.roomCatalogProbe.setSkin());
    const stage=locked.characters.find(c=>c.id==='lanping').skins.find(s=>s.id==='stage').portrait;
    await page.waitForFunction(src=>document.querySelector('button[aria-label="选择角色 蓝萍"] img')?.getAttribute('src')===src,stage);
    assert.equal(await page.locator('.online-lobby-seat').filter({hasText:'同桌'}).locator('img').getAttribute('src'),stage);
    assert.equal(await page.evaluate(()=>window.roomCatalogProbe.count()),requests);
    await page.evaluate(()=>window.roomCatalogProbe.wrong());
    await page.getByRole('alert').filter({hasText:'无法还原本桌锁定的规则版本'}).waitFor();
    assert.deepEqual(errors,[]);
    console.log((fullFirst?'Full first frame':'Slim first frame')+' + 8 slim SSE frames: '+requests+' manifest requests; legacy range restored and mismatched digest rejected.');
    await page.close();
  }
}finally{await browser.close();}
