package current

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"
)

// Use a frozen official sheet and submit the same commands that a room client
// uses. The choices below neither rely on the shuffle nor reveal hidden hands.
func yugeTable(t *testing.T, kinds ...string) *Match {
	t.Helper()
	m := frozenTestMatch(t, officialSheet(t, "yuge"))
	hand := array()
	for i, kind := range kinds {
		hand.values = append(hand.values, privateTestCard(fmt.Sprintf("%s-%d", kind, i), "heart", kind))
	}
	var s V = m.state
	for i := 0; i < 3; i++ {
		seat := float64(i)
		s = packagePlayer(s, seat, "hand", array())
		s = packagePlayer(s, seat, "equips", object())
		if i > 0 {
			s = packagePlayer(s, seat, "maxHp", 8.)
			s = packagePlayer(s, seat, "hp", 8.)
			for k := 1; k <= 3; k++ {
				s = clearPunishment(s, 0., seat, k)
			}
		}
	}
	m.state = packagePlayer(s, 0., "hand", hand).(*record)
	return m
}

func yugeMark(m *Match, seat int, counts [3]int) {
	for i, n := range counts {
		m.state = setPunishmentLevel(m.state, 0., float64(seat), i+1, n).(*record)
	}
}
func yugeMarks(t *testing.T, m *Match, seat int, want [3]int) {
	t.Helper()
	for i, n := range want {
		if got := punishmentLevel(m.state, 0., float64(seat), i+1); got != n {
			t.Fatalf("seat %d penalty %d = %d, want %d", seat, i+1, got, n)
		}
	}
}
func yugePlay(t *testing.T, m *Match, id string, targets ...int) {
	t.Helper()
	if targets == nil {
		targets = []int{}
	}
	if e := m.ActWithSelection(0, []byte(`{"type":"PLAY"}`), &LocalSelection{id, targets}); e != nil {
		t.Fatalf("play %s: %v (%s)", id, e, m.Phase())
	}
}
func yugeAdvance(t *testing.T, m *Match) {
	t.Helper()
	for i := 0; i < 24; i++ {
		if m.Phase() != "resolving" && m.Phase() != "pick" {
			return
		}
		changed, err := m.Advance(m.Phase() == "pick", nil)
		if !changed || err != nil {
			t.Fatalf("advance %s: %v", m.Phase(), err)
		}
	}
	t.Fatal("resolution did not reach a player decision")
}
func yugeAnswer(t *testing.T, m *Match, seat int, cmd string) {
	t.Helper()
	if err := m.Act(seat, []byte(cmd)); err != nil {
		t.Fatalf("%s while %s (decision owner %d): %v", cmd, m.Phase(), m.Owner(), err)
	}
	yugeAdvance(t, m)
}

func TestYugeMingfaEligibility(t *testing.T) {
	for _, kind := range []string{"sha", "ansha", "juedou", "shun"} {
		t.Run(kind, func(t *testing.T) {
			m := yugeTable(t, kind)
			m.state = packagePlayer(m.state, 1., "equips", object(pair{"plus", privateTestCard("horse", "spade", "plus")})).(*record)
			if number(distance(m.state, 0., 1.)) <= 1 {
				t.Fatal("fixture must be outside range")
			}
			id := kind + "-0"
			if err := m.ActWithSelection(0, []byte(`{"type":"PLAY"}`), &LocalSelection{id, []int{1}}); err == nil {
				t.Fatal("unmarked target accepted")
			}
			for k := 1; k <= 3; k++ {
				r := persistedMatch(t, m)
				r.state = setPunishmentLevel(r.state, 0., 1., k, 1).(*record)
				yugePlay(t, r, id, 1)
			}
		})
	}
	for _, kind := range []string{"nanman", "wanjian"} {
		t.Run(kind, func(t *testing.T) {
			m := yugeTable(t, kind)
			if err := m.ActWithSelection(0, []byte(`{"type":"PLAY"}`), &LocalSelection{kind + "-0", []int{}}); err == nil {
				t.Fatal("empty damage AOE accepted")
			}
			yugeMark(m, 2, [3]int{1, 0, 0})
			yugePlay(t, m, kind+"-0")
			yugeAdvance(t, m)
			if m.Owner() != 2 {
				t.Fatalf("first responder %d, want only marked seat 2", m.Owner())
			}
			yugeAnswer(t, m, 2, `{"type":"GIVE_UP"}`)
			if m.Phase() != "play" || m.Player(1, "hp") != 8. || m.Player(2, "hp") != 6. {
				t.Fatalf("AOE resolved wrong seats/amount: %s, %v, %v", m.Phase(), m.Player(1, "hp"), m.Player(2, "hp"))
			}
		})
	}
}

