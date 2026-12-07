package current

import (
	"encoding/json"
	"fmt"
	"testing"

	"mingrensha/backend/internal/content"
)

func handCapFixture(t *testing.T, hand, hp int) *Match {
	t.Helper()
	m := frozenTestMatch(t, officialSheet(t, "gaoyu_haosi"))
	p := field(field(m.state, "players"), 0.)
	cards := array()
	for i := 0; i < hand; i++ {
		cards.values = append(cards.values, privateTestCard(fmt.Sprintf("held%d", i), "club", "shan"))
	}
	setField(p, "hand", cards)
	setField(p, "hp", float64(hp))
	setField(p, "maxHp", float64(hand))
	return m
}

func assertHandHealth(t *testing.T, s V, cards, hp int) {
	t.Helper()
	p := field(field(s, "players"), 0.)
	if handHealthLimit(p) != float64(cards) || field(p, "maxHp") != float64(cards) || field(p, "hp") != float64(hp) {
		t.Fatalf("hand %v, HP %v/%v; want hand %d, HP %d/%d", handHealthLimit(p), field(p, "hp"), field(p, "maxHp"), cards, hp, cards)
	}
}

func guardCount(s V) float64 {
	_, _, n := damageGuard(field(field(s, "players"), 0.))
	return n
}

func TestHandBoundHealthMovesAndDamage(t *testing.T) {
	m := frozenTestMatch(t, officialSheet(t, "gaoyu_haosi"))
	p := field(field(m.state, "players"), 0.)
	if field(p, "maxHp") != handHealthLimit(p) {
		t.Fatal("opening hand and maximum health disagree")
	}
	m = handCapFixture(t, 4, 4)
	// Gaining two cards is not healing. Losing them again costs no HP and draws nothing.
	s := settlePackages(draw(m.state, 0., 2.))
	assertHandHealth(t, s, 6, 4)
	s = settlePackages(discardCards(s, 0., array("held0", "held1")))
	assertHandHealth(t, s, 4, 4)
	// Two physical cards lost in a single discard cause one draw of two, not four.
	s = settlePackages(discardCards(s, 0., array("held2", "held3")))
	assertHandHealth(t, s, 4, 2)
	s = settlePackages(applyDamage(s, 0., 1., 1., false, false))
	assertHandHealth(t, s, 4, 1)
	virtual := object(spread{privateTestCard("copy", "heart", "tao")}, pair{"virtual", true})
	s = receiveCards(s, 0., array(virtual))
	assertHandHealth(t, s, 4, 1)
	s = packagePlayer(s, 0., "equips", object(pair{"armor", privateTestCard("coat", "club", "mirror")}))
	assertHandHealth(t, s, 4, 1)
}

func TestRuojingRequiresPaidHandCards(t *testing.T) {
	const end = `{"type":"END_TURN"}`
	for _, tc := range []struct{ hand, hp int }{{3, 3}, {4, 4}} {
		m := handCapFixture(t, tc.hand, tc.hp)
		if err := m.Act(0, []byte(end)); err != nil {
			t.Fatal(err)
		}
		if field(field(m.state, "skillPrompt"), "skill") == "ruojing" || guardCount(m.state) != 0 {
			t.Fatal("zero-cost activation at hand == HP")
		}
	}
	for _, excess := range []int{1, 2} {
		m := handCapFixture(t, 2+excess, 2)
		if err := m.Act(0, []byte(end)); err != nil {
			t.Fatal(err)
		}
		pr := field(m.state, "skillPrompt")
		if field(pr, "skill") != "ruojing" || field(pr, "kind") != "cards" || field(pr, "min") != float64(excess) || field(pr, "max") != float64(excess) {
			t.Fatalf("unexpected end-of-play decision %v", plain(pr))
		}
		other := m.PlayerView(1).(map[string]any)
		if other["skillPrompt"] != nil || other["packQueue"] != nil {
			t.Fatal("another seat saw the private discard choice")
		}
		skipped := persistedMatch(t, m)
		if err := skipped.Act(0, packageAnswer(t, skipped)); err != nil || guardCount(skipped.state) != 0 || skipped.Phase() != "discard" {
			t.Fatal("passing should open the normal discard phase without a guard", err)
		}
		m = persistedMatch(t, m)
		ids := []string{"held0", "held1"}[:excess]
		answer := packageAnswer(t, m, ids...)
		if m.Act(1, answer) == nil || m.Act(0, packageAnswer(t, m, "foreign")) == nil {
			t.Fatal("foreign seat or card accepted")
		}
		if excess == 2 && (m.Act(0, packageAnswer(t, m, "held0")) == nil || m.Act(0, packageAnswer(t, m, "held0", "held0")) == nil) {
			t.Fatal("partial or repeated payment accepted")
		}
		if err := m.Act(0, answer); err != nil {
			t.Fatal(err)
		}
		assertHandHealth(t, m.state, 2, 2)
		if guardCount(m.state) != 1 || m.Act(0, answer) == nil {
			t.Fatal("missing guard or accepted a repeated payment")
		}
	}
}

