import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

const base=process.env.SALON_URL ?? 'http://127.0.0.1:5180';
const out='output/playwright/phase3-vfx', key='mrs.local.match.v2.state';
await mkdir(out,{recursive:true});
const browser=await chromium.launch(process.env.PW_CHROMIUM_EXECUTABLE_PATH
  ? {executablePath:process.env.PW_CHROMIUM_EXECUTABLE_PATH}
  : {channel:process.platform==='win32'?'msedge':'chromium'});

async function checkShaders() {
  const page=await browser.newPage();
  await page.goto(new URL('/src/salon/scene/vfx/shaders/pyroblast.ts',process.env.SALON_SHADER_URL??base).href);
  const counts=await page.evaluate(async()=>{
    const paper=await import('/src/salon/scene/vfx/shaders/paperPlane.ts');
    const fire=await import('/src/salon/scene/vfx/shaders/pyroblast.ts');
    const programs=[
      [paper,'paper','paper'],[paper,'sheet','silk'],[paper,'sheet','landing'],[paper,'foil','foil'],
      [fire,'orb','orb'],[fire,'orb','shell'],[fire,'ember','ember'],
      ...['corona','arc','rune','burst','ash'].map(name=>[fire,'sprite',name]),
    ];
    const counts={};
    for(const api of ['webgl','webgl2']){
      const gl=document.createElement('canvas').getContext(api);
      if (!gl) throw Error('Missing '+api);
      for(const [module,vertex,fragment] of programs){
        const program=gl.createProgram();
        for(const [type,key] of [[gl.VERTEX_SHADER,vertex+'Vertex'],[gl.FRAGMENT_SHADER,fragment+'Fragment']]){
          const vert=type===gl.VERTEX_SHADER,modern=api==='webgl2';
          const prefix=(modern?'#version 300 es\n':'')+'precision highp float;\n';
          let body=(vert?'attribute vec3 position,normal;attribute vec2 uv;uniform mat4 projectionMatrix,modelViewMatrix;uniform mat3 normalMatrix;\n':'')+module[key];
          if(modern){
            body=body.replaceAll('attribute ','in ').replaceAll('varying ',vert?'out ':'in ');
            if(!vert) body='out vec4 frag;\n'+body.replaceAll('gl_FragColor','frag');
          }
          const shader=gl.createShader(type);
          gl.shaderSource(shader,prefix+body);gl.compileShader(shader);
          if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(api+' '+key+' '+gl.getShaderInfoLog(shader));
          gl.attachShader(program,shader);gl.deleteShader(shader);
        }
        gl.linkProgram(program);
        if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(api+' '+vertex+'/'+fragment+' '+gl.getProgramInfoLog(program));
        gl.deleteProgram(program);
      }
      counts[api]=programs.length;gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
    return counts;
  });
  console.log('Shader compile/link',counts);
  await page.close();
}

// Observe the real foreground draw calls. Recover their projected origins from
// submitted matrices, independently of the component's path/anchor helpers.
function observeGPU(key) {
  const next=sessionStorage.getItem('phase3.next');
  if(next){sessionStorage.setItem(key,next);sessionStorage.removeItem('phase3.next');}
  const trace=window.skillDraws=[];
  const programs=new WeakMap();
  for(const name of ['drawArrays','drawElements']){
    const proto=WebGL2RenderingContext.prototype,draw=proto[name];
    proto[name]=function(...args){
      const result=draw.apply(this,args);
      if(!this.canvas.closest('.stage-vfx-canvas'))return result;
      const p=this.getParameter(this.CURRENT_PROGRAM);
      let item=programs.get(p);
      if(!item){
        const loc=n=>this.getUniformLocation(p,n);
        const names=['uFold','uLand','uMode','uComet','uChaos','uProgress','modelViewMatrix','projectionMatrix'];
        const locations=Object.fromEntries(names.map(n=>[n,loc(n)]));
        const source=this.getAttachedShaders(p)?.map(s=>this.getShaderSource(s)).join('\n')??'';
        const kind=locations.uFold?'plane':locations.uLand?'landing':locations.uMode?'ember':locations.uComet?'arc':
          source.includes('float spokes=')?'rune':source.includes('float fissure=')?'orb':null;
        item={kind,locations};programs.set(p,item);
      }
      if(!item.kind)return result;
      const u=n=>item.locations[n] ? this.getUniform(p,item.locations[n]):null;
      const m=u('modelViewMatrix'),projection=u('projectionMatrix');
      const z=m[14],w=-z, x=(projection[0]*m[12]+projection[8]*z)/w,y=(projection[5]*m[13]+projection[9]*z)/w;
      trace.push({kind:item.kind,time:performance.now(),x:(1+x)*innerWidth/2,y:(1-y)*innerHeight/2,
        count:name==='drawArrays'?args[2]:args[1],mode:u('uMode'),progress:u('uProgress'),land:u('uLand'),chaos:u('uChaos'),fold:u('uFold'),
        heavyNumber:args[2]===54 && !!document.querySelector('.hurt-num[data-tier="heavy"]')});
      if(trace.length>4000)trace.splice(0,1000);
      return result;
    };
  }
}

const errors=[];
async function gamePage(){
  const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'no-preference'});
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{if(/shader error|VALIDATE_STATUS|error compiling|program not valid/i.test(message.text()))errors.push(message.text());});
  await page.route('**/api/v1/catalog/current',r=>r.fulfill({status:404}));
  await page.addInitScript(observeGPU,key);
  return page;
}
async function pause(page){
  await page.evaluate(()=>document.fonts.ready);
  const start=new Date();
  await page.clock.install({time:start});
  await page.clock.pauseAt(new Date(+start+60000));
}
const shot=(page,file)=>page.screenshot({path:out+'/'+file+'.png'});
async function center(page,pid){
  const r=await page.locator('[data-pid="'+pid+'"] .seat-frame').boundingBox();
  return {x:r.x+r.width/2,y:r.y+r.height/2};
}
const near=(a,b,tolerance)=>Math.hypot(a.x-b.x,a.y-b.y)<=tolerance;
const click=locator=>locator.evaluate(el=>el.click());

