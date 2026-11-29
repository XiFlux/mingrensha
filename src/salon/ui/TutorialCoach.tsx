import { useEffect, useRef, useState } from 'react';
import { handLimit, HUMAN, nameOf } from '../game/reducer';
import type { GameState } from '../game/types';

/** 脉冲圈指向的元素：选择器，可再按按钮文字筛选 */
type Aim = { sel: string; text?: string };
type Step = { no: number | null; title: string; text: string; aim?: Aim };
const TOTAL = 7;

function findAim(aim: Aim): HTMLElement | null {
  const list = [...document.querySelectorAll<HTMLElement>(aim.sel)];
  return (aim.text ? list.find((el) => el.textContent?.includes(aim.text!)) : list[0]) ?? null;
}

/** 脉冲圈：跟随目标元素的位置，每 200ms 校正一次；减少动态效果时静止 */
function PulseRing({ aim }: { aim: Aim }) {
  const [rect, setRect] = useState<DOMRect | null>(null);
  useEffect(() => {
    const tick = () => {
      const el = findAim(aim);
      const r = el?.getBoundingClientRect() ?? null;
      setRect((old) => (old && r && old.x === r.x && old.y === r.y && old.width === r.width && old.height === r.height ? old : r));
    };
    tick();
    const t = window.setInterval(tick, 200);
    return () => window.clearInterval(t);
  }, [aim.sel, aim.text]);
  if (!rect || !rect.width) return null;
  const pad = 6;
  return <div className="tutorial-pulse" aria-hidden style={{ left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }} />;
}

/** 新手教学：按正式身份场规则，跟随对局状态提示下一步该做什么。教学局与正式局使用同一套结算 */
export function TutorialCoach({ state, onExit }: { state: GameState; onExit: () => void }) {
  const done = useRef({ played: false, discarded: false, responded: false, identity: false });
  const [, rerender] = useState(0);
  const [closed, setClosed] = useState(false);
  const me = state.players[HUMAN];
  const myTurn = state.turn === HUMAN && state.phase === 'play';
  const sel = me.hand.find((c) => c.id === state.selectedCardId);

  useEffect(() => {
    if (state.shaUsed && state.turn === HUMAN) done.current.played = true;
    if (state.turn !== HUMAN && done.current.played) done.current.discarded = true;
  }, [state.shaUsed, state.turn]);
  const wasResponding = useRef(false);
  useEffect(() => {
    if (state.phase === 'respond') wasResponding.current = true;
    else if (wasResponding.current) {
      wasResponding.current = false;
      done.current.responded = true;
    }
  }, [state.phase]);

  if (closed || state.phase === 'over') return null;
  const d = done.current;
  let step: Step | null = null;
  if (d.responded && !d.identity) {
    step = {
      no: 7,
      title: '看身份与猜身份',
      text: '除了司令，别人的身份都藏着，角色框左上角显示「？」。点「？」可以标注你的猜测（只有你看得到），阵亡后身份会公开。参谋是你的同伴，叛徒和特务要提防。',
      aim: { sel: '.seat-role-button' },
    };
  } else if (d.responded) {
    step = {
      no: null,
      title: '教学完成',
      text: `你是公开身份的【司令】，目标是消灭两名叛徒和特务；参谋与你同一阵营，但身份隐藏。座位越远距离越大，无武器时【杀】只能打相邻的人。之后就是正式对局，可以继续打完这局。`,
    };
  } else if (state.phase === 'respond') {
    step = { no: 6, title: '响应闪', text: `${nameOf(state, state.pending && 'source' in state.pending ? state.pending.source : 1)} 对你出【杀】。可用的【闪】已经替你选好并上移，点「打出【闪】」或按空格抵消；没有闪就只能承受伤害。`, aim: { sel: '.dock .btn-primary' } };
  } else if (state.phase === 'discard') {
    step = { no: 5, title: '弃牌', text: `回合结束时，手牌上限等于体力值（现在是 ${handLimit(state, HUMAN)}），多出的要弃掉。建议留下【闪】应对别人的杀，留下【桃】回复体力。选好后点「确认弃牌」。`, aim: { sel: '.hand' } };
  } else if (myTurn && d.played) {
    step = { no: 4, title: '结束回合', text: '【杀】每回合只能用一次。现在点「结束回合」，进入弃牌阶段。', aim: { sel: '.dock .btn', text: '结束回合' } };
  } else if (myTurn && sel?.kind === 'sha' && state.selectedTargets.length) {
    step = { no: 3, title: '确认出牌', text: `目标已选好：${nameOf(state, state.selectedTargets[0])}。点「出牌」。对方可以打出【闪】抵消，没有闪就会掉 1 点体力。`, aim: { sel: '.dock .btn', text: '出牌' } };
  } else if (myTurn && sel?.kind === 'sha') {
    step = { no: 2, title: '选目标', text: '带角签的角色在你的攻击范围内。你没有武器，攻击范围为 1，只能打左右相邻的两人。点其中一位。', aim: { sel: '.seat.is-targetable' } };
  } else if (myTurn) {
    step = { no: 1, title: '点手牌里的「杀」', text: '点手牌里的一张【杀】。暂时不能用的牌会变暗，把鼠标停在上面可以看原因。', aim: { sel: '.hand-card', text: '杀' } };
  } else if (state.turn !== HUMAN) {
    step = { no: null, title: '对手行动中', text: `现在是 ${nameOf(state, state.turn)} 的回合，稍等片刻。` };
  }
  if (!step) return null;
  return (
    <>
    {step.aim && <PulseRing aim={step.aim} />}
    <aside className={`tutorial-coach ${step.no === null && d.identity ? 'is-done' : ''}`} role="status" aria-live="polite">
      <header>
        <span className="tutorial-kicker">学习玩法{step.no ? ` · 第 ${step.no} / ${TOTAL} 步` : ''}</span>
        <h2>{step.title}</h2>
      </header>
      {step.no && step.no < 7 ? <details key={step.no}><summary>玩法说明</summary><p>{step.text}</p></details> : <p>{step.text}</p>}
      <ol className="tutorial-dots" aria-hidden>
        {Array.from({ length: TOTAL }, (_, i) => i + 1).map((n) => (
          <li key={n} className={step!.no !== null && n <= step!.no ? 'on' : d.identity ? 'on' : ''} />
        ))}
      </ol>
      <footer>
        {step.no === 7 ? (
          <>
            <button type="button" className="btn btn-primary" onClick={() => { d.identity = true; rerender((x) => x + 1); }}>
              知道了
            </button>
            <button type="button" className="btn btn-ghost" onClick={onExit}>
              退出教学
            </button>
          </>
        ) : d.identity ? (
          <>
            <button type="button" className="btn btn-primary" onClick={() => setClosed(true)}>
              继续这局
            </button>
            <button type="button" className="btn btn-secondary" onClick={onExit}>
              回主菜单
            </button>
          </>
        ) : (
          <button type="button" className="coach-exit" onClick={onExit}>
            退出教学
          </button>
        )}
      </footer>
    </aside>
    </>
  );
}
