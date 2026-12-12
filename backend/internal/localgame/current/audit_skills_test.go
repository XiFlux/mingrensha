package current

import (
	"encoding/json"
	"os"
	"testing"
)

// Build a small, deterministic combat position using the published v2 registry.
// Replace hands deliberately so no unrelated response can mask the test.
func auditGame(t *testing.T, ids ...string) *Match {
	t.Helper()
	raw, err := os.ReadFile("../../../../public/assets/packages/index.json")
	if err != nil {
		t.Fatal(err)
	}
	m, err := NewMatchWithCatalog("identity5", 782, ids, []string{"commander", "rebel", "staff", "rebel", "agent"}, []int{0, 1, 2, 3, 4}, raw, nil)
	if err != nil {
		t.Fatal(err)
	}
	m.state = object(spread{m.state}, pair{"turn", 0.}, pair{"phase", "play"}, pair{"mulligan", undef}, pair{"firstTurn", 0.}, pair{"turnSerial", 3.})
	for i := 0; i < 5; i++ {
		m.state = packagePlayer(m.state, float64(i), "hand", array()).(*record)
	}
	return m
}
func auditSet(m *Match, seat float64, k string, v V) {
	m.state = packagePlayer(m.state, seat, k, v).(*record)
}
func auditAct(t *testing.T, m *Match, seat int, action string) {
	t.Helper()
	if err := m.Act(seat, json.RawMessage(action)); err != nil {
		t.Fatalf("seat=%d action=%s phase=%s owner=%d: %v", seat, action, m.Phase(), m.Owner(), err)
	}
}
func TestAuditHuobiRescue(t *testing.T) {
	m := auditGame(t, "luxun", "daili", "zhang", "junpei", "shinji")
	auditSet(m, 0., "hand", array(privateTestCard("peach", "heart", "tao")))
	auditSet(m, 2., "hp", 1.)
	setField(m.state, "turn", 1.)
	auditSet(m, 1., "hand", array(privateTestCard("slash", "heart", "sha")))
	auditSet(m, 1., "drunk", 1.)
	auditPlay(t, m, 1, "slash", []int{2})
	if m.Phase() != "respond" || m.Owner() != 2 {
		t.Fatalf("unexpected prompt %s/%d", m.Phase(), m.Owner())
	}
	auditAct(t, m, 2, `{"type":"GIVE_UP"}`)
	if m.Phase() != "dying" || m.Owner() != 0 || m.Player(2, "hp") != 0. {
		t.Fatalf("fixture phase=%s owner=%d hp=%v", m.Phase(), m.Owner(), m.Player(2, "hp"))
	}
	m = persistedMatch(t, m)
	auditAct(t, m, 0, `{"type":"DYING_SAVE","cardId":"peach"}`)
	t.Logf("after 1st peach: alive=%v hp=%v owner=%d phase=%s LuXun=%v", m.Player(2, "alive"), m.Player(2, "hp"), m.Owner(), m.Phase(), m.Player(0, "hand"))
	if m.Phase() != "dying" || m.Owner() != 0 || m.Player(2, "alive") != true {
		t.Fatal("let Lu Xun use the newly created virtual peach before closing rescue")
	}
	m = persistedMatch(t, m)
	auditAct(t, m, 0, `{"type":"DYING_SAVE"}`)
	if m.Player(2, "alive") != true || m.Player(2, "hp") != 1. {
		t.Fatal("two peaches should rescue from two points with 1 hp remaining")
	}
}
func TestAuditInkDiscardTurn(t *testing.T) {
	m := auditGame(t, "daili", "zhang", "junpei", "luxun", "shinji")
	ink := privateTestCard("ink", "club", "shan")
	setField(ink, "ink", true)
	auditSet(m, 0., "hand", array(ink, privateTestCard("peach", "heart", "tao")))
	auditSet(m, 0., "hp", 1.)
	auditAct(t, m, 0, `{"type":"END_TURN"}`)
	auditAct(t, m, 0, `{"type":"TOGGLE_DISCARD","cardId":"ink"}`)
	m = persistedMatch(t, m)
	auditAct(t, m, 0, `{"type":"CONFIRM_DISCARD"}`)
	t.Logf("after ink discard: turn=%d phase=%s owner=%d hp=%v next hand=%v", m.Turn(), m.Phase(), m.Owner(), m.Player(0, "hp"), m.Player(1, "hand"))
	if m.Phase() != "dying" || m.Player(0, "hp") != 0. || m.Turn() != 0 || len(items(field(field(field(m.state, "players"), 1.), "hand"))) != 0 {
		t.Error("discard must finish before advancing the turn and drawing")
	}
	m = persistedMatch(t, m)
	auditAct(t, m, 0, `{"type":"DYING_SAVE","cardId":"peach"}`)
	t.Logf("rescued: turn=%d phase=%s owner=%d", m.Turn(), m.Phase(), m.Owner())
	if m.Turn() != 1 || m.Player(0, "hp") != 1. {
		t.Error("after rescue exactly one turn advance expected")
	}
}
func TestAuditInkRescueOrder(t *testing.T) {
	m := auditGame(t, "daili", "zhang", "junpei", "luxun", "shinji")
	ink := privateTestCard("ink", "club", "shan")
	setField(ink, "ink", true)
	auditSet(m, 0., "hand", array(privateTestCard("save", "heart", "tao")))
	auditSet(m, 1., "hand", array(ink, privateTestCard("peach", "heart", "tao")))
	auditSet(m, 1., "hp", 1.)
	auditSet(m, 0., "hand", array(privateTestCard("save", "heart", "tao"), privateTestCard("remove", "club", "chai")))
	auditPlay(t, m, 0, "remove", []int{1})
	if m.Phase() != "pick" || m.Owner() != 0 {
		t.Fatalf("expected pick, got phase=%s owner=%d", m.Phase(), m.Owner())
	}
	req := field(m.state, "takeRequest")
	slot := 0
	if field(field(req, "handIds"), 0.) != "ink" {
		slot = 1
	}
	choice, _ := json.Marshal(map[string]any{"type": "PICK_CARD", "slot": slot, "area": "hand", "requestId": field(req, "id"), "revision": field(req, "revision")})
	auditAct(t, m, 0, string(choice))
	t.Logf("turn=%d phase=%s owner=%d dying=%+v", m.Turn(), m.Phase(), m.Owner(), plain(field(m.state, "dying")))
	if m.Phase() != "dying" || m.Owner() != 0 {
		t.Fatal("rescue should start with the current turn player")
	}
}

