package current

import (
	"bytes"
	"encoding/json"
	"testing"

	"mingrensha/backend/internal/content"
)

func wangPrompt(t *testing.T, m *Match, seat int, kind string) V {
	t.Helper()
	pr := field(m.state, "skillPrompt")
	if m.Phase() != "skill" || m.Owner() != seat || field(pr, "type") != kind {
		t.Fatalf("want %s seat %d, got %s seat %d prompt=%v", kind, seat, m.Phase(), m.Owner(), plain(pr))
	}
	if m.Clock()["actor"] != float64(seat) {
		t.Fatalf("wrong decision clock %v", m.Clock())
	}
	return pr
}

func TestWangYqPrepareSplitAndRestore(t *testing.T) {
	for _, last := range []string{"1", "2"} {
		t.Run(last, func(t *testing.T) {
			m := combatFixture(t, "wangyq")
			me := combatPlayer(m, 0)
			if field(field(me, "packSheet"), "faction") != "同盟会" || missing(combatSkill(me, prepareMarkPrey)) {
				t.Fatal("incomplete frozen character sheet")
			}
			secret := combatCard("hidden-bianjian", "wuxie")
			setField(secret, "ink", true)
			setField(me, "hand", array(secret, combatCard("second-card", "sha"), combatCard("last-card", "shan")))
			setField(me, "equips", object(pair{"armor", combatCard("equip-card", "vest")}))
			m.state = settlePackages(beginTurn(m.state)).(*record)
			p := wangPrompt(t, m, 0, "package")
			if field(p, "kind") != "cards" || field(p, "max") != 2. || len(items(field(p, "options"))) != 3 || !truth(field(field(field(p, "options"), 0), "hidden")) {
				t.Fatalf("wrong preparation candidates: %v", plain(p))
			}
			for _, invalid := range [][]string{{"second-card", "second-card"}, {"hidden-bianjian", "second-card", "last-card"}, {"equip-card"}} {
				if m.Act(0, packageAnswer(t, m, invalid...)) == nil {
					t.Fatal("accepted invalid hand cards", invalid)
				}
			}
			original := packageAnswer(t, m, "hidden-bianjian", "second-card")
			if m.Act(1, original) == nil {
				t.Fatal("other seat answered private prompt")
			}
			combatAct(t, m, 0, original)
			if m.Act(0, original) == nil || m.Act(0, packageAnswer(t, m, "0")) == nil {
				t.Fatal("stale or self-target answer accepted")
			}
			combatAct(t, m, 0, packageAnswer(t, m, "1"))
			m = persistedMatch(t, m)
			foreign, _ := json.Marshal(m.PlayerView(1))
			if bytes.Contains(foreign, []byte("hidden-bianjian")) || bytes.Contains(foreign, []byte("combatStack")) {
				t.Fatal("private choice leaked to another seat")
			}
			combatAct(t, m, 0, packageAnswer(t, m, last))
			if m.Phase() != "play" || !missing(combatFrame(m.state)) || m.Player(0, "normalDraws") != 1. {
				t.Fatalf("did not resume exactly one draw: phase=%s draws=%v", m.Phase(), m.Player(0, "normalDraws"))
			}
			first := field(combatPlayer(m, 1), "jian")
			second := field(combatPlayer(m, 2), "jian")
			if field(field(first, 0), "id") != "hidden-bianjian" || len(items(first))+len(items(second)) != 2 || (last == "1") != (len(items(first)) == 2) {
				t.Fatalf("wrong mark allocation: %v %v", plain(first), plain(second))
			}
			for _, seat := range []int{0, 1, 2} {
				view, _ := json.Marshal(m.PlayerView(seat))
				if bytes.Contains(view, []byte("hidden-bianjian")) || bytes.Contains(view, []byte("second-card")) {
					t.Fatal("mark identities leaked", seat)
				}
			}
			if m.Act(0, []byte(`{"type":"WYQ_MODE","mode":"zhijian"}`)) == nil {
				t.Fatal("new pack still allows the legacy play-phase placement")
			}
		})
	}
}