func TestYugeResponderSeesOwnDamageNotCardReceipts(t *testing.T) {
	m := yugeTable(t, "wanjian")
	m.state = packagePlayer(m.state, 0., "hand", array(spread{field(field(field(m.state, "players"), 0.), "hand")}, privateTestCard("private-source-tao", "diamond", "tao"))).(*record)
	yugeMark(m, 1, [3]int{1, 2, 1})
	yugeMark(m, 2, [3]int{2, 0, 1})
	yugePlay(t, m, "wanjian-0")
	yugeAdvance(t, m)
	for _, seat := range []int{1, 2} {
		m = persistedMatch(t, m)
		if m.Phase() != "respond" || m.Owner() != seat {
			t.Fatalf("wrong responder: phase=%s owner=%d", m.Phase(), m.Owner())
		}
		id := float64(seat)
		view := playerView(m.state, id)
		for _, state := range []V{m.state, view} {
			if got := field(predictDamage(state, id, 0., 1., false), "amount"); got != id+1 {
				t.Fatalf("seat %d sees damage=%v, want %v", seat, got, id+1)
			}
		}
		for i := 0; i < 3; i++ {
			visibleLayers := field(field(playerView(m.state, float64(i)), "pending"), "publicPunishmentHitLayers")
			if (i == seat && visibleLayers != id) || (i != seat && !missing(visibleLayers)) {
				t.Fatalf("answer seat=%d, viewer=%d, visible layers=%v", seat, i, visibleLayers)
			}
			raw, err := json.Marshal(m.PlayerView(i))
			if err != nil {
				t.Fatal(err)
			}
			for _, secret := range []string{"\"punishmentTargets\"", "\"punishmentHit\"", "\"settledTwo\"", "\"punishmentTurn\""} {
				if strings.Contains(string(raw), secret) {
					t.Fatalf("seat %d sees engine receipt %s", i, secret)
				}
			}
			if i != 0 && strings.Contains(string(raw), "private-source-tao") {
				t.Fatalf("seat %d has another seat's hidden card ID", i)
			}
		}
		yugeAnswer(t, m, seat, `{"type":"GIVE_UP"}`)
	}
}

func TestYugeHitAndTurnQuotas(t *testing.T) {
	m := yugeTable(t, "sha", "jiu", "jiu", "jiu", "jiu")
	m.state = packagePlayer(m.state, 1., "hand", array(privateTestCard("spare", "heart", "tao"))).(*record)
	m.state = packagePlayer(m.state, 1., "equips", object(pair{"weapon", privateTestCard("weapon", "club", "qilin")})).(*record)
	yugeMark(m, 1, [3]int{2, 2, 2})
	base := number(shaLimit(m.state, 0.))
	yugePlay(t, m, "sha-0", 1)
	yugeAdvance(t, m)
	if m.Phase() != "respond" || m.Owner() != 1 || number(cardCount(field(field(m.state, "players"), 1))) != 0 {
		t.Fatalf("penalty 2 must discard both hand and equipment before response, phase=%s", m.Phase())
	}
	yugeMarks(t, m, 1, [3]int{2, 0, 2})
	m = persistedMatch(t, m)
	yugeAnswer(t, m, 1, `{"type":"GIVE_UP"}`)
	if m.Player(1, "hp") != 5. || number(shaLimit(m.state, 0.)) != base+2 {
		t.Fatalf("wrong hit/quota: hp=%v, slash limit=%v (base %v)", m.Player(1, "hp"), shaLimit(m.state, 0.), base)
	}
	yugeMarks(t, m, 1, [3]int{})
	for i := 1; i <= 3; i++ {
		yugePlay(t, m, fmt.Sprintf("jiu-%d", i))
		yugeAdvance(t, m)
	}
	if err := m.ActWithSelection(0, []byte(`{"type":"PLAY"}`), &LocalSelection{"jiu-4", []int{}}); err == nil {
		t.Fatal("4th wine accepted on +2 turn")
	}
	m.state = beginTurn(m.state).(*record)
	if number(shaLimit(m.state, 0.)) != base {
		t.Fatalf("extra slash uses survived turn start: %v", shaLimit(m.state, 0.))
	}
}

