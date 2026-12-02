import { callLocalEngine } from '../../local-engine/client';
import type { RoomView } from '../../../contracts/room';
import { exactPublishedCatalog, type BaseRules, type PackageCharacter } from './catalog';

interface RoomCatalog { salonCharacters:PackageCharacter[]; salonBaseRules?:BaseRules }
const resolved=new Map<string,Promise<RoomCatalog>>();
const identity=(v:RoomView)=>JSON.stringify([v.code,v.catalogId,v.mode??'identity5',v.salonRulesDigest]);
export const sameRoomCatalog=(a:RoomView,b:RoomView)=>identity(a)===identity(b);
export function loadLockedRoster(view:RoomView) {
  const key=identity(view),existing=resolved.get(key);if(existing)return existing;
  if(!view.catalogId||!view.salonRulesDigest)return Promise.reject(Error('本桌缺少角色目录标识。'));
  const request=exactPublishedCatalog(view.catalogId).then(catalog=>{
    const result=callLocalEngine<{characters:PackageCharacter[];rulesDigest:string}>('package/resolve-release',[catalog,view.mode??'identity5']);
    if(result.rulesDigest!==view.salonRulesDigest)throw Error('此客户端无法还原本桌锁定的规则版本，请更新后重试。');
    return {salonCharacters:result.characters,salonBaseRules:catalog.baseRules};
  }).catch(error=>{resolved.delete(key);throw error;});
  resolved.set(key,request);if(resolved.size>8)resolved.delete(resolved.keys().next().value!);
  return request;
}
