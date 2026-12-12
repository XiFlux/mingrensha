package current

import (
	"encoding/json"
	"errors"
)

// Increment when the shared prediction semantics or visible inputs change.
const PredictionRevision = "salon-prediction-4"

// A response preview is for the current responder, not the next seat in an
// AOE's remaining queue. Outside that exact window preserve the caller's raw
// estimate (which may describe a skill rather than this card).
func responseDamageBase(s, target, source, fallback, bySha V) V {
	pd := field(s, "pending")
	if field(s, "phase") != "respond" || field(field(s, "ask"), "playerId") != target {
		return fallback
	}
	var base V
	switch field(pd, "type") {
	case "sha":
		if !truth(bySha) || field(pd, "source") != source || field(pd, "target") != target {
			return fallback
		}
		base = field(pd, "dmg")
	case "aoe":
		if truth(bySha) || field(pd, "source") != source {
			return fallback
		}
		base = effectAmount(s, pd, field(pd, "kind"))
	case "duel":
		if truth(bySha) || field(pd, "cur") != target || duelOpponent(pd, target) != source {
			return fallback
		}
		base = effectAmount(s, pd, "juedou")
	default:
		return fallback
	}
	if source != field(pd, "source") { // Losing one's own duel is a counterattack.
		return base
	}
	// Seat projections omit the original card's private receipts. An authoritative
	// state can also have viewerId set, but only a projection supplies this value.
	if public := field(pd, "publicPunishmentHitLayers"); !missing(public) && field(s, "viewerId") == target {
		return number(base) + number(public)
	}
	return withHitLayers(base, punishmentHit(s, pd, source, target))
}

// DecisionSelection binds a local draft to the server's decision clock. The
// outer command separately binds the player, match and exact room version.
type DecisionSelection struct {
	WindowID int64    `json:"windowId"`
	CardIDs  []string `json:"cardIds"`
}

func (m *Match) AttackRange(seat int) int {
	return idx(equipmentRange(m.state, float64(seat)))
}

func (m *Match) DraftKind(seat int) string {
	if seat < 0 || m.Owner() != seat || !truth(field(field(field(m.state, "players"), seat), "isHuman")) ||
		truth(field(m.state, "selectedCardId")) || len(items(field(m.state, "discardSel"))) != 0 {
		return ""
	}
	switch m.Phase() {
	case "discard":
		if idx(discardNeed(m.state, float64(seat))) > 0 {
			return "discard"
		}
	case "respond":
		if truth(field(m.state, "ask")) && truth(field(m.state, "pending")) {
			return "respond"
		}
	case "skill":
		if field(field(m.state, "skillPrompt"), "type") == "wuxie" && truth(field(m.state, "wuxie")) {
			return "wuxie"
		}
	}
	return ""
}

func physicalHandCard(state, seat, id V) V {
	for _, card := range items(field(field(field(state, "players"), seat), "hand")) {
		if field(card, "id") == id && !truth(field(card, "virtual")) && !truth(field(card, "ink")) &&
			!truth(field(card, "wasInk")) && !truth(field(card, "converted")) && len(items(field(card, "materials"))) == 0 {
			return card
		}
	}
	return nil
}

func canDraftResponse(args ...V) V {
	state, seat, id := argument(args, 0), argument(args, 1), argument(args, 2)
	if field(state, "viewerId") != seat || decisionOwner(state) != seat {
		return false
	}
	card := physicalHandCard(state, seat, id)
	if card == nil {
		return false
	}
	switch field(state, "phase") {
	case "respond":
		return field(card, "kind") == field(field(state, "ask"), "need")
	case "skill":
		return field(field(state, "skillPrompt"), "type") == "wuxie" && field(card, "kind") == "wuxie"
	}
	return false
}

// Preview only the occupied slot and its derived range. Running equipCard on
// a redacted view would also run discard/draw triggers with an incomplete deck.
func previewEquipment(args ...V) V {
	state, seat, id := argument(args, 0), argument(args, 1), argument(args, 2)
	if field(state, "phase") != "play" || field(state, "turn") != seat || field(state, "viewerId") != seat {
		return nil
	}
	card := physicalHandCard(state, seat, id)
	slot, ok := field(cardEffect(state, field(card, "kind")), "slot").(string)
	if card == nil || !ok || slot == "" {
		return nil
	}
	afterRange := equipmentRange(state, seat)
	if slot == "weapon" {
		afterRange = weaponRange(state, card)
	}
	return object(pair{"slot", slot}, pair{"cardId", id}, pair{"attackRange", afterRange})
}

func previewDiscard(args ...V) V {
	state, seat, selection, cardID := argument(args, 0), argument(args, 1), argument(args, 2), argument(args, 3)
	if field(state, "phase") != "discard" || field(state, "viewerId") != seat || field(state, "turn") != seat || cardID == "" {
		return array()
	}
	base := object(spread{state}, pair{"discardSel", selection})
	next := reduce(base, object(pair{"type", "TOGGLE_DISCARD"}, pair{"cardId", cardID}))
	return field(next, "discardSel")
}

// Reconstruct only the player's clicks against a private copy. The normal
// reducer validates and settles the command; no partially accepted selection
// is left behind if any individual card or the final action is rejected.
func (m *Match) ActWithDecision(seat int, raw json.RawMessage, selection *DecisionSelection) (err error) {
	defer guard(&err)
	var action struct {
		Type   string
		CardID string
		Method string
		Use    bool
	}
	if err := json.Unmarshal(raw, &action); err != nil {
		return err
	}
	ids := selection.CardIDs
	kind := m.DraftKind(seat)
	if len(ids) == 0 || len(ids) > len(items(field(field(field(m.state, "players"), seat), "hand"))) {
		return errors.New("所选手牌数量无效")
	}
	draft := Match{clone(m.state).(*record)}
	switch kind {
	case "discard":
		if action.Type != "CONFIRM_DISCARD" || len(ids) != idx(discardNeed(m.state, float64(seat))) {
			return errors.New("请按当前数量选择弃牌")
		}
		for i, id := range ids {
			if id == "" || len(id) > 512 {
				return errors.New("弃牌无效")
			}
			next := reducer(draft.setActor(seat), object(pair{"type", "TOGGLE_DISCARD"}, pair{"cardId", id})).(*record)
			picked := items(field(next, "discardSel"))
			if len(picked) != i+1 || picked[i] != id {
				return errors.New("弃牌无效或重复")
			}
			draft.state = next
		}
	case "respond", "wuxie":
		if len(ids) != 1 || ids[0] != action.CardID || action.CardID == "" || len(action.CardID) > 512 {
			return errors.New("请选择一张响应牌")
		}
		if !truth(canDraftResponse(m.setActor(seat), float64(seat), action.CardID)) {
			return errors.New("请选择手中的普通响应牌")
		}
		if kind == "respond" && action.Type != "RESPOND" ||
			kind == "wuxie" && (action.Type != "WUXIE" || !action.Use || action.Method != "normal") {
			return errors.New("与当前响应不符")
		}
		draft.state = reducer(draft.setActor(seat), object(pair{"type", "SELECT_CARD"}, pair{"cardId", action.CardID})).(*record)
	default:
		return errors.New("当前不能提交本地选择")
	}
	if err := draft.Act(seat, raw); err != nil {
		return err
	}
	m.state = draft.state
	return nil
}
