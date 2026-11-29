import {useEffect, useState, type ReactNode} from 'react';
import {CARD_DEFS, SUIT_NAME, SUIT_SYMBOL} from '../game/cards';
import {equipList, fudiTargets, shuluTargets, inkHidden, nameOf, realHand, type Action, type Usability} from '../game/reducer';
import type {Card, GameState, SkillPrompt, Suit} from '../game/types';
import '../styles/board-choice.css';

type BoardPrompt = Extract<SkillPrompt, {type:'qianru'|'yince'|'yuxue'|'huomo'|'fudi'}>;
interface Selection {key: string; cards: string[]; target: number | null; suit: Suit | null}
const suits: Suit[] = ['spade', 'heart', 'club', 'diamond'];

function ownPrompt(state: GameState, viewer: number): BoardPrompt | null {
  const p = state.skillPrompt;
  if (state.phase !== 'skill' || !p || !('source' in p) || p.source !== viewer) return null;
  switch (p.type) {
    case 'huomo': return p.target === null ? p : null;
    case 'qianru': case 'yince': case 'yuxue': case 'fudi': return p;
    default: return null;
  }
}
function eventKey(p: BoardPrompt, state: GameState) {
  switch (p.type) {
    case 'qianru': return p.event;
    case 'yince': return p.victim;
    case 'yuxue': return p.point;
    case 'huomo': return p.when;
    case 'fudi': return state.logSeq;
  }
}

export function useBoardSkillChoice(state: GameState, viewer: number, canAct: boolean, dispatch: (a: Action) => void) {
  const pr = canAct ? ownPrompt(state, viewer) : null;
  const key = pr ? [state.turnSerial, viewer, pr.type, eventKey(pr, state)].join('/') : '';
  const [draft, setDraft] = useState<Selection | null>(null);
  useEffect(() => { setDraft(current => current?.key === key ? current : null); }, [key]);
  if (!pr) return null;

  const me = state.players[viewer];
  const selection = draft?.key === key ? draft : {key, cards: [], target: null, suit: null};
  const active = draft?.key === key || (pr.type === 'huomo' && pr.when === 'play') ||
    (pr.type === 'yuxue' && pr.target !== null) || (pr.type === 'fudi' && pr.cardId !== null);
  const alive = state.players.filter(p => p.alive).map(p => p.id);
  let title: string, effect: string, instruction: string, confirmText: string;
  let pass: Action, commit: Action | null = null, options: ReactNode;
  let targets: number[] = [], cards = selection.cards, target = selection.target;
  const chooseHand = active && (pr.type === 'qianru' || pr.type === 'fudi');

  switch (pr.type) {
    case 'qianru':
      title = '谦儒'; confirmText = '确认赠牌'; pass = {type:'CAI_PASS'};
      effect = `将 ${pr.count} 张手牌交给一名其他角色`;
      instruction = `选择要赠予的手牌　${cards.length} / ${pr.count}`;
      if (cards.length === pr.count) {
        targets = alive.filter(id => id !== viewer);
        instruction = '点选收牌角色';
      }
      if (target !== null && targets.includes(target)) commit = {type:'QIANRU_GIVE', event:pr.event, target, cardIds:cards};
      break;
    case 'yuxue':
      title = '浴雪'; confirmText = '确认授甲'; pass = {type:'YUXUE_PASS'};
      effect = `令一名角色获得 ${pr.amount} 点护甲`;
      instruction = `点选角色，授予 ${pr.amount} 点护甲`;
      target = pr.target; targets = alive;
      if (target !== null && targets.includes(target)) commit = {type:'YUXUE_CONFIRM'};
      break;
    case 'huomo': {
      const prep = pr.when === 'prepare', limit = Math.max(0, me.hp);
      title = prep ? '起笔' : '活墨'; confirmText = '确认查看'; pass = {type:'HUOMO_SKIP'};
      effect = prep ? `从一名角色的手牌和牌堆顶共污染至多 ${limit} 张牌` : '查看一名角色的手牌';
      instruction = prep ? `点选角色，从其手牌和牌堆顶共污染至多 ${limit} 张牌` : '点选要查看手牌的角色';
      targets = alive;
      if (target !== null && targets.includes(target)) commit = {type:'HUOMO_TARGET', playerId:target};
      break;
    }
    case 'yince': {
      title = '隐恻'; confirmText = '确认弃置'; pass = {type:'CAI_PASS'};
      effect = `你与${nameOf(state,pr.attacker)}弃尽同一花色的手牌和装备，你弃得更多则${nameOf(state,pr.victim)}回复 1 体力`;
      instruction = '选择双方弃置的花色';
      const visible = [...realHand(me).filter(c => !inkHidden(state, viewer, c)), ...equipList(me)];
      options = suits.map(suit => {
        const count = visible.filter(c => c.suit === suit).length;
        return <button type="button" key={suit} className="board-suit" data-red={suit === 'heart' || suit === 'diamond'}
          aria-label={`${SUIT_NAME[suit]}，自己可见 ${count} 张`} aria-pressed={selection.suit === suit}
          onClick={() => setDraft({...selection, suit})}><b>{SUIT_SYMBOL[suit]}</b><small>{count}</small></button>;
      });
      if (selection.suit) commit = {type:'YINCE', suit:selection.suit};
      break;
    }
    case 'fudi':
      title = '附敌'; confirmText = '附敌 · 交出'; pass = {type:'FUDI_PASS'};
      effect = '交一张牌给体力更高的角色，令其对你禁用、禁打同类牌';
      instruction = '选择交出的手牌或装备';
      cards = pr.cardId ? [pr.cardId] : []; target = pr.target;
      options = equipList(me).map(c => <button type="button" key={c.id} className="btn btn-secondary"
        aria-pressed={pr.cardId === c.id} onClick={() => dispatch({type:'FUDI_CARD', cardId:c.id})}>交出{CARD_DEFS[c.kind].name}</button>);
      if (pr.cardId) {
        targets = fudiTargets(state, viewer);
        instruction = '点选一名体力高于你的角色';
      }
      if (target !== null && targets.includes(target)) commit = {type:'FUDI_CONFIRM'};
      break;
  }
  const selectTarget = (id: number) => {
    if (!active || !targets.includes(id)) return;
    if (pr.type === 'yuxue') dispatch({type:'YUXUE_TARGET', playerId:id});
    else if (pr.type === 'fudi') dispatch({type:'FUDI_TARGET', playerId:id});
    else setDraft({...selection, target:target === id ? null : id});
  };
  const cardUsable = (card: Card): Usability => {
    if (!chooseHand) return {ok:false, reason:''};
    if (card.virtual) return {ok:false, reason:'虚拟牌'};
    if (pr.type === 'qianru' && cards.length >= pr.count && !cards.includes(card.id)) return {ok:false, reason:'已选满'};
    return {ok:true};
  };
  const selectCard = (id: string) => {
    const card = realHand(me).find(c => c.id === id);
    if (!card || !cardUsable(card).ok) return;
    if (pr.type === 'fudi') {dispatch({type:'FUDI_CARD', cardId:id}); return;}
    const next = cards.includes(id) ? cards.filter(c => c !== id) : [...cards,id];
    setDraft({...selection, cards:next, target:null});
  };
  const skip = () => dispatch(pass);
  if (target !== null && targets.includes(target)) instruction = `【${title}】${nameOf(state,target)}`;
  const hint = active ? instruction : `可发动【${title}】，${effect}。`;
  const actions = <div className="board-choice-actions" role="group" aria-label={title}>
    {active && options}
    {active ? <button type="button" className="btn btn-primary" disabled={!commit} onClick={() => commit && dispatch(commit)}>{confirmText}</button> :
      <button type="button" className="btn btn-primary" onClick={() => setDraft(selection)}>发动</button>}
    <button type="button" className="btn btn-secondary" onClick={skip}>{active ? '取消' : '不发动'}</button>
  </div>;
  return {hint, actions, targets:active ? targets : [], target, chooseHand, cards, selectTarget, selectCard, cardUsable, skip};
}