func TestRuojingDefenseAndPrepareAreExclusive(t *testing.T) {
	m := handCapFixture(t, 4, 2)
	s := packagePlayer(m.state, 0., "packMarks", object(pair{"gaoyu_haosi/ruojing/guard", 1.}))
	s = packagePlayer(s, 0., "armorPoints", 1.)
	if field(predictDamage(s, 0., 1., 3., true), "amount") != 0. {
		t.Fatal("damage preview ignored the guard")
	}
	s = applyDamage(s, 0., 0., 1., false, false)
	if guardCount(s) != 1 {
		t.Fatal("zero damage consumed the guard")
	}
	hit := settlePackages(applyDamage(s, 0., 3., 1., false, false))
	hasBreak := func(state V) bool {
		for _, cue := range items(field(state, "boardCues")) {
			if field(cue, "guardBroken") == true && field(cue, "pid") == 0. && field(cue, "skill") == "ruojing" {
				return true
			}
		}
		return false
	}
	if !hasBreak(hit) || hasBreak(s) {
		t.Fatal("only the prevented hit should shatter the guard")
	}
	p := field(field(hit, "players"), 0.)
	if guardCount(hit) != 0 || field(p, "armorPoints") != 1. {
		t.Fatal("guard must prevent the entire hit before armor")
	}
	assertHandHealth(t, hit, 4, 2)
	if queuePackage(hit, "phase.prepare", 0.) != hit {
		t.Fatal("a consumed guard also produced a preparation reward")
	}
	hit = settlePackages(applyDamage(hit, 0., 2., 1., false, false))
	assertHandHealth(t, hit, 4, 1)
	f := object(pair{"owner", 0.}, pair{"skill", "test_cost"})
	kept, _ := doPackageEffect(s, f, object(pair{"op", "loseHP"}, pair{"amount", 1.}))
	if guardCount(kept) != 1 {
		t.Fatal("health loss consumed a damage guard")
	}
	without := packagePlayer(kept, 0., "packMarks", object())
	prepared := beginTurn(kept)
	if hasBreak(prepared) {
		t.Fatal("preparation must not shatter the guard")
	}
	control := beginTurn(without)
	a, b := field(field(prepared, "players"), 0.), field(field(control, "players"), 0.)
	if guardCount(prepared) != 0 || field(a, "hp") != 2. || handHealthLimit(a) != handHealthLimit(b)+2 || field(a, "maxHp") != handHealthLimit(a) {
		t.Fatal("preparation did not grant exactly one heal and two extra cards")
	}
	full := packagePlayer(s, 0., "hp", 4.)
	prepared = beginTurn(full)
	if field(field(field(prepared, "players"), 0.), "hp") != 4. {
		t.Fatal("preparation drew or ran the ordinary draw before its heal")
	}
}

