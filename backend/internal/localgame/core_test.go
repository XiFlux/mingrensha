package localgame

import (
	"encoding/json"
	"strings"
	"testing"

	"mingrensha/backend/internal/content"
)

func localTemplateEngine(skills ...content.Skill) *Engine {
	chars := content.Templates().Characters
	c := chars[0]
	c.ID = "test_package"
	c.Name = "角色包测试"
	c.Skills = skills
	c.ModeProfiles = nil
	c.HP = 4
	c.MaxHP = 4
	c.InitialHP = nil
	return NewEngine(append([]content.Character{c}, chars...))
}
func localTemplateSkill(kind string, amount int) content.Skill {
	return content.Skill{ID: "test_" + kind, Name: "测试技能", Tag: "锁定技", Text: "角色包本地模板测试。", Implementation: &content.SkillImplementation{Type: "template", Handler: "template/" + kind + "@1"}, Params: map[string]int{"amount": amount}}
}
func localTemplateState(t *testing.T, e *Engine) *State {
	t.Helper()
	cfg := PresetConfigs["DEMO6_CONFIG"]
	cfg.Chars = append([]string{}, cfg.Chars...)
	cfg.Chars[0] = "test_package"
	s, err := e.createGame(cfg)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func TestCharacterPackageLocalTemplates(t *testing.T) {
	t.Run("start draw and hand limit", func(t *testing.T) {
		e := localTemplateEngine(localTemplateSkill("start_draw", 2), localTemplateSkill("hand_limit", 3))
		s := localTemplateState(t, e)
		if len(s.Players[0].Hand) != 8 {
			t.Fatalf("start hand + supply + normal draw: expected 8 got %d", len(s.Players[0].Hand))
		}
		if got := e.handLimit(s, 0); got != 7 {
			t.Fatalf("hand limit expected 7 got %d", got)
		}
	})
	for _, kind := range []string{"sha", "ansha", "juedou", "nanman", "wanjian"} {
		t.Run("immune "+kind, func(t *testing.T) {
			skill := localTemplateSkill("immune_"+kind, 0)
			skill.Params = nil
			e := localTemplateEngine(skill)
			s := localTemplateState(t, e)
			hp := s.Players[0].HP
			pd := &Pending{Type: kind, Source: 1, Target: 0, Dmg: 1}
			if kind == "juedou" {
				pd.Type = "duel"
				pd.Cur = 0
			}
			if kind == "nanman" || kind == "wanjian" {
				pd.Type = "aoe"
				pd.Kind = kind
				pd.Queue = []int{0}
			}
			s.Pending = pd
			s.Phase = "resolving"
			s = e.resolve(s)
			if s.Players[0].HP != hp || s.Phase != "play" || s.Pending != nil {
				t.Fatalf("immune %s did not finish without a response/damage: hp=%d phase=%s pending=%v", kind, s.Players[0].HP, s.Phase, s.Pending)
			}
			if !strings.Contains(s.Log[len(s.Log)-1].Text, "令【") {
				t.Fatalf("missing immunity event log %q", s.Log[len(s.Log)-1].Text)
			}
		})
	}
}

func TestLocalOptionalValuePresence(t *testing.T) {
	const raw = `{"type":"wuzhong","source":3}`
	var p Pending
	if err := json.Unmarshal([]byte(raw), &p); err != nil {
		t.Fatal(err)
	}
	got, _ := json.Marshal(p)
	var fields map[string]any
	_ = json.Unmarshal(got, &fields)
	if _, ok := fields["target"]; ok {
		t.Fatal("omitted self target must remain omitted")
	}
	p.Target = 0
	p.mark("target")
	got, _ = json.Marshal(p)
	_ = json.Unmarshal(got, &fields)
	if fields["target"] != float64(0) {
		t.Fatal("explicit seat zero must remain present")
	}
	var c Card
	_ = json.Unmarshal([]byte(`{"id":"ink","kind":"sha","suit":"spade","rank":1,"ink":false}`), &c)
	got, _ = json.Marshal(c)
	if !strings.Contains(string(got), `"ink":false`) {
		t.Fatal("explicit revealed ink:false lost")
	}
	// A copied card can change its public flags without rewriting the old card
	// retained in a historical draw/move event.
	original := Card{ID: "history", Kind: "sha", Suit: "club", Rank: 3, Present: map[string]bool{"id": true, "kind": true}}
	copy := original
	copy.mark("ink")
	oldJSON, _ := json.Marshal(original)
	copyJSON, _ := json.Marshal(copy)
	if strings.Contains(string(oldJSON), `"ink"`) || !strings.Contains(string(copyJSON), `"ink":false`) {
		t.Fatal("presence map was shared across card value copies")
	}
}
