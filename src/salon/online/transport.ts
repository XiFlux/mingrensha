import type { RoomMode } from '../../../contracts/room';
import { isRoomMode, roomPath } from '../../net/roomLink';

interface NativeBridge {
  postMessage(message:string):void;
  addEventListener(type:'message',handler:(event:MessageEvent<string>)=>void):void;
  removeEventListener(type:'message',handler:(event:MessageEvent<string>)=>void):void;
}
export const bridge=(window as Window & {chrome?:{webview?:NativeBridge}}).chrome?.webview;
export const offlineDesktop=!!bridge && location.hostname==='salon.localhost';

export function tableUrl(address:string, mode:RoomMode, initialCode?:string) {
  let value=address.trim();
  if (!value || value.length>1000) throw Error('请输入服务器地址或邀请链接');
  if (value.includes('\\') || (/^[a-z][a-z0-9+.-]*:\/\//i.test(value) && !/^https?:\/\//i.test(value))) throw Error('服务器地址无效');
  if (!/^https?:\/\//i.test(value)) {
    const local=/^(?:localhost|\d+\.\d+\.\d+\.\d+|\[[\da-f:]+\])(?=[:/?#]|$)/i.test(value);
    value=(local?'http://':'https://')+value;
  }
  const input=new URL(value);
  if (input.username || input.password || input.hostname==='salon.localhost') throw Error('服务器地址无效');
  const room=input.searchParams.get('room') ?? initialCode;
  if (room && !/^[1-9][0-9]{5}$/.test(room)) throw Error('请输入六位数字房号的邀请链接');
  const invitedMode=input.searchParams.get('table');
  return new URL(roomPath(isRoomMode(invitedMode)?invitedMode:mode, room), input.origin);
}