func TestHandCapZeroKillsWithoutRescue(t *testing.T) {
	m := handCapFixture(t, 1, 1)
	s := packagePlayer(m.state, 1., "hand", array(privateTestCard("peach", "heart", "tao")))
	deckBefore := len(items(field(s, "deck")))
	s = settlePackages(discardCards(s, 0., array("held0")))
	if truth(field(field(field(s, "players"), 0.), "alive")) || truth(field(s, "dying")) || len(items(field(s, "deck"))) != deckBefore {
		t.Fatal("empty hand must kill before drawing or asking for a rescue")
	}
	assertHandHealth(t, s, 0, 0)
	if len(items(realHand(field(field(s, "players"), 1.)))) != 1 {
		t.Fatal("consumed a bystander's peach")
	}
	m = handCapFixture(t, 2, 1)
	s = packagePlayer(m.state, 1., "hand", array(privateTestCard("peach", "heart", "tao")))
	s = settlePackages(applyDamage(s, 0., 1., 1., false, false))
	if field(s, "phase") != "dying" || field(field(s, "dying"), "victim") != 0. {
		t.Fatal("ordinary damage at positive maximum skipped the regular rescue")
	}
	m.state = s.(*record)
	if err := m.Act(1, json.RawMessage(`{"type":"DYING_SAVE","cardId":"peach"}`)); err != nil {
		t.Fatal(err)
	}
	assertHandHealth(t, m.state, 2, 1)
}

func TestLastCardPlayedOrUsedToRescue(t *testing.T) {
	for _, kind := range []string{"wuzhong", "tao", "shan"} {
		t.Run(kind, func(t *testing.T) {
			m := handCapFixture(t, 1, 1)
			p := field(field(m.state, "players"), 0.)
			setField(p, "hand", array(privateTestCard("last", "heart", kind)))
			// Leave another farmer alive so elimination must resume the same table.
			setField(p, "team", "farmer")
			setField(field(field(m.state, "players"), 1.), "team", "landlord")
			setField(field(field(m.state, "players"), 2.), "team", "farmer")
			var err error
			switch kind {
			case "wuzhong":
				err = m.ActWithSelection(0, []byte(`{"type":"PLAY"}`), &LocalSelection{CardID: "last", Targets: []int{}})
			case "tao":
				setField(p, "hp", 0.)
				m.state = object(spread{m.state}, pair{"phase", "dying"}, pair{"dying", object(pair{"victim", 0.}, pair{"source", 1.}, pair{"queue", array(0., 1., 2.)})})
				err = m.Act(0, []byte(`{"type":"DYING_SAVE","cardId":"last"}`))
			case "shan":
				m.state = askHuman(m.state, object(pair{"type", "sha"}, pair{"source", 1.}, pair{"target", 0.}, pair{"dmg", 1.}), "shan", "打出闪", 0.).(*record)
				err = m.Act(0, []byte(`{"type":"RESPOND","cardId":"last"}`))
			}
			if err != nil {
				t.Fatal(err)
			}
			if m.Player(0, "alive") != false || m.Phase() == "dying" || m.Phase() == "over" {
				t.Fatalf("last %s: alive=%v phase=%v", kind, m.Player(0, "alive"), m.Phase())
			}
			for steps := 0; steps < 16 && m.Turn() == 0; steps++ {
				changed, err := m.Advance(true, nil)
				if err != nil || !changed {
					t.Fatal("could not advance past eliminated seat", err)
				}
			}
			if m.Turn() == 0 || m.Player(0, "alive") != false {
				t.Fatal("the eliminated player obtained another turn")
			}
			assertHandHealth(t, m.state, 0, 0)
		})
	}
}

func TestDuelStopsWhenLastSlashKillsResponder(t *testing.T) {
	for _, tc := range []struct {
		name       string
		bot, extra bool
	}{
		{name: "human_last_slash"},
		{name: "bot_last_slash", bot: true},
		{name: "two_cards_keep_duel_alternating", extra: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			m := handCapDuel(t, tc.bot, tc.extra)
			if !tc.bot {
				if m.Phase() != "respond" || m.Owner() != 1 {
					t.Fatal("farmer should respond first", m.Phase(), m.Owner())
				}
				m = persistedMatch(t, m)
				combatAct(t, m, 1, []byte(`{"type":"RESPOND","cardId":"farmer-slash"}`))
			}
			m = persistedMatch(t, m)
			response := method(field(m.state, "table"), "find", fn(func(args ...V) V {
				return field(field(argument(args, 0), "card"), "id") == "farmer-slash"
			}))
			if missing(response) {
				t.Fatal("the farmer must have answered with the physical slash")
			}
			if tc.extra {
				if m.Player(1, "alive") != true || m.Player(1, "hp") != 1. || m.Phase() != "respond" || m.Owner() != 0 {
					t.Fatal("the surviving farmer's response should pass the duel to the landlord", m.Phase(), m.Owner())
				}
				combatAct(t, m, 0, []byte(`{"type":"RESPOND","cardId":"landlord-slash"}`))
				if m.Phase() != "respond" || m.Owner() != 1 {
					t.Fatal("the landlord's slash should pass the duel back to the farmer", m.Phase(), m.Owner())
				}
				return
			}
			assertInterruptedHandCapDuel(t, m)
		})
	}
}