func TestWangYqPrepareTimeoutAndBot(t *testing.T) {
	m := combatFixture(t, "wangyq")
	setField(combatPlayer(m, 0), "hand", array(combatCard("a", "sha"), combatCard("b", "sha")))
	m.state = settlePackages(beginTurn(m.state)).(*record)
	combatAct(t, m, 0, packageAnswer(t, m, "a", "b"))
	combatAct(t, m, 0, packageAnswer(t, m, "2"))
	if changed, err := m.Advance(true, nil); !changed || err != nil {
		t.Fatal("timeout", changed, err)
	}
	if m.Phase() != "play" || missing(findPack(field(combatPlayer(m, 0), "hand"), "a")) || len(items(field(combatPlayer(m, 2), "jian"))) != 0 {
		t.Fatal("partial allocation survived timeout")
	}
	m = combatFixture(t, "wangyq")
	me := combatPlayer(m, 0)
	setField(me, "hand", array(combatCard("a", "sha"), combatCard("b", "sha"), combatCard("heal", "tao"), combatCard("keep", "ansha")))
	setField(me, "isHuman", false)
	m.state = settlePackages(beginTurn(m.state)).(*record)
	if m.Phase() != "play" || len(items(field(combatPlayer(m, 1), "jian")))+len(items(field(combatPlayer(m, 2), "jian"))) != 2 {
		t.Fatal("bot did not finish preparation")
	}
	if missing(findPack(field(combatPlayer(m, 0), "hand"), "heal")) || missing(findPack(field(combatPlayer(m, 0), "hand"), "keep")) {
		t.Fatal("bot consumed critical cards")
	}
}

func TestWangYqChujianPaysOnceAndIgnoresArmor(t *testing.T) {
	m := combatFixture(t, "wangyq")
	target := combatPlayer(m, 1)
	setField(target, "jian", array(combatCard("a", "sha"), combatCard("b", "sha")))
	if truth(field(chujianUsability(m.state, 0.), "ok")) {
		t.Fatal("payment would leave no target")
	}
	setField(target, "jian", array(combatCard("a", "sha"), combatCard("b", "sha"), combatCard("c", "sha")))
	setField(target, "hp", 1.)
	if truth(field(chujianUsability(m.state, 0.), "ok")) || len(items(legalTargets(m.state, 0., vANSHA_PROBE))) != 1 {
		t.Fatal("new assassination ignored HP")
	}
	setField(target, "hp", 20.)
	setField(target, "equips", object(pair{"armor", combatCard("bag", "shinjibag")}))
	setField(target, "armorPoints", 1.)
	setField(combatPlayer(m, 0), "hand", array(combatCard("clean", "sha")))
	if field(aiWangyq(m.state, combatPlayer(m, 0)), "type") != "AI_CHUJIAN" {
		t.Fatal("AI missed legal active skill")
	}
	for _, act := range []string{`{"type":"WYQ_MODE","mode":"chujian"}`, `{"type":"TOGGLE_TARGET","playerId":1}`, `{"type":"TOGGLE_TARGET","playerId":1}`, `{"type":"WYQ_CONFIRM"}`} {
		combatAct(t, m, 0, []byte(act))
	}
	wangPrompt(t, m, 0, "jianbonus")
	if len(items(field(m.state, "discard"))) != 2 || len(items(field(combatPlayer(m, 1), "jian"))) != 1 {
		t.Fatal("two-mark cost not committed")
	}
	m = persistedMatch(t, m)
	combatAct(t, m, 0, []byte(`{"type":"JIANBONUS","use":true}`))
	if m.Phase() != "play" || m.Player(1, "hp") != 19. || m.Player(1, "armorPoints") != 0. || len(items(field(m.state, "discard"))) != 3 || field(field(field(combatPlayer(m, 1), "equips"), "armor"), "id") != "bag" || truth(field(field(field(combatPlayer(m, 0), "hand"), 0), "ink")) {
		t.Fatal("equipment, armor points or marks resolved incorrectly")
	}
	setField(combatPlayer(m, 1), "jian", array(combatCard("d", "sha"), combatCard("e", "sha"), combatCard("f", "sha")))
	if truth(field(chujianUsability(m.state, 0.), "ok")) {
		t.Fatal("second use in a play phase")
	}
	m.state = beginPlay(m.state).(*record)
	if !truth(field(chujianUsability(m.state, 0.), "ok")) {
		t.Fatal("did not reset at next play phase")
	}
}

