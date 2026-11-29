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

func TestDecisionSelectionWindowAndRollbackSwitch(t *testing.T) {
	now := time.Now()
	r := newLobby(RandomID(), "123456", "test-catalog", Member{UserID: "host"}, now)
	r.Engine, r.Mode, r.Status = SalonEngine, "team4", "playing"
	r.Members = r.Members[:4]
	for i := 1; i < len(r.Members); i++ {
		r.Members[i] = &Member{Seat: i, UserID: RandomID(), Alive: true}
	}
	roles, _, _ := current.Draft("team4", 123)
	m, err := current.NewMatch("team4", 123, []string{"daili", "zhangxl", "du", "wangyq"}, roles, []int{0, 1, 2, 3})
	if err != nil {
		t.Fatal(err)
	}
	// Restore a discard window with the normal snapshot decoder.
	state := map[string]any{}
	data, err := m.MarshalJSON()
	var snapshot string
	if err != nil || json.Unmarshal(data, &snapshot) != nil || json.Unmarshal([]byte(snapshot), &state) != nil {
		t.Fatal("cannot read fixture")
	}
	state["phase"], state["turn"], state["mulligan"] = "discard", 0, nil
	me := state["players"].([]any)[0].(map[string]any)
	initial := me["hand"].([]any)
	me["hp"] = len(initial) - 1
	card := initial[0].(map[string]any)["id"].(string)
	data, err = json.Marshal(state)
	if err != nil || m.UnmarshalJSON(data) != nil {
		t.Fatal("cannot restore discard window")
	}
	r.Salon = m
	r.syncSalon(now)
	base := r.View("host", now)
	if base.Prediction == nil || base.Prediction.Draft != "discard" || base.Prediction.WindowID != r.Deadline ||
		base.Prediction.CatalogID != "test-catalog" || base.SalonClock == nil || base.SalonClock.ID != base.Prediction.WindowID ||
		r.View(r.Members[1].UserID, now).Prediction.Draft != "" || r.View("observer", now).Prediction != nil {
		t.Fatal("incorrect personal capability")
	}
	cmd := Command{Kind: "action", Action: json.RawMessage(`{"type":"CONFIRM_DISCARD"}`), DecisionSelection: &current.DecisionSelection{WindowID: r.Deadline - 1, CardIDs: []string{card}}}
	if r.Apply(0, cmd, now) == nil {
		t.Fatal("accepted an old clock")
	}
	cmd.DecisionSelection.WindowID = r.Deadline
	if r.Apply(1, cmd, now) == nil || r.Apply(0, cmd, time.UnixMilli(r.Deadline)) == nil {
		t.Fatal("accepted an expired or other player's draft")
	}
	t.Setenv("MRS_DISABLE_PREDICTION", "team4/discard")
	if r.Apply(0, cmd, now) == nil || r.View("host", now).Prediction.Draft != "" {
		t.Fatal("disabled action accepted")
	}
	t.Setenv("MRS_DISABLE_PREDICTION", "team4")
	if r.View("host", now).Prediction != nil || r.View("host", now).PredictionFacts != nil {
		t.Fatal("disabled mode advertised")
	}
	t.Setenv("MRS_DISABLE_PREDICTION", "equipment,landlord3")
	if v := r.View("host", now); v.Prediction == nil || v.Prediction.Equipment || v.PredictionFacts != nil || v.Prediction.Draft != "discard" {
		t.Fatal("equipment rollback disabled unrelated actions")
	}
	if err := r.Apply(0, cmd, now); err != nil {
		t.Fatal(err)
	}
}