func TestYugePreventedOrReplacedDamage(t *testing.T) {
	t.Run("dodge", func(t *testing.T) {
		m := yugeTable(t, "sha")
		m.state = packagePlayer(m.state, 1., "hand", array(privateTestCard("dodge", "heart", "shan"))).(*record)
		yugeMark(m, 1, [3]int{2, 0, 2})
		yugePlay(t, m, "sha-0", 1)
		yugeAdvance(t, m)
		yugeAnswer(t, m, 1, `{"type":"RESPOND","cardId":"dodge"}`)
		yugeMarks(t, m, 1, [3]int{2, 0, 2})
		if m.Player(1, "hp") != 8. {
			t.Fatal("dodged Slash dealt damage")
		}
	})
	t.Run("negation after penalty two", func(t *testing.T) {
		m := yugeTable(t, "juedou")
		m.state = packagePlayer(m.state, 2., "hand", array(privateTestCard("cancel", "club", "wuxie"))).(*record)
		yugeMark(m, 1, [3]int{1, 1, 2})
		yugePlay(t, m, "juedou-0", 1)
		yugeAdvance(t, m)
		if m.Phase() != "skill" || m.Owner() != 2 {
			t.Fatalf("missing negation window: phase %s, owner %d", m.Phase(), m.Owner())
		}
		yugeAnswer(t, m, 2, `{"type":"WUXIE","use":true,"method":"normal","cardId":"cancel"}`)
		yugeMarks(t, m, 1, [3]int{1, 0, 2})
		if m.Player(1, "hp") != 8. {
			t.Fatal("negated duel dealt damage")
		}
	})
	t.Run("assassination replaced by equipment discard", func(t *testing.T) {
		m := yugeTable(t, "ansha")
		m.state = packagePlayer(m.state, 1., "equips", object(pair{"armor", privateTestCard("coat", "club", "mirror")})).(*record)
		yugeMark(m, 1, [3]int{2, 0, 1})
		yugePlay(t, m, "ansha-0", 1)
		yugeAdvance(t, m)
		yugeMarks(t, m, 1, [3]int{2, 0, 1})
		if m.Player(1, "hp") != 8. || truth(field(field(field(field(m.state, "players"), 1.), "equips"), "armor")) {
			t.Fatal("assassination replacement treated as a hit")
		}
	})
}

func TestYugeMarkedTargetKeepsOtherRequirements(t *testing.T) {
	m := yugeTable(t, "shun", "sha")
	yugeMark(m, 1, [3]int{0, 1, 1})
	if m.ActWithSelection(0, []byte(`{"type":"PLAY"}`), &LocalSelection{"shun-0", []int{1}}) == nil {
		t.Fatal("range override allowed stealing from an empty target")
	}
	// An empty zone still resolves every discard layer. The pending hit does
	// ordinary damage and cannot earn the bonus without penalty one.
	yugeMark(m, 1, [3]int{0, 2, 1})
	yugePlay(t, m, "sha-1", 1)
	yugeAdvance(t, m)
	yugeAnswer(t, m, 1, `{"type":"GIVE_UP"}`)
	yugeMarks(t, m, 1, [3]int{0, 0, 1})
	if m.Player(1, "hp") != 7. {
		t.Fatalf("expected ordinary one-point damage to empty target, hp=%v", m.Player(1, "hp"))
	}
}

func TestYugeTrickHitPaysOnlyItsOwnTarget(t *testing.T) {
	for _, kind := range []string{"ansha", "juedou", "nanman", "wanjian"} {
		t.Run(kind, func(t *testing.T) {
			m := yugeTable(t, kind)
			base := number(shaLimit(m.state, 0.))
			yugeMark(m, 1, [3]int{2, 1, 1})
			if kind == "nanman" || kind == "wanjian" {
				yugeMark(m, 2, [3]int{0, 0, 1})
				yugePlay(t, m, kind+"-0")
			} else {
				yugePlay(t, m, kind+"-0", 1)
			}
			yugeAdvance(t, m)
			if m.Phase() == "respond" {
				yugeAnswer(t, m, 1, `{"type":"GIVE_UP"}`)
			}
			if m.Phase() == "respond" {
				yugeAnswer(t, m, 2, `{"type":"GIVE_UP"}`)
			}
			yugeMarks(t, m, 1, [3]int{})
			if number(shaLimit(m.state, 0.)) != base+1 || m.Player(1, "hp") != 5. {
				t.Fatalf("%s: missing own-target payout/damage (hp %v, quota %v)", kind, m.Player(1, "hp"), shaLimit(m.state, 0.))
			}
			if kind == "nanman" || kind == "wanjian" {
				yugeMarks(t, m, 2, [3]int{0, 0, 1})
				if m.Player(2, "hp") != 7. {
					t.Fatalf("second target inherited first target damage: hp %v", m.Player(2, "hp"))
				}
			}
		})
	}
}

