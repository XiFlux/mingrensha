import type {OnlineMode} from './types';
interface NativeBridge {
  postMessage(message:string):void;
  addEventListener(type:'message',handler:(event:MessageEvent<string>)=>void):void;
  removeEventListener(type:'message',handler:(event:MessageEvent<string>)=>void):void;
}
export const bridge=(window as Window & {chrome?:{webview?:NativeBridge}}).chrome?.webview;
export const offlineDesktop=!!bridge && location.hostname==='salon.localhost';
export function tableUrl(address:string,mode:OnlineMode){
  let value=address.trim();
  if(!value || value.length>1000)throw Error('请输入服务器地址或邀请链接');
  if(!/^https?:\/\//i.test(value)){
    const loop=/^(?:localhost|\d+\.\d+\.\d+\.\d+|\[[\w:]+\])(?=[:/?#]|$)/i.test(value);
    value=(loop?'http://':'https://')+value;
    const local=new URL(value);
    if(loop&&!local.port){local.port='5182';value=local.href;}
  }
  const input=new URL(value);
  if(!['http:','https:'].includes(input.protocol)||input.username||input.password)throw Error('服务器地址无效');
  const dest=new URL('/?mode=online',input.origin);
  dest.searchParams.set('table',mode);
  const room=input.searchParams.get('room')?.toUpperCase();
  if(room&&/^[A-F0-9]{6}$/.test(room))dest.searchParams.set('room',room);
  return dest;
}
export function openServer(address:string,mode:OnlineMode){
  const url=tableUrl(address,mode);
  if(bridge)bridge.postMessage('open|'+url.href);
  else location.assign(url.href);
}
