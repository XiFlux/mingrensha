import type { RoomCommand, RoomView } from '../../contracts/room';
import type { Action, reducer } from '../salon/game/reducer.contract';
import type { GameState, WuxieWindow } from '../salon/game/types';
import { nativeRule } from '../salon/native';

const reduceSelection = nativeRule<typeof reducer>('reducer');

export type SalonDraft = { base: RoomView; cardId: string; targets: number[] };

export function sameRoomSeat(a: RoomView, b: RoomView) {
  return a.code === b.code && a.matchId === b.matchId && a.self === b.self;
}

export function sameRoomVersion(a: RoomView, b: RoomView) {
  return sameRoomSeat(a, b) && a.version === b.version;
}

function sameCounterWindow(a: WuxieWindow, b: WuxieWindow) {
  return a.tableSeq === b.tableSeq && a.kind === b.kind && a.source === b.source &&
    a.target === b.target && a.chain === b.chain;
}

export function confirmsSalonCommand(base: RoomView, next: RoomView, command: RoomCommand) {
  const oldState = base.salon, state = next.salon;
  const action = command.action;
  if (!action || !sameRoomSeat(base, next) || next.version <= base.version || !oldState || !state) return false;
  const ownCounter = oldState.phase === 'skill' && oldState.skillPrompt?.type === 'wuxie' &&
    oldState.skillPrompt.source === base.self && base.salonActor === base.self;
  const previousCounter = oldState.wuxie, current = state.wuxie;
  if (action.type === 'WUXIE' && !action.use && ownCounter && previousCounter) {
    // A pass affects only the old question. Once it is closed, an overdue receipt
    // is irrelevant, including when the server timed out the response itself.
    if (state.phase !== 'skill' || (next.salonActor != null && next.salonActor !== next.self)) return true;
    if (next.salonActor !== next.self || !state.skillPrompt) return false;
    if (state.skillPrompt.type !== 'wuxie') return true;
    return state.skillPrompt.source === next.self && !!current && !sameCounterWindow(previousCounter, current);
  }
  if (action.type === 'SELECT_CARD') {
    // Only the current responder receives their private prompt and selection.
    return ownCounter && !!previousCounter && !!current && base.salonClock?.id !== undefined &&
      base.salonClock.id === next.salonClock?.id && state.phase === 'skill' &&
      state.skillPrompt?.type === 'wuxie' && state.skillPrompt.source === next.self && next.salonActor === next.self &&
      sameCounterWindow(previousCounter, current) &&
      oldState.selectedCardId !== action.cardId && state.selectedCardId === action.cardId;
  }
  let cardId: string | null | undefined;
  if (action.type === 'PLAY') {
    cardId = command.selection?.cardId || oldState.selectedCardId;
  } else if (action.type === 'WUXIE' && ownCounter && previousCounter && action.use && action.method === 'normal' &&
      action.cardId === oldState.selectedCardId && next.version === base.version + 1) {
    cardId = action.cardId;
  } else return false;
  if (!cardId) return false;
  const before = oldState.players[base.self], after = state.players[next.self];
  const holds = (player: typeof before) => player.hand.some(c => c.id === cardId) || player.buildings?.some(c => c.id === cardId);
  if (!before || !after || !holds(before) || holds(after)) return false;
  // Someone else's discard/steal or a timeout can also empty a hand. Require a new
  // public play or equipment move by the original seat before releasing its HTTP lock.
  // `seq` is the next table entry number, whereas `cardMoveSeq` is the last move ID.
  const fromTable = state.table.some(entry => entry.seq >= oldState.seq && entry.from === base.self &&
    (entry.fromZone === 'hand' || entry.fromZone === 'building') && entry.card.id === cardId &&
    (action.type === 'PLAY' || (entry.seq === oldState.seq && entry.card.kind === 'wuxie')));
  return fromTable || (action.type === 'PLAY' && state.cardMoves?.some(move => move.id > (oldState.cardMoveSeq ?? 0) && move.from.pid === base.self &&
      (move.from.area === 'hand' || move.from.area === 'building') &&
      (move.reason === 'use' || move.reason === 'equip') && move.card.id === cardId));
}

export function allowsSalonDraft(view: RoomView) {
  return view.localSelection === true && view.status === 'playing' && view.self >= 0 &&
    view.salonActor === view.self && view.salon?.phase === 'play' && view.salon.turn === view.self;
}

export function isDraftAction(action: Action) {
  return action.type === 'SELECT_CARD' || action.type === 'TOGGLE_TARGET' ||
    action.type === 'CANCEL_TARGET' || action.type === 'CANCEL';
}

export function projectSalonDraft(state: GameState, draft: SalonDraft | null) {
  return draft ? { ...state, selectedCardId: draft.cardId, selectedTargets: draft.targets } : state;
}

export function editSalonDraft(view: RoomView, draft: SalonDraft | null, action: Action): SalonDraft | null {
  if (!view.salon || !allowsSalonDraft(view) || !isDraftAction(action)) return null;
  const current = projectSalonDraft(view.salon, draft);
  const next = reduceSelection(current, action);
  // Keep authoritative players, zones, effects and logs (including their object identities).
  if (!next.selectedCardId) return null;
  if (draft && next.selectedCardId === current.selectedCardId && next.selectedTargets === current.selectedTargets) return draft;
  return { base: view, cardId: next.selectedCardId, targets: next.selectedTargets };
}
