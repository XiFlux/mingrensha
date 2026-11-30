import type { RoomCommand, RoomView } from '../../contracts/room';
import type { Action, reducer } from '../salon/game/reducer.contract';
import type { Equips, GameState, WuxieWindow } from '../salon/game/types';
import { nativeRule } from '../salon/native';

const reduceSelection = nativeRule<typeof reducer>('reducer');
const revision = nativeRule<() => string>('predictionRevision');
const canDraftResponse = nativeRule<(state: GameState, seat: number, cardId: string) => boolean>('canDraftResponse');
const attackRange = nativeRule<(state: GameState, seat: number) => number>('attackRange');
const previewDiscard = nativeRule<(state: GameState, seat: number, ids: string[], cardId: string) => string[]>('previewDiscard');
export type EquipmentPreview = { slot: keyof Equips; cardId: string; attackRange: number };
const previewEquipment = nativeRule<(state: GameState, seat: number, cardId: string) => EquipmentPreview | null>('previewEquipment');
let localRevision: string | undefined;

export type SalonDraft = { base: RoomView; cardId: string; targets: number[]; discardIds?: string[] };

export function compatiblePrediction(view: RoomView) {
  const cap = view.prediction;
  if (view.engine !== 'salon-v4' || !cap || cap.schema !== 1 || cap.catalogId !== view.catalogId) return false;
  if (view.salonRulesDigest || cap.rulesDigest || view.salon?.packRulesDigest) {
    if (!cap.rulesDigest || cap.rulesDigest !== view.salonRulesDigest || cap.rulesDigest !== view.salon?.packRulesDigest) return false;
  }
  // During a rolling update the tab can still be using an older Wasm bundle.
  if (localRevision === undefined) {
    try { localRevision = revision() || ''; } catch { localRevision = ''; }
  }
  return !!localRevision && cap.revision === localRevision;
}

export function equipmentForPlay(view: RoomView, cardId?: string | null) {
  if (!cardId || !view.salon || !view.localSelection || !view.prediction?.equipment || !compatiblePrediction(view)) return null;
  return previewEquipment(view.salon, view.self, cardId);
}

/** Give legalTargets and the selection reducer the same corrected input as the table.
 * Each new server snapshot is evaluated independently, including after a reconnect. */
export function reconcileSeatRange(view: RoomView): RoomView {
  const range = view.predictionFacts?.attackRange;
  if (!view.salon || view.salon.viewerId !== view.self || range === undefined || !Number.isInteger(range) ||
      range < 1 || !view.prediction?.equipment || !compatiblePrediction(view) || attackRange(view.salon,view.self) === range) return view;
  return {...view,salon:{...view.salon,viewerAttackRange:{seat:view.self,range}}};
}

function decisionDraft(view: RoomView) {
  const cap = view.prediction;
  if (!cap?.draft || !compatiblePrediction(view) || !cap.windowId || cap.windowId !== view.salonClock?.id ||
      view.status !== 'playing' || view.salonActor !== view.self || view.self < 0 || !view.salon) return;
  if (cap.draft === view.salon.phase) return cap.draft;
  if (cap.draft === 'wuxie' && view.salon.phase === 'skill' && view.salon.skillPrompt?.type === 'wuxie') return 'wuxie';
}

function ordinaryResponse(view: RoomView, id: string) {
  return !!view.salon && canDraftResponse(view.salon, view.self, id);
}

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
  return !!decisionDraft(view) || view.localSelection === true && view.status === 'playing' && view.self >= 0 &&
    view.salonActor === view.self && view.salon?.phase === 'play' && view.salon.turn === view.self;
}

export function isDraftAction(view: RoomView, action: Action, draft: SalonDraft | null) {
  const kind = decisionDraft(view);
  if (kind === 'discard') return action.type === 'TOGGLE_DISCARD' || action.type === 'CLEAR_DISCARD';
  if (kind === 'respond' || kind === 'wuxie') {
    if (action.type === 'SELECT_CARD') return ordinaryResponse(view, action.cardId);
    return action.type === 'CANCEL' && !!draft;
  }
  return action.type === 'SELECT_CARD' || action.type === 'TOGGLE_TARGET' ||
    action.type === 'CANCEL_TARGET' || action.type === 'CANCEL';
}

