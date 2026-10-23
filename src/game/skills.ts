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

export const skillsOf=(id:string):SkillDef[]=>characterSkills(id);
