package game

import (
	"encoding/json"
	"mingrensha/backend/internal/content"
	"testing"
	"time"
)

func TestReadinessPrecedesIdentityAndCharacterConfirmation(t *testing.T) {
	now := time.Now()
	r, err := New(RandomID(), "123456", "catalog", content.Templates(), Member{UserID: "p0", Alive: true}, now)
	if err != nil {
		t.Fatal(err)
	}
	r.Members[0].OfflineAt = 0
	if e := r.Apply(0, Command{Kind: "ready"}, now); e != nil || !r.Members[0].Ready {
		t.Fatal("cannot ready before room fills", e)
	}
	if e := r.Apply(0, Command{Kind: "ready"}, now); e != nil || r.Members[0].Ready {
		t.Fatal("cannot cancel readiness", e)
	}
	for i := 1; i < 5; i++ {
		r.Members[i] = &Member{UserID: string(rune('a' + i)), Seat: i, Alive: true}
	}
	if r.Prepare() || r.Preparation != "gathering" || r.MatchID != "" {
		t.Fatal("allocated merely because roster is full")
	}
	if r.Apply(0, Command{Kind: "choose", CharID: r.Characters[0].ID}, now) == nil || r.Apply(0, Command{Kind: "confirm"}, now) == nil || r.Apply(0, Command{Kind: "start"}, now) == nil {
		t.Fatal("bypassed waiting stage")
	}
	for i := 0; i < 4; i++ {
		if e := r.Apply(i, Command{Kind: "ready"}, now); e != nil {
			t.Fatal(e)
		}
	}
	if r.Preparation != "gathering" {
		t.Fatal("allocated before fifth ready")
	}
	r.Members[4].OfflineAt = now.UnixMilli()
	if e := r.Apply(4, Command{Kind: "ready"}, now); e != nil {
		t.Fatal(e)
	}
	if r.Preparation != "gathering" {
		t.Fatal("allocated while player disconnected")
	}
	r.Members[4].OfflineAt = 0
	if !r.Prepare() || r.Preparation != "choosing" || r.MatchID == "" {
		t.Fatal("connected ready roster did not enter selection")
	}
	match := r.MatchID
	roles := []string{}
	for i, p := range r.Members {
		roles = append(roles, p.Role)
		v := r.View(p.UserID, now)
		if len(v.Hand) != 0 || len(r.Deck) != 0 || p.CharID != "" || p.Confirmed {
			t.Fatal("selection or dealing happened prematurely")
		}
		for j, other := range v.Members {
			if j == i && other.Role == "" {
				t.Fatal("own identity missing")
			}
			if j != i && other.Role != "commander" && other.Role != "" {
				t.Fatal("identity leaked")
			}
		}
	}
	before, _ := json.Marshal(r)
	if r.Prepare() {
		t.Fatal("reallocated unchanged roster")
	}
	after, _ := json.Marshal(r)
	if string(before) != string(after) {
		t.Fatal("refresh changed identities")
	}
	if r.Apply(0, Command{Kind: "confirm"}, now) == nil || r.Apply(0, Command{Kind: "ready"}, now) == nil {
		t.Fatal("accepted missing selection or repeated lobby readiness")
	}
	for i := range r.Members {
		if e := r.Apply(i, Command{Kind: "choose", CharID: r.Characters[i].ID}, now); e != nil {
			t.Fatal(e)
		}
	}
	if r.Apply(1, Command{Kind: "choose", CharID: r.Characters[0].ID}, now) == nil {
		t.Fatal("accepted duplicate character")
	}
	r.Members[0].OfflineAt = now.UnixMilli()
	for i := range r.Members {
		if e := r.Apply(i, Command{Kind: "confirm"}, now); e != nil {
			t.Fatal(e)
		}
	}
	if r.Status != "waiting" {
		t.Fatal("started while disconnected")
	}
	r.Members[0].OfflineAt = 0
	if !r.MaybeStart(now) || r.Status != "playing" || r.MatchID != match {
		t.Fatal("reconnect did not start same allocation")
	}
	for i, p := range r.Members {
		if p.Role != roles[i] || len(p.Hand) < 4 {
			t.Fatal("changed identity or did not deal")
		}
	}
	if r.MaybeStart(now) {
		t.Fatal("started twice")
	}
}

