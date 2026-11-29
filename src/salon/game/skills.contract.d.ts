import type { KatsuragiOption } from './types';
/** 仅收录已由设计者提供的技能；其他名人的技能保持为空。 */
export interface SkillDef {
    id: string;
    name: string;
    tag: string;
    text: string;
    derived?: boolean;
}
export declare const JIANG_SKILLS: SkillDef[];
export declare const DAILI_SKILLS: SkillDef[];
export declare const SONG_SKILLS: SkillDef[];
export declare const LANPING_SKILLS: SkillDef[];
export declare const WANGYQ_SKILLS: SkillDef[];
export declare const LUXUN_SKILLS: SkillDef[];
export declare const ZHANGXL_SKILLS: SkillDef[];
export declare const DU_SKILLS: SkillDef[];
export declare const HUANG_SKILLS: SkillDef[];
export declare const TOKUGAWA_SKILLS: SkillDef[];
export declare const XUJIAYIN_SKILLS: SkillDef[];
export declare const JUNPEI_SKILLS: SkillDef[];
export declare const SHINJI_SKILLS: SkillDef[];
export declare const WANGJW_SKILLS: SkillDef[];
export declare const KATSURAGI_OPTIONS: readonly {
    id: KatsuragiOption;
    label: string;
    effect: string;
}[];
export declare const KATSURAGI_SKILLS: SkillDef[];
/** 某名角色当前实际拥有的技能（觉醒、失去技能后会变化） */
export declare function currentSkills(p: {
    charId: string;
    duJiuhuLost?: boolean;
    duYanliLost?: boolean;
    duDouble?: 'jiuhu' | 'yanli';
    role?: string | null;
    skillsDisabled?: boolean;
    lp?: {
        awakened: boolean;
        weian: 1 | 2;
        weianLost: boolean;
        xigu: boolean;
        luanquan: boolean;
    };
    wjw?: {
        mission: 'pending' | 'success' | 'fail';
        hitStreak: number;
    };
}): SkillDef[];
export declare const skillsOf: (id: string) => SkillDef[];
