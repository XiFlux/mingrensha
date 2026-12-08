import { downloadPublished, restoreSnapshotMedia } from './releaseCache';
import { useSyncExternalStore } from 'react';
import { forgetLease, metaKey, readMeta, releaseMatch, resumesHere, retainMatch, startMatchCleanup, whenUnclaimed } from './matchRetention';
import { callLocalEngine } from '../../local-engine/client';
import type { CharacterDef } from '../game/characters.contract';
import type { CardDef, DeckKind } from '../game/cards.contract';
import type { Card,CardKind,GameConfig,GameState } from '../game/types';
import type { SkillDef } from '../game/skills.contract';

export interface PackageVoice { id:string; skill:string; text:string; asset:string; form?:string; level?:number }
interface Fingerprint {id:string;version:string;checksum:string}
export interface PackageSkin {
  packageRef?:Fingerprint;
  id:string; name:string; portrait?:string; fullPortrait?:string; focus?:string; portraitInset?:number[]; galleryOffsetX?:number;
  forms?:Record<string,{portrait?:string;focus?:string}>;
  voices?:Record<string,string>; effects?:Record<string,string>;
}
export interface PackageEffect { preset:string; anchor?:string; toAnchor?:string; asset?:string; durationMs?:number; fallback?:string }
export interface PackageCharacter extends CharacterDef {
  packageRef?:Fingerprint;
  formatVersion?:number; skills?:SkillDef[]; voices?:PackageVoice[]; skins?:PackageSkin[];
  defaultSkin?:string; presentation?:{effects?:Record<string,PackageEffect>};
}
export interface PackageRef { id:string; version:string; characterId:string; filename:string; sha256:string; kind?:string }
export interface Catalog {
  formatVersion:number; id:string; rulesDigest:string; baseRules?:BaseRules; characters:PackageCharacter[]; packages:PackageRef[];
}
export interface Decoded {
  manifest:{packageId:string;version:string;characterId:string;kind?:string};
  character?:PackageCharacter; skin?:PackageSkin; assets:Record<string,{mime:string;bytes:string}>;
}
const emptyCatalog:Catalog = {formatVersion:2,id:'empty',rulesDigest:'',characters:[],packages:[]};
export interface BaseRules {
  cards:Record<CardKind,CardDef>;
  decks:Record<DeckKind,Card[]>;
}
let baseRules:BaseRules|undefined;
const restoreBaseRules = (base?: BaseRules) => base && callLocalEngine<BaseRules>('salon/restoreBaseRules', [base]);
export const installedBaseRules=()=>active.baseRules??baseRules;
let official = emptyCatalog;
let bundledCatalog = emptyCatalog;
let local = emptyCatalog;
let active = emptyCatalog;
let roomKey = '';
let roomSkins = new Map<string,string>();
let revision = 0;
const listeners = new Set<()=>void>();
export const subscribeCatalog = (f:()=>void) => { listeners.add(f); return ()=>{listeners.delete(f);}; };
export const catalogRevision = () => revision;
export const usePackageRevision = () => useSyncExternalStore(subscribeCatalog,catalogRevision);
export const currentCatalog = () => active;
export const officialCatalog = () => official;
export const packageList = () => Array.from(installed.values(), p => ({
  ...p,
  missingCharacter: p.kind === 'skin' && !byId(local, p.characterId),
}));
const announce = () => { revision++; listeners.forEach(f=>f()); };
function activate(catalog:Catalog) {
  callLocalEngine('salon/installCatalog',[catalog]);
  active = catalog;
  announce();
}

