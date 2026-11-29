import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync}from'node:fs';
import {transferPresentation}from'../../src/salon/game/cardMoves';
import type{CardMove}from'../../src/salon/game/types';
const checks:string[]=[];
function check(name:string,fn:()=>void){fn();checks.push(name);console.log('✓ '+name);}
const card={id:'privacy-probe',kind:'sha' as const,suit:'spade' as const,rank:7};
const move=(patch:Partial<CardMove>):CardMove=>({id:1,reason:'building',from:{pid:1,area:'hand'},to:{pid:0,area:'building'},card,...patch});
check('未知手牌供楼到许视角：前段牌背，抵达后普通楼可见',()=>{const e=move({});assert.equal(transferPresentation(e,.2,false),'back');assert.equal(transferPresentation(e,1,false),'face');});
check('墨水手牌供楼：许仍看不清，不因特殊牌区自动读墨',()=>{const e=move({card:{...card,ink:true}});assert.equal(transferPresentation(e,.2,false),'back');assert.equal(transferPresentation(e,1,false),'ink');});
check('他人楼全程隐藏；读墨权限也不能越过私有区域',()=>{for(const canRead of[false,true]){const e=move({from:{pid:0,area:'hand'},to:{pid:1,area:'building'}});assert.equal(transferPresentation(e,.2,canRead),'back');assert.equal(transferPresentation(e,1,canRead),'back');}});
check('装备供楼保留此前公开历史，但抵达他人楼不继续显示私有牌面',()=>{const e=move({from:{pid:2,area:'weapon'},to:{pid:1,area:'building'}});assert.equal(transferPresentation(e,.2,false),'face');assert.equal(transferPresentation(e,1,false),'back');});
check('楼弃置只在公开弃置时展示实际牌面，私有来源不被默认公开',()=>{const e=move({reason:'discard',from:{pid:1,area:'building'},to:{area:'discard'}});assert.equal(transferPresentation(e,.2,false),'back');assert.equal(transferPresentation(e,1,false),'face');});
check('楼成功装备或使用即公开，未知墨水不得继续盖住已结算牌',()=>{for(const e of[move({reason:'equip',from:{pid:0,area:'building'},to:{pid:0,area:'weapon'},card:{...card,ink:true}}),move({reason:'use',from:{pid:1,area:'building'},to:{area:'table'}})])for(const p of[0,.5,1])assert.equal(transferPresentation(e,p,false),'face');});
check('原有摸牌与拆顺投影保持手牌权限，不受楼分支扩展影响',()=>{const e=move({reason:'draw',from:{area:'deck'},to:{pid:1,area:'hand'}});assert.equal(transferPresentation(e,1,true),'back');const own=move({reason:'gain',from:{pid:1,area:'hand'},to:{pid:0,area:'hand'},card:{...card,ink:true}});assert.equal(transferPresentation(own,.5,true),'back');assert.equal(transferPresentation(own,1,true),'face');});
mkdirSync('output/checks/xujiayin-2026-10-31',{recursive:true});writeFileSync('output/checks/xujiayin-2026-10-31/transfer-privacy-report.json',JSON.stringify({passed:checks.length,checks},null,2));
