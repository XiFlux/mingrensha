import type { GameConfig } from './types';

export const HUANG_DEMO_CONFIG:GameConfig={mode:'identity5',seed:20261030,chars:['huang','junpei','daili','tokugawa_gashuin','luxun'],roles:['commander','staff','rebel','rebel','agent'],skillDemo:true};
export const SHULU_DEMO_CONFIG:GameConfig={...HUANG_DEMO_CONFIG,chars:['daili','huang','tokugawa_gashuin','junpei','luxun'],roles:['staff','commander','rebel','rebel','agent']};
export const TOKUGAWA_DEMO_CONFIG:GameConfig={mode:'demo6',seed:20261030,chars:['tokugawa_gashuin','daili','junpei','shinji','huang','luxun'],skillDemo:true};
export const XUJIAYIN_DEMO_CONFIG:GameConfig={mode:'identity5',seed:20261031,chars:['xujiayin','du','daili','tokugawa_gashuin','junpei'],roles:['commander','staff','rebel','rebel','agent'],skillDemo:true};
export const CAI_DEMO_CONFIG: GameConfig = { mode: 'team4', seed: 191707, humanSeat: 1, chars: ['caiyp', 'du', 'zhang', 'luxun'] };
export const KATSURAGI_DEMO_CONFIG: GameConfig = { mode: 'demo6', seed: 20261111, chars: ['katsuragi_ren', 'du', 'zhang', 'wangjw', 'daili', 'zhangxl'], skillDemo: true };

export const DU_DEMO_CONFIG: GameConfig = { mode:'demo6', seed:1931, chars:['du','huang','wangjw','daili','junpei','zhang'], skillDemo:true };
export const ZHANG_DEMO_CONFIG: GameConfig = { mode:'team4', seed:1937, humanSeat:1, chars:['zhang','du','huang','daili'], skillDemo:true };
