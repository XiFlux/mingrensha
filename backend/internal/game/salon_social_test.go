package game

import (
	"encoding/json"
	"testing"
	"time"

	"mingrensha/backend/internal/localgame/current"
)

func TestTeamRoomSocialCommandsSurviveSnapshot(t *testing.T) {
	now := time.Now()
	r := newLobby(RandomID(), "123456", "", Member{UserID: "host", Nickname: "房主"}, now)
	r.Engine, r.Mode = SalonEngine, "team4"
	r.Members = r.Members[:4]
	r.Members[0].OfflineAt = 0
	r.Members[1] = &Member{UserID: "guest", Seat: 1, Nickname: "客人", Alive: true}
	run := func(actor int, c Command) {
		t.Helper()
		if err := r.Apply(actor, c, now); err != nil {
			t.Fatal(err)
		}
	}
	if err := r.Apply(1, Command{Kind: "bots"}, now); err == nil {
		t.Fatal("guest filled seats")
	}
	run(0, Command{Kind: "bots"})
	if r.Seat("") >= 0 || !r.Members[3].Bot || !r.Members[3].Ready {
		t.Fatal("bot occupied an account or was not ready")
	}
	run(0, Command{Kind: "removeBot"})
	if r.Members[3] != nil {
		t.Fatal("last bot still occupies seat")
	}
	run(0, Command{Kind: "bots"})
	for i := 2; i < 4; i++ {
		r.Members[i] = &Member{Seat: i, UserID: RandomID(), Alive: true}
	}
	roles, _, _ := current.Draft("team4", 17)
	m, err := current.NewMatch("team4", 17, []string{"songml", "wangyq", "zhangxl", "du"}, roles, []int{0, 1, 2, 3})
	if err != nil {
		t.Fatal(err)
	}
	r.Salon, r.Status, r.MatchID = m, "playing", RandomID()
	r.syncSalon(now)
	team := m.Player(0, "team")
	ally := -1
	for i := 1; i < 4; i++ {
		if m.Player(i, "team") == team {
			ally = i
		}
	}
	if ally < 0 {
		t.Fatal("missing ally")
	}
	yes, no := true, false
	run(0, Command{Kind: "surrender", Vote: &yes})
	data, err := json.Marshal(r)
	if err != nil {
		t.Fatal(err)
	}
	r = &Room{}
	if err = json.Unmarshal(data, r); err != nil {
		t.Fatal(err)
	}
	if got := r.View("host", now).Surrender; got == nil || !got.Mine || got.Votes != 1 || got.Required != 2 {
		t.Fatalf("lost vote: %+v", got)
	}
	run(0, Command{Kind: "surrender", Vote: &no})
	if r.surrenderView(ally).Votes != 0 {
		t.Fatal("vote was not withdrawn")
	}
	run(ally, Command{Kind: "surrender", Vote: &yes})
	run(0, Command{Kind: "escape"})
	if r.Status != "finished" || r.Host == 0 || r.Seat("host") != -1 || r.Result == "" {
		t.Fatalf("handover and remaining ally vote: %s, host %d", r.Status, r.Host)
	}
	run(r.Host, Command{Kind: "rematch"})
	if r.Status != "waiting" || r.Salon != nil || r.Members[0] != nil || r.MatchID != "" || len(r.SurrenderVotes) != 0 || r.Result != "" {
		t.Fatal("old match leaked into rematch")
	}
}

func TestRoomLocalSelectionCapability(t *testing.T) {
	now := time.Now()
	r := newLobby(RandomID(), "123456", "", Member{UserID: "host"}, now)
	r.Engine, r.Mode, r.Status = SalonEngine, "team4", "playing"
	r.Members = r.Members[:4]
	for i := 1; i < len(r.Members); i++ {
		r.Members[i] = &Member{Seat: i, UserID: RandomID(), Alive: true}
	}
	roles, _, _ := current.Draft("team4", 17)
	m, err := current.NewMatch("team4", 17, []string{"songml", "wangyq", "zhangxl", "du"}, roles, []int{0, 1, 2, 3})
	if err != nil {
		t.Fatal(err)
	}
	r.Salon = m
	r.syncSalon(now)
	if r.View(r.Members[m.Owner()].UserID, now).LocalSelection {
		t.Fatal("mulligan must remain server-driven")
	}
	for step := 0; m.Phase() != "play" && step < 32; step++ {
		if changed, err := m.Advance(true, nil); err != nil || !changed {
			t.Fatalf("opening decision: changed=%v err=%v", changed, err)
		}
	}
	r.syncSalon(now)
	seat := m.Owner()
	user := r.Members[seat].UserID
	other := r.Members[(seat+1)%len(r.Members)].UserID
	if !r.View(user, now).LocalSelection || r.View(other, now).LocalSelection || r.View(user, now.Add(TurnTime)).LocalSelection {
		t.Fatal("only the active player can draft during a live play window")
	}
	hand := m.Player(seat, "hand").([]any)
	card := hand[0].(map[string]any)["id"].(string)
	c := Command{Kind: "action", Action: json.RawMessage(`{"type":"END_TURN"}`), Selection: &current.LocalSelection{CardID: card, Targets: []int{}}}
	if err := r.Apply(seat, c, now.Add(TurnTime)); err == nil {
		t.Fatal("expired compound command accepted")
	}
	pick, _ := json.Marshal(map[string]string{"type": "SELECT_CARD", "cardId": card})
	if err := r.Apply(seat, Command{Kind: "action", Action: pick}, now); err != nil {
		t.Fatalf("legacy selection: %v", err)
	}
	if r.View(user, now).LocalSelection || r.Apply(seat, c, now) == nil {
		t.Fatal("client overwrote an existing authoritative selection")
	}
}