func TestYugePayoutOnArmoredButNotReversedDamage(t *testing.T) {
	t.Run("absorbed by armor", func(t *testing.T) {
		m := yugeTable(t, "sha")
		m.state = packagePlayer(m.state, 1., "armorPoints", 3.).(*record)
		yugeMark(m, 1, [3]int{2, 1, 2})
		base := shaLimit(m.state, 0.)
		yugePlay(t, m, "sha-0", 1)
		yugeAdvance(t, m)
		yugeAnswer(t, m, 1, `{"type":"GIVE_UP"}`)
		yugeMarks(t, m, 1, [3]int{})
		if m.Player(1, "hp") != 8. || m.Player(1, "armorPoints") != 0. || number(shaLimit(m.state, 0.)) != number(base)+2 {
			t.Fatalf("wrong payout for armored hit: hp=%v armor=%v quota=%v", m.Player(1, "hp"), m.Player(1, "armorPoints"), shaLimit(m.state, 0.))
		}
	})
	t.Run("duel reversal", func(t *testing.T) {
		m := yugeTable(t, "juedou")
		m.state = packagePlayer(m.state, 1., "hand", array(privateTestCard("spare", "diamond", "tao"), privateTestCard("reply", "heart", "sha"))).(*record)
		yugeMark(m, 1, [3]int{1, 1, 1})
		base, hp := shaLimit(m.state, 0.), m.Player(0, "hp").(float64)
		yugePlay(t, m, "juedou-0", 1)
		yugeAdvance(t, m)
		yugeAnswer(t, m, 1, `{"type":"RESPOND","cardId":"reply"}`)
		yugeAnswer(t, m, 0, `{"type":"GIVE_UP"}`)
		// The opponent caused a fresh damage event, not the caster's penalty-1 hit.
		yugeMarks(t, m, 1, [3]int{min(2, int(hp-1)), 0, 1})
		if m.Player(1, "hp") != 8. || m.Player(0, "hp") != hp-1 || shaLimit(m.state, 0.) != base {
			t.Fatal("duel reversal borrowed the original caster's hit")
		}
	})
}

func TestYugeReceiptsDoNotCrossCardsOrTargets(t *testing.T) {
	t.Run("earlier discard trick", func(t *testing.T) {
		m := yugeTable(t, "chai", "sha")
		m.state = packagePlayer(m.state, 1., "hand", array(privateTestCard("a", "heart", "tao"), privateTestCard("b", "club", "sha"))).(*record)
		yugeMark(m, 1, [3]int{1, 1, 2})
		base := shaLimit(m.state, 0.)
		yugePlay(t, m, "chai-0", 1)
		yugeAdvance(t, m)
		yugeMarks(t, m, 1, [3]int{1, 0, 2})
		yugePlay(t, m, "sha-1", 1)
		yugeAdvance(t, m)
		yugeAnswer(t, m, 1, `{"type":"GIVE_UP"}`)
		yugeMarks(t, m, 1, [3]int{0, 0, 2})
		if shaLimit(m.state, 0.) != base {
			t.Fatal("discard trick incorrectly counted toward later Slash")
		}
	})
	t.Run("different area targets", func(t *testing.T) {
		m := yugeTable(t, "wanjian")
		yugeMark(m, 1, [3]int{0, 1, 2})
		yugeMark(m, 2, [3]int{1, 0, 1})
		base := shaLimit(m.state, 0.)
		yugePlay(t, m, "wanjian-0")
		yugeAdvance(t, m)
		yugeAnswer(t, m, 1, `{"type":"GIVE_UP"}`)
		m = persistedMatch(t, m)
		yugeAnswer(t, m, 2, `{"type":"GIVE_UP"}`)
		yugeMarks(t, m, 1, [3]int{0, 0, 2})
		yugeMarks(t, m, 2, [3]int{0, 0, 1})
		if shaLimit(m.state, 0.) != base {
			t.Fatal("area card combined receipts from different targets")
		}
	})
}
