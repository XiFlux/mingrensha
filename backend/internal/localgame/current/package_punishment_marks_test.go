package current

import "testing"

// Use the frozen published sheet, not the historic-mechanic map. Neutral seats
// let the tests distinguish rule hooks from the effects of other characters.
func punishmentMarkFixture(t *testing.T) *Match {
	t.Helper()
	m := frozenTestMatch(t, officialSheet(t, "yuge"))
	if sk := punishmentSkill(field(field(m.state, "players"), 0.)); sk != "chengjie" {
		t.Fatalf("missing published 惩戒: %v", sk)
	}
	s := packagePlayer(m.state, 0., "hp", 3.)
	for _, p := range items(field(s, "players")) {
		s = packagePlayer(s, field(p, "id"), "packMarks", object())
	}
	m.state = beginPunishmentTurn(object(spread{s}, pair{"turn", 1.})).(*record)
	return m
}

func requirePunishmentMarks(t *testing.T, s V, owner, actor float64, a, b, c int) {
	t.Helper()
	for i, want := range []int{a, b, c} {
		if got := punishmentLevel(s, owner, actor, i+1); got != want {
			t.Fatalf("owner %.0f actor %.0f penalty%d: got %d, want %d", owner, actor, i+1, got, want)
		}
	}
}

func TestPunishmentMarksDamageEvents(t *testing.T) {
	s := damage(punishmentMarkFixture(t).state, 2., 2., 1.)
	requirePunishmentMarks(t, s, 0, 1, 1, 0, 0)
	// A separate hit against the recorder also counts, and uses the new HP cap.
	s = damage(s, 0., 1., 1.)
	requirePunishmentMarks(t, s, 0, 1, 2, 0, 0)
	s = damage(packagePlayer(punishmentMarkFixture(t).state, 2., "armorPoints", 2.), 2., 2., 1.)
	s = damage(s, 1., 1., 1.)
	s = damage(s, 1., 1., nil)
	s = damage(s, 1., 0., 2.)
	requirePunishmentMarks(t, s, 0, 1, 1, 0, 0)
	requirePunishmentMarks(t, s, 0, 2, 0, 0, 0)
	s = damage(packagePlayer(s, 2., "armorPoints", 1.), 2., 2., 1.)
	requirePunishmentMarks(t, s, 0, 1, 2, 0, 0) // Armor and HP consumed in one event.
	s = damage(s, 1., 1., 0.)
	if marks := field(field(field(s, "players"), 0.), "packMarks"); !missing(field(marks, "yuge/0/chengjie/penalty1")) {
		t.Fatal("recorder marked own damage")
	}
}

func TestPunishmentMarksLethalHitBeforeDyingWindow(t *testing.T) {
	m := punishmentMarkFixture(t)
	s := packagePlayer(m.state, 2., "hp", 1.)
	s = packagePlayer(s, 1., "hand", array(privateTestCard("dying-window", "heart", "tao")))
	s = damage(s, 2., 2., 1.)
	if field(s, "phase") != "dying" || field(field(s, "damageContext"), "remaining") != 1. {
		t.Fatal("expected interrupted two-point damage event")
	}
	requirePunishmentMarks(t, s, 0, 1, 1, 0, 0)
	m.state = s.(*record)
	m = persistedMatch(t, m)
	requirePunishmentMarks(t, m.state, 0, 1, 1, 0, 0)
	// Save and resume the second point; it must not duplicate the mark.
	s = processDying(useTaoOnDying(m.state, 1., "dying-window"))
	if field(field(field(s, "players"), 2.), "hp") != 0. || punishmentLevel(s, 0., 1., 1) != 1 {
		t.Fatal("resumed second point must not duplicate the first damage mark")
	}
}

func TestPunishmentMarksGainBatchesAndDrawPhase(t *testing.T) {
	s := punishmentMarkFixture(t).state
	cards := array(privateTestCard("gain-a", "heart", "tao"), privateTestCard("gain-b", "heart", "sha"))
	after := receiveCards(s, 1., cards)
	requirePunishmentMarks(t, after, 0, 1, 0, 1, 0)
	after = receiveCards(receiveCards(after, 1., cards), 1., array(object(spread{field(cards, 0.)}, pair{"id", "copy"}, pair{"virtual", true})))
	requirePunishmentMarks(t, after, 0, 1, 0, 1, 0)
	after = beginDraw(after)
	requirePunishmentMarks(t, after, 0, 1, 0, 1, 0)
	if !missing(field(after, "drawPhaseOwner")) {
		t.Fatal("draw phase leaked into play")
	}
	after = draw(after, 1., 2.)
	requirePunishmentMarks(t, after, 0, 1, 0, 2, 0)
}

