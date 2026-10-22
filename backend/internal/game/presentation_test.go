package game

import (
	"encoding/json"
	"reflect"
	"strings"
	"testing"
)

func TestBattleHistoryPersistsPublicActionsWithoutHiddenCards(t *testing.T) {
	r := cardAuditRoom(t)
	r.Log = nil
	r.Members[0].Nickname = "rebel"
	r.Members[0].Hand = []Card{testCard("attack-id", "sha")}
	r.Members[1].Hand = []Card{testCard("private-id", "tao")}
	rulesApply(t, r, 0, Command{Kind: "play", CardID: "attack-id", Targets: []int{1}})
	decision(t, r, "response", Command{Kind: "pass"})
	history := strings.Join(r.Log, "\n")
	if !strings.Contains(history, "rebel 对 玩家1 使用【杀】") || !strings.Contains(history, "玩家1 体力减少1点") {
		t.Fatal("missing public card/damage history", history)
	}
	r.emit("transfer", 1, []int{0}, 1, &r.Members[1].Hand[0], "")
	r.emit("draw", 1, nil, 2, &r.Members[1].Hand[0], "")
	r.emit("put-deck", 1, nil, 1, &r.Members[1].Hand[0], "wanzun")
	for _, line := range r.Log {
		if strings.Contains(line, "桃") || strings.Contains(line, "private-id") || strings.Contains(line, "身份：") {
			t.Fatal("private card or unrevealed identity leaked", line)
		}
	}
	data, err := json.Marshal(r)
	if err != nil {
		t.Fatal(err)
	}
	var restored Room
	if err = json.Unmarshal(data, &restored); err != nil {
		t.Fatal(err)
	}
	for _, user := range []string{"u0", "u1", "u2", "u3", "u4"} {
		if !reflect.DeepEqual(restored.View(user, rulesNow).Log, r.Log) {
			t.Fatal("shared history lost after snapshot restore")
		}
	}
	for range 80 {
		r.emit("draw", 0, nil, 1, nil, "")
	}
	if len(r.Log) != 40 {
		t.Fatal("history must remain bounded")
	}
}

func TestDeathAndResultLabelsDoNotChangeIdentityRules(t *testing.T) {
	r := cardAuditRoom(t)
	r.Log = nil
	r.dieRules(4, 1)
	if r.Members[4].Role != "agent" || r.Members[4].Alive || !strings.Contains(strings.Join(r.Log, "\n"), "身份：特务") {
		t.Fatal("death role label or actual identity changed")
	}
	if r.View("u1", rulesNow).Members[4].Role != "agent" || r.View("u1", rulesNow).Members[2].Role != "" {
		t.Fatal("dead role must reveal, living opponent role must remain hidden")
	}
	for _, pair := range [][2]string{{"commander", "司令与参谋获胜"}, {"rebel", "叛徒获胜"}, {"agent", "特务获胜"}, {"draw", "平局"}} {
		r.finish(pair[0])
		if r.Result != pair[0] || r.Log[len(r.Log)-1] != "对局结束："+pair[1] {
			t.Fatalf("result label must preserve protocol key %s", pair[0])
		}
	}
}

func TestCombatDetailsFollowAuthoritativeRulesAndViewer(t *testing.T) {
	r := cardAuditRoom(t)
	r.Members[0].Equips = map[string]Card{"weapon": testCard("gun", "mauser"), "armor": testCard("bag", "shinjibag")}
	r.Members[0].Skills.Drunk = 1
	r.Members[0].Skills.Flags["yuhuo"] = true
	r.Members[1].Skills.Drunk = 2
	for _, pair := range []struct {
		user string
		seat int
	}{{"u0", 0}, {"u1", 1}} {
		v := r.View(pair.user, rulesNow)
		if v.Combat == nil || v.Combat.AttackRange != r.attackRangeRules(pair.seat) || v.Combat.HandLimit != r.handLimit(pair.seat) || v.Combat.Drunk != r.Members[pair.seat].Skills.Drunk {
			t.Fatalf("combat details must describe only the viewer: %s %+v", pair.user, v.Combat)
		}
	}
	if r.View("unknown-user", rulesNow).Combat != nil {
		t.Fatal("nonmembers must not receive another player's combat details")
	}
	for _, pair := range []struct {
		kind  string
		reach int
	}{{"tommy", 1}, {"browning", 2}, {"mauser", 3}, {"sniper", 5}} {
		r.Members[0].Equips["weapon"] = testCard("gun", pair.kind)
		if got := r.View("u0", rulesNow).Combat.AttackRange; got != pair.reach {
			t.Fatalf("weapon %s: displayed reach %d != %d", pair.kind, got, pair.reach)
		}
	}
}