async function song(){
  const page=await gamePage();
  await page.goto(new URL('?mode=song',base).href);
  await page.getByRole('button',{name:'挽尊',exact:true}).click();
  const targets=await page.locator('.seat-target').all();
  for(const seat of targets.slice(0,2))await seat.click();
  const destination=await center(page,0);
  await pause(page);
  await click(page.getByRole('button',{name:'发动',exact:true}));
  await page.clock.runFor(442);
  const planes=await page.evaluate(()=>window.skillDraws.filter(v=>v.kind==='plane'));
  assert.ok(planes.length,JSON.stringify(errors));
  const latest=planes.filter(p=>p.time===planes.at(-1).time);
  assert.equal(latest.length,2);
  assert.ok(latest.every(p=>p.fold===1 && !near(p,destination,50)));
  assert.equal(await page.locator('.sealed-letter').count(),0);
  await shot(page,'song-wanzun-planes');
  await page.clock.runFor(512);
  const rings=await page.evaluate(()=>window.skillDraws.filter(v=>v.kind==='landing' && v.land>0));
  assert.ok(rings.length && rings.every(p=>near(p,destination,2)),JSON.stringify(rings.slice(-3)));
  assert.ok(rings.some(v=>v.count===14));
  await shot(page,'song-wanzun-landing');
  console.log('Wanzun',latest.map(({x,y})=>[x,y]),'landed at',destination);
  await page.close();
}