func TestPunishmentMarksDeferredDrawWithOtherRecipientAndRejoin(t *testing.T) {
	m := punishmentMarkFixture(t)
	// Replay phase.draw through a genuine choice while the normal draw has
	// already finished. Give the extra card both to its owner and to seat 2;
	// additionally let cards.gained enqueue a descendant draw for its owner.
	tr := func(event string, effects ...V) V {
		return object(pair{"event", event}, pair{"effects", array(effects...)})
	}
	sk := func(id string, trigger V) V {
		return object(pair{"id", id}, pair{"name", id}, pair{"program", object(pair{"triggers", array(trigger)})})
	}
	choose := object(pair{"op", "choose"}, pair{"kind", "option"}, pair{"save", "picked"}, pair{"min", 1.}, pair{"max", 1.}, pair{"options", array(object(pair{"id", "yes"}, pair{"label", "yes"}))})
	drawSelf := object(pair{"op", "draw"}, pair{"amount", 1.})
	drawOther := object(spread{drawSelf}, pair{"target", "2"})
	sheet := object(pair{"skills", array(sk("deferred_draw", tr("phase.draw", choose, drawSelf, drawOther)), sk("nested_gain", tr("cards.gained", drawSelf)))})
	s := packagePlayer(m.state, 1., "packSheet", sheet)
	s = object(spread{s}, pair{"packSubscriptions", buildSubscriptions(field(s, "players"))})
	before := func(s V, id V) int { return len(items(field(field(field(s, "players"), id), "hand"))) }
	hand1, hand2 := before(s, 1.), before(s, 2.)
	m.state = beginDraw(s).(*record)
	if field(field(m.state, "skillPrompt"), "skill") != "deferred_draw" {
		t.Fatalf("draw trigger did not pause: %v", plain(field(m.state, "skillPrompt")))
	}
	m = persistedMatch(t, m)
	if err := m.Act(1, packageAnswer(t, m, "yes")); err != nil {
		t.Fatal(err)
	}
	if gain1, gain2 := before(m.state, 1.)-hand1, before(m.state, 2.)-hand2; gain1 != 5 || gain2 != 1 {
		t.Fatalf("wrong persisted draw effects: owner +%d, other +%d", gain1, gain2)
	}
	requirePunishmentMarks(t, m.state, 0, 1, 0, 0, 0)
	requirePunishmentMarks(t, m.state, 0, 2, 0, 1, 0)
	s = receiveCards(m.state, 1., array(privateTestCard("after-draw", "club", "sha")))
	requirePunishmentMarks(t, s, 0, 1, 0, 1, 0)
}

func TestPunishmentMarksCommittedUsesAndRealTurn(t *testing.T) {
	s := packagePlayer(punishmentMarkFixture(t).state, 1., "hp", 2.)
	card := func(id, kind string) V { return privateTestCard(id, "spade", kind) }
	armor, ordinary, dodge := card("armor", "mirror"), card("real", "sha"), card("dodge", "shan")
	s = packagePlayer(s, 1., "hand", array(armor, ordinary, dodge, card("reserve", "tao"), card("counter", "wuxie")))
	s = equipCard(s, 1., armor)
	pd := object(pair{"type", "sha"}, pair{"target", 2.}, pair{"source", 1.})
	s = playCard(s, 1., "real", pd, "使用")
	requirePunishmentMarks(t, s, 0, 1, 0, 0, 0)
	s = playCard(s, 1., "missing", pd, "使用")
	s = playCard(s, 1., "dodge", pd, "响应")
	// The third committed use converts a physical card. The virtual AOE below
	// has two targets but is only one more use.
	s = playCard(s, 1., "reserve", pd, "转化", card("converted", "sha"))
	requirePunishmentMarks(t, s, 0, 1, 0, 0, 1)
	s = finishBangzhu(s, 1.)
	requirePunishmentMarks(t, s, 0, 1, 0, 0, 2)
	s = playWuxie(object(spread{s}, pair{"wuxie", object(pair{"kind", "wuzhong"}, pair{"source", 1.}, pair{"target", 1.}, pair{"chain", 0.})}), 1., "counter")
	requirePunishmentMarks(t, s, 0, 1, 0, 0, 3)
	if got := field(field(s, "punishmentTurn"), 1.); got != 5. {
		t.Fatalf("got %v committed uses, want 5", got)
	}
	// Off-turn uses count for their own actor, without resetting seat one's total.
	v := packagePlayer(s, 2., "hp", 1.)
	v = packagePlayer(v, 2., "hand", array(card("off-counter", "wuxie"), card("kaige", "sha")))
	v = playWuxie(v, 2., "off-counter")
	requirePunishmentMarks(t, v, 0, 2, 0, 0, 0)
	v = doKaige(object(spread{v}, pair{"wuxie", nil}, pair{"pending", nil}), 2., 1., 1., "sha", array(1.))
	if field(v, "turn") != 1. || truth(playableCard(v, 2., "kaige")) {
		t.Fatal("expected an actual off-turn 慨歌 use")
	}
	requirePunishmentMarks(t, v, 0, 2, 0, 0, 1)
	if field(field(v, "punishmentTurn"), 1.) != 5. || field(field(v, "punishmentTurn"), 2.) != 2. {
		t.Fatal("temporary turn view mixed the two actors' committed uses")
	}
	s = beginTurn(object(spread{v}, pair{"turn", 2.}, pair{"phase", "play"}, pair{"pending", nil}, pair{"wuxie", nil}))
	if counter := field(s, "punishmentTurn"); !missing(field(counter, 1.)) || !missing(field(counter, 2.)) {
		t.Fatalf("turn did not reset: %v", plain(counter))
	}
}

