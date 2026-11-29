import type { RoomMember, RoomView } from '../../../contracts/room';
export interface Member {
  id:number; name:string; bot:boolean; left?:boolean; ready:boolean; connected:boolean; charId:string|null;
}
export type Surrender = NonNullable<RoomView['surrender']>;
export function tableMember(m:RoomMember):Member {
  return {id:m.seat, name:m.nickname, bot:!!m.bot, ready:m.ready, connected:m.online||!!m.bot, charId:m.charId};
}
export function memberStatus(m:Member){return m.left?'电脑接管':m.bot?'电脑':!m.connected?'暂时离线':m.ready?'已准备':'待准备';}
