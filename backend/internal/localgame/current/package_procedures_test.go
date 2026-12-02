package current

import (
	"bytes"
	"encoding/json"
	"testing"

	"mingrensha/backend/internal/content"
)

func TestPackageForEachResumesAtDelegatedSeat(t *testing.T) {
	const program = `{
	  "procedures":{
	    "request":[
	      {"op":"choose","decider":"$var.seat","kind":"cards","save":"picked","optional":true,"onPass":"return"},
	      {"op":"give","from":"$var.seat","target":"$owner","value":"$var.picked"},
	      {"op":"call","procedure":"award","with":{"recipient":"$var.seat"},"save":"amount"},
	      {"op":"return","value":"$var.amount"}],
	    "award":[{"op":"gainArmor","target":"$var.recipient","amount":2,"save":"granted"},{"op":"return","value":"$var.granted"}]
	  },
	  "triggers":[{"event":"active","effects":[
	    {"op":"choose","kind":"target","min":2,"max":2,"save":"order"},
	    {"op":"forEach","in":"$var.order","as":"seat","bound":2,"procedure":"request","save":"results"},
	    {"op":"set","key":"results","value":"$var.results"},
	    {"op":"gainArmor","amount":1}]}]
	}`
	ch := content.Character{ID: "guest_paymaster", Name: "账房", HP: 4, MaxHP: 4, Skills: []content.Skill{{ID: "relief", Name: "分赈", Program: json.RawMessage(program)}}}
	m := frozenTestMatch(t, ch)
	for i := 1; i <= 2; i++ {
		m.state = packagePlayer(m.state, float64(i), "hand", array(privateTestCard("only-seat-"+str(float64(i)), "spade", "sha"))).(*record)
	}
	if err := m.Act(0, json.RawMessage(`{"type":"PACKAGE_USE","playerId":0,"skillId":"relief"}`)); err != nil {
		t.Fatal(err)
	}
	if err := m.Act(0, packageAnswer(t, m, "2", "1")); err != nil {
		t.Fatal(err)
	}
	first := packageAnswer(t, m, "only-seat-2")
	prompt := field(m.state, "skillPrompt")
	if field(prompt, "source") != 2. || field(field(field(prompt, "options"), 0.), "id") != "only-seat-2" {
		t.Fatalf("wrong first recipient %v", plain(prompt))
	}
	if err := m.Act(0, first); err == nil {
		t.Fatal("skill owner answered for a different seat")
	}
	for _, seat := range []int{0, 1} {
		wire, e := json.Marshal(m.PlayerView(seat))
		if e != nil {
			t.Fatal(e)
		}
		view := m.PlayerView(seat).(map[string]any)
		if view["skillPrompt"] != nil || view["packQueue"] != nil || bytes.Contains(wire, []byte("only-seat-2")) {
			t.Fatalf("seat %d sees a private choice", seat)
		}
	}
	if err := m.Act(2, first); err != nil {
		t.Fatal(err)
	}
	if m.Player(2, "armorPoints") != 2. || field(field(m.state, "skillPrompt"), "source") != 1. {
		t.Fatal("first return failed to advance the loop")
	}
	if len(mustFindHeld(t, m, 0, "only-seat-2")) != 1 {
		t.Fatal("first gift missing")
	}
	r := persistedMatch(t, m)
	second := packageAnswer(t, r)
	if err := r.Act(1, first); err == nil {
		t.Fatal("a stale cursor was accepted after restart")
	}
	if err := r.Act(1, second); err != nil {
		t.Fatal(err)
	}
	if r.Player(2, "armorPoints") != 2. || number(r.Player(1, "armorPoints")) != 0 || r.Player(0, "armorPoints") != 1. {
		t.Fatalf("wrong settlement %v / %v / %v", r.Player(0, "armorPoints"), r.Player(1, "armorPoints"), r.Player(2, "armorPoints"))
	}
	values := field(field(field(field(field(field(r.state, "players"), 0.), "packState"), "relief"), "results"), "value")
	if len(items(values)) != 2 || field(values, 0.) != 2. || field(values, 1.) != nil {
		t.Fatalf("wrong ordered return values %v", plain(values))
	}
	if len(mustFindHeld(t, r, 0, "only-seat-2")) != 1 || len(mustFindHeld(t, r, 1, "only-seat-1")) != 1 || len(items(field(r.state, "packQueue"))) != 0 {
		t.Fatal("reconnect replayed a transfer or interrupted the parent")
	}
	if err := r.Act(1, second); err == nil {
		t.Fatal("duplicate answer accepted")
	}
}
func mustFindHeld(t *testing.T, m *Match, seat int, id string) []V {
	t.Helper()
	var matches []V
	for _, c := range items(realHand(field(field(m.state, "players"), float64(seat)))) {
		if field(c, "id") == id {
			matches = append(matches, c)
		}
	}
	return matches
}

func TestPackageForEachSnapshotsLiveSeats(t *testing.T) {
	m := frozenTestMatch(t, content.Character{ID: "custom_harbor", Name: "港务", HP: 4, MaxHP: 4})
	m.state = packagePlayer(m.state, 1., "alive", false).(*record)
	f := object(pair{"owner", 2.}, pair{"vars", object(pair{"ids", array("2", "1", "0", "0", "99")})})
	for _, tc := range []struct {
		in   string
		cap  int
		want string
	}{{"clockwise", 8, "[2,0]"}, {"others", 8, "[0]"}, {"alive", 1, "[0]"}, {"$var.ids", 8, "[2,0]"}} {
		step := object(pair{"in", tc.in}, pair{"bound", float64(tc.cap)})
		b, e := json.Marshal(plain(packageSeats(m.state, f, step)))
		if e != nil || string(b) != tc.want {
			t.Fatalf("%s: %s, want %s", tc.in, b, tc.want)
		}
	}
}
