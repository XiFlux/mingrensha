import {lazy,Suspense,useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {setMusicScene} from '../audio/music';
import type {Action} from '../game/reducer';
import { TableShell,TableDialog,CardFan,WaitingTable,DraftTable,MemberDetail,modeTitle } from './OnlineTable';
import { bridge,offlineDesktop,openServer,tableUrl } from './transport';
import { deferDeparture,deliverDepartures,type Session } from './departures';
import type { Room,OnlineMode } from './types';
import { UiIcon } from '../ui/UiIcon';
import '../styles/online.css';

const GameScreen=lazy(()=>import('../ui/GameScreen').then(m=>({default:m.GameScreen})));
const KEY='mrs.online.session.v1';
class RequestError extends Error { constructor(message:string,public status:number){super(message);} }
const expired=(e:unknown)=>e instanceof RequestError&&(e.status===401||e.status===404);
function saved():Session|null{try{const v=JSON.parse(sessionStorage.getItem(KEY)||'null');return /^[A-F0-9]{6}$/.test(v?.code)&&/^[a-f0-9]{64}$/.test(v?.token)?v:null;}catch{return null;}}
function remember(s:Session|null){try{if(s)sessionStorage.setItem(KEY,JSON.stringify(s));else sessionStorage.removeItem(KEY);}catch{/* session remains valid in memory */}}

export function OnlineScreen({initialMode,reduced,setReducedPref,onBack}:{initialMode:OnlineMode;reduced:boolean;setReducedPref:(v:boolean)=>void;onBack:()=>void}){
 const [session,setSession]=useState<Session|null>(saved),[room,setRoom]=useState<Room|null>(null);
 const [name,setName]=useState(()=>{try{return localStorage.getItem('mrs.online.name')||'';}catch{return '';}});
 const [code,setCode]=useState(()=>new URLSearchParams(location.search).get('room')?.toUpperCase()||'');
 const tableParam=new URLSearchParams(location.search).get('table');
 const [mode,setMode]=useState<OnlineMode>(tableParam==='landlord3'||tableParam==='team4'?tableParam:initialMode);
 const [joining,setJoining]=useState(Boolean(code)),[error,setError]=useState(''),[notice,setNotice]=useState('');
 let joinUrl:URL|null=null;
 if(code.trim()&&!/^[a-f0-9]{6}$/i.test(code.trim())){
  try{const parsed=tableUrl(code,mode);if(parsed.searchParams.has('room'))joinUrl=parsed;}catch{/* Incomplete invitation. */}
 }
 const joinCode=joinUrl?.searchParams.get('room')??code.trim().toUpperCase();
 const validJoin=/^[A-F0-9]{6}$/.test(joinCode);
 const [showServer,setShowServer]=useState(false),[address,setAddress]=useState('');
 const [origins,setOrigins]=useState<string[]>([location.origin]),[inviteOrigin,setInviteOrigin]=useState('');
 const [detail,setDetail]=useState<number|null>(null);
 const [confirm,setConfirm]=useState<'escape'|'surrender'|'leave'|null>(null);
 const [nativeWaiting,setNativeWaiting]=useState(offlineDesktop);
 const [inviteOpen,setInviteOpen]=useState(false),[copied,setCopied]=useState(false);
 const inviteInput=useRef<HTMLInputElement>(null);
 const [clockDeadline,setClockDeadline]=useState(0);
 const [busy,setBusy]=useState(false),[connected,setConnected]=useState(false),[pick,setPick]=useState<string|null>(null);
 const roomRef=useRef<Room|null>(null),queue=useRef(Promise.resolve()),alive=useRef(true);
 const generation=useRef(0),sessionRef=useRef(session);

 const clearSession=useCallback((message='')=>{
  generation.current++;sessionRef.current=null;remember(null);setSession(null);roomRef.current=null;setRoom(null);setConnected(false);setBusy(false);setError('');setNotice(message);setInviteOpen(false);setPick(null);setConfirm(null);setDetail(null);queue.current=Promise.resolve();
  const url=new URL(location.href);url.searchParams.delete('room');history.replaceState(null,'',url);setCode('');
 },[]);
 const apply=useCallback((r:Room)=>{
  if(!alive.current||sessionRef.current?.code!==r.code)return;
  if(roomRef.current?.code===r.code&&roomRef.current.version>=r.version)return;
  if(r.clock&&r.clock.id!==roomRef.current?.clock?.id){
   setClockDeadline(performance.now()+r.clock.startedAt+r.clock.durationMs-r.serverTime);
  }
  roomRef.current=r;setRoom(r);
 },[]);
 const request=useCallback(async(url:string,init:RequestInit={})=>{
  const res=await fetch(url,{...init,signal:AbortSignal.timeout(6000)});
  if(res.status===304)return null;
  if(!res.ok){const data=await res.json().catch(()=>null);throw new RequestError(data?.error||`请求失败（${res.status}）`,res.status);}
  return await res.json();
 },[]);
 useEffect(()=>{
  alive.current=true;
  if(!offlineDesktop)void deliverDepartures();
  const retry=()=>{if(!offlineDesktop)void deliverDepartures();};
  window.addEventListener('online',retry);
  const pending=window.setInterval(retry,12000);
  return ()=>{alive.current=false;generation.current++;window.clearInterval(pending);window.removeEventListener('online',retry);};
 },[]);
 useEffect(()=>{if(connected)setError('');},[connected]);
 useEffect(()=>{
  const originIsLocal=['localhost','127.0.0.1','[::1]'].includes(location.hostname);
  let active=true;
  const health=()=>request('/api/health').then(h=>{
    if(!active||!h)return;
    const choices=h.publicUrl?[h.publicUrl]:originIsLocal&&h.lanOrigins?.length?h.lanOrigins:[location.origin];
    setOrigins(choices);setInviteOrigin(old=>choices.includes(old)?old:choices[0]);
  }).catch(()=>{});
  if(!offlineDesktop)void health();
  const keepAlive=!offlineDesktop&&bridge&&originIsLocal?window.setInterval(()=>void health(),60000):undefined;
  return ()=>{active=false;window.clearInterval(keepAlive);};
 },[request]);
 const initialTable=useRef(mode);
 useEffect(()=>{
  if(!bridge)return;
  const receive=(e:MessageEvent<string>)=>{
   if(typeof e.data==='string'&&e.data.startsWith('error|')){setNativeWaiting(false);setBusy(false);setError(e.data.slice(6));}
  };
  bridge.addEventListener('message',receive);
  if(offlineDesktop)bridge.postMessage('host|'+initialTable.current);
  return ()=>bridge?.removeEventListener('message',receive);
 },[]);
 useEffect(()=>{setDetail(null);setInviteOpen(false);setConfirm(null);},[room?.phase,room?.match,room?.state?.phase==='over']);
 useEffect(()=>{
  if(!session)return;const epoch=generation.current;let cancelled=false,timer:number;
  const poll=async()=>{
   try{
    const data=await request(`/api/rooms/${session.code}`,{headers:{Authorization:`Bearer ${session.token}`,'If-None-Match':String(roomRef.current?.version??-1)}});
    if(cancelled||epoch!==generation.current)return;if(data)apply(data);setConnected(true);
   }catch(e){if(!cancelled&&epoch===generation.current){if(expired(e)){clearSession(e instanceof RequestError&&e.status===404?'房间已不存在，已退出旧对局。可以创建或加入新房间。':'座位凭证已失效，已退出旧对局。请重新加入。');return;}setConnected(false);if(!roomRef.current)setError('连接中断，正在恢复座位');}}
   if(!cancelled&&epoch===generation.current)timer=window.setTimeout(poll,700);
  };void poll();return()=>{cancelled=true;clearTimeout(timer);};
 },[session,apply,request,clearSession]);
 useEffect(()=>setPick(null),[room?.draft?.seat,room?.match]);
 const connect=async(join:boolean)=>{
  const epoch=generation.current;setBusy(true);setError('');setNotice('');
  try{
   if(join&&joinUrl&&joinUrl.origin!==location.origin){openServer(joinUrl.href,mode);return;}
   const data=await request(join?`/api/rooms/${joinCode}/join`:'/api/rooms',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,mode})});
   if(!alive.current||epoch!==generation.current)return;
   const next={code:data.room.code,token:data.token};sessionRef.current=next;remember(next);setSession(next);apply(data.room);setConnected(true);
   try{localStorage.setItem('mrs.online.name',name.trim());}catch{/* optional preference */}
  }catch(e){if(alive.current&&epoch===generation.current)setError(e instanceof RequestError?(join&&e.status===404?'未找到房间，请核对房间号或粘贴房主的邀请链接。':e.message):'未连接到牌桌服务');}finally{if(alive.current&&epoch===generation.current)setBusy(false);}
 };
 const command=useCallback((body:Record<string,unknown>)=>{
  const epoch=generation.current,intended=roomRef.current;
  queue.current=queue.current.then(async()=>{
   let current=roomRef.current;if(!session||!current||!alive.current||epoch!==generation.current||sessionRef.current?.token!==session.token)return;
   if(intended?.match!==current.match || body.command==='action'&&intended?.clock?.id!==current.clock?.id)return;
   setBusy(true);setError('');
   try{
    if(!['action','surrender','escape'].includes(String(body.command))){current=await request(`/api/rooms/${session.code}`,{headers:{Authorization:`Bearer ${session.token}`}}) as Room;if(epoch!==generation.current||!alive.current)return;apply(current);if(current.match!==intended.match)return;}
    const data=await request(`/api/rooms/${session.code}`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${session.token}`},body:JSON.stringify({...body,version:current.version,match:current.match})});
    if(epoch!==generation.current||!alive.current)return;
    if(data.left)clearSession();else apply(data);
   }catch(e){if(epoch!==generation.current||!alive.current)return;if(expired(e)){clearSession('房间或座位已失效，已退出旧对局。');return;}setError(e instanceof RequestError?e.message:'操作尚未确认，正在同步牌桌');
    // Never replay an uncertain mutation; fetch the authoritative result instead.
    try{const fresh=await request(`/api/rooms/${session.code}`,{headers:{Authorization:`Bearer ${session.token}`}});if(fresh&&epoch===generation.current)apply(fresh);}catch(e){if(epoch===generation.current){if(expired(e))clearSession('房间或座位已失效，已退出旧对局。');else setConnected(false);}}
   }finally{if(alive.current&&epoch===generation.current)setBusy(false);}
  });
  return queue.current;
 },[session,request,apply,clearSession]);
 const dispatch=useCallback((action:Action)=>command({command:'action',action}),[command]);
 const inGame = room?.phase === 'game' && Boolean(room.state);
 useEffect(() => { if (!inGame) setMusicScene('salon'); }, [inGame]);
 const leave=async(home=false)=>{
  const previous=sessionRef.current;
  if(previous){
   setBusy(true);
   try{await request('/api/rooms/'+previous.code,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+previous.token},body:JSON.stringify({command:'leave'})});}
   catch(e){if(!expired(e)){deferDeparture(previous);clearSession('已离席，连接恢复后将通知牌桌。');if(home)homePage();return;}}
  }
  clearSession();if(home)homePage();
 };
 const homePage=()=>{if(bridge)bridge.postMessage('home');else onBack();};
 const back=()=>{if(room?.phase==='draft')setConfirm('leave');else if(session)void leave();else homePage();};
 const online=useMemo(()=>room?.state?{
  state:room.state,canAct:room.canAct&&connected,connected,dispatch,members:room.members,host:room.host,
  clock:room.clock?{clock:room.clock,deadline:clockDeadline}:null,surrender:room.surrender,
  onEscape:()=>setConfirm('escape'),onSurrender:()=>setConfirm('surrender'),
 }:undefined,[room,connected,dispatch,clockDeadline]);
 const joinServer=(event:React.FormEvent)=>{
  event.preventDefault();setError('');
  try{openServer(address,mode);if(bridge)setBusy(true);}
  catch{setError('请输入有效的服务器地址或邀请链接');}
 };
 const openInvite=()=>{setCopied(false);setInviteOpen(true);};
 const inviteUrl=room?new URL('/?mode=online&room='+room.code,inviteOrigin||location.origin).href:'';
 const copyInvite=async()=>{
  try{await navigator.clipboard.writeText(inviteUrl);setCopied(true);}
  catch{inviteInput.current?.focus();inviteInput.current?.select();try{setCopied(document.execCommand('copy'));}catch{setCopied(false);}}
 };
 const confirmTitle=confirm==='surrender'?(room?.surrender.mine?'撤回投降':'投降'):confirm==='escape'?'逃跑':'退出房间';
 const dialog=confirm&&room&&<TableDialog title={confirmTitle} onClose={()=>setConfirm(null)}>
  <p>{confirm==='surrender'?(room.surrender.mine?'撤回你本局的投降提议？':room.surrender.required>1?'同队在场的真人全部同意后，对方获胜。':'确认后，对方获胜。'):confirm==='escape'?(connected?'离开后由电脑接手你的角色，本局继续。':'已断线。确认离席后，将在重连时通知电脑接手。'):'离开选将会让本桌返回等候入席。'}</p>
  {error&&<p className="net-error" role="alert">{error}</p>}
  <div className="net-dialog-actions"><button className="net-secondary" onClick={()=>setConfirm(null)}>取消</button><button className="net-primary" disabled={busy||confirm==='surrender'&&!connected} onClick={()=>{
   if(confirm==='escape'&&!connected&&session){deferDeparture(session);clearSession('已离席，连接恢复后将通知牌桌。');return;}
   if(confirm==='leave')void leave();
   else{void command(confirm==='escape'?{command:'escape'}:{command:'surrender',vote:!room.surrender.mine});setConfirm(null);}
  }}>{confirm==='surrender'&&room.surrender.mine?'确认撤回':'确认'+confirmTitle}</button></div>
 </TableDialog>;
 const message=(error||notice)&&<div className={'net-message'+(error?' is-error':'')} role={error?'alert':'status'}>{error||notice}<button aria-label="关闭提示" onClick={()=>{setError('');setNotice('');}}><UiIcon name="close" size={14}/></button></div>;
 if(room?.phase==='game'&&room.state&&online){
  const cfg={mode:room.mode,seed:0,chars:room.state.players.map(p=>p.charId)};
  return <>{!connected&&<div className="net-offline" role="status"><i/>正在重连</div>}{message}
   <Suspense fallback={<div className="screen-loading">牌桌布置中…</div>}><GameScreen key={room.code+'-'+room.match} config={cfg} online={online} reduced={reduced} setReducedPref={setReducedPref}
    onMenu={()=>{if(room.state?.phase==='over')void leave();else setConfirm('escape');}}
    onRestart={()=>{if(room.you===room.host)void command({command:'rematch'});}}/></Suspense>{dialog}</>;
 }
 const tools=room?<><span className={'net-connection'+(connected?' live':'')} role="status">{connected?(room.members.length+' / '+room.capacity+' 席'):'正在重连'}</span>
   <button className="net-icon" title="邀请好友" aria-label="邀请好友" onClick={openInvite}><UiIcon name="invite"/></button></>:
   <button className="net-server-link" onClick={()=>{setError('');setShowServer(true);}}><UiIcon name="online" size={18}/>服务器</button>;
 return <TableShell title={room?modeTitle(room.mode)+(room.mode==='team4'?' · 2v2':' · 斗地主'):'联机牌桌'} onBack={back} tools={tools} reduced={reduced} className={room?'has-seats':'net-entry'}>
  {message}
  {!session&&!offlineDesktop&&<div className="net-entry-layout"><CardFan/><section className="net-ticket">
   <div className="net-tabs" role="group" aria-label="入席方式"><button aria-pressed={!joining} onClick={()=>{setJoining(false);setError('');}}>创建房间</button><button aria-pressed={joining} onClick={()=>{setJoining(true);setError('');}}>加入房间</button></div>
   <form onSubmit={e=>{e.preventDefault();if(!busy&&name.trim()&&(!joining||validJoin))void connect(joining);}}>
    <label className="net-field"><span>昵称</span><input aria-label="你的昵称" placeholder="怎么称呼你" maxLength={16} value={name} onChange={e=>setName(e.target.value)} autoComplete="nickname" required/></label>
    {joining?<label className="net-field"><span>房间号</span><input aria-label="房间号" className="net-room-input" value={code} maxLength={1000} placeholder="房间号或邀请链接" onChange={e=>setCode(/^[a-f0-9]*$/i.test(e.target.value)?e.target.value.toUpperCase():e.target.value)} required/></label>:
     <fieldset className="net-mode-select"><legend>玩法</legend>{(['team4','landlord3'] as const).map(m=><button key={m} type="button" aria-pressed={mode===m} onClick={()=>setMode(m)}><i aria-hidden="true">{m==='team4'?'♠':'♛'}</i>{m==='team4'?'协作 2v2':'斗地主'}</button>)}</fieldset>}
    <button className="net-primary net-submit" disabled={busy||!name.trim()||joining&&!validJoin}>{busy?'入席中…':joining?(joinUrl&&joinUrl.origin!==location.origin?'打开邀请':'入席'):'开桌'}<UiIcon name="arrow-right" size={18}/></button>
   </form></section></div>}
  {offlineDesktop&&<div className="net-entry-layout"><CardFan/><section className="net-ticket net-recover"><h2>{nativeWaiting?'正在布置牌桌':'连接牌桌'}</h2><button className="net-primary" disabled={nativeWaiting} onClick={()=>{setNativeWaiting(true);setError('');bridge?.postMessage('host|'+mode);}}>本机开桌</button><button className="net-link" onClick={()=>{setBusy(false);setShowServer(true);}}>连接其他服务器</button></section></div>}
  {session&&!room&&!offlineDesktop&&<div className="net-recover"><h2>正在恢复座位</h2><button className="net-secondary" onClick={()=>{if(session)deferDeparture(session);clearSession();void deliverDepartures();}}>返回入席</button></div>}
  {room?.phase==='lobby'&&<WaitingTable room={room} busy={busy} connected={connected} onInvite={openInvite} onMember={setDetail} command={command}/>}
  {room?.phase==='draft'&&room.draft&&<DraftTable room={room} busy={busy} connected={connected} pick={pick} setPick={setPick} confirm={()=>void command({command:'pick',charId:pick})} deadline={clockDeadline}/>}
  {detail!==null&&room?.members[detail]&&<MemberDetail member={room.members[detail]} room={room} onClose={()=>setDetail(null)}/>}
  {showServer&&<TableDialog title="连接服务器" onClose={()=>{setShowServer(false);setError('');}}><form onSubmit={joinServer}>
   <label className="net-field"><span>地址或邀请链接</span><input aria-label="服务器地址" autoFocus autoComplete="url" placeholder="192.168.1.20:5182" value={address} onChange={e=>setAddress(e.target.value)}/></label>
   {error&&<p className="net-error" role="alert">{error}</p>}<button className="net-primary" disabled={busy||!address.trim()}>连接</button></form></TableDialog>}
  {inviteOpen&&room&&<TableDialog title="邀请入席" onClose={()=>setInviteOpen(false)}><p className="net-invite-code">{room.code}</p>
   <p>把链接发给同桌的朋友。</p>{origins.length>1&&<label className="net-field"><span>网卡地址</span><select aria-label="网卡地址" value={inviteOrigin} onChange={e=>{setInviteOrigin(e.target.value);setCopied(false);}}>{origins.map(o=><option key={o}>{o}</option>)}</select></label>}
   <label className="net-field"><span>邀请链接</span><input ref={inviteInput} aria-label="邀请链接" value={inviteUrl} readOnly onFocus={e=>e.currentTarget.select()}/></label>
   <button className="net-primary" onClick={()=>void copyInvite()}><UiIcon name={copied?'check':'invite'} size={17}/>{copied?'已复制':'复制邀请'}</button></TableDialog>}
  {dialog}
 </TableShell>;
}