func TestDuelReloadClearsLegacyPromptWithDeadParticipant(t *testing.T) {
	m := handCapDuel(t, false, false)
	pd := object(spread{field(m.state, "pending")}, pair{"cur", 0.})
	combatAct(t, m, 1, []byte(`{"type":"RESPOND","cardId":"farmer-slash"}`))
	// Older builds saved the landlord's response after settling the death.
	m.state = askHuman(m.state, pd, "sha", "legacy duel prompt", 0.).(*record)
	assertInterruptedHandCapDuel(t, persistedMatch(t, m))
}

func TestDuelCounterWindowClosesWhenParticipantDies(t *testing.T) {
	m := handCapDuelMatch(t, false)
	setField(combatPlayer(m, 1), "hand", array(combatCard("farmer-counter", "wuxie")))
	setField(combatPlayer(m, 2), "hand", array(combatCard("other-counter", "wuxie")))
	startHandCapDuel(t, m)
	if m.Phase() != "skill" || m.Owner() != 1 || field(field(m.state, "skillPrompt"), "type") != "wuxie" {
		t.Fatal("expected the farmer's counter window", m.Phase(), m.Owner())
	}
	combatAct(t, m, 1, []byte(`{"type":"WUXIE","use":true,"cardId":"farmer-counter"}`))
	if truth(field(m.state, "wuxie")) || truth(field(m.state, "skillPrompt")) {
		t.Fatal("another counter was requested after a duel participant died")
	}
	assertInterruptedHandCapDuel(t, persistedMatch(t, m))
}

func TestDuelSettlesResponseSkillBeforeOpeningNextWindow(t *testing.T) {
	for _, rescue := range []bool{false, true} {
		t.Run(fmt.Sprintf("rescue_%t", rescue), func(t *testing.T) {
			m := handCapDuelMatch(t, false)
			p := combatPlayer(m, 1)
			setField(p, "packSheet", fromWire(map[string]any{"skills": []map[string]any{{"id": "cost", "name": "代价", "program": map[string]any{
				"triggers": []map[string]any{{"event": "card.responded", "effects": []map[string]any{{"op": "loseHP", "amount": 1}}}},
			}}}}))
			setField(m.state, "packSubscriptions", buildSubscriptions(field(m.state, "players")))
			setField(p, "hp", 1.)
			setField(p, "maxHp", 4.)
			setField(p, "hand", array(combatCard("farmer-slash", "sha")))
			if rescue {
				setField(combatPlayer(m, 2), "hand", array(combatCard("rescue-peach", "tao")))
			}
			startHandCapDuel(t, m)
			combatAct(t, m, 1, []byte(`{"type":"RESPOND","cardId":"farmer-slash"}`))
			if !rescue {
				assertInterruptedHandCapDuel(t, m)
				return
			}
			if m.Phase() != "dying" || m.Owner() != 2 || truth(field(m.state, "ask")) {
				t.Fatal("the response skill must finish before opening the landlord's response", m.Phase(), m.Owner())
			}
			m = persistedMatch(t, m)
			combatAct(t, m, 2, []byte(`{"type":"DYING_SAVE","cardId":"rescue-peach"}`))
			if m.Phase() != "respond" || m.Owner() != 0 || m.Player(1, "hp") != 1. {
				t.Fatal("successful rescue should resume the original duel at the landlord", m.Phase(), m.Owner())
			}
		})
	}
}

