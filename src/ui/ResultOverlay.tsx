import { useState } from 'react';
import { displayOf, formOf } from '../game/characters';
import { HUMAN } from '../game/reducer';
import { RoleBadge } from './RoleBadge';
import type { GameState } from '../game/types';
import { TEAM_NAMES } from '../game/modes';

/** 对局结算：胜负、获胜阵营、全员身份公开 */
export function ResultOverlay({ state, onRestart, onMenu }: { state: GameState; onRestart: () => void; onMenu: () => void }) {
  const [hidden, setHidden] = useState(false);
  const r = state.result!;
  const win = r.winners.includes(HUMAN);
  if (hidden) {
    return (
      <button type="button" className="btn btn-secondary result-reopen" onClick={() => setHidden(false)}>
        查看结算
      </button>
    );
  }
  return (
    <div className="result-scrim" role="dialog" aria-label="对局结算">
      <div className={`result-panel ${win ? 'win' : 'lose'}`}>
        <div className="result-mark">{win ? '胜' : '败'}</div>
        <h2>{win ? '胜利' : '失败'}</h2>
        <p className="result-title">{r.title}</p>
        <p className="result-detail">{r.detail}</p>
        <ul className="result-list">
          {state.players.map((p) => {
            const ch = displayOf(p.charId, formOf(p));
            return (
              <li key={p.id} className={`${p.alive ? '' : 'dead'} ${r.winners.includes(p.id) ? 'winner' : ''}`}>
                <img src={ch.portrait} alt="" />
                <span className="rl-name">
                  {ch.name}
                  {p.id === HUMAN && <em>（你）</em>}
                </span>
                {p.role && <RoleBadge role={p.role} />}
                {p.team && <RoleBadge role={p.team} label={`${p.logicalSeat}号 · ${TEAM_NAMES[p.team]}`}/>}
                <span className="rl-state">{p.alive ? '存活' : '阵亡'}</span>
              </li>
            );
          })}
        </ul>
        <div className="result-actions">
          <button type="button" className="btn btn-primary" onClick={onRestart}>
            同模式再来一局
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => setHidden(true)}>
            查看牌局
          </button>
          <button type="button" className="btn btn-ghost" onClick={onMenu}>
            换模式 / 返回主页
          </button>
        </div>
      </div>
    </div>
  );
}
