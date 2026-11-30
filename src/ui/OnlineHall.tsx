import { useEffect, useRef, useState } from 'react';
import type { CreateRoomOptions, RoomListing, RoomMode } from '../../contracts/room';
import { roomModes, isRoomMode } from '../net/roomLink';
import { listRooms, roomPreview } from '../net/room';
import { RoomEmblem } from '../salon/ui/RoomEmblem';
import { UiIcon } from '../salon/ui/UiIcon';
import '../styles/online-hall.css';
import {useGameNotices} from './GameNotices';

export function OnlineHall({ signedIn, loaded, busy, initialCode, initialMode, resume, onLogin, onJoin, onCreate, onResume }: {
  signedIn:boolean;loaded:boolean;busy:boolean;initialCode?:string;initialMode:RoomMode;resume:string;
  onLogin:()=>void;onJoin:(code:string,password:string)=>Promise<boolean>;
  onCreate:(options:CreateRoomOptions)=>Promise<boolean>;onResume:()=>void;
}) {
  const [rooms,setRooms]=useState<RoomListing[]>([]),[code,setCode]=useState(initialCode??'');
  const [mode,setMode]=useState(initialMode);
  const [characterPackages,setPackages]=useState(false);
  const [password,setPassword]=useState(''),[isPublic,setPublic]=useState(true);
  const [listingError,setListingError]=useState(''),[fetching,setFetching]=useState(false),[refresh,setRefresh]=useState(0);
  const {notify}=useGameNotices();
  const setError=(text:string)=>{if(text)notify(text,{key:'feedback',error:true});};
  useEffect(()=>{if(listingError)notify(listingError,{key:'listing',error:true});},[listingError,notify]);
  const [passwordRoom,setPasswordRoom]=useState(''),[joinPassword,setJoinPassword]=useState(''),[checking,setChecking]=useState(false);
  const dialog=useRef<HTMLElement>(null),pending=busy||checking;
  useEffect(()=>{
    if(!signedIn){setRooms([]);return;}
    let live=true,inFlight=false;
    const fetchRooms=async()=>{
      if(inFlight||document.hidden)return;
      inFlight=true;setFetching(true);
      try {const result=await listRooms();if(live){setRooms(result.rooms);setListingError('');}}
      catch(e){if(live)setListingError(e instanceof Error?e.message:'读取房间失败');}
      finally{inFlight=false;if(live)setFetching(false);}
    };
    void fetchRooms();const timer=setInterval(()=>void fetchRooms(),5000);
    document.addEventListener('visibilitychange',fetchRooms);
    return()=>{live=false;clearInterval(timer);document.removeEventListener('visibilitychange',fetchRooms);};
  },[signedIn,refresh]);
  useEffect(()=>{
    if(!passwordRoom)return;
    const old=document.activeElement;
    dialog.current?.querySelector('input')?.focus();
    return()=>{if(old instanceof HTMLElement)old.focus();};
  },[passwordRoom]);
  const inspect=async(value:string)=>{
    if(pending)return;if(!signedIn){onLogin();return;}
    setError('');
    if(!/^[1-9][0-9]{5}$/.test(value)){setError('请输入6位房间号');return;}
    if(value===resume){onResume();return;}
    setChecking(true);
    try {
      const preview=await roomPreview(value);
      if(preview.status!=='waiting')throw new Error('这间房间已经开始或结束，请选择等待中的房间');
      if(preview.hasPassword){setJoinPassword('');setPasswordRoom(value);}
      else await onJoin(value,'');
    } catch(e){setError(e instanceof Error?e.message:'加入失败');}
    finally{setChecking(false);}
  };
  const family = (mode: RoomMode) => mode === 'identity5' ? 'identity' : mode === 'team4' ? 'team' : 'event';
  return <section className="online-hall lounge">
    <div className="lounge-title"><h1>在线联机</h1>
      {signedIn && resume && <button className="lounge-resume" disabled={pending} onClick={onResume}>返回房间 {resume}<UiIcon name="arrow-right" size={16}/></button>}
    </div>
    <div className="lounge-desks">
      <section className="lounge-register" aria-label="公开房间列表">
        <header className="lounge-section-title">
          <h2>公开房间</h2>
          <button type="button" className="lounge-refresh" aria-label="刷新列表" title="刷新列表" disabled={!signedIn||fetching} onClick={()=>setRefresh(v=>v+1)}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 9a8 8 0 1 0 .3 5M20 4v5h-5"/></svg>
          </button>
        </header>
        <div className="lounge-room-scroll">
          {!signedIn||rooms.length===0 ? <div className="lounge-empty"><UiIcon name="cards" size={34}/><p>{!signedIn?'登录后查看公开房间':fetching?'正在寻找房间…':listingError?'暂时无法读取房间':'暂无公开房间'}</p></div> :
            <ul className="lounge-rooms">{rooms.map(room=>{
              const full = room.members >= (room.capacity ?? 5);
              const mode = room.mode ?? 'identity5';
              const status = room.status === 'waiting' ? (full ? '已满席' : '可入席') : room.status === 'playing' ? '对局中' : '已结束';
              return <li key={room.code}><button type="button" className="lounge-room" disabled={pending||room.status!=='waiting'||full}
                onClick={()=>void inspect(room.code)} aria-label={`加入房间 ${room.code}${room.hasPassword?' 需要密码':''}`}>
                <RoomEmblem family={family(mode)}/>
                <span className="lounge-room-name"><strong>{roomModes[mode]}</strong><small>{room.code} · {room.host}{room.hasPassword?' · 密码房':''}</small></span>
                <span className="lounge-occupancy"><b>{room.members} / {room.capacity??5}</b><small>{status}</small></span>
                <UiIcon name="arrow-right" size={18}/>
              </button></li>;
            })}</ul>}
        </div>
        <form className="lounge-join" onSubmit={e=>{e.preventDefault();void inspect(code);}}>
          <label htmlFor="lounge-code">凭房号入席</label>
          <div><input id="lounge-code" aria-label="房间号" placeholder="6 位房间号" inputMode="numeric" pattern="[1-9][0-9]{5}" required maxLength={6} value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,''))}/>
          <button type="submit" className="lounge-join-button" disabled={pending||!loaded}>加入房间<UiIcon name="arrow-right" size={16}/></button></div>
        </form>
      </section>
      <aside className="lounge-ticket" aria-label="创建房间">
        <header className="lounge-ticket-head"><h2>另开一桌</h2><RoomEmblem family={family(mode)}/></header>
        <form onSubmit={e=>{e.preventDefault();if(!signedIn){onLogin();return;}void onCreate({private:!isPublic,password,mode,ruleset:mode==='identity5'&&characterPackages?'packages':'salon'});}}>
          <label>玩法<select aria-label="房间玩法" value={mode} onChange={e=>{if(isRoomMode(e.target.value))setMode(e.target.value);}}>{Object.entries(roomModes).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
          {mode==='identity5'&&<label>规则<select aria-label="对局规则" value={characterPackages?'packages':'salon'} onChange={e=>setPackages(e.target.value==='packages')}><option value="salon">新版正式规则</option><option value="packages">后台发布的角色包</option></select></label>}
          <label>密码<input aria-label="创建房间密码" type="password" autoComplete="new-password" placeholder="选填 · 4–64 字节" value={password} maxLength={64} onChange={e=>setPassword(e.target.value)}/></label>
          <label className="lounge-public"><input type="checkbox" checked={isPublic} onChange={e=>setPublic(e.target.checked)}/>显示在公开房间列表</label>
          <button type="submit" className="lounge-create" disabled={pending||!loaded}>创建房间<UiIcon name="arrow-right" size={18}/></button>
        </form>
      </aside>
    </div>
    {passwordRoom&&<div className="hall-modal-scrim" onClick={()=>{if(!pending)setPasswordRoom('');}}><section className="hall-modal online-password-dialog" role="dialog" aria-modal="true" aria-label="输入房间密码" ref={dialog} onClick={e=>e.stopPropagation()} onKeyDown={e=>{
      if(e.key==='Escape'&&!pending)setPasswordRoom('');
      if(e.key==='Tab'){const items=dialog.current?.querySelectorAll<HTMLElement>('input:not(:disabled),button:not(:disabled)');if(!items?.length){e.preventDefault();return;}const first=items[0],last=items[items.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}
    }}><h2>房间 {passwordRoom}</h2><p>这间房间设有密码，请向房主获取。</p><form onSubmit={e=>{e.preventDefault();void onJoin(passwordRoom,joinPassword).then(ok=>{if(ok){setJoinPassword('');setPasswordRoom('');}});}}><label>房间密码<input aria-label="加入房间密码" type="password" autoComplete="off" required maxLength={64} value={joinPassword} onChange={e=>setJoinPassword(e.target.value)}/></label><div className="online-buttons"><button className="btn btn-primary" disabled={pending}>确认加入</button><button type="button" className="btn btn-secondary" disabled={pending} onClick={()=>{setPasswordRoom('');setJoinPassword('');}}>取消</button></div></form></section></div>}
  </section>;
}