func TestPunishmentMarksRescueBeforeHealingAndLatestHP(t *testing.T) {
	for _, kind := range []string{"tao", "jiu"} {
		t.Run(kind, func(t *testing.T) {
			s := packagePlayer(punishmentMarkFixture(t).state, 1., "hp", 0.)
			s = packagePlayer(s, 1., "hand", array(privateTestCard("save", "heart", kind)))
			s = useTaoOnDying(object(spread{s}, pair{"turn", 2.}, pair{"dying", object(pair{"victim", 1.})}), 1., "save")
			requirePunishmentMarks(t, s, 0, 1, 0, 0, 1)
			if field(field(field(s, "players"), 1.), "hp") != 1. {
				t.Fatal("rescue did not heal")
			}
			s = packagePlayer(s, 1., "hp", 2.)
			s = recordPunishmentUse(s, 1.)
			requirePunishmentMarks(t, s, 0, 1, 0, 0, 1)
			s = recordPunishmentUse(s, 1.)
			requirePunishmentMarks(t, s, 0, 1, 0, 0, 2)
		})
	}
}

func TestPunishmentMarksMultipleOwnersPublicPersistenceAndClear(t *testing.T) {
	m := punishmentMarkFixture(t)
	owner := field(field(m.state, "players"), 0.)
	s := packagePlayer(m.state, 1., "packSheet", field(owner, "packSheet"))
	s = packagePlayer(s, 1., "charId", "yuge")
	s = packagePlayer(s, 1., "hp", 2.)
	for k := 1; k <= 3; k++ {
		for i := 0; i < 4; i++ {
			s = addPunishment(s, 2., k)
			s = addPunishment(s, 0., k)
		}
	}
	requirePunishmentMarks(t, s, 0, 2, 3, 3, 3)
	requirePunishmentMarks(t, s, 1, 2, 2, 2, 2)
	requirePunishmentMarks(t, s, 1, 0, 2, 2, 2)
	s = clearPunishment(s, 0., 2., 2)
	s = packagePlayer(s, 0., "hp", 1.)
	s = packagePlayer(s, 0., "hp", 3.)
	requirePunishmentMarks(t, s, 0, 2, 1, 0, 1)
	requirePunishmentMarks(t, s, 1, 2, 2, 2, 2)
	// Real turn belongs to seat zero. Preserve both the threshold counter and
	// its distinct public marks when the server/wasm runtime reloads a snapshot.
	s = beginPunishmentTurn(object(spread{s}, pair{"turn", 0.}))
	s = recordPunishmentUse(s, 0.)
	m.state = object(spread{s}, pair{"drawPhaseOwner", 0.})
	m = persistedMatch(t, m)
	if field(field(m.state, "punishmentTurn"), 0.) != 1. || field(m.state, "drawPhaseOwner") != 0. {
		t.Fatal("turn or draw phase bookkeeping lost")
	}
	for viewer := 0; viewer < 3; viewer++ {
		view := m.PlayerView(viewer).(map[string]any)
		for _, key := range []string{"drawPhaseOwner", "punishmentTurn"} {
			if _, ok := view[key]; ok {
				t.Fatalf("private %s leaked to seat %d", key, viewer)
			}
		}
		marks := view["players"].([]any)[2].(map[string]any)["packMarks"].(map[string]any)
		if len(marks) != 5 || marks["yuge/0/chengjie/penalty1"] != 1. || marks["yuge/0/chengjie/penalty3"] != 1. || marks["yuge/1/chengjie/penalty2"] != 2. {
			t.Fatalf("wrong public marks at %d: %v", viewer, marks)
		}
	}
	s = clearPunishment(m.state, 1., 0., 2)
	s = receiveCards(s, 0., array(privateTestCard("zero-own-draw", "spade", "sha")))
	requirePunishmentMarks(t, s, 1, 0, 2, 0, 2)
}

func TestPunishmentMarksInactiveOwners(t *testing.T) {
	for _, tc := range []struct {
		key   string
		value V
	}{{"alive", false}, {"skillsDisabled", true}, {"packEnabled", object(pair{"chengjie", false})}, {"packSuspended", object(pair{"chengjie", true})}} {
		t.Run(tc.key, func(t *testing.T) {
			s := packagePlayer(punishmentMarkFixture(t).state, 0., tc.key, tc.value)
			s = receiveCards(s, 1., array(privateTestCard("inactive", "heart", "tao")))
			requirePunishmentMarks(t, s, 0, 1, 0, 0, 0)
		})
	}
}
