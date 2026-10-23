import assert from 'node:assert/strict';
import {builtinCharacters,installCatalog,localCharacter,lockLocalCatalog} from '../src/content/catalog';
import {CHARACTERS,charOf,startingHealth} from '../src/game/characters';
import {skillsOf,JIANG_SKILLS} from '../src/game/skills';
import {modePool} from '../src/game/modes';
import {createGame} from '../src/game/reducer';
const baseline=structuredClone(builtinCharacters),checks:string[]=[];
function check(name:string,fn:()=>void){try{fn();checks.push(name);}finally{lockLocalCatalog(false);installCatalog(baseline);}}
check('all 16 packages preserve the 9 skill rosters and complete character forms',()=>{
 assert.equal(CHARACTERS.length,16);assert.equal(CHARACTERS.filter(c=>skillsOf(c.id).length).length,9);
 assert.ok(CHARACTERS.every(c=>c.packageRef&&/^[a-f0-9]{64}$/.test(c.packageRef.checksum)));
 assert.deepEqual(JIANG_SKILLS.map(s=>s.id),['lianmou','huidi','chongyan','yuhuo']);
 assert.ok(charOf('lanping').awakenedPortrait?.includes('jiangqing'));
 assert.deepEqual(Object.keys(charOf('wangjw').presentation?.forms??{}),['success','fail']);
});
check('published changes update shared character and skill readers',()=>{
 const changed=structuredClone(baseline),c=changed.find(c=>c.id==='jiang')!;c.name='测试人物';c.skills[0].name='测试联谋';installCatalog(changed);
 assert.equal(charOf('jiang').name,'测试人物');assert.equal(JIANG_SKILLS[0].name,'测试联谋');assert.equal(skillsOf('jiang')[0].name,'测试联谋');
});
check('an active local match pins its catalog until it exits',()=>{
 const changed=structuredClone(baseline);changed[0].name='等待下局';lockLocalCatalog(true);installCatalog(changed);
 assert.equal(charOf(baseline[0].id).name,baseline[0].name);lockLocalCatalog(false);assert.equal(charOf(baseline[0].id).name,'等待下局');
});
check('local mode skill descriptions resolve for the match and restore on exit',()=>{
 const changed=structuredClone(baseline),c=changed.find(c=>c.id==='daili')!,skills=structuredClone(c.skills);skills[0].name='模式暗流';c.modeProfiles!['local.team4']={enabled:true,skills};installCatalog(changed);
 lockLocalCatalog(true,'team4');assert.equal(skillsOf('daili')[0].name,'模式暗流');lockLocalCatalog(false);assert.equal(skillsOf('daili')[0].name,baseline.find(c=>c.id==='daili')!.skills[0].name);
});
check('mode switches and global disable cannot be bypassed by the local roster',()=>{
 const changed=structuredClone(baseline),c=changed.find(c=>c.id==='jiang')!;c.modeProfiles!['local.identity5']={enabled:false};installCatalog(changed);
 assert.ok(!modePool('identity5').includes('jiang'));assert.ok(modePool('team4').includes('jiang'));
 c.enabled=false;installCatalog(changed);assert.ok(!modePool('team4').includes('jiang'));
});
check('mode health overrides are used by actual games and bonuses apply once',()=>{
 const changed=structuredClone(baseline),c=changed.find(c=>c.id==='jiang')!;c.modeProfiles!['local.landlord3']={enabled:true,initialHp:2,maxHp:5};installCatalog(changed);
 assert.deepEqual(startingHealth('jiang',false,'landlord3'),{hp:2,maxHp:5});
 const game=createGame({mode:'landlord3',seed:42,humanSeat:1,chars:['jiang','daili','luxun']});assert.equal(game.players[0].hp,3);assert.equal(game.players[0].maxHp,6);
});
check('registered Go abilities work on new local characters and edited skill sets',()=>{
 const changed=structuredClone(baseline),alias=structuredClone(changed.find(c=>c.id==='jiang')!);alias.id='alias_jiang';alias.modeProfiles=undefined;changed.push(alias);installCatalog(changed);
 assert.ok(localCharacter(alias.id));assert.ok(modePool().includes(alias.id));
 changed.find(c=>c.id==='jiang')!.skills=[];installCatalog(changed);assert.deepEqual(localCharacter('jiang')!.skills,[]);
});
console.log(JSON.stringify({checks,errors:[]},null,2));
