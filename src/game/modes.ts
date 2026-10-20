import type { GameConfig, GameState, Mode, Player, Team } from './types';
import { CHARACTERS } from './characters';
import { skillsOf } from './skills';
import { shuffle } from './cards';
import { isAlly } from './roles';

export type FormalMode = Exclude<Mode, 'demo6'>;
export type PracticeRole = 'random' | 'landlord' | 'farmer';
export interface ModeDef {
  id: FormalMode; name: string; caption: string; count: number; hook: string; goal: string;
  order: string; keyRule: string; rules: string[]; cast: string[];
}
export const MODES: Record<FormalMode, ModeDef> = {
  identity5: { id:'identity5', name:'身份暗局', caption:'五人 · 身份隐藏', count:5, hook:'藏好立场，找对盟友', goal:'按身份目标取胜，观察、伪装与试探。', order:'司令先手，按座次依次行动。', keyRule:'司令体力与上限各 +1；击杀叛徒摸三张。', cast:['daili','jiang','songml'], rules:[
    '司令与参谋消灭所有叛徒、特务获胜；叛徒击败司令获胜；特务最后单独击败司令获胜。',
    '司令开局公开，其他身份阵亡后公开；司令体力与上限各加一。',
    '击杀叛徒摸三张；司令误杀参谋弃光手牌。',
  ] },
  team4: { id:'team4', name:'双人协作', caption:'四人 · 2v2 · 阵营公开', count:4, hook:'两人并肩，合力破局', goal:'消灭敌队两人，阵亡队友共享最终胜负。', order:'一 → 二 → 三 → 四；一四甲队，二三乙队。', keyRule:'一号首次正常摸牌少一张；四号起手五张；队友阵亡摸一张。', cast:['songml','jiang','daili','wangyq'], rules:[
    '一、四号为甲队，二、三号为乙队。阵营公开；人物势力与“盟”标记不改变队伍。',
    '公开将池至多八位，按二 → 一 → 四 → 三选将，人物不重复。',
    '一号仅首次正常摸牌少一张；四号基础起手五张，其余四张，再结算丽质等开局技能。没有司令体力加成。',
    '敌队全部阵亡即获胜。队友阵亡后先检查胜负，尚未结束时，存活队友摸一张。没有身份场击杀奖惩。',
    '手牌不共享；群体牌仍可能伤及队友。距离按存活座次计算，体力归零先进入濒死求桃。',
  ] },
  landlord3: { id:'landlord3', name:'斗地主', caption:'三人 · 1v2 · 身份公开', count:3, hook:'一人坐庄，二人合力', goal:'地主消灭两名农民；农民击败地主。', order:'地主一号先手，按一 → 二 → 三行动。', keyRule:'地主体力与上限各 +1、跋扈；农民队友阵亡自动摸一张。', cast:['zhangxl','luxun','lanping'], rules:[
    '一号为地主，二、三号为农民。地主体力与上限各加一，仅计算一次，低初始体力人物不会被补满。基础起手均四张。',
    '地主先从随机至多五位中选择；两名农民从其余人物各获至多三位不重叠候选，各选一名。候选不足时等量减少，每人至少一位。',
    '跋扈：准备阶段先摸一张，本回合普通杀次数上限 +1。先处理模式摸牌，再结算人物准备技能；准备摸牌不受余祸减半。',
    '农民队友阵亡且对局未结束时，尚存农民自动摸一张。没有额外击杀摸三张或弃牌惩罚。',
    '地主阵亡农民方获胜；两名农民阵亡地主获胜。已阵亡队友共享胜负；手牌仍隐藏，保留距离与濒死救援。',
    '飞扬：判定区和延时锦囊接入后再启用。当前没有此按钮，不影响护心镜等翻牌判定。',
  ] },
};
export const TEAM_NAMES: Record<Team,string>={alpha:'甲队', beta:'乙队', landlord:'地主', farmers:'农民'};
/** 数字版与纸模共用的固定规则版本，人物效果在此基础上叠加。 */
export const MODE_BALANCE = {
  team4:{ baseHand:4, fourthHand:5, firstDrawPenalty:1, deathDraw:1 },
  landlord3:{ baseHand:4, healthBonus:1, prepareDraw:1, shaBonus:1, deathDraw:1 },
} as const;
export function isTeamMode(mode:Mode): mode is 'team4'|'landlord3' { return mode==='team4'||mode==='landlord3'; }
export function teamAt(mode:Mode, seat:number): Team|undefined {
  return mode==='team4' ? (seat===1||seat===4?'alpha':'beta') : mode==='landlord3' ? (seat===1?'landlord':'farmers') : undefined;
}
export function allied(s:Pick<GameState,'mode'|'players'>,a:number,b:number):boolean {
  if(a===b)return true;
  const p=s.players[a],q=s.players[b];
  return isTeamMode(s.mode) ? !!p.team&&p.team===q.team : isAlly(p.role,q.role);
}
export function allegiance(p:Player):string { return p.team ? `${p.logicalSeat}号 · ${TEAM_NAMES[p.team]}` : ''; }
export function modeGoal(s:Pick<GameState,'mode'|'players'>):string {
  const p=s.players[0];
  if(s.mode==='team4')return `${TEAM_NAMES[p.team!]} · 消灭敌队两人`;
  if(s.mode==='landlord3')return p.team==='landlord'?'地主 · 消灭两名农民':'农民 · 击败地主';
  return '';
}
// 模式独立白名单；新增角色需要先完成规则验证再进入此名单。
export const MODE_ROSTER_VERSION='2026-10-20.1';
const TESTED=['jiang','songml','daili','zhangxl','luxun','lanping','wangyq','shinji','wangjw'];
export function modePool():string[] {return CHARACTERS.filter(c=>TESTED.includes(c.id)&&skillsOf(c.id).length>0).map(c=>c.id);}
export interface DraftPlan {mode:'team4'|'landlord3';seed:number;humanSeat:number;pool:string[];order:number[];}
export function createDraft(mode:DraftPlan['mode'],seed:number,practice:PracticeRole='random',pool=modePool()):DraftPlan {
  const count=MODES[mode].count;
  if(pool.length<count)throw new Error(`可用技能人物不足 ${count} 位，无法组局。`);
  const mixed=shuffle(pool,seed).out;
  const humanSeat=mode==='team4' ? seed%4+1 : practice==='landlord'?1:practice==='farmer'?2+seed%2:seed%3+1;
  return {mode,seed,humanSeat,pool:mode==='team4'?mixed.slice(0,8):mixed,order:mode==='team4'?[2,1,4,3]:[1,2,3]};
}
export function draftCandidates(plan:DraftPlan,picks:Record<number,string>,seat:number):string[] {
  const remaining=plan.pool.filter(id=>!Object.values(picks).includes(id));
  if(plan.mode==='team4')return remaining;
  if(seat===1)return plan.pool.slice(0,5);
  const rest=shuffle(plan.pool.filter(id=>id!==picks[1]),plan.seed+31).out;
  const n=Math.min(3,Math.floor(rest.length/2));
  return rest.slice((seat-2)*n,(seat-1)*n);
}
export function draftConfig(plan:DraftPlan,picks:Record<number,string>):GameConfig {
  if(plan.order.some(seat=>!picks[seat]))throw new Error('尚未完成选将');
  const n=MODES[plan.mode].count;
  const chars=Array.from({length:n},(_,i)=>picks[(plan.humanSeat-1+i)%n+1]);
  if(new Set(chars).size!==n||chars.some(id=>!plan.pool.includes(id)))throw new Error('人物配置不合法');
  return {mode:plan.mode,seed:plan.seed,chars,humanSeat:plan.humanSeat};
}
