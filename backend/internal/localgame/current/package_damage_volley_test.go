package current

import (
	"reflect"
	"testing"
)

func hurtVolley(t *testing.T, m *Match, amount float64) {
	t.Helper()
	m.state = settlePackages(damage(m.state, 0., amount, 1.)).(*record)
	combatAdvance(t, m)
}

func testFireballs(m *Match) [][2]V {
	var balls [][2]V
	for _, cue := range items(field(m.state, "boardCues")) {
		if field(cue, "kind") == "volley-projectile" {
			balls = append(balls, [2]V{field(cue, "target"), field(cue, "amount")})
		}
	}
	return balls
}

func TestVolleyRequiresActualDamageAndPositiveMissingHealth(t *testing.T) {
	ch := officialSheet(t, "majin")
	if ch.HP != 3 || ch.MaxHP != 3 || ch.InitialArmor != 1 || ch.Faction != "9-314" {
		t.Fatalf("wrong opening sheet: %+v", ch)
	}
	for _, scenario := range []string{"armor", "guard", "HP loss", "rescued to full", "dies before offer"} {
		t.Run(scenario, func(t *testing.T) {
			m := combatFixture(t, "majin")
			combatHealth(m, 2, 3)
			p := combatPlayer(m, 0)
			switch scenario {
			case "armor":
				combatHealth(m, 3, 3)
				setField(p, "armorPoints", 2.)
				hurtVolley(t, m, 2)
				if m.Player(0, "armorPoints") != 0. || m.Player(0, "hp") != 3. {
					t.Fatal("armor must absorb the entire hit")
				}
			case "guard":
				setField(field(field(p, "packSheet"), "capabilities"), "single-damage-guard", "guard_test")
				setField(p, "packMarks", object(pair{packageMarkKey(p, "guard_test", "guard"), 1.}))
				hurtVolley(t, m, 2)
				if m.Player(0, "hp") != 2. || guardCount(m.state) != 0. {
					t.Fatal("guard must prevent the entire hit")
				}
			case "HP loss":
				frame := object(pair{"owner", 0.}, pair{"event", object(pair{"id", 1.})})
				s, _ := doPackageEffect(m.state, frame, object(pair{"op", "loseHP"}, pair{"amount", 1.}))
				m.state = settlePackages(s).(*record)
				if m.Player(0, "hp") != 1. {
					t.Fatal("fixture did not lose HP")
				}
			case "rescued to full":
				combatHealth(m, 1, 1)
				setField(p, "hand", array(combatCard("peach", "tao")))
				hurtVolley(t, m, 1)
				combatAct(t, m, 0, []byte(`{"type":"DYING_SAVE","cardId":"peach"}`))
				if m.Player(0, "alive") != true || m.Player(0, "hp") != 1. {
					t.Fatal("fixture did not recover to full health")
				}
			case "dies before offer":
				combatHealth(m, 1, 3)
				hurtVolley(t, m, 1)
				if m.Player(0, "alive") != false {
					t.Fatal("fixture did not die")
				}
			}
			if !missing(combatFrame(m.state)) || len(testFireballs(m)) != 0 {
				t.Fatal("volley opened without damage to a surviving, wounded owner")
			}
		})
	}
}

func TestVolleyOffersAfterDyingAndAfterDamageSubscriptions(t *testing.T) {
	m := combatFixture(t, "majin")
	combatHealth(m, 1, 3)
	setField(combatPlayer(m, 1), "hand", array(combatCard("peach", "tao")))
	hurtVolley(t, m, 1)
	if m.Phase() != "dying" || m.Owner() != 1 || !missing(combatFrame(m.state)) {
		t.Fatal("the rescue window must precede the volley")
	}
	m = persistedMatch(t, m)
	combatAct(t, m, 1, []byte(`{"type":"DYING_SAVE","cardId":"peach"}`))
	offer := field(m.state, "skillPrompt")
	if m.Owner() != 0 || field(offer, "optional") != true || !reflect.DeepEqual(combatOptions(m), []V{"launch"}) {
		t.Fatal("survivor at one HP did not get the activation")
	}
	m = persistedMatch(t, m)
	chooseCombat(t, m)
	if len(testFireballs(m)) != 0 || !missing(combatFrame(m.state)) {
		t.Fatal("declining the optional activation fired a ball")
	}

	m = combatFixture(t, "majin")
	p := combatPlayer(m, 0)
	sk := object(pair{"id", "recovery"}, pair{"name", "recovery"}, pair{"program", object(pair{"triggers", array(
		object(pair{"event", "damage.received"}, pair{"effects", array(object(pair{"op", "recover"}, pair{"amount", 1.}))}),
	)})})
	sheet := field(p, "packSheet")
	setField(sheet, "skills", array(spread{field(sheet, "skills")}, sk))
	setField(m.state, "packSubscriptions", buildSubscriptions(field(m.state, "players")))
	combatHealth(m, 3, 3)
	hurtVolley(t, m, 1)
	if !missing(combatFrame(m.state)) || m.Player(0, "hp") != 3. {
		t.Fatal("must recheck missing HP after other effects of the same damage")
	}
}

