package current

import "testing"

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
	if len(cues) != len(want) {
		t.Fatalf("expected three cues for the protected seat, got %d", len(cues))
	}
	for i, cue := range cues {
		if field(cue, "pid") != target || field(cue, "key") != want[i] {
			t.Fatalf("cue %d: seat %v, line %v", i, field(cue, "pid"), field(cue, "key"))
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
