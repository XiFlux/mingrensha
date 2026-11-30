package current

import (
	"encoding/json"
	"reflect"
	"testing"
)

func TestPrivateSnapshotPreservesEquipmentOrder(t *testing.T) {
	var match Match
	if err := json.Unmarshal([]byte(`{"players":[{"equips":{"weapon":"A","armor":"B","plus":"C"}}]}`), &match); err != nil {
		t.Fatal(err)
	}
	b, err := json.Marshal(match)
	if err != nil {
		t.Fatal(err)
	}
	var restored Match
	if err = json.Unmarshal(b, &restored); err != nil {
		t.Fatal(err)
	}
	player := items(field(restored.state, "players"))[0]
	equips := field(player, "equips").(*record)
	if !reflect.DeepEqual(equips.keys, []string{"weapon", "armor", "plus"}) {
		t.Fatalf("restored order %v", equips.keys)
	}
}

// Start with a real match, then fix the hand and seats to cover both legal
// targets and legal-but-excess targets without depending on the shuffle.
func localSelectionMatch(t *testing.T) *Match {
	t.Helper()
	roles, _, _ := Draft("team4", 17)
	m, err := NewMatch("team4", 17, []string{"daili", "wangyq", "zhangxl", "du"}, roles, []int{0, 1, 2, 3})
	if err != nil {
		t.Fatal(err)
	}
	setField(m.state, "phase", "play")
	setField(m.state, "turn", float64(0))
	setField(m.state, "mulligan", nil)
	me := field(field(m.state, "players"), 0)
	setField(me, "hand", fromWire([]map[string]any{
		{"id": "attack", "kind": "sha", "suit": "diamond", "rank": 1},
		{"id": "double", "kind": "ansha", "suit": "spade", "rank": 2},
	}))
	if !m.CanSelectLocally(0) || m.CanSelectLocally(1) {
		t.Fatal("local selection not restricted to the acting player")
	}
	return m
}

func TestRoomProjectionKeepsNewSkillEventsOutOfLegacyBoardCues(t *testing.T) {
	m := localSelectionMatch(t)
	setField(field(field(m.state, "players"), 0), "charId", "jiang")
	m.state = boardCue(m.state, object(pair{"kind", "armor"}, pair{"pid", float64(1)}, pair{"amount", float64(1)})).(*record)
	if err := m.Act(0, json.RawMessage(`{"type":"USE_HUIDI","playerId":0}`)); err != nil {
		t.Fatal(err)
	}
	for _, seat := range []int{0, 1} {
		v := fromWire(m.PlayerView(seat))
		board := items(field(v, "boardCues"))
		skills := items(field(v, "skillCues"))
		if len(skills) != 2 || field(skills[0], "kind") != "skill-voice" || field(skills[1], "kind") != "skill-activation" || field(skills[1], "skill") != "huidi" {
			t.Fatal("wrong public skill cues", seat, plain(v))
		}
		if len(board) == 0 || field(board[len(board)-1], "kind") != "armor" {
			t.Fatal("lost original board cue")
		}
		for _, event := range board {
			if field(event, "kind") == "skill-voice" || field(event, "kind") == "skill-activation" {
				t.Fatal("legacy client received skill cue")
			}
		}
		if idx(field(board[len(board)-1], "id")) >= idx(field(skills[0], "id")) || idx(field(skills[0], "id")) >= idx(field(skills[1], "id")) {
			t.Fatal("lost cue order")
		}
	}
}

func TestLocalSelectionMatchesSequentialActions(t *testing.T) {
	for _, tc := range []struct {
		name, card, action string
		targets            []int
	}{
		{"attack", "attack", "PLAY", []int{1}},
		{"two ordered targets", "double", "PLAY", []int{3, 1}},
		{"other action", "attack", "END_TURN", []int{}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			m := localSelectionMatch(t)
			sequential := Match{clone(m.state).(*record)}
			run := func(a map[string]any) {
				t.Helper()
				raw, _ := json.Marshal(a)
				if err := sequential.Act(0, raw); err != nil {
					t.Fatal(err)
				}
			}
			run(map[string]any{"type": "SELECT_CARD", "cardId": tc.card})
			for _, target := range tc.targets {
				run(map[string]any{"type": "TOGGLE_TARGET", "playerId": target})
			}
			run(map[string]any{"type": tc.action})
			raw, _ := json.Marshal(map[string]string{"type": tc.action})
			if err := m.ActWithSelection(0, raw, &LocalSelection{tc.card, tc.targets}); err != nil {
				t.Fatal(err)
			}
			if !reflect.DeepEqual(plain(m.state), plain(sequential.state)) {
				t.Fatal("atomic and sequential actions produced different authoritative states")
			}
		})
	}
}

func TestLocalSelectionRejectsWithoutChangingMatch(t *testing.T) {
	m := localSelectionMatch(t)
	otherHand := m.Player(1, "hand").([]any)
	otherID := otherHand[0].(map[string]any)["id"].(string)
	for _, tc := range []struct {
		name, card, action string
		actor              int
		targets            []int
	}{
		{"other actor", "attack", "PLAY", 1, []int{1}},
		{"other hand", otherID, "END_TURN", 0, []int{}},
		{"missing targets array", "attack", "END_TURN", 0, nil},
		{"missing required target", "attack", "PLAY", 0, []int{}},
		{"invalid self target", "attack", "PLAY", 0, []int{0}},
		{"out of range", "attack", "PLAY", 0, []int{4}},
		{"duplicate", "attack", "PLAY", 0, []int{1, 1}},
		{"exceeds card target limit", "attack", "PLAY", 0, []int{1, 3}},
		{"invalid final action", "attack", "MULLIGAN_KEEP", 0, []int{1}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			before := clone(m.state)
			raw, _ := json.Marshal(map[string]string{"type": tc.action})
			if err := m.ActWithSelection(tc.actor, raw, &LocalSelection{tc.card, tc.targets}); err == nil {
				t.Fatal("invalid compound command accepted")
			}
			if !reflect.DeepEqual(before, m.state) {
				t.Fatal("failed compound command mutated the match")
			}
		})
	}
	for _, key := range []string{"selectedCardId", "wyq", "juntongMode", "inkCommit", "inkDeclare", "skillPrompt", "huomoFree"} {
		draft := Match{clone(m.state).(*record)}
		setField(draft.state, key, true)
		if draft.CanSelectLocally(0) {
			t.Errorf("selection enabled with active %s", key)
		}
	}
}

func TestLocalSelectionWireTargets(t *testing.T) {
	var s LocalSelection
	for _, raw := range []string{
		`{"cardId":"id","targets":[null]}`,
		`{"cardId":"id","targets":null}`,
		`{"cardId":"id","targets":[1.5]}`,
		`{"cardId":"id","targets":[0],"actor":0}`,
	} {
		if json.Unmarshal([]byte(raw), &s) == nil {
			t.Errorf("accepted malformed selection: %s", raw)
		}
	}
	if err := json.Unmarshal([]byte(`{"cardId":"id","targets":[0]}`), &s); err != nil || s.CardID != "id" || !reflect.DeepEqual(s.Targets, []int{0}) {
		t.Fatalf("valid selection rejected: %+v, %v", s, err)
	}
}
