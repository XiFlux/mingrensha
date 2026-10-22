import {characterSkills} from '../content/catalog';
import type {SkillDefinition} from '../../contracts/content';
export type SkillDef=SkillDefinition;
export const JIANG_SKILLS=characterSkills('jiang');
export const DAILI_SKILLS=characterSkills('daili');
export const SONG_SKILLS=characterSkills('songml');
export const LANPING_SKILLS=characterSkills('lanping');
export const WANGYQ_SKILLS=characterSkills('wangyq');
export const LUXUN_SKILLS=characterSkills('luxun');
export const ZHANGXL_SKILLS=characterSkills('zhangxl');
export const SHINJI_SKILLS=characterSkills('shinji');
export const WANGJW_SKILLS=characterSkills('wangjw');

/** 某名角色当前实际拥有的技能（觉醒、失去技能后会变化） */
export function currentSkills(p: { charId: string; lp?: { awakened: boolean; weian: 1 | 2; weianLost: boolean; xigu: boolean; luanquan: boolean }; wjw?: { mission: 'pending' | 'success' | 'fail'; hitStreak: number } }): SkillDef[] {
  if (p.charId === 'wangjw' && p.wjw) {
    const w = p.wjw;
    const out: SkillDef[] = w.mission === 'fail' ? [] : [WANGJW_SKILLS[0]];
    if (w.mission === 'pending') out.push({ ...WANGJW_SKILLS[1], name: `朝措 ${w.hitStreak}/2` });
    if (w.mission === 'success') out.push(WANGJW_SKILLS[2]);
    return out;
  }
  if (p.charId !== 'lanping' || !p.lp) return skillsOf(p.charId).filter((s) => !s.derived);
  const lp = p.lp;
  const out: SkillDef[] = [];
  if (lp.xigu) out.push(LANPING_SKILLS[0]);
  if (!lp.weianLost) out.push({ ...LANPING_SKILLS[1], name: lp.weian === 2 ? '危安·二' : '危安' });
  if (!lp.awakened) out.push(LANPING_SKILLS[2]);
  if (lp.luanquan) out.push(LANPING_SKILLS[3]);
  return out;
}

export const skillsOf=(id:string):SkillDef[]=>characterSkills(id);