const chosenKey = 'mrs.package.skins.v2';
let preferred:Record<string,string> = {};
try { preferred = JSON.parse(localStorage.getItem(chosenKey)??'{}') ?? {}; } catch { /* use this session */ }
export function chosenSkin(character:PackageCharacter) {
  const id = (roomKey ? roomSkins.get(character.id) : (pinnedSkins??preferred)[character.id]) ?? character.defaultSkin;
  return character.skins?.find(s=>s.id===id) ?? character.skins?.find(s=>s.id===character.defaultSkin);
}
export function preferredSkin(character:PackageCharacter) {
  return character.skins?.find(s=>s.id===preferred[character.id])?.id ?? character.defaultSkin ?? 'default';
}
export function chooseLocalSkin(character:PackageCharacter,id:string) {
  if (roomKey || !character.skins?.some(s=>s.id===id)) return;
  preferred = {...preferred,[character.id]:id};
  try { localStorage.setItem(chosenKey,JSON.stringify(preferred)); } catch { /* use this session */ }
  announce();
}
const byId = (c:Catalog,id:string)=>c.characters.find(c=>c.id===id);
export const packageCharacter = (id:string)=>byId(active,id);
export function effectArt(character: PackageCharacter | undefined, binding: string) {
  if (!character) return undefined;
  return chosenSkin(character)?.effects?.[binding] ?? character.presentation?.effects?.[binding]?.asset;
}
export function portraitFor(c:PackageCharacter,form='default',skin=chosenSkin(c)) {
  const base = c.skins?.find(s=>s.id===c.defaultSkin);
  const original = form==='awakened' ? {name:c.awakenedName,portrait:c.awakenedPortrait} :
    c.forms?.[form];
  const variants = [skin?.forms?.[form]?.portrait, form==='default' ? skin?.portrait : undefined,
    base?.forms?.[form]?.portrait, original?.portrait, base?.portrait, c.portrait];
  const portraits = [...new Set(variants.filter((v):v is string=>Boolean(v)))];
  const focus=skin?.forms?.[form]?.focus ?? (form==='default'?skin?.focus:undefined) ?? base?.forms?.[form]?.focus ?? c.focus;
  const frameSkin=skin?.portrait===portraits[0]?skin:base?.portrait===portraits[0]?base:undefined;
  const inset=form==='default'?frameSkin?.portraitInset:undefined;
  const framed=(edges:number[])=>({objectPosition:focus,objectViewBox:'inset('+edges.map(v=>v+'%').join(' ')+')'});
  const frameStyle=inset ? framed(inset) : {objectPosition:focus};
  let galleryStyle=frameStyle;
  if (inset && frameSkin?.galleryOffsetX) {
    const [top,right,bottom,left]=inset;
    const dx=Math.max(-right,Math.min(left,(100-left-right)*frameSkin.galleryOffsetX/100));
    galleryStyle=framed([top,right+dx,bottom,left-dx]);
  }
  const fullPortrait=form==='default'?frameSkin?.fullPortrait:undefined;
  return {name:original?.name??c.name,portrait:portraits[0]??'',fullPortrait,fallbacks:portraits.slice(1),focus,frameStyle,galleryStyle};
}
export function voiceAssets(key:string) {
  const split = key.indexOf('/');
  const c = packageCharacter(key.slice(0,split));
  const id = key.slice(split+1);
  const voice = c?.voices?.find(v=>v.id===id);
  if(!c || !voice)return [];
  return [...new Set([chosenSkin(c)?.voices?.[id], voice.asset].filter((v):v is string=>Boolean(v)))];
}

