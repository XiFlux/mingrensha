package game

import (
	"encoding/json"
	"mingrensha/backend/internal/content"
	"strings"
	"testing"
	"time"
)

func fixture(t *testing.T) *Room {
	t.Helper()
	now := time.Unix(100000, 0)
	r, err := New(RandomID(), "123456", "test", content.Templates(), Member{UserID: "user0", UID: "12345678", Nickname: "甲"}, now)
	if err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 5; i++ {
		r.Members[i] = &Member{UserID: []string{"user0", "user1", "user2", "user3", "user4"}[i], UID: []string{"12345678", "22345678", "32345678", "42345678", "52345678"}[i], Seat: i, CharID: r.Characters[i].ID, Ready: true, Alive: true}
	}
	r.Prepare()
	for i, p := range r.Members {
		p.CharID, p.Ready, p.Confirmed = r.Characters[i].ID, true, true
	}
	if err = r.Apply(0, Command{Kind: "start"}, now); err != nil {
		t.Fatal(err)
	}
	return r
}
func TestPersonalProjectionAndRandomState(t *testing.T) {
	a, b := fixture(t), fixture(t)
	if a.MatchID == b.MatchID {
		t.Fatal("reused match ID")
	}
	seen := map[string]bool{}
	for i, p := range a.Members {
		for _, c := range p.Hand {
			if seen[c.ID] {
				t.Fatal("duplicate card ID")
			}
			seen[c.ID] = true
		}
		v := a.View(p.UserID, time.Now())
		raw, _ := json.Marshal(v)
		text := string(raw)
		if strings.Contains(text, "userId") || strings.Contains(text, "template") || strings.Contains(text, `"deck":`) {
			t.Fatal("private snapshot leaked")
		}
		for j, other := range a.Members {
			if i != j {
				for _, c := range other.Hand {
					if strings.Contains(text, c.ID) {
						t.Fatal("opponent hand leaked")
					}
				}
				if other.Role != "commander" && v.Members[j].Role != "" {
					t.Fatal("hidden role leaked")
				}
			}
		}
	}
}
func TestAttackResponseRescueAndVictory(t *testing.T) {
	r := fixture(t)
	now := time.Unix(100000, 0)
	a := r.Turn
	target := (a + 1) % 5
	r.Members[a].Hand = []Card{{ID: "attack", Kind: "sha"}}
	r.Members[target].Hand = []Card{{ID: "dodge", Kind: "shan"}}
	r.Members[target].HP = 1
	if err := r.Apply(a, Command{Kind: "play", CardID: "attack", Target: target}, now); err != nil {
		t.Fatal(err)
	}
	if err := r.Apply(target, Command{Kind: "respond", CardID: "dodge", PromptID: "stale"}, now); err == nil {
		t.Fatal("accepted stale prompt")
	}
	if err := r.Apply(target, Command{Kind: "respond", CardID: "dodge", PromptID: r.Prompt.ID}, now); err != nil {
		t.Fatal(err)
	}
	if r.Members[target].HP != 1 || r.Prompt != nil {
		t.Fatal("dodge failed")
	}
	r.ShaUsed = false
	r.Members[a].Hand = []Card{{ID: "second", Kind: "sha"}}
	if err := r.Apply(a, Command{Kind: "play", CardID: "second", Target: target}, now); err != nil {
		t.Fatal(err)
	}
	if !r.Tick(now.Add(ResponseTime)) {
		t.Fatal("response timeout missing")
	}
	if r.Prompt == nil || r.Prompt.Kind != "rescue" {
		t.Fatal("missing rescue")
	}
	responder := r.Prompt.Responder
	r.Members[responder].Hand = []Card{{ID: "peach", Kind: "tao"}}
	if err := r.Apply(responder, Command{Kind: "respond", CardID: "peach", PromptID: r.Prompt.ID}, now); err != nil {
		t.Fatal(err)
	}
	if r.Members[target].HP != 1 {
		t.Fatal("rescue failed")
	}
	// Killing the commander resolves the result exactly once, including the lone-agent rule.
	for _, p := range r.Members {
		p.Alive = false
	}
	r.Members[a].Alive = true
	r.Members[a].Role = "commander"
	r.Members[target].Alive = true
	r.Members[target].Role = "agent"
	r.die(a, target)
	if r.Result != "agent" {
		t.Fatal("wrong lone-agent result")
	}
}
func TestTurnsDistanceOwnershipAndGrace(t *testing.T) {
	r := fixture(t)
	now := time.Unix(100000, 0)
	a := r.Turn
	r.Members[a].Hand = []Card{{ID: "mine", Kind: "sha"}}
	if err := r.Apply(a, Command{Kind: "play", CardID: "not-mine", Target: (a + 1) % 5}, now); err == nil {
		t.Fatal("accepted forged hand")
	}
	if err := r.Apply(a, Command{Kind: "play", CardID: "mine", Target: (a + 2) % 5}, now); err == nil {
		t.Fatal("accepted distant attack")
	}
	if err := r.Apply((a+1)%5, Command{Kind: "end"}, now); err == nil {
		t.Fatal("accepted off-turn command")
	}
	for _, p := range r.Members {
		p.OfflineAt = now.UnixMilli()
	}
	if r.Tick(now.Add(Grace - time.Millisecond)) {
		t.Fatal("closed too early")
	}
	if !r.Tick(now.Add(Grace)) || r.Status != "closed" {
		t.Fatal("empty room not saved/closed")
	}
	r = fixture(t)
	a = r.Turn
	r.Members[a].OfflineAt = now.UnixMilli()
	r.Tick(now.Add(Grace))
	if !r.Members[a].Departed || r.Members[a].Alive {
		t.Fatal("seat not forfeited after grace")
	}
	r = fixture(t)
	a = r.Turn
	r.Members[a].Hand = append(r.Members[a].Hand, Card{ID: "excess", Kind: "shan"})
	if err := r.Apply(a, Command{Kind: "end"}, now); err == nil {
		t.Fatal("hand limit ignored")
	}
	if !r.Tick(now.Add(TurnTime)) || r.Turn == a {
		t.Fatal("turn timeout failed")
	}
}
func TestDuelAndCardConservation(t *testing.T) {
	r := fixture(t)
	now := time.Unix(100000, 0)
	a := r.Turn
	b := (a + 2) % 5
	r.Members[a].Hand = []Card{{ID: "duel", Kind: "juedou"}}
	r.Members[b].Hand = []Card{{ID: "reply", Kind: "sha"}}
	before := r.Members[a].HP
	if err := r.Apply(a, Command{Kind: "play", CardID: "duel", Target: b}, now); err != nil {
		t.Fatal(err)
	}
	if err := r.Apply(b, Command{Kind: "respond", CardID: "reply", PromptID: r.Prompt.ID}, now); err != nil {
		t.Fatal(err)
	}
	r.pass(now)
	if r.Members[a].HP != before-1 {
		t.Fatal("duel damage source wrong")
	}
	r = fixture(t)
	for step := 0; step < 50; step++ {
		p := r.Members[r.Turn]
		for len(p.Hand) > p.HP {
			r.Discard = append(r.Discard, r.take(r.Turn, 0))
		}
		r.nextTurn(now)
	}
	seen := map[string]bool{}
	count := 0
	add := func(cards []Card) {
		for _, c := range cards {
			if seen[c.ID] {
				t.Fatal("card present in two zones")
			}
			seen[c.ID] = true
			count++
		}
	}
	add(r.Deck)
	add(r.Discard)
	for _, p := range r.Members {
		add(p.Hand)
	}
	if count != len(r.Template) {
		t.Fatal("cards lost during recycling")
	}
}

