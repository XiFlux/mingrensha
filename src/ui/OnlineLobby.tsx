import type { ReactNode } from 'react';
import type { RoomCommand, RoomView } from '../../contracts/room';
const ROLES:Record<string,string>={commander:'司令',staff:'参谋',agent:'特工',rebel:'叛徒'};
const GOALS:Record<string,string>={commander:'与参谋一同消灭叛徒和特工。',staff:'保护司令，协助消灭叛徒和特工。',agent:'先消灭其他人，最后单独击败司令。',rebel:'击败司令，叛徒阵营获胜。'};
export function OnlineLobby({view,connected,busy,notice,seconds,onCommand,onInvite}:{
  view:RoomView;connected:boolean;busy:boolean;notice:ReactNode;seconds:(deadline:number)=>number;
  onCommand:(kind:RoomCommand['kind'],extra?:Partial<RoomCommand>)=>void;onInvite:()=>void;
}){
  const me=view.members.find(p=>p.seat===view.self),choosing=view.preparation==='choosing';
  return <section className="online-lobby">
    <div className="online-room-heading"><h1>房间 {view.code}</h1><button className="btn btn-secondary" onClick={onInvite}>复制邀请链接</button><button className="btn btn-ghost" disabled={busy} onClick={()=>onCommand('leave')}>离开房间</button></div>
    <ol className="online-steps" aria-label="准备流程"><li className={!choosing?'current':''}>一 · 等待五人入席</li><li className={choosing?'current':''}>二 · 分配身份与选角</li><li>三 · 全员准备自动开局</li></ol>
    <p>{choosing?'身份已分配。选择一位名人并准备，五人在线且全部准备后自动进入游戏。':`已入席 ${view.members.length} / 5，五人到齐后自动分配身份。`}</p>
    <p className="online-rules">断线座位保留60秒；准备期间有人离开或重连超时，将重新等待并分配身份。</p>
    {notice}
    {choosing&&me?.role&&<section className="online-my-identity" aria-label="我的身份"><span>你的身份</span><strong>{ROLES[me.role]}</strong><p>{GOALS[me.role]}</p><small>{me.role==='commander'?'司令身份公开；体力与上限各加一。':'只有你能看到自己的身份；司令公开，其余玩家身份隐藏。'}</small></section>}
    <div className="online-lobby-seats">{Array.from({length:5},(_,i)=>{
      const p=view.members.find(m=>m.seat===i),ch=view.characters.find(c=>c.id===p?.charId);
      return <article key={i} className={`online-lobby-seat${i===view.self?' is-self':''}`}>
        {ch?<img src={ch.portrait} alt={ch.name} style={{objectPosition:ch.focus}}/>:<div className="online-seat-placeholder" aria-hidden><span>{p?'待选':'虚席'}</span></div>}
        {p?<><h2>{p.nickname}{i===view.self?' · 你':''}</h2><p>{i===view.host?'房主 · ':''}UID {p.uid}</p><p className="online-identity">{p.role?ROLES[p.role]:choosing?'身份隐藏':'身份待分配'}</p><strong>{ch?.name??'等待选角'}</strong><p>{p.online?(p.ready?'已准备':choosing?'选择角色中':'等待入席'): `等待重连 ${seconds(p.reconnectUntil)}秒`}</p></>:<><h2>虚席以待</h2><p>等待玩家入座</p></>}
      </article>;
    })}</div>
    <div className="online-lobby-controls"><label>选择角色<select aria-label="选择角色" value={me?.charId??''} disabled={!choosing||!connected||busy} onChange={e=>onCommand('choose',{charId:e.target.value})}><option value="" disabled>请选择一位名人</option>{view.characters.map(ch=><option key={ch.id} value={ch.id} disabled={view.members.some(p=>p.seat!==view.self&&p.charId===ch.id)}>{ch.name}</option>)}</select></label><button className="btn btn-primary" disabled={!choosing||!me?.charId||!connected||busy} onClick={()=>onCommand('ready')}>{me?.ready?'取消准备':'准备'}</button><span>{view.members.filter(p=>p.ready).length} / 5 已准备</span></div>
    <p className="online-rules">基础规则 · 无人物技能 / 装备 · 响应20秒 · 回合90秒 · 杀的距离1</p>
  </section>;
}