func auditPlay(t *testing.T, m *Match, seat int, card string, targets []int) {
	t.Helper()
	err := m.ActWithSelection(seat, json.RawMessage(`{"type":"PLAY"}`), &LocalSelection{card, targets})
	if err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 16; i++ {
		if m.Phase() == "resolving" || field(field(m.state, "skillPrompt"), "type") == "wuxie" {
			_, e := m.Advance(true, nil)
			if e != nil {
				t.Fatal(e)
			}
			continue
		}
		return
	}
	t.Fatal("did not leave automatic resolution")
}
func TestAuditInkDiscardEmptyDeck(t *testing.T) {
	m := auditGame(t, "daili", "zhang", "junpei", "luxun", "shinji")
	ink := privateTestCard("ink", "club", "shan")
	setField(ink, "ink", true)
	auditSet(m, 0., "hand", array(ink, privateTestCard("peach", "heart", "tao")))
	auditSet(m, 0., "hp", 1.)
	setField(m.state, "deck", array())
	setField(m.state, "discard", array(privateTestCard("spent", "heart", "shan")))
	auditAct(t, m, 0, `{"type":"END_TURN"}`)
	auditAct(t, m, 0, `{"type":"TOGGLE_DISCARD","cardId":"ink"}`)
	auditAct(t, m, 0, `{"type":"CONFIRM_DISCARD"}`)
	t.Logf("after discard with deck exhausted: turn=%d phase=%s owner=%d hp=%v next hand=%v", m.Turn(), m.Phase(), m.Owner(), m.Player(0, "hp"), m.Player(1, "hand"))
	if m.Phase() != "dying" || m.Player(0, "hp") != 0. || m.Turn() != 0 {
		t.Fatal("even when the deck is exhausted, discard should trigger ink loss first")
	}
}
func TestAuditCustomDamage(t *testing.T) {
	for _, kind := range []string{"juedou", "wanjian"} {
		for _, human := range []bool{true, false} {
			m := auditGame(t, "daili", "zhang", "junpei", "luxun", "shinji")
			b := clone(standardBase)
			setField(field(field(b, "effects"), kind), "amount", 2.)
			raw, e := encodeValue(b)
			if e != nil {
				t.Fatal(e)
			}
			if e = ValidateBaseRules(raw); e != nil {
				t.Fatal(e)
			}
			setField(m.state, "baseMode", frozenMode(b, "identity5"))
			auditSet(m, 0., "hand", array(privateTestCard("trick", "club", kind)))
			auditSet(m, 1., "isHuman", human)
			targets := []int{}
			if kind == "juedou" {
				targets = []int{1}
			}
			auditPlay(t, m, 0, "trick", targets)
			if human {
				if m.Owner() != 1 || m.Phase() != "respond" {
					t.Fatalf("expected response for %s, got %s/%d", kind, m.Phase(), m.Owner())
				}
				auditAct(t, m, 1, `{"type":"GIVE_UP"}`)
			}
			t.Logf("%s human=%v hp=%v", kind, human, m.Player(1, "hp"))
			if m.Player(1, "hp") != 2. {
				t.Errorf("custom amount ignored for %s human=%v", kind, human)
			}
		}
	}
}

