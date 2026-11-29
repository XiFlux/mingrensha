import { useEffect, useRef, useState } from 'react';
import type { CreateRoomOptions, RoomListing, RoomMode } from '../../contracts/room';
import { roomModes, isRoomMode } from '../net/roomLink';
import { listRooms, roomPreview } from '../net/room';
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
  return <section className="online-hall">
    <div className="online-hall-intro"><h1>在线联机</h1><p>寻找同桌，或将房间号分享给好友。</p></div>
    <div className="online-hall-columns">
      <section className="online-panel public-rooms" aria-label="公开房间列表">
        <div className="online-panel-heading"><h2>公开房间</h2><button className="btn btn-ghost" disabled={!signedIn||fetching} onClick={()=>setRefresh(v=>v+1)}>刷新列表</button></div>
        <p className="online-rules">每5秒更新 · 满员或进行中的房间暂不可加入</p>
        {!signedIn?<p className="online-empty">登录后查看公开房间，与其他玩家一起入席。</p>:rooms.length===0?<p className="online-empty">{fetching?'正在寻找房间…':listingError?'暂时无法读取房间':'暂时没有公开房间，创建一间邀请好友吧。'}</p>:
          <ul className="online-room-list">{rooms.map(room=><li key={room.code}><button className="online-room-row" disabled={pending||room.status!=='waiting'||room.members>=(room.capacity??5)} onClick={()=>void inspect(room.code)} aria-label={`加入房间 ${room.code}${room.hasPassword?' 需要密码':''}`}>
            <span><strong>房间 {room.code}</strong><small>{roomModes[room.mode??'identity5']} · {room.host}</small></span><span><b>{room.members} / {room.capacity??5}</b><small>{room.status==='waiting'?(room.members>=(room.capacity??5)?'准备 / 选角中':'等待入席'):room.status==='playing'?'对局中':'已结束'}{room.hasPassword?' · 密码房':''}</small></span><span aria-hidden>→</span>
          </button></li>)}</ul>}
      </section>
      <aside className="online-panel online-room-actions" aria-label="创建或加入房间">
        {resume&&<button className="btn btn-secondary" disabled={pending} onClick={onResume}>返回房间 {resume}</button>}
        <form onSubmit={e=>{e.preventDefault();void inspect(code);}}><h2>凭房号入席</h2><label>房间号<input aria-label="房间号" inputMode="numeric" pattern="[1-9][0-9]{5}" required maxLength={6} value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,''))}/></label><button className="btn btn-secondary" disabled={pending||!loaded}>加入房间</button></form>
        <form onSubmit={e=>{e.preventDefault();if(!signedIn){onLogin();return;}void onCreate({private:!isPublic,password,mode,ruleset:mode==='identity5'&&characterPackages?'packages':'salon'});}}><h2>另开一桌</h2><label>玩法<select aria-label="房间玩法" value={mode} onChange={e=>{if(isRoomMode(e.target.value))setMode(e.target.value);}}>{Object.entries(roomModes).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>{mode==='identity5'&&<label>规则<select aria-label="对局规则" value={characterPackages?'packages':'salon'} onChange={e=>setPackages(e.target.value==='packages')}><option value="salon">新版正式规则</option><option value="packages">后台发布的角色包</option></select></label>}<label>房间密码（选填）<input aria-label="创建房间密码" type="password" autoComplete="new-password" value={password} maxLength={64} onChange={e=>setPassword(e.target.value)}/></label><small>留空可直接加入；设置时为4—64个UTF-8字节。</small><label className="online-public-toggle"><input type="checkbox" checked={isPublic} onChange={e=>setPublic(e.target.checked)}/>显示在公开房间列表</label><button className="btn btn-primary" disabled={pending||!loaded}>创建房间</button></form>
        {!signedIn&&<button className="btn btn-ghost" disabled={!loaded} onClick={onLogin}>登录 / 注册</button>}
      </aside>
    </div>
    {passwordRoom&&<div className="hall-modal-scrim" onClick={()=>{if(!pending)setPasswordRoom('');}}><section className="hall-modal online-password-dialog" role="dialog" aria-modal="true" aria-label="输入房间密码" ref={dialog} onClick={e=>e.stopPropagation()} onKeyDown={e=>{
      if(e.key==='Escape'&&!pending)setPasswordRoom('');
      if(e.key==='Tab'){const items=dialog.current?.querySelectorAll<HTMLElement>('input:not(:disabled),button:not(:disabled)');if(!items?.length){e.preventDefault();return;}const first=items[0],last=items[items.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}
    }}><h2>房间 {passwordRoom}</h2><p>这间房间设有密码，请向房主获取。</p><form onSubmit={e=>{e.preventDefault();void onJoin(passwordRoom,joinPassword).then(ok=>{if(ok){setJoinPassword('');setPasswordRoom('');}});}}><label>房间密码<input aria-label="加入房间密码" type="password" autoComplete="off" required maxLength={64} value={joinPassword} onChange={e=>setJoinPassword(e.target.value)}/></label><div className="online-buttons"><button className="btn btn-primary" disabled={pending}>确认加入</button><button type="button" className="btn btn-secondary" disabled={pending} onClick={()=>{setPasswordRoom('');setJoinPassword('');}}>取消</button></div></form></section></div>}
  </section>;
}