async function unavailableStage(){
  const page=await gamePage();
  await page.addInitScript(()=>{
    const get=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(type,...args){
      return type==='webgl2'?null:get.call(this,type,...args);
    };
  });
  await page.goto(new URL('?mode=song',base).href);
  await page.getByRole('button',{name:'挽尊',exact:true}).click();
  await page.locator('.seat-target').first().click();
  await click(page.getByRole('button',{name:'发动',exact:true}));
  await page.getByRole('status',{name:'挽尊 · 置底',exact:true}).locator('span').waitFor();
  await page.close();
  console.log('Static seat cue passed with WebGL2 unavailable.');
}

async function majin(){
  const page=await gamePage();
  await page.goto(new URL('?mode=codex',base).href);
  await page.getByRole('button',{name:'9-314',exact:true}).click();
  await page.getByRole('button',{name:'查看玛金',exact:true}).click();
  await page.getByRole('button',{name:'玛金技能试演'}).click();
  await page.waitForFunction(key=>!!sessionStorage.getItem(key),key);
  const saved=await page.evaluate(key=>JSON.parse(sessionStorage.getItem(key)),key);
  async function offer(random,protectCaster=false){
    await page.evaluate(({saved,random,protectCaster})=>{
      const s=saved.state;
      // Produce the offer from actual Wasm damage; do not synthesize a frame or prompt.
      const reduce=(s,a)=>JSON.parse(window.__mrsLocalEngineCall(JSON.stringify({protocol:1,method:'salon/reducer',args:[s,a]}))).value;
      for(const p of s.players){p.armorPoints=0;p.equips={};}
      Object.assign(s.players[0],{hp:random?2:4,maxHp:random?3:5});
      Object.assign(s.players[1],{hp:6,maxHp:6});
      let next=reduce({...s,phase:'resolving',pending:{type:'sha',source:1,target:0,dmg:1,black:false}},{type:'RESOLVE'});
      next=reduce(next,{type:'GIVE_UP'});
      if(next.skillPrompt?.options?.[0]?.id!=='launch')throw Error('Missing authentic offer');
      if(protectCaster) next.players[0].armorPoints=2;
      sessionStorage.setItem('phase3.next',JSON.stringify({...saved,state:next}));
    },{saved,random,protectCaster});
    await page.reload();
    await page.locator('.inline-decision').waitFor();
    await page.waitForFunction(()=>window.skillDraws.some(v=>v.kind==='orb'));
    await page.mouse.move(0,0);
    await page.evaluate(()=>document.documentElement.dispatchEvent(new PointerEvent('pointerleave')));
    await pause(page);
    await page.clock.runFor(64);
  }
  await offer(false);
  const own=await center(page,0),target=await center(page,1);
  const all=await page.evaluate(()=>window.skillDraws.slice(-20));
  assert.ok(all.some(v=>v.kind==='orb' && v.chaos===0 && nearCenter(v)),JSON.stringify(all));
  function nearCenter(v){return near(v,own,2);}
  assert.ok(all.some(v=>v.mode===0&&v.count===2) && all.some(v=>v.mode===1&&v.count===26));
  assert.equal(await page.locator('[role=dialog]:visible').count(),0);
  assert.deepEqual(await page.locator('.inline-decision button').allTextContents(),['发动','放弃']);
  await shot(page,'majin-brewing');
  await click(page.getByRole('button',{name:'发动',exact:true}));
  await page.clock.runFor(32);
  await page.mouse.move(target.x,target.y);
  await page.clock.runFor(64);
  const rune=await page.evaluate(()=>window.skillDraws.findLast(v=>v.kind==='rune'));
  assert.ok(rune,JSON.stringify(rune));
  await shot(page,'majin-aiming');
  const enemy=page.locator('[data-pid="1"]'),hp=enemy.locator('.health-rail');
  await click(enemy.locator('.seat-target'));
  await page.evaluate(()=>document.documentElement.dispatchEvent(new PointerEvent('pointerleave')));
  await page.clock.runFor(249);
  const trail=await page.evaluate(()=>window.skillDraws.findLast(v=>v.mode===2));
  assert.ok(trail?.count===44 && trail.progress>0 && trail.progress<1);
  assert.equal(await page.locator('.volley-projectile').count(),0);
  await shot(page,'majin-flight');
  await page.clock.runFor(140);
  assert.equal(await hp.getAttribute('aria-label'),'体力 6/6');
  assert.equal(await enemy.locator('.hurt-num').count(),0);
  await page.clock.runFor(1);
  assert.equal(await hp.getAttribute('aria-label'),'体力 4/6');
  await page.clock.runFor(32);
  assert.match(await enemy.locator('.hurt-num[data-tier="heavy"]').innerText(),/−2/);
  const impact=await page.evaluate(()=>window.skillDraws.find(v=>v.mode===3 && v.count===54));
  assert.ok(impact?.heavyNumber && impact.progress<.12 && near(impact,target,12),JSON.stringify(impact));
  await enemy.evaluate(e=>e.getAnimations({subtree:true}).filter(a=>['hurt-num','seat-recoil','hit-glint'].includes(a.animationName))
    .forEach(a=>{a.pause();a.currentTime=32;}));
  await shot(page,'majin-impact');
  await page.clock.runFor(580);
  assert.equal(await page.locator('[data-pid="1"] .seat-target').count(),0);
  await click(page.locator('[data-pid="2"] .seat-target'));
  await page.clock.runFor(1000);
  assert.equal(await page.locator('.dock .hint').filter({hasText:'剩余 1 枚'}).count(),0);
  await page.clock.resume();
  await offer(true);
  await page.getByRole('button',{name:'发动',exact:true}).waitFor();
  assert.match(await page.locator('.inline-decision').innerText(),/你可以发动【炎爆】，对随机 2 名角色各造成 2 点伤害/);
  assert.equal(await page.locator('.seat-target').count(),0);
  assert.ok(await page.evaluate(()=>window.skillDraws.some(v=>v.kind==='rune' && v.chaos===1)));
  await shot(page,'majin-random-brewing');
  await click(page.getByRole('button',{name:'放弃',exact:true}));
  await page.clock.runFor(272);
  assert.equal(await page.locator('.inline-decision').count(),0);
  await page.clock.resume();
  await offer(false);
  await page.keyboard.press('Escape');
  await page.clock.runFor(300);
  assert.equal(await page.locator('.inline-decision').count(),0);
  assert.equal(await page.evaluate(()=>window.skillDraws.some(v=>v.mode===2)),false);
  await page.clock.resume();
  await offer(false);
  await click(page.getByRole('button',{name:'发动',exact:true}));
  await page.clock.runFor(32);
  await click(page.locator('[data-pid="0"] .seat-target'));
  await page.clock.runFor(230);
  assert.ok(await page.evaluate(({x,y})=>window.skillDraws.some(v=>v.kind==='orb' && v.y<y-65 && Math.abs(v.x-x)<130),own),'Self shot must arc above the caster');
  await page.clock.runFor(175);
  assert.equal(await page.locator('[data-pid="0"] .health-rail').getAttribute('aria-label'),'体力 1/5');
  await page.clock.resume();
  await offer(true,true);
  await click(page.getByRole('button',{name:'发动',exact:true}));
  await page.clock.runFor(570);
  const bursts=await page.evaluate(()=>window.skillDraws.filter(v=>v.mode===3 && v.count===54));
  const first=bursts[0], second=first && bursts.find(v=>Math.hypot(v.x-first.x,v.y-first.y)>50);
  assert.ok(second && Math.abs(second.time-first.time-140)<=16,JSON.stringify([first,second]));
  console.log('Pyroblast: offer, magnetic rune, first and subsequent cast, HP at 389/390ms, self loop, random stagger and decline passed.');
  await page.close();
}
try{
  await checkShaders();
  await song();await majin();await unavailableStage();
  assert.deepEqual(errors,[]);
}finally{await browser.close();}
