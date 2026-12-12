package current

import (
	"encoding/json"
	"testing"

	"mingrensha/backend/internal/content"
)

func TestOnlineXiguAreaResponse(t *testing.T) {
	seats := []string{"caiyp", "daili", "lanping"}
	published := []content.Character{officialSheet(t, seats[0]), officialSheet(t, seats[1]), officialSheet(t, seats[2])}
	for _, catalog := range []struct {
		name string
		rows []content.Character
	}{{"legacy", content.BuiltinSalonCharacters()}, {"published", published}} {
		for _, card := range []struct{ kind, response string }{{"nanman", "sha"}, {"wanjian", "shan"}} {
			t.Run(catalog.name+"/"+card.kind, func(t *testing.T) {
				raw, err := json.Marshal(catalog.rows)
				if err != nil {
					t.Fatal(err)
				}
				m, err := NewMatchWithCatalog("landlord3", 117, seats, nil, []int{0, 1, 2}, raw, nil)
				if err != nil {
					t.Fatal(err)
				}
				setField(m.state, "turn", 0.)
				setField(m.state, "phase", "play")
				setField(m.state, "mulligan", nil)
				players := items(field(m.state, "players"))
				setField(players[0], "hand", array(privateTestCard("area", "spade", card.kind)))
				setField(players[1], "hand", array(privateTestCard("reply", "club", card.response)))
				setField(players[2], "hand", array())
				setField(players[2], "hp", 1.)
				if err := m.ActWithSelection(0, []byte(`{"type":"PLAY"}`), &LocalSelection{"area", []int{}}); err != nil {
					t.Fatal(err)
				}
				advance := func() {
					t.Helper()
					for i := 0; m.Phase() == "resolving"; i++ {
						if i >= 24 {
							t.Fatal("area attack did not settle")
						}
						if changed, err := m.Advance(false, nil); err != nil || !changed {
							t.Fatal("could not resolve area attack", err)
						}
					}
				}
				advance()
				if m.Owner() != 1 || m.Phase() != "respond" {
					t.Fatalf("Dai Li must respond first, phase=%s seat=%d", m.Phase(), m.Owner())
				}
				m = persistedMatch(t, m)
				if err := m.Act(1, []byte(`{"type":"RESPOND","cardId":"reply"}`)); err != nil {
					t.Fatal(err)
				}
				advance()
				if m.Phase() != "play" || m.Turn() != 0 || m.Player(2, "hp") != 1. || m.Player(2, "alive") != true {
					t.Fatalf("Xigu must skip Lan Ping and return play to Cai Yuanpei, phase=%s seat=%d hp=%v", m.Phase(), m.Owner(), m.Player(2, "hp"))
				}
				if err := m.Act(2, []byte(`{"type":"GIVE_UP"}`)); err == nil {
					t.Fatal("Lan Ping must not be able to pass a nonexistent response")
				}
			})
		}
	}
}

func TestXiguOnlyExcludesWhileSkillIsActive(t *testing.T) {
	for _, c := range append(content.BuiltinSalonCharacters(), officialSheet(t, "lanping")) {
		if c.ID != "lanping" {
			continue
		}
		sheet := packageSheet(fromWire(c))
		player := object(pair{"charId", "lanping"}, pair{"packSheet", sheet})
		if excludesCard(player, "sha") || excludesCard(player, "juedou") {
			t.Fatal("Xigu excluded a single-target card")
		}
		for _, state := range []*record{
			object(spread{player}, pair{"skillsDisabled", true}),
			object(spread{player}, pair{"packEnabled", object(pair{"xigu", false})}),
			object(spread{player}, pair{"packSuspended", object(pair{"xigu", true})}),
		} {
			if excludesCard(state, "nanman") || excludesCard(state, "wanjian") {
				t.Fatal("inactive Xigu still excluded an area attack")
			}
		}
		if ownsMechanic(player, "out-of-turn-dodge") {
			setField(player, "lp", object(pair{"awakened", true}, pair{"xigu", false}))
			if excludesCard(player, "nanman") || excludesCard(player, "wanjian") {
				t.Fatal("legacy awakened player kept Xigu")
			}
		}
	}
}

