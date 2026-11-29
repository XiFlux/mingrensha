import { useState } from 'react';
import { charOf, displayOf, formOf } from '../game/characters';
import { humanId } from '../game/reducer';
import { RoleBadge } from './RoleBadge';
import type { GameState } from '../game/types';
import { TEAM_NAMES } from '../game/modes';

/** 对局结算：胜负、获胜阵营、全员身份公开 */
export function ResultOverlay({ state, onlineHost, rematch=true, onRestart, onMenu }: { state: GameState; onlineHost?:boolean; rematch?:boolean; onRestart: () => void; onMenu: () => void }) {
  const HUMAN = humanId(state);
  const hero = state.players[HUMAN];
  const [hidden, setHidden] = useState(false);
  const r = state.result!;
  const win = r.winners.includes(HUMAN);
  const st = state.stats;
  // 关键时刻：按分量挑三条，再按发生顺序排列
  const moments = [...(state.moments ?? [])].sort((a, b) => b.weight - a.weight || b.seq - a.seq).slice(0, 3).sort((a, b) => a.seq - b.seq);
  if (hidden) {
    return (
      <button type="button" className="btn btn-secondary result-reopen" onClick={() => setHidden(false)}>
        查看结算
      </button>
    );
  }
  return (
    <div className="result-scrim" role="dialog" aria-label="对局结算">
      <div className={`result-panel ${r.abandoned ? 'abandoned' : win ? 'win' : 'lose'}`}>
        <header className="result-cover">
          <img className="result-portrait" src={displayOf(hero.charId, formOf(hero)).portrait} style={{ objectPosition: charOf(hero.charId).focus }} alt="" />
          <div className="result-mark">{r.abandoned ? '止' : win ? '胜' : '败'}</div>
          <h2>{r.abandoned ? '对局已中止' : win ? '胜利' : '失败'}</h2>
          <p className="result-title">{r.title}</p>
          <p className="result-detail">{r.detail}</p>
        </header>
        {!!moments.length && (
          <section className="result-moments" aria-label="关键时刻">
            <h3>关键时刻</h3>
            <ol>
              {moments.map((m) => (
                <li key={m.seq + m.text}>{m.text}</li>
              ))}
            </ol>
          </section>
        )}
        <details className="result-stats">
          <summary>{state.mode === 'demo6' ? '本局数据' : '本局数据 · 全员身份'}</summary>
          <ul className="result-list">
            {state.players.map((p) => {
              const ch = displayOf(p.charId, formOf(p));
              return (
                <li key={p.id} className={`${p.alive ? '' : 'dead'} ${r.winners.includes(p.id) ? 'winner' : ''}`}>
                  <img src={ch.portrait} alt="" style={{ objectPosition: charOf(p.charId).focus }} />
                  <span className="rl-name">
                    {ch.name}
                    {p.id === HUMAN && <em>（你）</em>}
                  </span>
                  <span className="rl-badge">
                    {p.role && <RoleBadge role={p.role} />}
                    {p.team && <RoleBadge role={p.team} label={`${p.logicalSeat}号 · ${TEAM_NAMES[p.team]}`}/>}
                  </span>
                  <span className="rl-stats" aria-label={`伤害 ${st?.dmg[p.id] ?? 0}，击杀 ${st?.kills[p.id] ?? 0}，用牌 ${st?.cards[p.id] ?? 0}`}>
                    <span><b>{st?.dmg[p.id] ?? 0}</b>伤害</span>
                    <span><b>{st?.kills[p.id] ?? 0}</b>击杀</span>
                    <span><b>{st?.cards[p.id] ?? 0}</b>用牌</span>
                  </span>
                  <span className="rl-state">{p.alive ? '存活' : '阵亡'}</span>
                </li>
              );
            })}
          </ul>
        </details>
        <div className="result-actions">
          {state.eightMetrics&&<button type="button" className="btn btn-secondary" onClick={()=>{
            const data={version:state.eightMetrics!.version,result:state.result,metrics:state.eightMetrics,online:!!state.online,exportedAt:new Date().toISOString()};
            const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
            const a=document.createElement('a');a.href=url;a.download=`八人纷争-${state.eightMetrics!.seed}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
          }}>导出实验记录</button>}
          {rematch && <button type="button" className="btn btn-primary" disabled={onlineHost===false} onClick={onRestart}>
            {onlineHost===false?'等待房主开桌':onlineHost?'再开一桌':'同模式再来一局'}
          </button>}
          <button type="button" className="btn btn-secondary" onClick={() => setHidden(true)}>
            查看牌局
          </button>
          <button type="button" className="btn btn-ghost" onClick={onMenu}>
            {onlineHost===undefined?'换模式 / 返回主页':'返回联机大厅'}
          </button>
        </div>
      </div>
    </div>
  );
}
