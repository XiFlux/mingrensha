import type { SeatPos } from './types';
export type Faction = '国民党' | '青帮' | '艺苑' | '群' | '中立' | '同盟会' | '下北泽';
export interface CharacterDef {
    id: string;
    name: string;
    faction: Faction;
    female: boolean;
    /** 立绘文件，放在 public/assets/portraits/ 下 */
    portrait: string;
    /** 立绘裁切焦点（object-position） */
    focus: string;
    /** 角色主色，仅用于姓名牌细节与缺图底色 */
    tone: [string, string];
    brief: string;
    /** 图鉴中的简要人物生平，区别于事迹或评价短句。 */
    biography?: string;
    /** 未指定时为 4/4；当前体力和上限分开保存，支持受伤开局。 */
    initialHp?: number;
    maxHp?: number;
    initialArmor?: number;
    /** 任务成功 / 失败后的立绘（如汪精卫朝措） */
    forms?: {
        success: {
            name?: string;
            portrait: string;
        };
        fail: {
            name?: string;
            portrait: string;
        };
    };
    /** 觉醒后的名字与立绘（如蓝萍 → 江青） */
    awakenedName?: string;
    awakenedPortrait?: string;
}
export declare const CHARACTERS: CharacterDef[];
/** 自由练习的六名登场角色 */
export declare const DEMO_CHARS: string[];
export declare const SEAT_ORDER: SeatPos[];
export declare const SEAT_LABEL: string[];
export declare function charOf(id: string): CharacterDef;
/** 立绘形态：false 初始；true 觉醒（蓝萍 → 江青）；success / fail 任务结局（汪精卫） */
export type Form = boolean | 'success' | 'fail';
/** 角色当前显示的名字与立绘 */
export declare function displayOf(charId: string, form?: Form): {
    name: string;
    portrait: string;
};
/** 某名角色当前的立绘形态 */
export declare function formOf(p: {
    lp?: {
        awakened: boolean;
    };
    wjw?: {
        mission: 'pending' | 'success' | 'fail';
    };
}): Form;
export declare function startingHealth(id: string, commander?: boolean): {
    hp: number;
    maxHp: number;
    armor: number;
};