func TestAuditInkInterruptPrepare(t *testing.T) {
	m := auditGame(t, "daili", "shinji", "junpei", "luxun", "zhang")
	ink := privateTestCard("ink", "club", "shan")
	setField(ink, "ink", true)
	auditSet(m, 0., "hand", array(ink, privateTestCard("peach", "heart", "tao")))
	auditSet(m, 0., "hp", 1.)
	auditAct(t, m, 0, `{"type":"END_TURN"}`)
	auditAct(t, m, 0, `{"type":"TOGGLE_DISCARD","cardId":"ink"}`)
	auditAct(t, m, 0, `{"type":"CONFIRM_DISCARD"}`)
	m = persistedMatch(t, m)
	auditAct(t, m, 0, `{"type":"DYING_SAVE","cardId":"peach"}`)
	t.Logf("after save turn=%d phase=%s owner=%d prompt=%v hand=%v", m.Turn(), m.Phase(), m.Owner(), plain(field(m.state, "skillPrompt")), m.Player(1, "hand"))
	if m.Turn() != 1 || m.Phase() != "skill" || m.Owner() != 1 || field(field(m.state, "skillPrompt"), "type") != "huomo" {
		t.Fatal("the next player's preparation prompt should run before play")
	}
}
func TestAuditChaocuoInk(t *testing.T) {
	m := auditGame(t, "daili", "wangjw", "junpei", "luxun", "shinji")
	ink := privateTestCard("ink", "club", "shan")
	setField(ink, "ink", true)
	auditSet(m, 0., "hand", array(privateTestCard("remove", "club", "chai")))
	auditSet(m, 1., "hand", array(ink))
	auditSet(m, 1., "hp", 1.)
	auditPlay(t, m, 0, "remove", []int{1})
	req := field(m.state, "takeRequest")
	choice, _ := json.Marshal(map[string]any{"type": "PICK_CARD", "slot": 0, "area": "hand", "requestId": field(req, "id"), "revision": field(req, "revision")})
	auditAct(t, m, 0, string(choice))
	t.Logf("Wang alive=%v hp=%v mission=%+v", m.Player(1, "alive"), m.Player(1, "hp"), m.Player(1, "wjw"))
	if m.Player(1, "alive") != true || m.Player(1, "hp") != 1. || field(field(field(field(m.state, "players"), 1.), "wjw"), "mission") != "fail" {
		t.Fatal("entering dying should fail Chaocuo and recover 1 HP")
	}
}
func TestAuditQianruRefill(t *testing.T) {
	m := auditGame(t, "caiyp", "zhang", "junpei", "luxun", "shinji")
	auditSet(m, 0., "hand", array(privateTestCard("windfall", "heart", "wuzhong")))
	auditPlay(t, m, 0, "windfall", []int{})
	if field(field(m.state, "skillPrompt"), "skill") != "qianru" {
		t.Fatalf("expected first gift, phase=%s prompt=%v", m.Phase(), plain(field(m.state, "skillPrompt")))
	}
	var ids []string
	for _, c := range items(field(field(m.state, "skillPrompt"), "options")) {
		ids = append(ids, str(field(c, "id")))
	}
	if len(ids) != 2 {
		t.Fatal("fixture did not receive two cards")
	}
	auditAct(t, m, 0, string(packageAnswer(t, m, ids...)))
	auditAct(t, m, 0, string(packageAnswer(t, m, "3")))
	m = persistedMatch(t, m)
	auditAct(t, m, 0, `{"type":"END_TURN"}`)
	n := len(items(field(field(field(m.state, "players"), 0.), "hand")))
	t.Logf("turn=%d phase=%s hand=%d maxHP=%v prompt=%v", m.Turn(), m.Phase(), n, m.Player(0, "maxHp"), plain(field(m.state, "skillPrompt")))
	if n != idx(m.Player(0, "maxHp")) || m.Turn() != 0 || field(field(m.state, "skillPrompt"), "skill") != "qianru" {
		t.Fatal("offer gift once for the refill, before next turn")
	}
}

func TestAuditQianruLandlord(t *testing.T) {
	raw, err := os.ReadFile("../../../../public/assets/packages/index.json")
	if err != nil {
		t.Fatal(err)
	}
	m, err := NewMatchWithCatalog("landlord3", 92, []string{"caiyp", "zhang", "luxun"}, nil, []int{0, 1, 2}, raw, nil)
	if err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 3 && m.Phase() == "mulligan"; i++ {
		auditAct(t, m, m.Owner(), `{"type":"MULLIGAN_KEEP"}`)
	}
	pr := field(m.state, "skillPrompt")
	n := len(items(field(field(field(m.state, "players"), 0.), "hand")))
	t.Logf("turn=%d owner=%d phase=%s first gift count=%v selectable=%d hand=%d", m.Turn(), m.Owner(), m.Phase(), field(pr, "min"), len(items(field(pr, "options"))), n)
	if m.Owner() != 0 || field(pr, "skill") != "qianru" || field(pr, "min") != 1. {
		t.Fatal("expected first prompt for 1 card")
	}
	if n != 5 || len(items(field(pr, "options"))) != 5 {
		t.Error("the regular draw must be unavailable in the preparation gift window")
	}
	m = persistedMatch(t, m)
	auditAct(t, m, 0, string(packageAnswer(t, m)))
	pr = field(m.state, "skillPrompt")
	if field(pr, "skill") != "qianru" || field(pr, "min") != 2. || len(items(field(pr, "options"))) != 7 {
		t.Errorf("expected 2 cards among 7 on second gift; got %v", plain(pr))
	}
}
