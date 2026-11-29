import type { Mode, Role, SeatPos } from './types';
export declare function isIdentityMode(mode: Mode): mode is 'identity5' | 'identity8';
export interface RoleDef {
    id: Role;
    name: string;
    /** 对应的经典身份 */
    classic: string;
    goal: string;
}
export declare const ROLES: Record<Role, RoleDef>;
/** 五人身份场：司令 1、参谋 1、特务 1、叛徒 2 */
export declare const IDENTITY5_ROLES: Role[];
export declare const IDENTITY8_ROLES: Role[];
export declare const IDENTITY8_VERSION = "identity8-2026-11-12.A";
/** 各人数的座位排布（0 号为本人，按出牌顺序逆时针） */
export declare const SEATS_BY_COUNT: Record<number, SeatPos[]>;
export declare function isAlly(a: Role | null, b: Role | null): boolean;