func TestPublicVolleyCharge(t *testing.T) {
	m := combatFixture(t, "majin")
	check := func(want any) {
		t.Helper()
		for seat := 0; seat < 3; seat++ {
			view := m.PlayerView(seat).(map[string]any)
			if got := view["publicVolleyCharge"]; !reflect.DeepEqual(got, want) {
				t.Fatalf("seat %d charge = %#v, want %#v", seat, got, want)
			}
			assertCombatPrivate(t, m, seat)
		}
	}
	check(nil)
	combatHealth(m, 4, 5)
	hurtVolley(t, m, 1)
	check(map[string]any{"pid": 0., "count": 2., "damage": 2., "random": false, "stage": "offer"})
	chooseCombat(t, m, "launch")
	chooseCombat(t, m, "1")
	m = persistedMatch(t, m)
	check(map[string]any{"pid": 0., "count": 1., "damage": 2., "random": false, "stage": "aim"})
	chooseCombat(t, m, "2")
	check(nil)
}

func TestVolleyLocksCountPowerAndControlAndRecordsBlockedHit(t *testing.T) {
	m := combatFixture(t, "majin")
	combatHealth(m, 4, 5)
	setField(combatPlayer(m, 1), "armorPoints", 3.)
	hurtVolley(t, m, 1)
	chooseCombat(t, m, "launch")
	if !reflect.DeepEqual(combatOptions(m), []V{"0", "1", "2"}) {
		t.Fatal("first candidates should include the caster")
	}
	first := packageAnswer(t, m, "1")
	chooseCombat(t, m, "1")
	if !reflect.DeepEqual(combatOptions(m), []V{"0", "2"}) || m.Player(1, "hp") != 20. || m.Player(1, "armorPoints") != 1. {
		t.Fatal("fully armored target must nevertheless count as hit")
	}
	// Change the maker's HP during the volley. Both the amount and the ability
	// to pick a target are frozen from confirmation, as is the spent count.
	combatHealth(m, 1, 8)
	assertCombatPrivate(t, m, 2)
	before := field(field(m.state, "skillPrompt"), "windowId")
	m = persistedMatch(t, m)
	if m.Act(0, first) == nil || m.Act(0, packageAnswer(t, m, "1")) == nil ||
		m.Act(2, packageAnswer(t, m, "2")) == nil || field(field(m.state, "skillPrompt"), "windowId") != before {
		t.Fatal("stale window, already struck target or other seat was accepted")
	}
	chooseCombat(t, m, "2")
	if got := testFireballs(m); !reflect.DeepEqual(got, [][2]V{{1., 2.}, {2., 2.}}) || m.Player(2, "hp") != 18. ||
		field(field(field(statsOf(m.state), "lastHit"), 2.), "source") != 0. || !missing(combatFrame(m.state)) {
		t.Fatalf("wrong locked values or source: %v", got)
	}
}

func TestVolleyRepeatsOnlyAfterEverySurvivor(t *testing.T) {
	m := combatFixture(t, "majin")
	combatHealth(m, 6, 9)
	hurtVolley(t, m, 1)
	setField(combatPlayer(m, 0), "armorPoints", 10.)
	chooseCombat(t, m, "launch")
	chooseCombat(t, m, "1")
	if !reflect.DeepEqual(combatOptions(m), []V{"0", "2"}) {
		t.Fatal("target repeats before all living seats are chosen")
	}
	chooseCombat(t, m, "0")
	chooseCombat(t, m) // Decline the nested volley triggered by damage to armor.
	if !reflect.DeepEqual(combatOptions(m), []V{"2"}) {
		t.Fatal("self was not marked as hit")
	}
	chooseCombat(t, m, "2")
	if !reflect.DeepEqual(combatOptions(m), []V{"0", "1", "2"}) {
		t.Fatal("after every living seat has been hit all are eligible again")
	}
	chooseCombat(t, m, "1")
	if got := testFireballs(m); !reflect.DeepEqual(got, [][2]V{{1., 4.}, {0., 4.}, {2., 4.}, {1., 4.}}) {
		t.Fatalf("wrong shots: %v", got)
	}
}