func TestWangYqPhysicalAssassinationKeepsMountRule(t *testing.T) {
	for _, mount := range []bool{true, false} {
		m := combatFixture(t, "wangyq")
		setField(combatPlayer(m, 0), "hand", array(combatCard("real", "ansha")))
		equips := object(pair{"armor", combatCard("armor", "vest")})
		if mount {
			setField(equips, "minus", combatCard("mount", "horse"))
		}
		setField(combatPlayer(m, 1), "equips", equips)
		if err := m.ActWithSelection(0, []byte(`{"type":"PLAY"}`), &LocalSelection{"real", []int{1}}); err != nil {
			t.Fatal(err)
		}
		combatAdvance(t, m)
		result := field(combatPlayer(m, 1), "equips")
		if !truth(field(result, "armor")) || truth(field(result, "minus")) || (m.Player(1, "hp") == 20.) != mount {
			t.Fatalf("wrong equipment replacement, mount=%v hp=%v equips=%v", mount, m.Player(1, "hp"), plain(result))
		}
	}
}

func TestWangYqOtherUserDecidesBeforeWuxie(t *testing.T) {
	m := combatFixture(t, "wangyq")
	setField(m.state, "turn", 1.)
	setField(combatPlayer(m, 1), "hand", array(combatCard("real", "ansha")))
	setField(combatPlayer(m, 2), "hand", array(combatCard("counter", "wuxie")))
	setField(combatPlayer(m, 2), "jian", array(combatCard("cost", "sha")))
	if err := m.ActWithSelection(1, []byte(`{"type":"PLAY"}`), &LocalSelection{"real", []int{2}}); err != nil {
		t.Fatal(err)
	}
	wangPrompt(t, m, 1, "jianbonus")
	if m.Act(0, []byte(`{"type":"JIANBONUS","use":true}`)) == nil {
		t.Fatal("non-user spent a mark")
	}
	combatAct(t, m, 1, []byte(`{"type":"JIANBONUS","use":true}`))
	wangPrompt(t, m, 2, "wuxie")
	m = persistedMatch(t, m)
	combatAct(t, m, 2, []byte(`{"type":"WUXIE","use":true,"cardId":"counter"}`))
	if m.Player(2, "hp") != 20. || len(items(field(combatPlayer(m, 2), "jian"))) != 0 || m.Phase() != "play" {
		t.Fatalf("negation refunded mark or allowed damage, hp=%v phase=%s", m.Player(2, "hp"), m.Phase())
	}
}

func wangAllianceFixture(t *testing.T) *Match {
	t.Helper()
	m := combatFixture(t, "wangyq")
	setField(m.state, "turn", 2.)
	setField(m.state, "deck", array(combatCard("compensation", "sha"), combatCard("next", "sha"), combatCard("last", "sha")))
	for i, team := range []string{"farmers", "farmers", "landlord"} {
		p := combatPlayer(m, i)
		setField(p, "team", team)
		setField(field(p, "packSheet"), "faction", "同盟会")
	}
	setField(combatPlayer(m, 0), "hp", 1.)
	return m
}

func wangDie(m *Match) {
	m.state = settlePackages(reduceAllAfter(damage(m.state, 0., 1., 2.))).(*record)
}

