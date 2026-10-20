import {build} from 'esbuild';
import {chromium} from 'playwright';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {mkdirSync,writeFileSync} from 'node:fs';
const out='output/playwright/card-zone-redesign';mkdirSync(out,{recursive:true});
await build({stdin:{contents:"export {createGame,candidates,rollIdentity,legalTargets} from './src/game/reducer.ts';export {CHARACTERS} from './src/game/characters.ts';",resolveDir:process.cwd()},bundle:true,platform:'node',format:'cjs',outfile:'output/checks/card-zone-seed.cjs',logLevel:'warning'});
const {createGame,candidates,rollIdentity,legalTargets,CHARACTERS}=(await import(pathToFileURL(resolve('output/checks/card-zone-seed.cjs')).href)).default;
const pool=CHARACTERS.map(c=>c.id),white=['du','huang','ruan','zhou','hudie','mengxd'];let chosen;
for(let seed=1;seed<20000&&!chosen;seed++){
 const {roles}=rollIdentity(seed);if(roles[0]!=='commander')continue;
 for(const pick of candidates(pool,[],3,seed+13).filter(id=>white.includes(id))){
  const chars=Array(roles.length).fill('');chars[0]=pick;const rest=candidates(pool,[pick],roles.length,seed+29);
  for(let i=1;i<chars.length;i++)chars[i]=rest.shift();
  const s=createGame({mode:'identity5',seed,chars,roles});const shun=s.players[0].hand.find(c=>c.kind==='shun');
  if(s.phase==='play'&&shun&&s.players[0].hand.some(c=>c.kind==='chai')){const targets=legalTargets(s,0,shun);if(targets.length)chosen={seed,pick,name:CHARACTERS.find(c=>c.id===pick).name,target:targets[0]};}
  if(chosen)break;
 }
}
if(!chosen)throw new Error('未找到正常起手的截图种子');
const browser=await chromium.launch({channel:'msedge'});
try{
 const page=await browser.newPage({viewport:{width:1366,height:768},reducedMotion:'reduce'});
 await page.goto(`http://localhost:5180/?mode=identity5&seed=${chosen.seed}`);
 await page.getByRole('radio',{name:`选择${chosen.name}`,exact:true}).click();
 await page.getByRole('button',{name:'确认出战',exact:true}).click();await page.locator('.hand-card').first().waitFor();
 await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:`${out}/normal-initial.png`});
 await page.locator('.hand-card').filter({hasText:'顺手牵羊'}).first().press('Enter');
 await page.locator(`[data-pid="${chosen.target}"] .seat-target`).click();
 await page.getByRole('button',{name:'出牌',exact:true}).click();await page.locator('.target-card-picker').waitFor();
 await page.locator('[data-picker-slot="hand-2"]').click();await page.screenshot({path:`${out}/normal-selected.png`});
 await page.getByRole('button',{name:'确认获得',exact:true}).click();await page.locator('.target-card-picker').waitFor({state:'detached'});
 await page.mouse.move(2,400);await page.screenshot({path:`${out}/normal-settled.png`});
 writeFileSync('output/checks/card-zone-normal-seed.json',JSON.stringify(chosen,null,2));console.log(chosen);
}finally{await browser.close();}
