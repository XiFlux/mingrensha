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