func TestVolleySelfDamageNestsLIFOAcrossReload(t *testing.T) {
	m := combatFixture(t, "majin")
	combatHealth(m, 7, 8)
	hurtVolley(t, m, 1)
	chooseCombat(t, m, "launch")
	chooseCombat(t, m, "0")
	if len(items(field(m.state, "combatStack"))) != 2 || field(field(m.state, "skillPrompt"), "optional") != true {
		t.Fatal("self damage must open a fresh optional activation")
	}
	assertCombatPrivate(t, m, 1)
	m = persistedMatch(t, m)
	chooseCombat(t, m, "launch")
	if !reflect.DeepEqual(combatOptions(m), []V{"0", "1", "2"}) {
		t.Fatal("child inherited the parent's hit list")
	}
	chooseCombat(t, m, "1")
	m = persistedMatch(t, m)
	chooseCombat(t, m, "2")
	setField(combatPlayer(m, 0), "armorPoints", 4.)
	chooseCombat(t, m, "0")
	m = persistedMatch(t, m)
	if len(items(field(m.state, "combatStack"))) != 3 || !reflect.DeepEqual(combatOptions(m), []V{"launch"}) {
		t.Fatal("an armored self hit must offer a third independent volley")
	}
	chooseCombat(t, m)
	chooseCombat(t, m, "1")
	if !reflect.DeepEqual(combatOptions(m), []V{"1", "2"}) || len(items(field(m.state, "combatStack"))) != 1 {
		t.Fatal("parent did not resume with its independent cursor and hit list")
	}
	chooseCombat(t, m, "2")
	if got := testFireballs(m); !reflect.DeepEqual(got, [][2]V{{0., 2.}, {1., 4.}, {2., 4.}, {0., 4.}, {1., 4.}, {2., 2.}}) ||
		!missing(combatFrame(m.state)) {
		t.Fatalf("wrong nested shot sequence: %v", got)
	}
}

func TestVolleyRandomIsDeterministicAndUsesFreshLivingTargets(t *testing.T) {
	m := combatFixture(t, "majin")
	combatHealth(m, 2, 3)
	hurtVolley(t, m, 1)
	// Armor keeps the caster alive if a random shot hits them.
	setField(combatPlayer(m, 0), "armorPoints", 2.)
	copy := persistedMatch(t, m)
	previousRNG := field(m.state, "rng")
	chooseCombat(t, m, "launch")
	chooseCombat(t, copy, "launch")
	for _, game := range []*Match{m, copy} {
		if field(combatFrame(game.state), "stage") == "offer" {
			chooseCombat(t, game)
		}
	}
	a, b := testFireballs(m), testFireballs(copy)
	if len(a) != 2 || a[0][0] == a[1][0] || a[0][1] != 2. || !reflect.DeepEqual(a, b) ||
		field(m.state, "rng") == previousRNG || field(m.state, "rng") != field(copy.state, "rng") {
		t.Fatalf("random volleys diverged after reload or repeated: %v vs %v", a, b)
	}
}

func TestVolleyStopsOnDeathOrEndAndResumesInterruptedCard(t *testing.T) {
	for _, scenario := range []string{"self death", "surrender", "interrupted AOE", "terminal target"} {
		t.Run(scenario, func(t *testing.T) {
			m := combatFixture(t, "majin")
			combatHealth(m, 4, 5)
			if scenario == "interrupted AOE" {
				// Resume the exact remainder of another player's native AOE.
				setField(m.state, "turn", 1.)
				setField(m.state, "pending", object(pair{"type", "aoe"}, pair{"source", 1.}, pair{"kind", "nanman"}, pair{"queue", array(2.)}))
			}
			hurtVolley(t, m, 1)
			chooseCombat(t, m, "launch")
			switch scenario {
			case "self death":
				combatHealth(m, 1, 5)
				chooseCombat(t, m, "0")
				if len(testFireballs(m)) != 1 || m.Player(0, "alive") != false {
					t.Fatal("remaining shots continued after self death")
				}
			case "surrender":
				m.Surrender(str(m.Player(0, "team")))
				if m.Phase() != "over" || len(testFireballs(m)) != 0 {
					t.Fatal("surrender should immediately terminate the launch")
				}
			case "interrupted AOE":
				chooseCombat(t, m, "1")
				m = persistedMatch(t, m)
				chooseCombat(t, m, "2")
				if m.Phase() != "respond" || m.Owner() != 2 || field(field(m.state, "pending"), "source") != 1. {
					t.Fatal("the original attack is not resumed")
				}
				combatAct(t, m, 2, []byte(`{"type":"GIVE_UP"}`))
				if m.Player(2, "hp") != 17. {
					t.Fatal("the original AOE did not apply after the volley")
				}
			case "terminal target":
				setField(combatPlayer(m, 1), "hp", 1.)
				setField(combatPlayer(m, 1), "team", "landlord")
				setField(combatPlayer(m, 0), "team", "farmers")
				setField(combatPlayer(m, 2), "team", "farmers")
				chooseCombat(t, m, "1")
				if m.Phase() != "over" || len(testFireballs(m)) != 1 {
					t.Fatal("the terminal hit must cancel unused balls")
				}
			}
			if !missing(combatFrame(m.state)) {
				t.Fatal("completed or terminal match retained the volley stack")
			}
		})
	}
}