func TestWangYqAllianceSeatsAndInterruptedCard(t *testing.T) {
	m := wangAllianceFixture(t)
	setField(combatPlayer(m, 1), "hp", 18.)
	setField(combatPlayer(m, 2), "jian", array(combatCard("mark", "shan")))
	setField(m.state, "effectQueue", array(object(pair{"type", "tao"}, pair{"source", 2.}, pair{"target", 1.})))
	wangDie(m)
	wangPrompt(t, m, 0, "package")
	if m.Player(0, "alive") != false || m.Player(1, "hp") != 18. || truth(field(m.state, "damageContext")) {
		t.Fatal("lethal event not settled or interrupted queue ran early")
	}
	if m.PlayerView(0).(map[string]any)["skillPrompt"] == nil || m.PlayerView(1).(map[string]any)["skillPrompt"] != nil {
		t.Fatal("dead seat cannot see own decision or another seat can see it")
	}
	m = persistedMatch(t, m)
	combatAct(t, m, 0, packageAnswer(t, m, "launch"))
	wangPrompt(t, m, 1, "package")
	if m.Act(1, packageAnswer(t, m, "0")) == nil || m.Act(2, packageAnswer(t, m, "2")) == nil {
		t.Fatal("dead target or out of turn")
	}
	combatAct(t, m, 1, packageAnswer(t, m, "2"))
	wangPrompt(t, m, 1, "jianbonus")
	m = persistedMatch(t, m)
	combatAct(t, m, 1, []byte(`{"type":"JIANBONUS","use":true}`))
	if m.Player(2, "hp") != 18. || m.Player(1, "hp") != 18. {
		t.Fatalf("wrong damage or queue fired early: %v %v", m.Player(2, "hp"), m.Player(1, "hp"))
	}
	wangPrompt(t, m, 2, "package")
	m = persistedMatch(t, m)
	combatAct(t, m, 2, packageAnswer(t, m))
	if m.Phase() != "play" || m.Turn() != 2 || m.Player(1, "hp") != 19. || !missing(combatFrame(m.state)) || len(items(field(m.state, "cardCalls"))) != 1 {
		t.Fatalf("alliance failed to resume exactly once, phase=%s hp=%v", m.Phase(), m.Player(1, "hp"))
	}
}

func TestWangYqAllianceDeclineAndAutoplay(t *testing.T) {
	for _, mode := range []string{"timeout", "bot", "departed", "no-members", "no-legal-target", "terminal"} {
		t.Run(mode, func(t *testing.T) {
			m := wangAllianceFixture(t)
			setField(field(combatPlayer(m, 2), "packSheet"), "faction", "中立")
			switch mode {
			case "bot":
				setField(combatPlayer(m, 0), "isHuman", false)
				setField(combatPlayer(m, 1), "isHuman", false)
			case "no-members":
				setField(field(combatPlayer(m, 1), "packSheet"), "faction", "中立")
			case "no-legal-target":
				setField(combatPlayer(m, 2), "hp", 1.)
			case "terminal":
				setField(combatPlayer(m, 1), "team", "landlord")
			}
			wangDie(m)
			if mode == "timeout" || mode == "departed" {
				wangPrompt(t, m, 0, "package")
				if changed, err := m.Advance(mode == "timeout", []bool{mode == "departed", false, false}); err != nil || !changed {
					t.Fatal("default", changed, err)
				}
			}
			combatAdvance(t, m)
			if !missing(combatFrame(m.state)) || (mode == "terminal") != (m.Phase() == "over") || (mode != "terminal" && m.Phase() != "play") || (mode == "bot") != (m.Player(2, "hp") == 19.) {
				t.Fatalf("phase=%s hp=%v frame=%v", m.Phase(), m.Player(2, "hp"), plain(combatFrame(m.state)))
			}
		})
	}
}

func TestWangYqLegacyFrozenSheet(t *testing.T) {
	legacy := content.Character{ID: "wangyq", Name: "旧王亚樵", HP: 3, MaxHP: 3, Skills: []content.Skill{
		{ID: "chujian", Name: "除奸", Program: json.RawMessage(`{"capabilities":["mark-prey"]}`)},
		{ID: "shouxi", Name: "受袭", Program: json.RawMessage(`{"capabilities":["damage-judgment"]}`)},
	}}
	m := persistedMatch(t, frozenTestMatch(t, legacy))
	setField(combatPlayer(m, 1), "hp", 1.)
	m.state = settlePackages(beginTurn(m.state)).(*record)
	if m.Phase() != "play" || !truth(field(zhijianUsability(m.state, 0.), "ok")) || !truth(method(legalTargets(m.state, 0., vANSHA_PROBE), "includes", 1.)) {
		t.Fatal("legacy targeting, placement or prepare changed")
	}
	m.state = damage(m.state, 0., 1., 2.).(*record)
	wangPrompt(t, m, 0, "shouxi")
}

