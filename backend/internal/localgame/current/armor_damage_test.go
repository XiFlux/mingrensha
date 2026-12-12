package current

import (
	"reflect"
	"testing"
)

func TestArmorDamageCountsAppliedPointsOnce(t *testing.T) {
	for _, tc := range []struct {
		name                       string
		armor, amount, spent, lost float64
	}{
		{"armor left", 3, 2, 2, 0},
		{"last armor", 2, 2, 2, 0},
		{"mixed", 1, 2, 1, 1},
		{"no armor", 0, 2, 0, 2},
		{"zero", 2, 0, 0, 0},
		{"prevented", 2, 2, 0, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			m := combatFixture(t, "majin")
			combatHealth(m, 3, 3)
			setField(combatPlayer(m, 0), "armorPoints", tc.armor)
			if tc.name == "prevented" {
				p := combatPlayer(m, 0)
				setField(field(field(p, "packSheet"), "capabilities"), "single-damage-guard", "guard_test")
				setField(p, "packMarks", object(pair{packageMarkKey(p, "guard_test", "guard"), 1.}))
			}
			for seat, event := range []string{"damage.received", "damage.dealt"} {
				sheet := field(combatPlayer(m, seat), "packSheet")
				trigger := object(pair{"event", event}, pair{"effects", array(
					object(pair{"op", "mark"}, pair{"key", "events"}),
					object(pair{"op", "draw"}, pair{"amount", "$event.amount"}),
				)})
				skill := object(pair{"id", "record_damage"}, pair{"program", object(pair{"triggers", array(trigger)})})
				setField(sheet, "skills", array(spread{field(sheet, "skills")}, skill))
			}
			setField(m.state, "packSubscriptions", buildSubscriptions(field(m.state, "players")))
			hurtVolley(t, m, tc.amount)
			if m.Player(0, "hp") != 3.-tc.lost || m.Player(0, "armorPoints") != tc.armor-tc.spent ||
				len(items(field(m.state, "healthLossCues"))) != int(tc.lost) {
				t.Fatalf("hp=%v armor=%v loss cues=%v", m.Player(0, "hp"), m.Player(0, "armorPoints"), plain(field(m.state, "healthLossCues")))
			}
			total := tc.spent + tc.lost
			st := statsOf(m.state)
			if field(field(st, "dmg"), 1.) != total {
				t.Fatalf("wrong damage, want %.0f: %v", total, plain(st))
			}
			for seat := 0; seat <= 1; seat++ {
				p := combatPlayer(m, seat)
				events := packField(field(p, "packMarks"), packageMarkKey(p, "record_damage", "events"), 0.)
				if events != min(1., total) || len(items(field(p, "hand"))) != int(total) {
					t.Fatalf("seat %d received %v events, hand %v", seat, events, plain(field(p, "hand")))
				}
			}
			last := field(field(st, "lastHit"), 0.)
			if total == 0 && truth(last) || total > 0 && (field(last, "source") != 1. || field(last, "amount") != total) {
				t.Fatalf("wrong last hit: %v", plain(last))
			}
			if (tc.lost > 0) != (field(combatFrame(m.state), "stage") == "offer") {
				t.Fatal("a full-health Majin cannot launch a volley for zero missing HP")
			}
		})
	}
}

func TestArmorDamageOffersVolleyToWoundedOwner(t *testing.T) {
	m := combatFixture(t, "majin")
	combatHealth(m, 2, 3)
	setField(combatPlayer(m, 0), "armorPoints", 3.)
	hurtVolley(t, m, 2)
	m = persistedMatch(t, m)
	if m.Player(0, "hp") != 2. || m.Player(0, "armorPoints") != 1. ||
		field(publicVolleyCharge(m.state), "count") != 1. || !reflect.DeepEqual(combatOptions(m), []V{"launch"}) {
		t.Fatalf("wounded player should get one shot after two armor points were spent: %v", plain(publicVolleyCharge(m.state)))
	}
	chooseCombat(t, m, "launch")
	chooseCombat(t, m, "1")
	if !missing(combatFrame(m.state)) || m.Player(1, "hp") != 19. || len(testFireballs(m)) != 1 {
		t.Fatal("volley must use missing HP and resolve once")
	}
}

