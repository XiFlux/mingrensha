package online

import (
	"context"
	"encoding/json"
	"github.com/jackc/pgx/v5"
	"io"
	"log/slog"
	"mingrensha/backend/internal/game"
	"mingrensha/backend/internal/store"
	"mingrensha/backend/internal/testutil"
	"mingrensha/backend/seed"
	"strings"
	"testing"
	"time"
)

func TestSkillDecisionPersistencePrivacyAndLegacyCompatibility(t *testing.T) {
	db := testutil.Database(t)
	ctx := context.Background()
	if e := db.ImportCatalog(ctx, seed.Catalog); e != nil {
		t.Fatal(e)
	}
	users := []store.User{}
	for _, name := range []string{"skill_a", "skill_b", "skill_c", "skill_d", "skill_e", "legacy"} {
		u, e := db.CreateUser(ctx, name, name, "unused", "player")
		if e != nil {
			t.Fatal(e)
		}
		users = append(users, u)
	}
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	s := New(db, 3, 10, log)
	v, e := s.Create(ctx, users[0], game.RandomID())
	if e != nil {
		t.Fatal(e)
	}
	if v.Engine != game.PackagesEngine {
		t.Fatal("new rooms must use skills engine")
	}
	_, e = s.transaction(ctx, func(tx pgx.Tx) (*game.Room, error) {
		r, e := s.load(ctx, tx, v.Code)
		if e != nil {
			return nil, e
		}
		for i, u := range users[:5] {
			r.Members[i] = &game.Member{UserID: u.ID, UID: u.UID, Nickname: u.Nickname, Seat: i, Alive: true, HP: 4, MaxHP: 4, CharID: r.Characters[i].ID, Role: []string{"commander", "staff", "rebel", "rebel", "agent"}[i], Skills: game.SkillState{Used: map[string]bool{}, Flags: map[string]bool{}}}
		}
		r.Members[0].CharID = "shinji"
		r.Members[1].Hand = []game.Card{{ID: "secret-physical-id", Kind: "tao", Suit: "heart", Rank: 2}}
		r.Status = "playing"
		r.Preparation = ""
		r.MatchID = game.RandomID()
		r.Turn = 0
		r.Round = 1
		r.Version++
		r.Deck = []game.Card{{ID: "bottom-private", Kind: "sha", Suit: "spade", Rank: 4}, {ID: "top-private", Kind: "shan", Suit: "club", Rank: 5}}
		r.Rules = &game.RulesState{Phase: "prepare", Decision: &game.Decision{ID: game.RandomID(), Deadline: time.Now().Add(game.ResponseTime).UnixMilli(), Step: game.Step{Kind: "qibi-pool", Source: 1, Target: 0, Count: 2}}, Queue: []game.Step{{Kind: "draw", Target: 0, Count: 1}}}
		return r, s.save(ctx, tx, r)
	})
	if e != nil {
		t.Fatal(e)
	}
	before, e := s.Room(ctx, v.Code, users[0].ID)
	if e != nil {
		t.Fatal(e)
	}
	if len(before.Decision.Cards) != 1 || len(before.Decision.Top) != 2 {
		t.Fatal("private choice not projected")
	}
	s.Close()
	s = New(db, 3, 10, log)
	defer s.Close()
	if e = s.Initialize(ctx); e != nil {
		t.Fatal(e)
	}
	after, e := s.Room(ctx, v.Code, users[0].ID)
	if e != nil {
		t.Fatal(e)
	}
	a, _ := json.Marshal(before.Decision)
	b, _ := json.Marshal(after.Decision)
	if string(a) != string(b) {
		t.Fatal("restart changed pending private decision")
	}
	outsider, e := s.Room(ctx, v.Code, users[2].ID)
	if e != nil {
		t.Fatal(e)
	}
	raw, _ := json.Marshal(outsider)
	for _, secret := range []string{"secret-physical-id", "bottom-private", "top-private", "queue"} {
		if strings.Contains(string(raw), secret) {
			t.Fatal("private continuation leaked")
		}
	}
	forged := game.Command{ID: game.RandomID(), Version: after.Version, MatchID: after.MatchID, Kind: "decide", PromptID: after.Decision.ID, Order: []string{"top-private", "bottom-private"}}
	if _, e = s.Execute(ctx, users[2], v.Code, forged); e == nil {
		t.Fatal("other player resolved private decision")
	}
	forged.ID = game.RandomID()
	forged.CardIDs = []string{"secret-physical-id"}
	ack, e := s.Execute(ctx, users[0], v.Code, forged)
	if e != nil {
		t.Fatal(e)
	}
	if ack.View.Decision != nil || len(ack.View.Hand) != 1 || ack.View.Hand[0].ID != "top-private" {
		t.Fatal("restored continuation not executed")
	}
	replay, e := s.Execute(ctx, users[0], v.Code, forged)
	if e != nil || !replay.Duplicate || replay.AppliedVersion != ack.AppliedVersion {
		t.Fatal("skill command replayed", e)
	}
	owner, e := s.Room(ctx, v.Code, users[1].ID)
	if e != nil || !owner.Hand[0].Hidden || owner.Hand[0].Kind != "sha" {
		t.Fatal("ink owner saw its real face", e)
	}
	// A basic-v1 room created by the previous release remains loadable alongside v2.
	legacy, e := s.Create(ctx, users[5], game.RandomID())
	if e != nil {
		t.Fatal(e)
	}
	_, e = s.transaction(ctx, func(tx pgx.Tx) (*game.Room, error) {
		r, e := s.load(ctx, tx, legacy.Code)
		if e != nil {
			return nil, e
		}
		r.Engine = game.Engine
		r.Rules = nil
		return r, s.save(ctx, tx, r)
	})
	if e != nil {
		t.Fatal(e)
	}
	s.Close()
	s = New(db, 3, 10, log)
	defer s.Close()
	if e = s.Initialize(ctx); e != nil {
		t.Fatal(e)
	}
	old, e := s.Room(ctx, legacy.Code, users[5].ID)
	if e != nil || old.Engine != game.Engine {
		t.Fatal("legacy rules were replaced", e)
	}
}
