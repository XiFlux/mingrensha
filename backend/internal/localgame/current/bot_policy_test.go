package current

import (
	"encoding/json"
	"mingrensha/backend/internal/content"
	"testing"
)

func TestBotPlaysPublishedCardEffectsOnFirstStep(t *testing.T) {
	for _, tc := range []struct {
		name, kind, template, pending string
		targeted                      bool
	}{
		{"peach_attacks_one_of_two_legal_targets", "tao", "sha", "sha", true},
		{"standard_peach_heals", "tao", "tao", "tao", false},
		{"peach_draws", "tao", "wuzhong", "wuzhong", false},
		{"slash_heals", "sha", "tao", "tao", false},
		{"duel_draws", "juedou", "wuzhong", "wuzhong", false},
		{"peach_starts_a_duel", "tao", "juedou", "duel", true},
		{"peach_starts_a_group_response", "tao", "nanman", "aoe", false},
		{"peach_steals", "tao", "shun", "take", true},
		{"peach_discards_a_target_card", "tao", "chai", "take", true},
		{"peach_equips", "tao", "mauser", "", false},
		{"peach_boosts_an_available_attack", "tao", "jiu", "jiu", false},
		{"standard_assassination", "ansha", "ansha", "ansha", true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			m := botPublishedRulesMatch(t, tc.kind, tc.template)
			card := combatCard("fixture", tc.kind)
			p := combatPlayer(m, 0)
			hand := array(card)
			if tc.pending == "jiu" {
				hand.values = append(hand.values, combatCard("next-attack", "sha"))
			}
			setField(p, "hand", hand)
			legal := legalTargets(m.state, 0., card)
			if tc.targeted && len(items(legal)) != 2 {
				t.Fatal("fixture must provide exactly two legal targets", plain(legal))
			}
			action := aiDecide(m.state)
			target := field(action, "target")
			if field(action, "type") != "AI_PLAY" || field(action, "cardId") != "fixture" ||
				(tc.targeted && !truth(method(legal, "includes", target))) || (!tc.targeted && !missing(target)) {
				t.Fatalf("unexpected first bot action %+v", plain(action))
			}
			if changed, err := m.Advance(true, nil); err != nil || !changed || truth(playableCard(m.state, 0., "fixture")) {
				t.Fatal("the first bot action failed to commit its card", err)
			}
			if tc.pending != "" && (m.Phase() != "resolving" || field(field(m.state, "pending"), "type") != tc.pending) {
				t.Fatalf("expected %s resolution, got %s %+v", tc.pending, m.Phase(), plain(field(m.state, "pending")))
			}
			combatAdvance(t, m)
			if m.Phase() != "play" {
				t.Fatal("bot did not complete resolution", m.Phase())
			}
			switch tc.pending {
			case "sha", "duel", "ansha":
				if m.Player(idx(target), "hp") != 3. || m.Player(0, "hp") != 2. {
					t.Fatal("published attack did not damage the chosen seat")
				}
			case "tao":
				if m.Player(0, "hp") != 3. {
					t.Fatal("published heal did not resolve")
				}
			case "wuzhong":
				if len(items(field(combatPlayer(m, 0), "hand"))) != 2 {
					t.Fatal("published draw did not resolve")
				}
			case "aoe":
				if m.Player(1, "hp") != 3. || m.Player(2, "hp") != 3. {
					t.Fatal("published group effect did not reach both foes")
				}
			case "take":
				wantHand := 0
				if tc.template == "shun" {
					wantHand = 1
				}
				if len(items(field(combatPlayer(m, 0), "hand"))) != wantHand || len(items(field(combatPlayer(m, idx(target)), "hand"))) != 0 {
					t.Fatal("published target card move did not resolve")
				}
			case "jiu":
				if m.Player(0, "drunk") != 1. {
					t.Fatal("published drink did not resolve")
				}
			default:
				if field(field(field(combatPlayer(m, 0), "equips"), "weapon"), "id") != "fixture" || attackRange(m.state, 0.) != 3. {
					t.Fatal("published equipment did not enter the new slot or grant range")
				}
			}
		})
	}
}

func TestBotEndsTurnWhenPublishedAttackHasOnlyAlliedTargets(t *testing.T) {
	m := botPublishedRulesMatch(t, "tao", "sha")
	setField(m.state, "turn", 1.)
	// Put the landlord out of range with a distance-increasing mount.
	setField(combatPlayer(m, 0), "equips", object(pair{"plus", combatCard("mount", "car")}))
	setField(combatPlayer(m, 1), "hand", array(combatCard("blocked-peach", "tao")))
	action := aiDecide(m.state)
	if field(action, "type") != "END_TURN" {
		t.Fatalf("bot attempted a blocked or allied attack: %+v", plain(action))
	}
	if changed, err := m.Advance(true, nil); err != nil || !changed || m.Turn() == 1 {
		t.Fatal("bot did not move on from a hand with no worthwhile play", err)
	}
}

func botPublishedRulesMatch(t *testing.T, kind, template string) *Match {
	t.Helper()
	base := clone(standardBase)
	effects, cards := field(base, "effects"), field(base, "cards")
	effect := clone(field(effects, template))
	setField(effects, kind, effect)
	setField(field(cards, kind), "needsTarget", truth(field(effect, "needsTarget")))
	if field(effect, "use") == "equip" {
		setField(field(cards, kind), "equip", clone(field(field(cards, template), "equip")))
		setField(field(cards, kind), "type", "装备牌")
	}
	baseRaw, err := encodeValue(base)
	if err != nil {
		t.Fatal(err)
	}
	ids := []string{"fixture_landlord", "fixture_farmer_one", "fixture_farmer_two"}
	var rows []content.Character
	for _, id := range ids {
		rows = append(rows, content.Character{ID: id, Name: id, HP: 4, MaxHP: 4})
	}
	release, err := json.Marshal(map[string]any{"id": "published-bot-rules", "characters": rows, "baseRules": baseRaw})
	if err != nil {
		t.Fatal(err)
	}
	m, err := NewMatchWithCatalog("landlord3", 117, ids, nil, []int{}, release, baseRaw)
	if err != nil {
		t.Fatal(err)
	}
	m.state = object(spread{m.state}, pair{"turn", 0.}, pair{"phase", "play"}, pair{"pending", nil}, pair{"mulligan", nil})
	for seat, p := range items(field(m.state, "players")) {
		setField(p, "hp", 4.)
		setField(p, "maxHp", 4.)
		setField(p, "hand", array(combatCard(str(seat), "jiu")))
	}
	setField(combatPlayer(m, 0), "hp", 2.)
	return m
}
