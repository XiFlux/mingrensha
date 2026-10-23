/** Freeze the previous TypeScript engine before replacing it; never import the new
 * runtime as the expected result. Run with esbuild, then execute the emitted .mjs. */
import {build} from 'esbuild';
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve,relative} from 'node:path';
import {pathToFileURL} from 'node:url';
import {spawnSync,execFileSync} from 'node:child_process';
import {gzipSync} from 'node:zlib';

const root=process.cwd(),oracle=resolve(root,'.tools/v0159-local-legacy-oracle.mjs');
const sourceCommit='0386326116c9fea749d7e9d2f0e9dc35defb41bf';
const output=resolve(root,'backend/internal/localgame/testdata');
const scratch=resolve(root,'output/checks/local-parity');
mkdirSync(output,{recursive:true});mkdirSync(scratch,{recursive:true});
if(process.argv.includes('--freeze')){
  if(existsSync(oracle))throw new Error('A frozen legacy oracle already exists; refusing to replace it.');
  if(execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim()!==sourceCommit)throw new Error('Freeze only the original v0.1.5.8 checkout; this checkout is a later version.');
  await build({stdin:{contents:["reducer","cards","modes","skills","characters"].map(f=>`export * from './src/game/${f}.ts';`).join('\n'),resolveDir:root},bundle:true,platform:'node',format:'esm',outfile:oracle,logLevel:'warning'});
}
if(!existsSync(oracle))throw new Error('Missing frozen TypeScript oracle. Before changing production rules, run this script once with --freeze.');
const legacy=await import(pathToFileURL(oracle).href),oracleHash=createHash('sha256').update(readFileSync(oracle)).digest('hex');
const clone=(v:unknown)=>JSON.parse(JSON.stringify(v));
const records:any[]=[];
const call=(suite:string,api:string,args:any[])=>{
  const copied=clone(args),result=legacy[api](...args);
  records.push({suite,api,args:copied,result:result===undefined?null:clone(result),undefinedResult:result===undefined,unchanged:result===args[0]});
  return result;
};
// Include every production/tutorial/skill-preview config, not only the formal modes.
const configs=Object.keys(legacy).filter(k=>k.endsWith('_CONFIG')).sort().map(k=>({name:k,config:legacy[k]}));
configs.push({name:'TEAM4_CONFIG',config:{mode:'team4',seed:123,humanSeat:3,chars:['daili','luxun','songml','wangjw']}});
configs.push({name:'LANDLORD3_CONFIG',config:{mode:'landlord3',seed:123,humanSeat:2,chars:['songml','daili','jiang']}});
for(const {name,config} of configs)for(const seed of [...new Set([config.seed,1,1979,-1,2147483647])]){
  const s=call('openings:'+name,'createGame',[{...config,seed}]);
  if(seed!==config.seed)continue;
  for(const p of s.players){
    call('openings:'+name,'attackRange',[s,p.id]);call('openings:'+name,'handLimit',[s,p.id]);call('openings:'+name,'shaLimit',[s,p.id]);
    for(const q of s.players)call('openings:'+name,'distance',[s,p.id,q.id]);
    // One card of each kind plus every dealt card exercises both enabled and disabled queries.
    const kinds=new Map(s.players[p.id].hand.map((c:any)=>[c.kind,c]));
    for(const c of s.deck)if(!kinds.has(c.kind))kinds.set(c.kind,c);
    for(const c of kinds.values()){
      call('openings:'+name,'cardUsability',[s,p.id,c]);call('openings:'+name,'legalTargets',[s,p.id,c]);
    }
  }
  call('openings:'+name,'aiDecide',[s]);call('openings:'+name,'takeView',[s]);
}
// Draft RNG, role assignment, ties and small-roster fallback must also stay stable.
for(const seed of [-2147483648,-1,0,1,2,123,1979,2147483647]){
  call('draft','rollIdentity',[seed]);
  if(seed<0)continue;
  for(const mode of ['team4','landlord3'])for(const role of ['random','landlord','farmer']){
    const plan=call('draft','createDraft',[mode,seed,role]);
    const picks:Record<number,string>={};
    for(const seat of plan.order){const options=call('draft','draftCandidates',[plan,picks,seat]);picks[seat]=options[0];}
    call('draft','draftConfig',[plan,picks]);
  }
}