func TestWangYqBonusTracksEachDesignatedTarget(t *testing.T) {
	m := combatFixture(t, "wangyq")
	setField(combatPlayer(m, 1), "jian", array(combatCard("m1", "sha")))
	setField(combatPlayer(m, 2), "jian", array(combatCard("m2", "sha")))
	pending := object(pair{"type", "ansha"}, pair{"source", 0.}, pair{"target", 1.})
	s := object(spread{m.state}, pair{"phase", "resolving"}, pair{"pending", pending})
	m.state = reduceAllAfter(recordCardUse(s, 0., combatCard("test", "ansha"), array(1., 2.))).(*record)
	if field(wangPrompt(t, m, 0, "jianbonus"), "target") != 1. {
		t.Fatal("wrong first target")
	}
	first := m.Clock()["key"]
	combatAct(t, m, 0, []byte(`{"type":"JIANBONUS","use":true}`))
	if field(wangPrompt(t, m, 0, "jianbonus"), "target") != 2. || first == m.Clock()["key"] || m.Player(1, "hp") != 20. {
		t.Fatal("first hit resolved early or second target reused the previous clock")
	}
	m = persistedMatch(t, m)
	if changed, err := m.Advance(true, nil); !changed || err != nil {
		t.Fatal("timeout", changed, err)
	}
	combatAdvance(t, m)
	if m.Phase() != "play" || m.Player(1, "hp") != 18. || m.Player(2, "hp") != 19. || len(items(field(combatPlayer(m, 1), "jian"))) != 0 || len(items(field(combatPlayer(m, 2), "jian"))) != 1 {
		t.Fatalf("bonus crossed targets: %v %v", m.Player(1, "hp"), m.Player(2, "hp"))
	}
}

func TestWangYqAllianceWaitsForDyingRescue(t *testing.T) {
	m := wangAllianceFixture(t)
	setField(combatPlayer(m, 1), "hp", 1.)
	setField(combatPlayer(m, 2), "hp", 1.)
	wangDie(m)
	combatAct(t, m, 0, packageAnswer(t, m, "launch"))
	setField(combatPlayer(m, 2), "hand", array(combatCard("peach", "tao")))
	combatAct(t, m, 1, packageAnswer(t, m, "2"))
	if m.Phase() != "dying" || m.Owner() != 2 {
		t.Fatalf("should rescue before next seat: %v %v", m.Phase(), m.Owner())
	}
	m = persistedMatch(t, m)
	combatAct(t, m, 2, []byte(`{"type":"DYING_SAVE","cardId":"peach"}`))
	wangPrompt(t, m, 2, "package")
	if m.Player(2, "hp") != 1. || truth(field(m.state, "damageContext")) {
		t.Fatal("rescue did not settle the interrupted damage")
	}
	combatAct(t, m, 2, packageAnswer(t, m, "1"))
	if m.Phase() != "over" || !missing(combatFrame(m.state)) || m.Player(1, "alive") != false {
		t.Fatalf("terminal retaliation did not close all windows: %s", m.Phase())
	}
}

func TestWangYqAllianceResumesInterruptedArea(t *testing.T) {
	m := wangAllianceFixture(t)
	setField(m.state, "pending", object(pair{"type", "aoe"}, pair{"kind", "nanman"}, pair{"source", 2.}, pair{"queue", array(1.)}))
	wangDie(m)
	wangPrompt(t, m, 0, "package")
	combatAct(t, m, 0, packageAnswer(t, m, "launch"))
	combatAct(t, m, 1, packageAnswer(t, m))
	m = persistedMatch(t, m)
	combatAct(t, m, 2, packageAnswer(t, m))
	if m.Phase() != "respond" || m.Owner() != 1 {
		t.Fatalf("lost suspended area response: %s actor=%d", m.Phase(), m.Owner())
	}
	combatAct(t, m, 1, []byte(`{"type":"GIVE_UP"}`))
	if m.Player(1, "hp") != 19. || m.Phase() != "play" || !missing(combatFrame(m.state)) {
		t.Fatal("lost or repeated area effect")
	}
}
