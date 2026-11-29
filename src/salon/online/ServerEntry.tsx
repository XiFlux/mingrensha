import { useEffect, useState, type FormEvent } from 'react';
import type { RoomMode } from '../../../contracts/room';
import { roomModes } from '../../net/roomLink';
import { bridge, tableUrl } from './transport';
import { CardFan, TableShell } from './OnlineTable';
import '../styles/online.css';

export function ServerEntry({mode,code,reduced,onBack}:{mode:RoomMode;code?:string;reduced:boolean;onBack:()=>void}) {
  const [address,setAddress]=useState(''), [busy,setBusy]=useState(false), [error,setError]=useState('');
  useEffect(()=>{
    function receive(event:MessageEvent<string>) {
      if (typeof event.data==='string' && event.data.startsWith('error|')) {
        setBusy(false);
        setError(event.data.slice(6));
      }
    }
    bridge?.addEventListener('message',receive);
    return ()=>bridge?.removeEventListener('message',receive);
  },[]);
  function connect(event:FormEvent) {
    event.preventDefault();
    try {
      const url=tableUrl(address,mode,code);
      setError('');
      if (bridge) { setBusy(true); bridge.postMessage('open|'+url.href); }
      else location.assign(url.href);
    } catch (e) { setError(e instanceof Error && !(e instanceof TypeError)?e.message:'服务器地址无效'); }
  }
  return <TableShell title="联机入席" onBack={onBack} reduced={reduced}>
    <div className="net-entry-layout"><CardFan/><section className="net-ticket"><form onSubmit={connect}>
      <h2>{roomModes[mode]}</h2>
      <label className="net-field">服务器地址或邀请链接<input autoFocus aria-label="服务器地址" autoComplete="url" placeholder="https://…" required value={address} onChange={e=>setAddress(e.target.value)}/></label>
      {error&&<p className="net-error" role="alert">{error}</p>}
      <button className="net-primary net-submit" disabled={busy||!address.trim()}>{busy?'连接中…':'连接服务器'}</button>
    </form></section></div>
  </TableShell>;
}
