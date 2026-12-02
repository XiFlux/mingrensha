package current

import (
	"encoding/json"
	"mingrensha/backend/internal/content"
	"os"
	"testing"
)

func frozenTestMatch(t *testing.T, ch content.Character) *Match {
	t.Helper()
	neutral := func(id string) content.Character {
		return content.Character{ID: id, Name: id, HP: 4, MaxHP: 4, Skills: []content.Skill{}}
	}
	raw, e := json.Marshal([]content.Character{ch, neutral("guest_one"), neutral("guest_two")})
	if e != nil {
		t.Fatal(e)
	}
	m, e := NewMatchWithCatalog("landlord3", 7301, []string{ch.ID, "guest_one", "guest_two"}, nil, []int{0, 1, 2}, raw, nil)
	if e != nil {
		t.Fatal(e)
	}
	m.state = object(spread{m.state}, pair{"turn", 0.}, pair{"phase", "play"}, pair{"mulligan", undef})
	return m
}
func officialSheet(t *testing.T, id string) content.Character {
	t.Helper()
	b, e := os.ReadFile("../../../../public/assets/packages/index.json")
	if e != nil {
		t.Fatal(e)
	}
	var doc content.PackageIndex
	if e = json.Unmarshal(b, &doc); e != nil {
		t.Fatal(e)
	}
	for _, c := range doc.Characters {
		if c.ID == id {
			return c
		}
	}
	t.Fatalf("missing %s", id)
	return content.Character{}
}
func persistedMatch(t *testing.T, m *Match) *Match {
	t.Helper()
	b, e := json.Marshal(m)
	if e != nil {
		t.Fatal(e)
	}
	var r Match
	if e = json.Unmarshal(b, &r); e != nil {
		t.Fatal(e)
	}
	return &r
}
func packageAnswer(t *testing.T, m *Match, ids ...string) json.RawMessage {
	t.Helper()
	if ids == nil {
		ids = []string{}
	}
	b, e := json.Marshal(map[string]any{"type": "PACKAGE_CHOOSE", "windowId": field(field(m.state, "skillPrompt"), "windowId"), "choices": ids})
	if e != nil {
		t.Fatal(e)
	}
	return b
}
func privateTestCard(id, suit, kind string) V {
	return object(pair{"id", id}, pair{"kind", kind}, pair{"rank", 5.}, pair{"suit", suit})
}
func TestPackageDyingContestResumesAndConcealsPrivateFrames(t *testing.T) {
	ch := officialSheet(t, "caiyp")
	ch.ID = "guest_rescuer"
	ch.Name = "测试角色"
	for _, tc := range []struct {
		name         string
		mine, theirs int
		healed       bool
	}{{"win-with-equipment", 2, 1, true}, {"tie", 1, 1, false}, {"loss", 0, 2, false}, {"zero", 0, 0, false}} {
		t.Run(tc.name, func(t *testing.T) {
			m := frozenTestMatch(t, ch)
			var s V = m.state
			for i, count := range []int{tc.mine, tc.theirs} {
				p := float64(i)
				hand := array()
				equips := object()
				if count > 0 {
					hand.values = append(hand.values, privateTestCard("hand-"+str(p), "spade", "sha"))
				}
				if count > 1 {
					setField(equips, "armor", privateTestCard("equip-"+str(p), "spade", "bagua"))
				}
				s = packagePlayer(s, p, "hand", hand)
				s = packagePlayer(s, p, "equips", equips)
			}
			s = packagePlayer(s, 2., "hp", 0.)
			s = packagePlayer(s, 2., "hand", array(privateTestCard("rescue", "heart", "tao")))
			s = object(spread{s}, pair{"phase", "dying"}, pair{"dying", object(pair{"source", 1.}, pair{"victim", 2.}, pair{"queue", array(2.)})})
			m.state = processDying(s).(*record)
			pr := field(m.state, "skillPrompt")
			if field(pr, "skill") != "yince" || field(pr, "type") != "package" || len(items(field(pr, "options"))) != 4 {
				t.Fatalf("wrong prompt %+v", plain(pr))
			}
			projections := m.PlayerView(1)
			wire, _ := json.Marshal(projections)
			var projected map[string]any
			_ = json.Unmarshal(wire, &projected)
			if projected["skillPrompt"] != nil || projected["packQueue"] != nil || projected["packResume"] != nil {
				t.Fatal("other seat sees private program")
			}
			miss := packageAnswer(t, m, "not-a-suit")
			if e := m.Act(0, miss); e == nil {
				t.Fatal("invalid suit accepted")
			}
			accepted := packageAnswer(t, m, "spade")
			if e := m.Act(1, accepted); e == nil {
				t.Fatal("other seat accepted")
			}
			r := persistedMatch(t, m)
			if e := r.Act(0, accepted); e != nil {
				t.Fatal(e)
			}
			if (number(r.Player(2, "hp")) == 1) != tc.healed {
				t.Fatalf("hp after contest %v", r.Player(2, "hp"))
			}
			if len(items(field(r.state, "discard"))) != tc.mine+tc.theirs {
				t.Fatalf("discarded %d", len(items(field(r.state, "discard"))))
			}
			if e := r.Act(0, accepted); e == nil {
				t.Fatal("duplicate decision accepted")
			}
		})
	}
}
func TestPackageGiftAndTurnRefill(t *testing.T) {
	ch := officialSheet(t, "caiyp")
	ch.ID = "guest_teacher"
	m := frozenTestMatch(t, ch)
	m.state = packagePlayer(m.state, 0., "hand", array()).(*record)
	incoming := array(privateTestCard("gift", "diamond", "shan"))
	m.state = settlePackages(receiveCards(m.state, 0., incoming)).(*record)
	if field(field(m.state, "skillPrompt"), "kind") != "cards" {
		t.Fatalf("missing gift prompt: %+v", plain(field(m.state, "skillPrompt")))
	}
	if e := m.Act(0, packageAnswer(t, m, "gift")); e != nil {
		t.Fatal(e)
	}
	r := persistedMatch(t, m)
	before := len(items(field(field(field(r.state, "players"), 1.), "hand")))
	if field(field(r.state, "skillPrompt"), "kind") != "target" {
		t.Fatal("target missing")
	}
	if e := r.Act(0, packageAnswer(t, r, "1")); e != nil {
		t.Fatal(e)
	}
	if got := len(items(field(field(field(r.state, "players"), 1.), "hand"))); got != before+1 {
		t.Fatalf("recipient has %d cards", got)
	}
	r.state = settlePackages(queuePackage(r.state, "turn.end", 1.)).(*record)
	p := field(field(r.state, "players"), 0.)
	if len(items(realHand(p))) != idx(field(p, "maxHp")) {
		t.Fatalf("refill failed: %v", plain(realHand(p)))
	}
}
func TestPackageAwakeningFrozenAcrossCatalogChange(t *testing.T) {
	ch := officialSheet(t, "lanping")
	ch.ID = "guest_actor"
	m := frozenTestMatch(t, ch)
	m.state = packagePlayer(m.state, 0., "turns", 3.).(*record)
	m.state = beginPlay(m.state).(*record)
	if field(field(m.state, "skillPrompt"), "skill") != "fenggong" {
		t.Fatalf("awakening missing %+v", plain(field(m.state, "skillPrompt")))
	}
	var filtered []content.Skill
	for _, sk := range ch.Skills {
		if sk.ID != "fenggong" {
			filtered = append(filtered, sk)
		}
	}
	ch.Skills = filtered
	other := frozenTestMatch(t, ch)
	other.state = packagePlayer(other.state, 0., "turns", 3.).(*record)
	other.state = beginPlay(other.state).(*record)
	if field(field(other.state, "skillPrompt"), "skill") == "fenggong" {
		t.Fatal("removed awakening still fired")
	}
	r := persistedMatch(t, m)
	if e := r.Act(0, packageAnswer(t, r, "health", "defend")); e != nil {
		t.Fatal(e)
	}
	pl := field(field(r.state, "players"), 0.)
	if formOf(pl) != true || field(field(pl, "packLevels"), "weian") != 2. || xiguActive(pl) {
		t.Fatal("choice or persistent skill change was lost")
	}
}
func TestCustomActivePackageFindsActionsAndRejectsRepeat(t *testing.T) {
	ch := content.Character{ID: "eighteenth", Name: "第十八名", HP: 2, MaxHP: 3, Skills: []content.Skill{{ID: "aid", Name: "援助", Program: json.RawMessage(`{"triggers":[{"event":"active","effects":[{"op":"choose","kind":"target","save":"friend","optional":true},{"op":"gainArmor","target":"$var.friend","amount":2}]}]}`)}}}
	m := frozenTestMatch(t, ch)
	cmd := json.RawMessage(`{"type":"PACKAGE_USE","playerId":0,"skillId":"aid"}`)
	if len(items(packageActions(m.state, 0.))) != 1 {
		t.Fatal("not available")
	}
	if err := m.Act(0, cmd); err != nil {
		t.Fatal(err)
	}
	if err := m.Act(0, packageAnswer(t, m)); err != nil {
		t.Fatal(err)
	}
	if err := m.Act(0, cmd); err != nil {
		t.Fatal(err)
	}
	if err := m.Act(0, packageAnswer(t, m, "2")); err != nil {
		t.Fatal(err)
	}
	if m.Player(2, "armorPoints") != 2. || len(items(packageActions(m.state, 0.))) != 0 {
		t.Fatal("active effect or usage limit missing")
	}
}
