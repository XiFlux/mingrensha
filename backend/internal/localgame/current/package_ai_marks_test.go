package current

import (
	"encoding/json"
	"testing"

	"mingrensha/backend/internal/content"
)

func TestPackageBotDeclineMovesOnAndCanUseSuccessfulActionTwice(t *testing.T) {
	ch := content.Character{ID: "neutral_bot", Name: "巡员", HP: 4, MaxHP: 4, Skills: []content.Skill{
		{ID: "decline", Name: "问候", Program: json.RawMessage(`{"triggers":[{"event":"active","effects":[{"op":"choose","kind":"target","save":"who","optional":true},{"op":"gainArmor","target":"$var.who"}]}]}`)},
		{ID: "twice", Name: "演练", Program: json.RawMessage(`{"triggers":[{"event":"active","limit":{"scope":"turn","count":2},"effects":[{"op":"gainArmor"}]}]}`)},
	}}
	m := frozenTestMatch(t, ch)
	s := packagePlayer(m.state, 0., "isHuman", false)
	for _, want := range []string{"decline", "twice", "twice"} {
		action := aiDecide(s)
		if field(action, "type") != "PACKAGE_USE" || field(action, "skillId") != want {
			t.Fatalf("AI picked %+v, want %s", plain(action), want)
		}
		s = startPackageAction(s, action)
	}
	if p := field(field(s, "players"), 0.); field(p, "armorPoints") != 2. || !missing(nextBotPackageAction(s, p)) {
		t.Fatal("AI failed to finish its optional and repeated actions")
	}
	m.state = s.(*record)
	r := persistedMatch(t, m)
	p := field(field(r.state, "players"), 0.)
	if !missing(nextBotPackageAction(r.state, p)) {
		t.Fatal("reconnect rearmed a declined choice")
	}
	next := object(spread{r.state}, pair{"turnSerial", number(packageScope(s, "turn")) + 1})
	if act := nextBotPackageAction(next, p); field(act, "id") != "decline" {
		t.Fatal("new turn did not rearm optional skill")
	}
}

func TestPackageMarksArePublicDistinctAndScoped(t *testing.T) {
	m := frozenTestMatch(t, content.Character{ID: "publisher", Name: "出版者", HP: 4, MaxHP: 4})
	var s V = m.state
	for i, scope := range []string{"turn", "round"} {
		f := object(pair{"owner", float64(i)}, pair{"skill", "aid"})
		step := object(pair{"op", "mark"}, pair{"key", "medal"}, pair{"scope", scope}, pair{"target", "2"})
		s, _ = doPackageEffect(s, f, step)
	}
	m.state = s.(*record)
	for viewer := 0; viewer < 3; viewer++ {
		players := m.PlayerView(viewer).(map[string]any)["players"].([]any)
		p := players[2].(map[string]any)
		marks := p["packMarks"].(map[string]any)
		if marks["publisher/aid/medal"] != 1. || marks["guest_one/aid/medal"] != 1. || p["packMarkScopes"] != nil {
			t.Fatalf("wrong public marks for %d: %v", viewer, marks)
		}
	}
	r := persistedMatch(t, m)
	s = expirePackageMarks(object(spread{r.state}, pair{"turnSerial", number(packageScope(r.state, "turn")) + 1}))
	marks := field(field(field(s, "players"), 2.), "packMarks")
	if !missing(field(marks, "publisher/aid/medal")) || field(marks, "guest_one/aid/medal") != 1. {
		t.Fatal("turn incorrectly expired another owner's mark")
	}
	s = expirePackageMarks(object(spread{s}, pair{"round", number(packageScope(s, "round")) + 1}))
	if !missing(field(field(field(field(s, "players"), 2.), "packMarks"), "guest_one/aid/medal")) {
		t.Fatal("round mark survived its round")
	}
}