func TestXiguRechecksQueuedAndRestoredAreaTargets(t *testing.T) {
	for _, tc := range []struct {
		name               string
		savedAsk, disabled bool
	}{
		{"queued", false, false},
		{"restored response", true, false},
		{"lost skill", false, true},
		{"restored after skill loss", true, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			m := combatFixture(t, "lanping")
			combatHealth(m, 1, 3)
			if tc.disabled {
				setField(combatPlayer(m, 0), "packEnabled", object(pair{"xigu", false}))
			}
			setField(m.state, "turn", 2.)
			setField(m.state, "phase", "resolving")
			pending := object(pair{"type", "aoe"}, pair{"kind", "nanman"}, pair{"source", 2.}, pair{"queue", array(0., 1.)})
			setField(m.state, "pending", pending)
			if tc.savedAsk {
				setField(pending, "queue", array(1.))
				m.state = askHuman(m.state, pending, "sha", "帮派火并", 0.).(*record)
				if !tc.disabled {
					// A late timeout or a stale UI may still submit the prompt's old action.
					next := reducer(m.state, object(pair{"type", "GIVE_UP"}))
					if p := field(field(next, "players"), 0.); field(p, "hp") != 1. || !truth(field(p, "alive")) {
						t.Fatal("stale pass killed a player excluded from this group attack")
					}
				}
			}
			m = persistedMatch(t, m)
			combatAdvance(t, m)
			if tc.disabled {
				if m.Phase() != "respond" || m.Owner() != 0 {
					t.Fatal("a player who has lost Xigu must be allowed to respond")
				}
				return
			}
			if m.Phase() != "respond" || m.Owner() != 1 || m.Player(0, "hp") != 1. || m.Player(0, "alive") != true {
				t.Fatalf("must skip Lan Ping and ask the next seat, phase=%s owner=%d", m.Phase(), m.Owner())
			}
			if err := m.Act(0, []byte(`{"type":"GIVE_UP"}`)); err == nil {
				t.Fatal("an old pass cannot be applied to the next player's question")
			}
			combatAct(t, m, 1, []byte(`{"type":"GIVE_UP"}`))
			if m.Phase() != "play" || m.Player(1, "hp") != 19. {
				t.Fatal("expected one hit on the remaining target")
			}
		})
	}
}

func TestXiguAfterAwakeningWaitsForHumanResponse(t *testing.T) {
	m := combatFixture(t, "lanping")
	setField(combatPlayer(m, 0), "turns", 3.)
	m.state = settlePackages(queuePackage(m.state, "phase.play", 0.)).(*record)
	if field(field(m.state, "skillPrompt"), "skill") != "fenggong" {
		t.Fatal("expected the actual awakening choice")
	}
	chooseCombat(t, m, "defend", "health")
	if excludesCard(combatPlayer(m, 0), "nanman") {
		t.Fatal("Fenggong did not remove Xigu")
	}
	setField(m.state, "turn", 2.)
	setField(combatPlayer(m, 0), "hand", array(combatCard("reply", "sha")))
	setField(combatPlayer(m, 2), "hand", array(combatCard("area", "nanman")))
	if err := m.ActWithSelection(2, []byte(`{"type":"PLAY"}`), &LocalSelection{"area", []int{}}); err != nil {
		t.Fatal(err)
	}
	combatAdvance(t, m)
	m = persistedMatch(t, m)
	hp := m.Player(0, "hp")
	if m.Phase() != "respond" || m.Owner() != 0 {
		t.Fatalf("expected an ordinary response after loss of Xigu, phase=%s seat=%d", m.Phase(), m.Owner())
	}
	if changed, err := m.Advance(false, nil); err != nil || changed || m.Player(0, "hp") != hp {
		t.Fatal("the engine cannot pass on behalf of a connected, unexpired player")
	}
	expired := persistedMatch(t, m)
	if changed, err := expired.Advance(true, nil); err != nil || !changed || expired.Player(0, "hp") != number(hp)-1 {
		t.Fatal("an expired ordinary response must use the timeout rule")
	}
	combatAct(t, m, 0, []byte(`{"type":"RESPOND","cardId":"reply"}`))
	if m.Player(0, "hp") != hp || m.Phase() != "respond" || m.Owner() != 1 {
		t.Fatal("an on-time answer must prevent the hit and continue the queue")
	}
}