const suites=['rules-check','skills-check','song-check','lanping-check','wangyq-check','luxun-check','shinji-check','wangjw-check','card-zone-check','modes-check'];
const functionNames=Object.keys(legacy).filter(k=>typeof legacy[k]==='function');
const constantNames=Object.keys(legacy).filter(k=>typeof legacy[k]!=='function');
const wrapper=[`import * as legacy from ${JSON.stringify(pathToFileURL(oracle).href)};`,
  ...functionNames.map(k=>`export const ${k}=(...args)=>globalThis.__localParityCall(${JSON.stringify(k)},args,()=>legacy.${k}(...args));`),
  ...constantNames.map(k=>`export const ${k}=legacy.${k};`)].join('\n');
for(const suite of suites){
  const path=resolve(scratch,suite+'.mjs'),captured=resolve(scratch,suite+'.json');
  const banner=`import{writeFileSync as __write}from'node:fs';
const __records=[],__counts=new Map();
const __clone=v=>JSON.parse(JSON.stringify(v));
globalThis.__localParityCall=(api,args,run)=>{
 const n=__counts.get(api)||0;__counts.set(api,n+1);
 const cap=api==='reducer'?600:api==='aiDecide'?120:40;
 const should=n<cap,copy=should?__clone(args):null,result=run();
 if(should)__records.push({suite:${JSON.stringify(suite)},api,args:copy,result:result===undefined?null:__clone(result),undefinedResult:result===undefined,unchanged:result===args[0]});
 return result;
};
process.on('exit',code=>{if(code===0)__write(${JSON.stringify(captured)},JSON.stringify(__records));});`;
  await build({entryPoints:[resolve(root,'scripts',suite+'.ts')],bundle:true,platform:'node',format:'esm',outfile:path,banner:{js:banner},logLevel:'warning',plugins:[{name:'legacy-parity-wrapper',setup(b){
    b.onResolve({filter:/[\\/]game[\\/](reducer|cards|modes|skills|characters)(\.ts)?$/},()=>({path:'legacy-exports',namespace:'parity'}));
    b.onResolve({filter:/^file:/},a=>({path:a.path,external:true}));
    b.onLoad({filter:/.*/,namespace:'parity'},()=>({contents:wrapper,loader:'js'}));
  }}]});
  const child=spawnSync(process.execPath,[path],{cwd:root,encoding:'utf8',maxBuffer:8*1024*1024});
  writeFileSync(resolve(scratch,suite+'.log'),child.stdout+child.stderr);
  if(child.status!==0)throw new Error(`Legacy suite ${suite} failed; see ${relative(root,scratch)}/${suite}.log`);
  records.push(...JSON.parse(readFileSync(captured,'utf8')));
}
const byApi:Record<string,number>={},bySuite:Record<string,number>={};
for(const r of records){byApi[r.api]=(byApi[r.api]??0)+1;bySuite[r.suite]=(bySuite[r.suite]??0)+1;}
const baseline={schemaVersion:1,sourceCommit,oracleHash,configs:configs.map(c=>c.name),records};
const json=Buffer.from(JSON.stringify(baseline)),compressed=gzipSync(json,{level:9});
writeFileSync(resolve(output,'typescript-v0158-parity.json.gz'),compressed);
const manifest={schemaVersion:1,sourceCommit,oracleHash,configs:configs.map(c=>c.name),records:records.length,byApi,bySuite,jsonBytes:json.length,gzipBytes:compressed.length,sha256:createHash('sha256').update(compressed).digest('hex'),comparison:'Full JSON inputs and expected outputs; only object-key ordering may be normalized. No state fields or events are masked.'};
writeFileSync(resolve(output,'typescript-v0158-parity.manifest.json'),JSON.stringify(manifest,null,2)+'\n');
console.log(JSON.stringify(manifest,null,2));
