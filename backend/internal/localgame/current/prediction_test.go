package current

import (
	"encoding/json"
	"reflect"
	"testing"
)

func decisionFixture(t *testing.T, mode, kind string) *Match {
	t.Helper()
	n := Capacity(mode)
	roles, _, _ := Draft(mode, 17)
	m, err := NewMatch(mode, 17, []string{"daili", "wangyq", "zhangxl", "du", "shinji"}[:n], roles, []int{0, 1, 2, 3, 4}[:n])
	if err != nil {
		t.Fatal(err)
	}
	setField(m.state, "phase", "play")
	setField(m.state, "turn", float64(0))
	setField(m.state, "mulligan", nil)
	me := field(field(m.state, "players"), 0)
	cards := []V{}
	for _, k := range []string{"shan", "wuxie", "browning", "sha", "ansha", "mauser"} {
		cards = append(cards, object(pair{"id", k}, pair{"kind", k}, pair{"rank", float64(1)}, pair{"suit", "diamond"}))
	}
	setField(me, "hand", array(cards...))
	switch kind {
	case "respond":
		setField(m.state, "phase", "respond")
		setField(m.state, "ask", object(pair{"need", "shan"}, pair{"playerId", float64(0)}))
		setField(m.state, "pending", object(pair{"type", "sha"}, pair{"source", float64(1)}, pair{"target", float64(0)}, pair{"dmg", float64(1)}))
	case "wuxie":
		pd := object(pair{"type", "wuzhong"}, pair{"source", float64(0)}, pair{"target", float64(0)})
		m.state = startWuxie(m.state, pd, float64(0)).(*record)
	case "discard":
		setField(me, "hp", float64(4))
		setField(m.state, "phase", "discard")
	}
	if kind != "play" && (m.DraftKind(0) != kind || m.DraftKind(1) != "") {
		t.Fatalf("unexpected decision %s for %s", m.DraftKind(0), kind)
	}
	return m
}

func TestPredictionAtomicDecisions(t *testing.T) {
	for _, tc := range []struct {
		kind, action string
		ids          []string
	}{
		{"respond", `{"type":"RESPOND","cardId":"shan"}`, []string{"shan"}},
		{"wuxie", `{"type":"WUXIE","method":"normal","use":true,"cardId":"wuxie"}`, []string{"wuxie"}},
		{"discard", `{"type":"CONFIRM_DISCARD"}`, []string{"sha", "ansha"}},
	} {
		for _, mode := range []string{"landlord3", "team4", "identity5"} {
			t.Run(mode+"/"+tc.kind, func(t *testing.T) {
				m := decisionFixture(t, mode, tc.kind)
				if tc.kind != "discard" && !truth(canDraftResponse(fromWire(m.PlayerView(0)), float64(0), tc.ids[0])) {
					t.Fatal("the acting seat cannot select its ordinary response in its own projection")
				}
				original := clone(m.state)
				for _, bad := range []struct {
					seat int
					ids  []string
				}{{1, tc.ids}, {0, nil}, {0, []string{"unknown"}}, {0, []string{"sha", "sha"}}, {0, []string{"shan", "unknown"}}} {
					if err := m.ActWithDecision(bad.seat, json.RawMessage(tc.action), &DecisionSelection{CardIDs: bad.ids}); err == nil || !reflect.DeepEqual(original, m.state) {
						t.Fatal("invalid decision changed the match", bad)
					}
				}
				legacy := Match{clone(m.state).(*record)}
				kind := "SELECT_CARD"
				if tc.kind == "discard" {
					kind = "TOGGLE_DISCARD"
				}
				for _, id := range tc.ids {
					payload, _ := json.Marshal(map[string]string{"type": kind, "cardId": id})
					if err := legacy.Act(0, payload); err != nil {
						t.Fatal(err)
					}
				}
				if err := legacy.Act(0, json.RawMessage(tc.action)); err != nil {
					t.Fatal(err)
				}
				if err := m.ActWithDecision(0, json.RawMessage(tc.action), &DecisionSelection{CardIDs: tc.ids}); err != nil {
					t.Fatal(err)
				}
				if !reflect.DeepEqual(plain(m.state), plain(legacy.state)) {
					t.Fatal("atomic result differs from sequential settlement")
				}
			})
		}
	}
}

func TestPredictionUsesOnlySeatView(t *testing.T) {
	m := decisionFixture(t, "team4", "play")
	view := fromWire(m.PlayerView(0))
	before := clone(view)
	preview := previewEquipment(view, float64(0), "browning")
	if field(preview, "slot") != "weapon" || field(preview, "cardId") != "browning" || field(preview, "attackRange") != float64(2) {
		t.Fatal("incomplete weapon preview", plain(preview))
	}
	if previewEquipment(view, float64(1), "browning") != nil || previewEquipment(view, float64(0), "shan") != nil || !reflect.DeepEqual(before, view) {
		t.Fatal("invalid preview or mutated state")
	}
	if err := m.ActWithSelection(0, json.RawMessage(`{"type":"PLAY"}`), &LocalSelection{CardID: "browning", Targets: []int{}}); err != nil {
		t.Fatal(err)
	}
	if m.AttackRange(0) != idx(field(preview, "attackRange")) || m.AttackRange(1) != 1 {
		t.Fatal("seat's authoritative range differs from prediction")
	}
	m = decisionFixture(t, "team4", "discard")
	view = fromWire(m.PlayerView(0))
	before = clone(view)
	ids := previewDiscard(view, float64(0), array(), "shan")
	if !reflect.DeepEqual(plain(ids), []any{"shan"}) || !reflect.DeepEqual(before, view) {
		t.Fatal("discard preview must be pure", plain(ids))
	}
}

func TestCorrectedRangeRevalidatesTargetsForViewer(t *testing.T) {
	m := decisionFixture(t, "identity5", "play")
	seat, far := float64(0), float64(2)
	player := field(field(m.state, "players"), seat)
	weapon := physicalHandCard(m.state, seat, "browning")
	setField(field(player, "equips"), "weapon", weapon)
	v := fromWire(m.PlayerView(0))
	sha := physicalHandCard(v, seat, "sha")
	canTarget := func() bool { return truth(method(legalTargets(v, seat, sha), "includes", far)) }
	if !canTarget() {
		t.Fatal("fixture must start with a legal distance-two target")
	}
	setField(v, "viewerAttackRange", object(pair{"seat", seat}, pair{"range", float64(1)}))
	if canTarget() {
		t.Fatal("target beyond confirmed attack range is still selectable")
	}
	if attackRange(v, float64(1)) != equipmentRange(v, float64(1)) {
		t.Fatal("viewer range affects another seat")
	}
	if field(previewEquipment(v, seat, "mauser"), "attackRange") != float64(3) {
		t.Fatal("new equipment preview did not calculate its independent range")
	}
	setField(v, "huomoFree", "sha")
	if !canTarget() {
		t.Fatal("range correction suppressed the active ignore-distance rule")
	}
	if m.AttackRange(0) != 2 {
		t.Fatal("client fact affected server range")
	}
}
