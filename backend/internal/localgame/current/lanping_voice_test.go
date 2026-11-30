package current

import (
	"encoding/json"
	"testing"
)

func TestFenggongRestoresOldPendingDecisionAfterDraw(t *testing.T) {
	roles, _, _ := Draft("team4", 17)
	m, err := NewMatch("team4", 17, []string{"daili", "lanping", "wangyq", "luxun"}, roles, []int{0, 1, 2, 3})
	if err != nil {
		t.Fatal(err)
	}
	const pid = float64(1)
	player := field(field(m.state, "players"), pid)
	setField(player, "turns", float64(3))
	setField(player, "normalDraws", float64(2))
	setField(player, "hand", array())
	setField(m.state, "turn", pid)
	setField(m.state, "phase", "skill")
	setField(m.state, "mulligan", nil)
	setField(m.state, "skillPrompt", object(pair{"type", "fenggong"}, pair{"source", pid}, pair{"picks", array(float64(1))}))
	data, err := json.Marshal(m)
	if err != nil {
		t.Fatal(err)
	}
	var restored Match
	if err = json.Unmarshal(data, &restored); err != nil {
		t.Fatal(err)
	}
	pr := field(restored.state, "skillPrompt")
	if field(pr, "when") != "play" || len(items(field(pr, "picks"))) != 1 || len(items(field(field(field(restored.state, "players"), pid), "hand"))) != 2 {
		t.Fatal("restore must perform the missed draw once and preserve the draft")
	}
	for _, action := range []string{`{"type":"FENGGONG_TOGGLE","pick":2}`, `{"type":"FENGGONG_CONFIRM"}`} {
		if err := restored.Act(1, []byte(action)); err != nil {
			t.Fatal(err)
		}
	}
	player = field(field(restored.state, "players"), pid)
	lp := field(player, "lp")
	if truth(field(lp, "xigu")) || !truth(field(lp, "luanquan")) || field(lp, "weian") != float64(2) || len(items(field(player, "hand"))) != 2 {
		t.Fatal("confirmed choices must apply without repeating the draw")
	}
}

func TestXiguVoiceOnlyWhenProtected(t *testing.T) {
	const source = float64(0)
	const target = float64(1)
	actor := object(pair{"id", source}, pair{"alive", true}, pair{"lp", object(pair{"xigu", true})})
	player := object(pair{"id", target}, pair{"alive", true}, pair{"lp", object(pair{"xigu", true})})
	state := object(pair{"players", array(actor, player)}, pair{"seq", float64(0)})
	for _, kind := range []string{"nanman", "wanjian", "nanman"} {
		state = xiguVoices(state, source, kind).(*record)
	}
	cues := items(field(state, "boardCues"))
	want := []string{"lanping/xigu-1", "lanping/xigu-2", "lanping/xigu-1"}
	if len(cues) != 2*len(want) {
		t.Fatalf("expected one activation and one line per immunity, got %d cues", len(cues))
	}
	for i, key := range want {
		activation, voice := cues[2*i], cues[2*i+1]
		if field(activation, "kind") != "skill-activation" || field(activation, "skill") != "xigu" || field(activation, "pid") != target {
			t.Fatalf("immunity %d has incorrect activation %+v", i, activation)
		}
		if field(voice, "kind") != "skill-voice" || field(voice, "pid") != target || field(voice, "key") != key {
			t.Fatalf("immunity %d: seat %v, line %v", i, field(voice, "pid"), field(voice, "key"))
		}
	}
	assertSilent := func(kind string) {
		t.Helper()
		if next := xiguVoices(state, source, kind); next != state {
			t.Errorf("unexpected voice for %s", kind)
		}
	}
	assertSilent("sha")
	setField(player, "skillsDisabled", true)
	assertSilent("nanman")
	setField(player, "skillsDisabled", false)
	setField(player, "alive", false)
	assertSilent("nanman")
	setField(player, "alive", true)
	setField(player, "fudi", array(object(pair{"pid", source}, pair{"type", field(field(vCARD_DEFS, "wanjian"), "type")})))
	assertSilent("wanjian")
	setField(player, "lp", object(pair{"xigu", false}, pair{"luanquan", true}))
	assertSilent("nanman")
}