type Stored = {id:string;bytes:ArrayBuffer;sha:string};
type Installed = {id:string;version:string;characterId:string;name:string;kind:'skin'|'character';sha:string;character?:PackageCharacter;skin?:PackageSkin;urls:string[]};
const installed = new Map<string,Installed>();
const blobs = new Map<string,Blob>();
function keepBlob(blob:Blob){
  const url=URL.createObjectURL(blob);blobs.set(url,blob);return url;
}
function releaseBlob(url:string){blobs.delete(url);URL.revokeObjectURL(url);}
let database:Promise<IDBDatabase>|undefined;
function openDatabase() {
  return database ??= new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open('mrs-role-packages-v2',2);
    request.onupgradeneeded=()=>{
      for(const name of ['packages','matches'])if(!request.result.objectStoreNames.contains(name))request.result.createObjectStore(name,{keyPath:'id'});
    };
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  }).catch(e=>{database=undefined;throw e;});
}
async function storedPackages() {
  const db=await openDatabase();
  return new Promise<Stored[]>((resolve,reject)=>{
    const r=db.transaction('packages').objectStore('packages').getAll();
    r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
  });
}
async function save(record:Stored|string,expected?:string) {
  const db=await openDatabase();
  return new Promise<void>((resolve,reject)=>{
    const tx=db.transaction('packages','readwrite');
    const store=tx.objectStore('packages');
    const read=store.get(typeof record==='string'?record:record.id);
    let conflict=false;
    read.onsuccess=()=>{
      if(read.result?.sha!==expected){conflict=true;tx.abort();return;}
      if(typeof record==='string')store.delete(record);else store.put(record);
    };
    tx.oncomplete=()=>resolve();tx.onabort=tx.onerror=()=>reject(conflict?Error('角色包已在其他标签更新，请刷新后继续。'):tx.error);
  });
}
function base64(bytes:ArrayBuffer){
  const a=new Uint8Array(bytes);const parts:string[]=[];
  for(let i=0;i<a.length;i+=24576)parts.push(btoa(String.fromCharCode(...a.subarray(i,i+24576))));
  return parts.join('');
}
function materialize(bytes:ArrayBuffer):Installed {
  const d=callLocalEngine<Decoded>('package/decode-v2',[base64(bytes)]);
  const refs=new Map<string,string>();
  try {
    for(const [path,a] of Object.entries(d.assets??{})){
      const data=Uint8Array.from(atob(a.bytes),l=>l.charCodeAt(0));
      refs.set(path,keepBlob(new Blob([data],{type:a.mime})));
    }
    // Rewrite only exact files verified inside this archive. Rule IDs and ordinary text survive unchanged.
    const resolve=<T,>(value:T):T=>JSON.parse(JSON.stringify(value),(_key,v)=>typeof v==='string'?(refs.get(v)??v):v);
    const character=d.character && resolve(d.character),skin=d.skin && resolve(d.skin);
    if(!character&&!skin)throw new Error('角色包缺少角色或外观资料。');
    const m=d.manifest;
    return {id:m.packageId,version:m.version,characterId:m.characterId||character!.id,name:character?.name??skin!.name,
      kind:skin?'skin':'character',sha:(skin?.packageRef??character?.packageRef)!.checksum,character,skin,urls:[...refs.values()]};
  }catch(e){refs.forEach(releaseBlob);throw e;}
}
function compose(items:Iterable<Installed>):Catalog {
  const all=[...items], chars=new Map(official.characters.map(c=>[c.id,c]));
  for(const p of all)if(p.character){
    const independent=(chars.get(p.character.id)?.skins??[]).filter(s=>s.packageRef);
    const skins=p.character.skins??[];
    chars.set(p.character.id,{...p.character,skins:[...skins,...independent.filter(s=>!skins.some(x=>x.id===s.id))]});
  }
  const activeChecksums: string[] = [];
  for (const p of all) {
    const skin = p.skin;
    if (skin) {
      const owner = chars.get(p.characterId);
      // A server rollback can temporarily remove the owner of an installed skin.
      if (!owner) continue;
      const skins = owner.skins ?? [];
      chars.set(owner.id, {...owner, skins: [...skins.filter(s => s.id !== skin.id), skin]});
    }
    activeChecksums.push(p.sha);
  }
  const roster=[...chars.values()];
  const rulesDigest=callLocalEngine<string>('package/validate-catalog',[roster,baseRules]);
  const suffix=activeChecksums.sort().join('.');
  return {...official,baseRules,id:suffix?official.id+'.'+suffix:official.id,rulesDigest,characters:roster};
}
const validate=(catalog:Catalog)=>{
  if(catalog?.formatVersion!==2||!Array.isArray(catalog.characters)||!Array.isArray(catalog.packages)||typeof catalog.id!=='string')throw new Error('角色目录格式无效，请检查下载版本。');
  return catalog;
};
const releases=new Map<string,Promise<Catalog>>();
export function exactPublishedCatalog(id:string){
  let request=releases.get(id);if(request)return request;
  request=(async()=>{
    const response=await fetch('/api/v1/catalog/releases/'+encodeURIComponent(id)+'/manifest',{signal:AbortSignal.timeout(12000)});
    if(!response.ok)throw Object.assign(Error('无法读取本桌锁定的角色目录。'),{status:response.status});
    const catalog=validate(await response.json());
    if(catalog.id!==id)throw Error('服务器返回了其他版本的角色目录。');
    return catalog;
  })().catch(error=>{releases.delete(id);throw error;});
  releases.set(id,request);
  if(releases.size>8)releases.delete(releases.keys().next().value!);
  return request;
}
async function publishedCatalog(bundled:Catalog):Promise<Catalog> {
  if(import.meta.env.MODE==='portable' || location.hostname==='salon.localhost' || location.protocol==='file:')return bundled;
  return downloadPublished(bundled,validate);
}
export const catalogInstalled=()=>revision>0;
let prepared:Promise<void>|undefined;
export function preparePackageCatalog(){
  return prepared??=(async()=>{
    const [fetched,rules]=await Promise.all([fetch(import.meta.env.BASE_URL+'assets/packages/index.json'), fetch(import.meta.env.BASE_URL+'assets/rules/standard.json')]);
    if(!rules.ok)throw Error('基础玩法下载失败，请重试。');
    const definition=await rules.json();if(!definition?.cards||!definition?.modes)throw Error('基础玩法文件无效，请重试。');baseRules=definition;
    // A standalone core can be distributed without any installed package.
    if(fetched.status===404)official=emptyCatalog;
    else { if(!fetched.ok)throw Error('角色目录下载失败。');official=validate(await fetched.json()); }
    bundledCatalog=official;
    official=await publishedCatalog(official);
    // A previously published custom release can still be active after an upgrade.
    baseRules=restoreBaseRules(official.baseRules)??definition;
    const records=typeof indexedDB==='undefined'?[]:await storedPackages().catch(()=>[]);
    for(const stored of records){
      const previous=installed.get(stored.id);
      if(previous?.sha===stored.sha)continue;
      const entry=materialize(stored.bytes);
      installed.set(entry.id,entry);
      previous?.urls.forEach(releaseBlob);
    }
    local=compose(installed.values());
    activate(local);
    startMatchCleanup(
      () => withStore('matches', 'readonly', store => store.getAllKeys()),
      deleteSnapshot,
    );
    await restoreSavedMatch();
  })().catch(e=>{prepared=undefined;throw e;});
}
let mutation=Promise.resolve();
function serialize<T>(op:()=>Promise<T>):Promise<T> {
  const next=mutation.then(op);
  mutation=next.then(()=>{},()=>{});
  return next;
}
export function installArchive(file:File) {
  return serialize(async()=>{
    if(roomKey)throw Error('请回到大厅再管理角色包。');
    if(file.size>64*1024*1024)throw Error('角色包大于 64 MB。');
    const bytes=await file.arrayBuffer(),entry=materialize(bytes),sha=entry.sha;
    const old=installed.get(entry.id);
    try{
      const bundled=official.packages.find(p=>p.id===entry.id);
      if(bundled?.version===entry.version && bundled.sha256!==sha)throw Error('同一版本与预装包内容不同，请更新包版本。');
      if(entry.character && official.characters.some(c=>c.id===entry.characterId && c.packageRef?.id!==entry.id))throw Error('该角色已由当前目录的其他包提供。');
      if(old?.version===entry.version && old.sha!==sha)throw Error('同一版本的内容已有差异，请更新包版本。');
      if(entry.skin && !byId(local,entry.characterId))throw Error('请先安装此外观所属的角色。');
      if([...installed.values()].some(p=>p.id!==entry.id && p.character?.id===entry.character?.id && !!entry.character))throw Error('该角色已由其他本地包提供。');
      const candidate = new Map(installed).set(entry.id,entry);
      const next=compose(candidate.values());
      // Check rules before persistence. A failed write restores the original engine atomically.
      callLocalEngine('salon/installCatalog',[next]);
      try { await save({id:entry.id,bytes,sha},old?.sha); } catch(e){callLocalEngine('salon/installCatalog',[active]);throw e;}
      installed.set(entry.id,entry);local=active=next;announce();
    }catch(e){entry.urls.forEach(releaseBlob);throw e;}
    old?.urls.forEach(releaseBlob);
    return entry.name;
  });
}
export function removeArchive(id:string){
  return serialize(async()=>{
    if(roomKey)throw Error('请回到大厅再管理角色包。');
    const old=installed.get(id);if(!old)return;
    const rest=new Map(installed);rest.delete(id);
    const next=compose(rest.values());
    if (old.character && !byId(next, old.characterId)) {
      const dependent = [...rest.values()].find(p => p.skin && p.characterId === old.characterId);
      if (dependent) throw Error('请先移除此外观或安装所属角色：' + dependent.name);
    }
    callLocalEngine('salon/installCatalog',[next]);
    try{await save(id,old.sha);}catch(e){callLocalEngine('salon/installCatalog',[active]);throw e;}
    installed.delete(id);local=active=next;announce();old.urls.forEach(releaseBlob);
  });
}
export function pinRoomCatalog(key:string,characters:PackageCharacter[],members:{charId:string;skinId?:string}[],catalogId:string,rulesDigest='',lockedBase?:BaseRules) {
  const skins=new Map(members.filter(m=>m.charId && m.skinId).map(m=>[m.charId,m.skinId!]));
  const changed=roomKey!==key;
  const changedSkins=skins.size!==roomSkins.size || [...skins].some(([id,skin])=>roomSkins.get(id)!==skin);
  if(!changed&&!changedSkins)return;
  if(changed){
    const pinned:Catalog={...emptyCatalog,id:catalogId,rulesDigest,characters,baseRules:restoreBaseRules(lockedBase)};
    callLocalEngine('salon/installCatalog',[pinned]);active=pinned;
  }
  roomKey=key;roomSkins=skins;announce();
}
export function restoreLocalCatalog() {
  if(!roomKey)return;
  roomKey='';roomSkins.clear();activate(local);
}

