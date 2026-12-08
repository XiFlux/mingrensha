import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

const base = process.env.SALON_URL ?? 'http://127.0.0.1:5180';
const out = 'output/playwright/phase2-ui-impact';
const matchKey = 'mrs.local.match.v2.state';
await mkdir(out,{recursive:true});
const browser = await chromium.launch(process.env.PW_CHROMIUM_EXECUTABLE_PATH
  ? {executablePath:process.env.PW_CHROMIUM_EXECUTABLE_PATH}
  : {channel:process.platform === 'win32' ? 'msedge' : 'chromium'});
try {
  // Link the exact shader sources with both GLSL dialects, outside the two live game contexts.
  const shaderPage = await browser.newPage();
  await shaderPage.goto(new URL('/src/salon/scene/vfx/shaders/hitImpact.ts',process.env.SALON_SHADER_URL ?? base).href);
  const links = await shaderPage.evaluate(async () => {
    const program = await import('/src/salon/scene/vfx/shaders/hitImpact.ts');
    const log = [];
    for (const api of ['webgl','webgl2']) {
      const gl = document.createElement('canvas').getContext(api);
      if (!gl) throw Error('Missing '+api);
      const modern = api === 'webgl2';
      for (const name of ['ring','spark']) {
        const compile = (type,body) => {
          const vert = type === gl.VERTEX_SHADER;
          let src = modern ? '#version 300 es\n' : '';
          src += 'precision highp float;\n';
          if (vert) body = 'attribute vec3 position; attribute vec2 uv; uniform mat4 projectionMatrix, modelViewMatrix;\n'+body;
          if (modern) {
            body = body.replaceAll('attribute ', 'in ').replaceAll('varying ',vert?'out ':'in ');
            if (!vert) {src += 'out vec4 frag;\n'; body = body.replaceAll('gl_FragColor','frag');}
          }
          const shader = gl.createShader(type);
          gl.shaderSource(shader,src+body);
          gl.compileShader(shader);
          if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
          return shader;
        };
        const p = gl.createProgram();
        gl.attachShader(p,compile(gl.VERTEX_SHADER,program[name+'Vertex']));
        gl.attachShader(p,compile(gl.FRAGMENT_SHADER,program[name+'Fragment']));
        gl.linkProgram(p);
        if (!gl.getProgramParameter(p,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
        gl.useProgram(p);
        const bind = (attr,values,dim) => {
          const loc = gl.getAttribLocation(p,attr);
          gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
          gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(values),gl.STATIC_DRAW);
          gl.enableVertexAttribArray(loc);
          gl.vertexAttribPointer(loc,dim,gl.FLOAT,false,0,0);
        };
        bind('position',[-1,-1,0, 1,-1,0, -1,1,0, 1,1,0],3);
        bind('uv',[0,0, 1,0, 0,1, 1,1],2);
        const uniform = key => gl.getUniformLocation(p,key);
        const mat = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
        gl.uniformMatrix4fv(uniform('modelViewMatrix'),false,mat);
        if (name === 'spark') {
          const seed = gl.getAttribLocation(p,'sparkSeed');
          gl.disableVertexAttribArray(seed);
          gl.vertexAttrib4f(seed,.5,.8,.6,.1);
          gl.uniform2f(uniform('uDir'),1,0);
          mat[0]=mat[5]=.025;
        }
        gl.uniformMatrix4fv(uniform('projectionMatrix'),false,mat);
        gl.uniform3f(uniform('uHot'),1,1,.94);
        gl.uniform3f(uniform('uEdge'),.91,.36,.15);
        gl.uniform1f(uniform('uTime'),.055);
        gl.viewport(0,0,128,128);
        for (const tier of ['heavy','armor']) {
          gl.uniform1f(uniform('uHeavy'),Number(tier==='heavy'));
          gl.uniform1f(uniform('uArmor'),Number(tier==='armor'));
          gl.clear(gl.COLOR_BUFFER_BIT);
          gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
          const rgba = new Uint8Array(128*128*4);
          gl.readPixels(0,0,128,128,gl.RGBA,gl.UNSIGNED_BYTE,rgba);
          if (gl.getError() !== gl.NO_ERROR || !rgba.some((v,i)=>i%4===3 && v>50)) {
            throw Error([api,name,tier,'failed to draw'].join(' '));
          }
          log.push([api,name,tier].join(' '));
        }
      }
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
    return log;
  });
  console.log('Compiled and linked',links);
  await shaderPage.close();

  const context = await browser.newContext({viewport:{width:1366,height:800},reducedMotion:'no-preference'});
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if (/shader error|VALIDATE_STATUS|error compiling|program not valid/i.test(m.text())) errors.push(m.text());});
  await page.route('**/api/v1/catalog/current',r=>r.fulfill({status:404}));
  await page.addInitScript(key=>{
    const next = sessionStorage.getItem('impact.next');
    if (next) {sessionStorage.setItem(key,next); sessionStorage.removeItem('impact.next');}
    const proto = WebGL2RenderingContext.prototype, draw = proto.drawElementsInstanced;
    window.sparkDraws = [];
    proto.drawElementsInstanced = function(...args) {
      const result = draw.apply(this,args);
      if (this.canvas.closest('.stage-vfx-canvas') && [16,26,40].includes(args[4])) {
        window.sparkDraws.push(args[4]);
      }
      return result;
    };
  },matchKey);
  await page.goto(new URL('?mode=junpei',base).href);
  const seat = page.locator('[data-pid="0"]');
  await seat.locator('.seat-info-btn').click();
  const dossier = page.getByRole('dialog',{name:'淳平的技能'});
  await dossier.locator('.skill-status').first().waitFor();
  assert.match(await dossier.innerText(),/限定 · 待发/);
  assert.match(await dossier.innerText(),/已转化 0/);
  assert.equal(await dossier.locator('.skill-plate,.plate-art').count(),0);
  await page.evaluate(()=>document.fonts.ready);
  await page.screenshot({path:out+'/junpei-dossier.png'});
  await dossier.getByRole('button',{name:'关闭技能详情'}).click();
  await page.waitForFunction(key=>!!sessionStorage.getItem(key),matchKey);
  const saved = await page.evaluate(key=>JSON.parse(sessionStorage.getItem(key)),matchKey);

  for (const [tier,damage,armor,hp,reduced,coalescedAim] of [
    ['light',1,0,4,false],['heavy',2,0,4,false],['armor',2,2,4,false],
    ['lethal',2,0,2,false],['heavy',2,0,4,true],['light',1,0,4,false,true],
  ]) {
    await page.evaluate(({saved,damage,armor,hp,reduced})=>{
      const s = saved.state;
      for(const p of s.players) {p.equips = {}; p.hand = []; p.armorPoints = 0;}
      const target = s.players[0];
      target.hp = hp; target.maxHp = 4; target.armorPoints = armor;
      // Start at the authentic engine response boundary and click the normal GIVE_UP action.
      Object.assign(s,{turn:1,phase:'respond',ask:{need:'shan',text:'请出闪'},effectQueue:[],
        pending:{type:'sha',source:1,target:0,dmg:damage,black:false},skillPrompt:null,
        selectedCardId:null,selectedTargets:[],dying:null,mulligan:null});
      sessionStorage.setItem('impact.next',JSON.stringify(saved));
      localStorage.setItem('mrs.reduced',String(reduced));
    },{saved,damage,armor,hp,reduced});
    await page.emulateMedia({reducedMotion:reduced?'reduce':'no-preference'});
    await page.reload();
    const take = page.getByRole('button',{name:/承受 .*点伤害|继续结算/});
    await take.waitFor();
    await page.evaluate(()=>document.fonts.ready);
    if (!reduced) await page.locator('.stage-vfx-canvas canvas').waitFor();
    // Pause the browser timer at a reproducible live GPU frame for the screenshot.
    const clockStart = new Date();
    await page.clock.install({time:clockStart});
    await page.clock.pauseAt(new Date(clockStart.getTime()+60_000));
    if (coalescedAim) {
      // Simulate a transport batch containing an aim and its resolved, real Wasm damage.
      await page.evaluate(() => {
        const call=window.__mrsLocalEngineCall;
        window.__mrsLocalEngineCall=request => {
          const response=call(request), cmd=JSON.parse(request);
          if(cmd.method!=='salon/reducer' || cmd.args[1].type!=='GIVE_UP') return response;
          const envelope=JSON.parse(response), s=envelope.value;
          s.aim={source:1,target:0,key:s.seq+1};
          return JSON.stringify(envelope);
        };
      });
    }
    await take.evaluate(el=>el.click());
    if (coalescedAim) {
      await page.clock.runFor(319);
      assert.equal(await seat.locator('.hurt-num').count(),0);
      assert.equal(await seat.locator('.health-rail').getAttribute('aria-label'),'体力 4/4');
      await page.clock.runFor(1);
      assert.equal(await seat.locator('.health-rail').getAttribute('aria-label'),'体力 3/4');
    }
    await page.clock.runFor(96);
    const number = seat.locator('.hurt-num');
    assert.equal(await seat.locator('.seat').getAttribute('data-hit-tier'),tier);
    assert.match(await number.innerText(),armor?/−2 甲/:new RegExp('−'+damage));
    assert.equal(await seat.locator('.health-rail').getAttribute('aria-label'),'体力 '+Math.max(0,hp-damage+armor)+'/4');
    assert.equal(await page.locator('.lethal-vignette').count(),tier === 'lethal'?1:0);
    if (reduced) {
      assert.equal(await page.locator('.stage-vfx-canvas').count(),0);
      assert.equal(await number.evaluate(el=>getComputedStyle(el).animationName),'none');
    } else {
      const draws = await page.evaluate(()=>window.sparkDraws);
      assert.ok(draws.includes(tier==='armor'?26:tier==='light'?16:40),tier+' '+JSON.stringify(draws)+' '+errors.join());
      // CSS timelines are native. Match them to the virtual GPU clock for capture.
      await seat.evaluate(el=>el.getAnimations({subtree:true}).filter(a=>
        ['hurt-num','seat-recoil','armor-rattle','hit-glint'].includes(a.animationName)
      ).forEach(a=>{a.pause();a.currentTime=96;}));
    }
    await page.screenshot({path:out+'/hit-'+(reduced?'reduced':coalescedAim?'aim':tier)+'.png'});
    await page.clock.runFor(680);
    assert.equal(await number.count(),0);
    await page.clock.resume();
    console.log('Passed '+tier+(reduced?' reduced':coalescedAim?' coalesced aim (320ms)':''));
  }
  assert.deepEqual(errors,[]);
  await context.close();
} finally {
  await browser.close();
}