func TestArmorRemovalWithoutDamageDoesNotOfferVolley(t *testing.T) {
	m := combatFixture(t, "majin")
	combatHealth(m, 2, 3)
	setField(combatPlayer(m, 0), "armorPoints", 1.)
	m.state = settlePackages(enforceSnow(packagePlayer(m.state, 0., "armorPoints", 0.), m.state)).(*record)
	if !missing(combatFrame(m.state)) || truth(field(m.state, "hurt")) || truth(field(field(statsOf(m.state), "lastHit"), 0.)) {
		t.Fatal("non-damage armor loss created a damage event")
	}
}

func TestArmorDamageDepletionInksBeforeDonation(t *testing.T) {
	for _, hp := range []float64{2., 3.} {
		m := combatFixture(t, "tokugawa_gashuin")
		combatHealth(m, hp, 3)
		setField(combatPlayer(m, 0), "armorPoints", 1.)
		setField(combatPlayer(m, 0), "hand", array(combatCard("new-ink", "shan")))
		hurtVolley(t, m, 1)
		if field(field(field(combatPlayer(m, 0), "hand"), 0.), "ink") != true || m.Player(0, "hp") != hp {
			t.Fatal("snow must keep the ink created by this same hit")
		}
		if hp == 3. {
			if m.Phase() != "play" || truth(field(m.state, "skillPrompt")) {
				t.Fatal("no zero-value armor donation at full HP")
			}
			continue
		}
		if field(field(m.state, "skillPrompt"), "skill") != "yuxue" {
			t.Fatal("lost the donation choice after spending the last armor point")
		}
		chooseCombat(t, m, "1")
		if m.Player(1, "armorPoints") != 1. || m.Phase() != "play" {
			t.Fatal("wounded owner did not donate one armor")
		}
	}
}

func TestArmorDamageCountsOnlyResolvedPointsAcrossRescue(t *testing.T) {
	for _, tc := range []struct {
		name   string
		rescue bool
		damage float64
	}{
		{"dies on second point", false, 2.},
		{"survives all three", true, 3.},
	} {
		t.Run(tc.name, func(t *testing.T) {
			m := combatFixture(t, "majin")
			combatHealth(m, 1, 3)
			setField(m.state, "turn", 1.)
			setField(combatPlayer(m, 0), "armorPoints", 1.)
			setField(combatPlayer(m, 1), "drunk", 2.)
			setField(combatPlayer(m, 1), "hand", array(combatCard("slash", "sha")))
			if tc.rescue {
				setField(combatPlayer(m, 2), "hand", array(combatCard("save1", "tao"), combatCard("save2", "tao")))
			}
			if err := m.ActWithSelection(1, []byte(`{"type":"PLAY"}`), &LocalSelection{"slash", []int{0}}); err != nil {
				t.Fatal(err)
			}
			combatAdvance(t, m)
			combatAct(t, m, 0, []byte(`{"type":"GIVE_UP"}`))
			if tc.rescue {
				for _, id := range []string{"save1", "save2"} {
					m = persistedMatch(t, m)
					if m.Phase() != "dying" || m.Owner() != 2 || !missing(combatFrame(m.state)) {
						t.Fatal("resolve rescue before offering any volleys")
					}
					combatAct(t, m, 2, []byte(`{"type":"DYING_SAVE","cardId":"`+id+`"}`))
				}
				if m.Player(0, "hp") != 1. || len(items(field(m.state, "combatStack"))) != 1 {
					t.Fatal("surviving owner should get exactly one volley after the hit")
				}
			}
			if m.Player(0, "alive") != tc.rescue || field(field(statsOf(m.state), "dmg"), 1.) != tc.damage {
				t.Fatalf("wrong survival or damage: hp=%v stats=%v", m.Player(0, "hp"), plain(statsOf(m.state)))
			}
		})
	}
}

func TestArmorDamageRevealsInkAndTriggersBackpack(t *testing.T) {
	m := combatFixture(t, "majin")
	combatHealth(m, 3, 3)
	owner := combatPlayer(m, 0)
	setField(owner, "armorPoints", 2.)
	setField(owner, "hand", array(object(spread{combatCard("hidden", "shan")}, pair{"ink", true})))
	setField(owner, "equips", object(pair{"armor", combatCard("bag", "shinjibag")}))
	setField(combatPlayer(m, 1), "hand", array(combatCard("attacker", "sha")))
	hurtVolley(t, m, 1)
	if truth(field(field(field(combatPlayer(m, 0), "hand"), 0.), "ink")) ||
		!truth(field(field(field(combatPlayer(m, 1), "hand"), 0.), "ink")) {
		t.Fatal("the armored hit must reveal old ink and trigger one backpack effect")
	}
}