func TestGroupResponseSettlesDeathBeforeContinuingToNextTarget(t *testing.T) {
	m := handCapDuelMatch(t, false)
	setField(combatPlayer(m, 2), "skillsDisabled", true)
	setField(combatPlayer(m, 0), "hand", array(combatCard("group", "nanman")))
	setField(combatPlayer(m, 1), "hand", array(combatCard("last-slash", "sha")))
	initializeHandHealth(combatPlayer(m, 1))
	if err := m.ActWithSelection(0, []byte(`{"type":"PLAY"}`), &LocalSelection{"group", []int{}}); err != nil {
		t.Fatal(err)
	}
	combatAdvance(t, m)
	if m.Phase() != "respond" || m.Owner() != 1 {
		t.Fatal("first farmer should see the group response", m.Phase(), m.Owner())
	}
	combatAct(t, m, 1, []byte(`{"type":"RESPOND","cardId":"last-slash"}`))
	m = persistedMatch(t, m)
	if m.Player(1, "alive") != false || m.Phase() != "respond" || m.Owner() != 2 {
		t.Fatal("group effect must continue to the other farmer after the death", m.Phase(), m.Owner())
	}
}

func handCapDuelMatch(t *testing.T, bot bool) *Match {
	t.Helper()
	ids := []string{"daili", "gaoyu_haosi", "lanping"}
	rows := []content.Character{officialSheet(t, ids[0]), officialSheet(t, ids[1]), officialSheet(t, ids[2])}
	roster, err := json.Marshal(rows)
	if err != nil {
		t.Fatal(err)
	}
	m, err := NewMatchWithCatalog("landlord3", 117, ids, nil, []int{0, 1, 2}, roster, nil)
	if err != nil {
		t.Fatal(err)
	}
	m.state = object(spread{m.state}, pair{"turn", 0.}, pair{"phase", "play"}, pair{"mulligan", nil})
	for seat, p := range items(field(m.state, "players")) {
		setField(p, "team", []string{"landlord", "farmer", "farmer"}[seat])
		setField(p, "hand", array())
	}
	setField(combatPlayer(m, 0), "hp", 4.)
	setField(combatPlayer(m, 0), "hand", array(combatCard("landlord-duel", "juedou"), combatCard("landlord-slash", "sha")))
	setField(combatPlayer(m, 1), "isHuman", !bot)
	return m
}

func startHandCapDuel(t *testing.T, m *Match) {
	t.Helper()
	initializeHandHealth(combatPlayer(m, 1))
	if err := m.ActWithSelection(0, []byte(`{"type":"PLAY"}`), &LocalSelection{"landlord-duel", []int{1}}); err != nil {
		t.Fatal(err)
	}
	combatAdvance(t, m)
}

func handCapDuel(t *testing.T, bot, extra bool) *Match {
	t.Helper()
	m := handCapDuelMatch(t, bot)
	hand := array(combatCard("farmer-slash", "sha"))
	if extra {
		hand.values = append(hand.values, combatCard("farmer-dodge", "shan"))
	}
	if bot {
		// A virtual card keeps the bot's last-card caution from intervening,
		// while the slash remains its only physical hand card.
		hand.values = append(hand.values, object(spread{combatCard("virtual-dodge", "shan")}, pair{"virtual", true}))
	}
	setField(combatPlayer(m, 1), "hand", hand)
	startHandCapDuel(t, m)
	return m
}

func assertInterruptedHandCapDuel(t *testing.T, m *Match) {
	t.Helper()
	if m.Player(1, "alive") != false || m.Player(2, "alive") != true || m.Phase() != "play" ||
		truth(field(m.state, "ask")) || truth(field(m.state, "pending")) {
		t.Fatal("duel must close with one farmer dead and the other alive", m.Phase(), m.Owner())
	}
	if m.Act(0, []byte(`{"type":"GIVE_UP"}`)) == nil || m.Player(0, "hp") != 4. ||
		missing(playableCard(m.state, 0., "landlord-slash")) {
		t.Fatal("interrupted duel asked for or consumed the landlord's slash or health")
	}
}