func TestRosterChangesLegacyUpgradeAndActiveGamePreservation(t *testing.T) {
	r := fixture(t)
	r.Status = "waiting"
	r.PreparationFlow = 0
	if !r.Prepare() || r.Preparation != "gathering" || r.MatchID != "" {
		t.Fatal("old waiting flow not reset")
	}
	for _, p := range r.Members {
		if p.Role != "" || p.CharID != "" || p.Ready || p.Confirmed {
			t.Fatal("old waiting credentials retained")
		}
		p.Ready = true
	}
	r.Prepare()
	original := r.MatchID
	if original == "" {
		t.Fatal("ready room not allocated")
	}
	if e := r.Apply(1, Command{Kind: "leave"}, time.Now()); e != nil {
		t.Fatal(e)
	}
	if r.Preparation != "gathering" || r.MatchID != "" {
		t.Fatal("roster change did not return to waiting")
	}
	for _, p := range r.Members {
		if p != nil && (p.Ready || p.Role != "" || p.CharID != "" || p.Confirmed) {
			t.Fatal("stale preparation retained")
		}
	}
	r.Members[1] = &Member{UserID: "replacement", Seat: 1, Alive: true}
	if r.Prepare() {
		t.Fatal("reallocated before replacement roster readied")
	}
	for _, p := range r.Members {
		p.Ready = true
	}
	r.Prepare()
	if r.MatchID == original || r.MatchID == "" {
		t.Fatal("reused allocation after roster change")
	}
	r.Members[1].OfflineAt = time.Now().Add(-Grace).UnixMilli()
	if !r.Tick(time.Now()) || r.Preparation != "gathering" || r.Members[1] != nil {
		t.Fatal("expired seat did not reset selection")
	}
	playing := fixture(t)
	playing.PreparationFlow = 0
	before, _ := json.Marshal(playing)
	if playing.Prepare() {
		t.Fatal("changed active game")
	}
	after, _ := json.Marshal(playing)
	if string(before) != string(after) {
		t.Fatal("active game changed")
	}
	empty, err := New(RandomID(), "234567", "catalog", content.Templates(), Member{UserID: "solo", Alive: true}, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	if err = empty.Apply(0, Command{Kind: "leave"}, time.Now()); err != nil || empty.Status != "closed" {
		t.Fatal("empty waiting room remained open", err)
	}
}

// A host can fill a team table with computers. They pick in the mode's order;
// a missing human choice times out once and the same transaction starts play.
func TestTeamDraftWithBotsAndExpiredPick(t *testing.T) {
	for _, mode := range []string{"team4", "landlord3"} {
		t.Run(mode, func(t *testing.T) {
			now := time.Now()
			r, err := NewSalonRoom(RandomID(), "123456", "", mode, Member{UserID: "host", Nickname: "房主"}, now)
			if err != nil {
				t.Fatal(err)
			}
			r.Members[0].OfflineAt = 0
			for _, kind := range []string{"bots", "ready"} {
				if err = r.Apply(0, Command{Kind: kind}, now); err != nil {
					t.Fatal(err)
				}
			}
			v := r.View("host", now)
			if v.Draft == nil || v.Draft.Seat != 0 || len(v.Draft.Candidates) == 0 || v.SalonClock == nil || v.SalonClock.ID != r.Deadline {
				t.Fatal("missing human draft timer/choices")
			}
			if err = r.Apply(0, Command{Kind: "choose", CharID: "outside-candidate-pool"}, now); err == nil {
				t.Fatal("picked outside pool")
			}
			if err = r.Apply(1, Command{Kind: "choose", CharID: v.Draft.Candidates[0]}, now); err == nil {
				t.Fatal("other seat could pick")
			}
			deadline := time.UnixMilli(r.Deadline)
			if r.Tick(deadline.Add(-time.Millisecond)) {
				t.Fatal("early timeout")
			}
			if err = r.Apply(0, Command{Kind: "choose", CharID: v.Draft.Candidates[0]}, deadline); err == nil {
				t.Fatal("late choice accepted")
			}
			if !r.Tick(deadline) || r.Draft != nil || r.Salon == nil || r.Status != "playing" {
				t.Fatal("failed to start after expired choice")
			}
			for i := range r.Members {
				if r.Salon.Player(i, "isHuman") != (i == 0) {
					t.Fatalf("incorrect human seat %d", i)
				}
			}
		})
	}
}

func TestAbandonedDraftClearsPrivateDecision(t *testing.T) {
	for _, exit := range []string{"leave", "disconnect"} {
		t.Run(exit, func(t *testing.T) {
			now := time.Now()
			r, err := NewSalonRoom(RandomID(), "123456", "", "team4", Member{UserID: "host"}, now)
			if err != nil {
				t.Fatal(err)
			}
			r.Members[0].OfflineAt = 0
			for _, kind := range []string{"bots", "ready"} {
				if err = r.Apply(0, Command{Kind: kind}, now); err != nil {
					t.Fatal(err)
				}
			}
			if r.Draft == nil || r.Deadline == 0 {
				t.Fatal("expected an active draft")
			}
			if exit == "leave" {
				if err = r.Apply(0, Command{Kind: "leave"}, now); err != nil {
					t.Fatal(err)
				}
			} else {
				r.Members[0].OfflineAt = now.UnixMilli()
				if !r.Tick(now.Add(Grace)) {
					t.Fatal("offline-only room stayed active")
				}
			}
			v := r.View("host", now)
			if r.Draft != nil || r.Deadline != 0 || r.Status != "closed" || v.Draft != nil || v.SalonClock != nil || v.Self != -1 || len(v.Members) != 0 {
				t.Fatal("closed room exposed an active decision")
			}
			if v.Log == nil || len(v.Log) != 0 {
				t.Fatal("a closed room must send an empty log array")
			}
		})
	}
}
