package game

import (
	"encoding/json"
	"os"
	"testing"
	"time"

	"mingrensha/backend/internal/content"
	"mingrensha/backend/internal/localgame/current"
)

// Play through the salon-v4 authority. Seat 0 dies, but still owns the optional
// launch window. The next decision belongs to Cai, even on the opposing team.
func TestSalonWangYqDeathDecisionAndRejoin(t *testing.T) {
	raw, err := os.ReadFile("../../../public/assets/packages/index.json")
	if err != nil {
		t.Fatal(err)
	}
	var index content.PackageIndex
	if err = json.Unmarshal(raw, &index); err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	room, err := NewSalonRoom(RandomID(), "123456", index.ID, "team4", Member{UserID: "host"}, now, content.Document{SalonCharacters: index.Characters, BaseRules: index.BaseRules})
	if err != nil {
		t.Fatal(err)
	}
	for i, id := range []string{"wangyq", "daili", "caiyp", "huang"} {
		room.Members[i] = &Member{Seat: i, UserID: RandomID(), CharID: id, Alive: true}
	}
	if err = room.startSalon(now); err != nil {
		t.Fatal(err)
	}
	data, err := room.Salon.MarshalJSON()
	var snapshot string
	var s map[string]any
	if err != nil || json.Unmarshal(data, &snapshot) != nil || json.Unmarshal([]byte(snapshot), &s) != nil {
		t.Fatal("read match")
	}
	s["phase"], s["turn"], s["mulligan"] = "play", 1, nil
	for i, v := range s["players"].([]any) {
		p := v.(map[string]any)
		p["hand"] = []any{}
		if i == 0 {
			p["hp"] = 1
		}
		if i == 1 {
			p["hand"] = []any{map[string]any{"id": "real", "kind": "ansha", "suit": "heart", "rank": 5}}
		}
	}
	s["deck"] = []any{map[string]any{"id": "compensation", "kind": "sha", "suit": "heart", "rank": 5}}
	data, err = json.Marshal(s)
	if err != nil || room.Salon.UnmarshalJSON(data) != nil {
		t.Fatal("restore pre-attack state")
	}
	room.syncSalon(now)
	act := Command{Kind: "action", Action: json.RawMessage(`{"type":"PLAY"}`), Selection: &current.LocalSelection{CardID: "real", Targets: []int{0}}}
	if err = room.Apply(1, act, now); err != nil {
		t.Fatal(err)
	}
	answer := func(seat int, skill string, ids ...string) {
		t.Helper()
		for step := 0; room.Salon.Phase() == "resolving" && step < 16; step++ {
			room.Tick(now)
		}
		view := room.View(room.Members[seat].UserID, now)
		if view.SalonActor == nil || *view.SalonActor != seat || view.SalonClock == nil || view.SalonClock.Actor != seat {
			t.Fatalf("expected %s for seat %d, phase %s, actor %d", skill, seat, room.Salon.Phase(), room.Salon.Owner())
		}
		pr, _ := view.Salon.(map[string]any)["skillPrompt"].(map[string]any)
		if pr["skill"] != skill {
			t.Fatalf("want %s: %v", skill, pr)
		}
		if ids == nil {
			ids = []string{}
		}
		payload, _ := json.Marshal(map[string]any{"type": "PACKAGE_CHOOSE", "windowId": pr["windowId"], "choices": ids})
		cmd := Command{Kind: "action", Action: payload}
		other := (seat + 1) % 4
		if room.View(room.Members[other].UserID, now).Salon.(map[string]any)["skillPrompt"] != nil || room.Apply(other, cmd, now) == nil {
			t.Fatal("other seat saw or answered the decision")
		}
		if err := room.Apply(seat, cmd, now); err != nil {
			t.Fatal(err)
		}
	}
	answer(2, "yince")
	if room.Members[0].Alive {
		t.Fatal("Wang should be dead")
	}
	data, err = json.Marshal(room)
	room = &Room{}
	if err != nil || json.Unmarshal(data, room) != nil {
		t.Fatal("restore dead seat decision")
	}
	answer(0, "shouxi", "launch")
	answer(2, "shouxi", "3")
	for step := 0; room.Salon.Phase() == "resolving" && step < 16; step++ {
		room.Tick(now)
	}
	if room.Salon.Phase() != "play" || room.Salon.Owner() != 1 || room.Members[3].HP != room.Members[3].MaxHP-1 {
		t.Fatalf("retaliation lost or failed to resume: phase=%s actor=%d target=%+v", room.Salon.Phase(), room.Salon.Owner(), room.Members[3])
	}
}