export function projectSalonDraft(state: GameState, draft: SalonDraft | null) {
  if (!draft) return state;
  if (draft.discardIds) return { ...state, discardSel: draft.discardIds };
  return { ...state, selectedCardId: draft.cardId || null, selectedTargets: draft.targets };
}

export function editSalonDraft(view: RoomView, draft: SalonDraft | null, action: Action): SalonDraft | null {
  if (!view.salon || !allowsSalonDraft(view)) return null;
  if (action.type === 'TOGGLE_DISCARD' || action.type === 'CLEAR_DISCARD') {
    const ids = previewDiscard(view.salon, view.self, draft?.discardIds ?? view.salon.discardSel,
      action.type === 'CLEAR_DISCARD' ? '' : action.cardId);
    return { base: view, cardId: '', targets: [], discardIds: ids };
  }
  if (decisionDraft(view)) {
    // The shared Go query has checked the card. Only the local highlight changes.
    const selected = draft ? draft.cardId : view.salon.selectedCardId;
    if (action.type === 'CANCEL' || action.type === 'SELECT_CARD' && selected === action.cardId) return null;
    return action.type === 'SELECT_CARD' ? {base:view, cardId:action.cardId, targets:[]} : draft;
  }
  const current = projectSalonDraft(view.salon, draft);
  const next = reduceSelection(current, action);
  // Keep authoritative players, zones, effects and logs (including their object identities).
  if (!next.selectedCardId && !view.salon.selectedCardId) return null;
  if (draft && next.selectedCardId === current.selectedCardId && next.selectedTargets === current.selectedTargets) return draft;
  return { base: view, cardId: next.selectedCardId ?? '', targets: next.selectedTargets };
}

export function selectionForCommand(view: RoomView, draft: SalonDraft | null, action: Action): Partial<RoomCommand> {
  if (!draft) return {};
  if (view.salon?.phase === 'play' && draft.cardId) return { selection: { cardId: draft.cardId, targets: draft.targets } };
  const kind = decisionDraft(view), windowId = view.prediction?.windowId;
  if (!kind || !windowId) return {};
  if (kind === 'discard' && action.type === 'CONFIRM_DISCARD' && draft.discardIds) {
    return { decisionSelection: { windowId, cardIds: draft.discardIds } };
  }
  if ((action.type === 'RESPOND' || action.type === 'WUXIE' && action.use && action.method === 'normal') &&
      action.cardId === draft.cardId && ordinaryResponse(view, draft.cardId)) {
    return { decisionSelection: { windowId, cardIds: [draft.cardId] } };
  }
  return {};
}

/** Reapply only choices that are still legal in the same decision window. */
export function rebaseSalonDraft(draft: SalonDraft, view: RoomView): SalonDraft | null {
  const old = draft.base, s = view.salon;
  if (!s || !compatiblePrediction(view) || !sameRoomSeat(old, view) || !allowsSalonDraft(view) ||
      old.salon?.phase !== s.phase || !old.salonClock?.id || old.salonClock.id !== view.salonClock?.id ||
      decisionDraft(old) !== decisionDraft(view)) return null;
  if (draft.discardIds) {
    let ids: string[] = [];
    for (const id of draft.discardIds) {
      if (s.players[view.self].hand.some(card => card.id === id)) ids = previewDiscard(s, view.self, ids, id);
    }
    return { ...draft, base: view, discardIds: ids };
  }
  if (!draft.cardId) return { ...draft, base: view };
  const p = s.players[view.self];
  if (!p.hand.some(c => c.id === draft.cardId) && !p.buildings?.some(c => c.id === draft.cardId)) return null;
  if (decisionDraft(view) && !ordinaryResponse(view, draft.cardId)) return null;
  let result: SalonDraft = { base: view, cardId: draft.cardId, targets: [] };
  for (const playerId of draft.targets) {
    const state = reduceSelection(projectSalonDraft(s, result), {type:'TOGGLE_TARGET', playerId});
    result = { ...result, targets: state.selectedTargets };
  }
  return result;
}
