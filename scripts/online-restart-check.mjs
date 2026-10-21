// Run immediately after restarting only the isolated API used by online-room-check.mjs.
import { request } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
if(!process.env.ONLINE_RESTART_PROFILE)throw new Error('Set ONLINE_RESTART_PROFILE explicitly');
const p=JSON.parse(readFileSync(process.env.ONLINE_RESTART_PROFILE,'utf8').replace(/^\uFEFF/,''));
if(!['localhost','127.0.0.1'].includes(new URL(p.root).hostname))throw new Error('Loopback isolated fixture required');
for(let i=0;i<p.users.length;i++){
 const context=await request.newContext();
 try{
  const login=await context.post(`${p.root}/api/v1/auth/login`,{data:{username:p.users[i].username,password:p.users[i].password}});assert.equal(login.status(),200);
  const response=await context.get(`${p.root}/api/v1/rooms/${p.code}`);assert.equal(response.status(),200);
  const after=await response.json(),before=p.beforeRestart[i];
  for(const key of ['matchId','self','status','turn','deckCount','discardCount'])assert.deepEqual(after[key],before[key],`restart changed ${key}`);
  assert.deepEqual(after.hand,before.hand,'restart changed private hand');
  assert.deepEqual(after.members.map(m=>({skills:m.skills,equips:m.equips})),before.members.map(m=>({skills:m.skills,equips:m.equips})),'restart changed skills or equipment');
  assert.deepEqual(after.decision,before.decision,'restart changed skill continuation');
  assert.deepEqual(after.members.map(m=>({uid:m.uid,seat:m.seat,role:m.role,hp:m.hp,alive:m.alive})),before.members.map(m=>({uid:m.uid,seat:m.seat,role:m.role,hp:m.hp,alive:m.alive})));
 }finally{await context.dispose();}
}
const result={players:p.users.length,matchPreserved:true,seatsPreserved:true,privateHandsPreserved:true,rolesAndHealthPreserved:true};
writeFileSync('output/checks/online-process-restart.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