export function useShuluChoice(state: GameState, viewer: number, canAct: boolean, dispatch: (a: Action) => void) {
  const targets = canAct && !state.inkCommit && !state.wyq ? shuluTargets(state, viewer) : [];
  const windowKey = targets.length ? `${viewer}/${state.turnSerial}/${state.playPhaseSerial}` : '';
  const [selection, setSelection] = useState<{key:string; target:number|null} | null>(null);
  useEffect(() => {setSelection(current => current?.key === windowKey ? current : null);}, [windowKey]);
  const start = () => {if (windowKey) setSelection({key:windowKey, target:null});};
  if (!windowKey || selection?.key !== windowKey) return {available:!!windowKey, start, choice:null};

  const skip = () => setSelection(null);
  const target = selection.target !== null && targets.includes(selection.target) ? selection.target : null;
  const selectTarget = (id:number) => {
    if (targets.includes(id)) setSelection({key:windowKey, target:id === target ? null : id});
  };
  const confirm = () => {
    if (target === null) return;
    dispatch({type:'SHULU', playerId:viewer, target});
    skip();
  };
  const hint = '【赎路】黄金荣失去1点体力，再获得1点护甲并摸1张牌。';
  const actions = <div className="board-choice-actions" role="group" aria-label="赎路">
    <button type="button" className="btn btn-primary" disabled={target === null} onClick={confirm}>确认赎路</button>
    <button type="button" className="btn btn-secondary" onClick={skip}>取消</button>
  </div>;
  return {available:true, start, choice:{
    hint, actions, target, targets, chooseHand:false, cards:[], selectTarget,
    selectCard:() => {}, cardUsable:():Usability => ({ok:false, reason:''}), skip
  }};
}