func TestRescueSurvivesSourceAndResponderDisconnects(t *testing.T) {
	for _, expired := range []int{1, 4} {
		t.Run([]string{"", "source", "", "", "responder"}[expired], func(t *testing.T) {
			r := fixture(t)
			now := time.Unix(100000, 0)
			for i, role := range []string{"commander", "staff", "agent", "rebel", "rebel"} {
				r.Members[i].Role = role
			}
			r.Turn = 1
			r.Members[3].HP = 0
			r.Prompt = &Prompt{ID: RandomID(), Kind: "rescue", Victim: 3, Source: 1, Responder: 4, Asked: 1, Passed: []int{3}, Deadline: now.Add(2 * time.Minute).UnixMilli()}
			r.Members[expired].OfflineAt = now.Add(-Grace).UnixMilli()
			if !r.Tick(now) || r.Members[expired].Alive || r.Prompt == nil || r.Prompt.Kind != "rescue" || r.Prompt.Victim != 3 {
				t.Fatal("disconnect prematurely removed rescue")
			}
			if r.Prompt.Responder == expired {
				t.Fatal("departed responder retained")
			}
			asked := map[int]bool{3: true}
			for r.Prompt != nil {
				seat := r.Prompt.Responder
				if asked[seat] || seat == expired {
					t.Fatal("asked passed or departed seat again")
				}
				asked[seat] = true
				r.pass(now)
			}
			if r.Members[3].Alive {
				t.Fatal("zero-health victim survived all declines")
			}
			for i, p := range r.Members {
				if p.Alive && !asked[i] {
					t.Fatal("skipped a surviving rescuer")
				}
			}
		})
	}
	r := fixture(t)
	now := time.Unix(100000, 0)
	r.Prompt = &Prompt{ID: RandomID(), Kind: "rescue", Victim: 0, Source: 4, Responder: 2, Asked: 2, Deadline: now.Add(ResponseTime).UnixMilli()}
	r.normalizeRescue()
	if len(r.Prompt.Passed) != 2 || r.Prompt.Passed[0] != 0 || r.Prompt.Passed[1] != 1 {
		t.Fatal("legacy rescue snapshot not recovered")
	}
}
