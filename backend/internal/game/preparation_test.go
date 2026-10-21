package game

import (
	"encoding/json"
	"mingrensha/backend/internal/content"
	"testing"
	"time"
)

func TestPreparationPrivacyRosterAndAutomaticStart(t *testing.T) {
	now := time.Now()
	r, err := New(RandomID(), "123456", "catalog", content.Templates(), Member{UserID: "p0", Alive: true}, now)
	if err != nil {
		t.Fatal(err)
	}
	empty, err := New(RandomID(), "234567", "catalog", content.Templates(), Member{UserID: "solo", Alive: true}, now)
	if err != nil {
		t.Fatal(err)
	}
	if err = empty.Apply(0, Command{Kind: "leave"}, now); err != nil || empty.Status != "closed" {
		t.Fatal("empty waiting room remained joinable", err)
	}
	if r.Members[0].CharID != "" || r.Apply(0, Command{Kind: "ready"}, now) == nil || r.Apply(0, Command{Kind: "choose", CharID: r.Characters[0].ID}, now) == nil {
		t.Fatal("selection allowed before allocation")
	}
	for i := 1; i < 5; i++ {
		r.Members[i] = &Member{UserID: string(rune('a' + i)), Seat: i, Alive: true}
	}
	if !r.Prepare() || r.Preparation != "choosing" || r.MatchID == "" {
		t.Fatal("identities not allocated")
	}
	match := r.MatchID
	roles := []string{}
	for i, p := range r.Members {
		roles = append(roles, p.Role)
		v := r.View(p.UserID, now)
		if len(v.Hand) != 0 || len(r.Deck) != 0 {
			t.Fatal("cards dealt before readiness")
		}
		for j, other := range v.Members {
			if j == i && other.Role == "" {
				t.Fatal("own identity missing")
			}
			if j != i && other.Role != "commander" && other.Role != "" {
				t.Fatal("identity leaked during preparation")
			}
		}
	}
	before, _ := json.Marshal(r)
	if r.Prepare() {
		t.Fatal("reallocated unchanged roster")
	}
	after, _ := json.Marshal(r)
	if string(before) != string(after) {
		t.Fatal("refresh changes allocation")
	}
	for i := range r.Members {
		if e := r.Apply(i, Command{Kind: "choose", CharID: r.Characters[i].ID}, now); e != nil {
			t.Fatal(e)
		}
	}
	r.Members[0].OfflineAt = now.UnixMilli()
	for i := range r.Members {
		if e := r.Apply(i, Command{Kind: "ready"}, now); e != nil {
			t.Fatal(e)
		}
	}
	if r.Status != "waiting" {
		t.Fatal("started with disconnected participant")
	}
	r.Members[0].OfflineAt = 0
	if !r.MaybeStart(now) || r.Status != "playing" || r.MatchID != match {
		t.Fatal("reconnect did not auto start original allocation")
	}
	for i, p := range r.Members {
		if p.Role != roles[i] || len(p.Hand) < 4 {
			t.Fatal("start changed identity or did not deal cards")
		}
	}
	if r.MaybeStart(now) {
		t.Fatal("started twice")
	}
}

func TestPreparationRosterChangesAndLegacyWaitingUpgrade(t *testing.T) {
	r := fixture(t)
	r.Status = "waiting"
	r.Preparation = ""
	r.MatchID = ""
	for _, p := range r.Members {
		p.Hand = nil
	}
	if !r.Prepare() {
		t.Fatal("legacy waiting room not upgraded")
	}
	original := r.MatchID
	r.Members[0].Ready = true
	r.Members[0].CharID = r.Characters[0].ID
	if e := r.Apply(1, Command{Kind: "leave"}, time.Now()); e != nil {
		t.Fatal(e)
	}
	if r.Preparation != "gathering" || r.MatchID != "" {
		t.Fatal("roster allocation not reset")
	}
	for _, p := range r.Members {
		if p != nil && (p.Ready || p.Role != "" || p.CharID != "") {
			t.Fatal("stale preparation retained")
		}
	}
	r.Members[1] = &Member{UserID: "replacement", Seat: 1, Alive: true}
	r.Prepare()
	if r.MatchID == original || r.MatchID == "" {
		t.Fatal("reused allocation for different roster")
	}
	r.Members[1].OfflineAt = time.Now().Add(-Grace).UnixMilli()
	if !r.Tick(time.Now()) || r.Preparation != "gathering" || r.Members[1] != nil {
		t.Fatal("expired seat did not reset preparation")
	}
	playing := fixture(t)
	before, _ := json.Marshal(playing)
	if playing.Prepare() {
		t.Fatal("changed active game")
	}
	after, _ := json.Marshal(playing)
	if string(before) != string(after) {
		t.Fatal("active game changed")
	}
}