const stateKey=metaKey+'.state', draftPrefix='mrs.package.draft.';
interface FrozenMatch {id:string;catalog:Catalog;media:[string,Blob][];skins:Record<string,string>}
let recovered: {id:string;config:GameConfig;state:GameState}|undefined;
let liveMatch='';
let pinnedSkins:Record<string,string>|undefined;
let recoveredURLs:string[]=[];
const originalURL=new Map<string,string>();
const pageURL=()=>location.pathname+location.search;
function withStore<T>(name:string,mode:IDBTransactionMode,action:(store:IDBObjectStore)=>IDBRequest<T>){
  return openDatabase().then(db=>new Promise<T>((resolve,reject)=>{
    const tx=db.transaction(name,mode),r=action(tx.objectStore(name));let result:T;
    r.onsuccess=()=>{result=r.result;};tx.oncomplete=()=>resolve(result);
    tx.onerror=tx.onabort=()=>reject(tx.error);
  }));
}
async function deleteSnapshot(id: string) {
  await withStore('matches', 'readwrite', store => store.delete(id));
  forgetLease(id);
}
async function retireSnapshot(id: string) {
  // A restored copy can share this catalogue. Without cross-tab locks, wait for lease expiry.
  if (navigator.locks) await whenUnclaimed(id, () => deleteSnapshot(id));
}
async function restoreSavedMatch(){
  const meta=readMeta();
  if(!meta)return;
  // Opening a new tab can clone the opener's sessionStorage. Only drop this tab's references.
  if(!resumesHere(meta)){await discardLocalMatch();return;}
  retainMatch(meta.id);
  try{
    const raw=sessionStorage.getItem(stateKey);if(!raw){await discardLocalMatch();return;}
    const record=await withStore<FrozenMatch|undefined>('matches','readonly',s=>s.get(meta.id));
    if(!record && meta.catalog!==local.id)throw Error('缺少这局使用的角色目录。');
    const replacements=new Map<string,string>();
    if(record){
      if(import.meta.env.MODE!=='portable' && location.hostname!=='salon.localhost' && location.protocol!=='file:') {
        const repaired=await restoreSnapshotMedia(record.catalog,bundledCatalog).catch(()=>new Map<string,string>());
        for(const [path,source] of repaired)replacements.set(path,source);
      }
      for(const [old,blob] of record.media){const fresh=keepBlob(blob);replacements.set(old,fresh);originalURL.set(fresh,old);recoveredURLs.push(fresh);}
    }
    const replaceURLs=(_key:string,value:unknown)=>typeof value==='string'?(replacements.get(value)??value):value;
    const saved=JSON.parse(raw,replaceURLs) as {id:string;state:GameState};
    if(saved.id!==meta.id||!saved.state?.players?.length)throw Error('对局数据不完整。');
    const state=callLocalEngine<GameState>('salon/restoreDuelState',[saved.state]);
    if(record){
      const catalog=JSON.parse(JSON.stringify(record.catalog),replaceURLs) as Catalog;
      catalog.baseRules=restoreBaseRules(catalog.baseRules);
      activate(catalog);
      pinnedSkins=record.skins;
    }
    recovered={id:meta.id,config:meta.config,state};liveMatch=meta.id;
  }catch(error){
    // The source snapshot and its session references are needed for another attempt.
    recoveredURLs.forEach(releaseBlob);
    recoveredURLs=[];
    originalURL.clear();
    const reason=error instanceof Error?error.message:'读取对局时出错。';
    throw Error('暂时无法继续对局，原存档已保留。'+reason);
  }
}
export const recoveredMatch=()=>recovered;
export function rememberMatch(id:string,config:GameConfig) {
  if(liveMatch===id)return;
  const previous=liveMatch;
  liveMatch=id;
  retainMatch(id);
  const catalog=currentCatalog();
  const skins=Object.fromEntries(catalog.characters.map(c=>[c.id,preferredSkin(c)]));
  pinnedSkins=skins;
  try{sessionStorage.setItem(metaKey,JSON.stringify({id,config,url:pageURL(),catalog:catalog.id}));}catch{releaseMatch();forgetLease(id);liveMatch='';return;}
  if(previous)void retireSnapshot(previous).catch(()=>{});
  const record={id,catalog,media:[...blobs.entries()],skins};
  void withStore('matches','readwrite',s=>s.put(record)).catch(()=>{});
}
export function saveMatch(id:string,state:GameState){
  if(liveMatch!==id)return;
  try{sessionStorage.setItem(stateKey,JSON.stringify({id,state},originalURL.size?(_k,v)=>typeof v==='string'?(originalURL.get(v)??v):v:undefined));}catch{/* Storage limits must not delay a move. */}
}
export async function discardLocalMatch() {
  const old=readMeta();
  const owned=liveMatch;
  releaseMatch();
  liveMatch='';recovered=undefined;originalURL.clear();pinnedSkins=undefined;
  try{sessionStorage.removeItem(stateKey);sessionStorage.removeItem(metaKey);if(old)sessionStorage.removeItem(draftPrefix+old.id);}catch{/* session only */}
  if(recoveredURLs.length){recoveredURLs.forEach(releaseBlob);recoveredURLs=[];}
  if(!roomKey&&active!==local)activate(local);
  if(owned)await retireSnapshot(owned).catch(()=>{});
}
export function decisionDraft(scope:string,prompt:string,options:string[]) {
  try{
    const value=JSON.parse(sessionStorage.getItem(draftPrefix+scope)??'null');
    if(value?.windowId===prompt&&Array.isArray(value.choices))return value.choices.filter((id:unknown)=>typeof id==='string'&&options.includes(id)) as string[];
  }catch{/* use the current window */}
  return [];
}
export function rememberDecision(scope:string,windowId:string,choices:string[]){
  try{sessionStorage.setItem(draftPrefix+scope,JSON.stringify({windowId,choices}));}catch{/* session only */}
}
export function clearDecision(scope:string){try{sessionStorage.removeItem(draftPrefix+scope);}catch{/* session only */}}
