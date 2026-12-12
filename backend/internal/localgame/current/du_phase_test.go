package current

import (
	"fmt"
	"testing"
)

func duPhaseFixture(t *testing.T) *Match {
	t.Helper()
	m := combatFixture(t, "du")
	for _, seat := range []int{1, 2} {
		setField(combatPlayer(m, seat), "isHuman", false)
	}
	setField(m.state, "deck", array(combatCard("draw-one", "shan"), combatCard("draw-two", "shan"), combatCard("draw-three", "shan")))
	setField(combatPlayer(m, 1), "hand", array(combatCard("answer", "sha"), combatCard("gift", "shan")))
	setField(combatPlayer(m, 2), "hand", array(combatCard("protected", "shan")))
	setField(combatPlayer(m, 2), "armorPoints", 1.)
	return m
}

func playDuAssault(t *testing.T, m *Match, id string) {
	t.Helper()
	setField(combatPlayer(m, 0), "hand", array(spread{field(combatPlayer(m, 0), "hand")}, combatCard(id, "nanman")))
	setField(combatPlayer(m, 1), "hand", array(combatCard(id+"-answer", "sha"), combatCard(id+"-gift", "shan"), combatCard(id+"-second", "shan")))
	if err := m.ActWithSelection(0, []byte(`{"type":"PLAY"}`), &LocalSelection{id, []int{}}); err != nil {
		t.Fatal(err)
	}
	combatAdvance(t, m)
}

func takeDuCard(t *testing.T, m *Match) {
	t.Helper()
	combatAct(t, m, 0, []byte(`{"type":"DU_ACTIVATE"}`))
	if err := m.Act(0, []byte(`{"type":"DU_TARGET","playerId":2}`)); err == nil {
		t.Fatal("damaged target selectable")
	}
	combatAct(t, m, 0, []byte(`{"type":"DU_TARGET","playerId":1}`))
	combatAct(t, m, 0, []byte(`{"type":"DU_CONFIRM"}`))
	request := field(m.state, "takeRequest")
	if m.Phase() != "pick" || field(request, "context") != "yanli" {
		t.Fatalf("pick %s %v", m.Phase(), plain(request))
	}
	combatAct(t, m, 0, []byte(fmt.Sprintf(`{"type":"PICK_CARD","requestId":%v,"revision":%v,"area":"hand","slot":0}`, field(request, "id"), field(request, "revision"))))
}

func TestDuSharedPlayAllowance(t *testing.T) {
	m := duPhaseFixture(t)
	if err := m.Act(0, []byte(`{"type":"DU_BANGZHU","playerId":0}`)); err != nil {
		t.Fatal(err)
	}
	for seat, want := range []int{0, 3, 2} {
		if got := len(items(field(combatPlayer(m, seat), "hand"))); got != want {
			t.Fatalf("seat %d drew wrong number of cards: %d", seat, got)
		}
	}
	combatAdvance(t, m)
	pr := field(m.state, "skillPrompt")
	if targets := items(field(pr, "targets")); field(pr, "type") != "duYanli" || len(targets) != 1 || targets[0] != 1. {
		t.Fatalf("only the player who defended remains eligible, phase=%s prompt=%v", m.Phase(), plain(pr))
	}
	if m.Player(2, "armorPoints") != 0. || m.Player(2, "hp") != 20. || m.Player(0, "duDamageTurn") != field(m.state, "turnSerial") {
		t.Fatal("armor loss must count as damage for both Yanli and Jiuhu")
	}
	combatAct(t, m, 0, []byte(`{"type":"DU_ACTIVATE"}`))
	combatAct(t, m, 0, []byte(`{"type":"DU_PASS"}`))
	if m.Phase() != "play" || truth(field(duBangzhuUsability(m.state, 0.), "ok")) {
		t.Fatal("passing Yanli must not reopen Bangzhu")
	}
	playDuAssault(t, m, "first")
	takeDuCard(t, m)
	if m.Phase() != "play" || len(items(field(combatPlayer(m, 0), "hand"))) != 1 {
		t.Fatal("expected one pick on physical assault")
	}
	m = persistedMatch(t, m)
	playDuAssault(t, m, "second")
	if m.Phase() != "play" || m.Player(1, "hp") != 20. {
		t.Fatal("second assault reopened a used allowance after restore")
	}
	m.state = beginPlay(m.state).(*record)
	playDuAssault(t, m, "next-phase")
	if field(field(m.state, "skillPrompt"), "type") != "duYanli" {
		t.Fatal("new play phase did not restore Yanli")
	}
}

func TestDuYanliSpecialization(t *testing.T) {
	m := duPhaseFixture(t)
	setField(combatPlayer(m, 0), "duDouble", "yanli")
	setField(combatPlayer(m, 0), "duJiuhuLost", true)
	shown := findPack(currentSkills(combatPlayer(m, 0)), "yanli")
	original := findPack(field(field(combatPlayer(m, 0), "packSheet"), "skills"), "yanli")
	if field(shown, "name") != "烟利·二" || field(shown, "text") == field(original, "text") || field(original, "name") != "烟利" {
		t.Fatal("specialization must be visible without modifying frozen skills")
	}
	playDuAssault(t, m, "passed")
	combatAct(t, m, 0, []byte(`{"type":"DU_PASS"}`))
	if m.Phase() != "play" {
		t.Fatal("declining both picks should close the window")
	}
	playDuAssault(t, m, "accepted")
	takeDuCard(t, m)
	m = persistedMatch(t, m)
	if !truth(field(field(m.state, "skillPrompt"), "continuation")) {
		t.Fatal("missing second pick")
	}
	takeDuCard(t, m)
	if m.Phase() != "play" || len(items(field(combatPlayer(m, 0), "hand"))) != 2 {
		t.Fatal("specialization did not grant exactly two cards")
	}
	playDuAssault(t, m, "after-double")
	if m.Phase() != "play" {
		t.Fatal("specialization gave another activation")
	}
}

func TestDuFrozenLegacyAndBot(t *testing.T) {
	t.Run("older frozen skills", func(t *testing.T) {
		m := duPhaseFixture(t)
		caps := field(field(combatPlayer(m, 0), "packSheet"), "capabilities")
		delField(caps, "assault-draw-others-only")
		delField(caps, "loot-once-per-play")
		m = persistedMatch(t, m)
		combatAct(t, m, 0, []byte(`{"type":"DU_BANGZHU","playerId":0}`))
		takeDuCard(t, m)
		if len(items(field(combatPlayer(m, 0), "hand"))) != 2 {
			t.Fatal("legacy Bangzhu must also draw for its owner")
		}
		playDuAssault(t, m, "legacy")
		if field(field(m.state, "skillPrompt"), "type") != "duYanli" {
			t.Fatal("legacy package should prompt on each assault")
		}
	})
	t.Run("out of turn", func(t *testing.T) {
		m := duPhaseFixture(t)
		setField(m.state, "turn", 1.)
		if duYanliAvailable(m.state, combatPlayer(m, 0)) {
			t.Fatal("Yanli may only be used during own play phase")
		}
	})
	t.Run("AI", func(t *testing.T) {
		m := duPhaseFixture(t)
		setField(combatPlayer(m, 0), "isHuman", false)
		m.state = doDuBangzhu(m.state, 0.).(*record)
		combatAdvance(t, m)
		if duYanliAvailable(m.state, combatPlayer(m, 0)) || len(items(field(combatPlayer(m, 0), "hand"))) != 1 || len(items(field(combatPlayer(m, 2), "hand"))) != 2 {
			t.Fatal("AI must follow the same draw and damage restrictions")
		}
	})
}
