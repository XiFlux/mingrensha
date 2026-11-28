import type {GameState,Role} from '../game/types';
import type {DecisionClockData} from './DecisionClock';

export type OnlineMode='team4'|'landlord3';
export interface Member {
  id:number; name:string; bot:boolean; left?:boolean; ready:boolean; connected:boolean; charId:string|null;
}
export interface Surrender {required:number; votes:number; mine:boolean; eligible:boolean}
export interface Room {
  code:string;mode:OnlineMode;phase:'lobby'|'draft'|'game';version:number;you:number;host:number;capacity:number;
  members:Member[];draft:{seat:number;candidates:string[];role:Role|null;commander:number|null}|null;
  state:GameState|null;actor:number|null;canAct:boolean;match:number;clock:DecisionClockData|null;serverTime:number;surrender:Surrender;
}
export function memberStatus(m:Member){return m.left?'电脑接管':m.bot?'电脑':!m.connected?'暂时离线':m.ready?'已准备':'待准备';}
