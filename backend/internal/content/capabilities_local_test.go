package content

import (
	"encoding/json"
	"reflect"
	"testing"
)

func capabilityCharacter(t *testing.T, id string) Character {
	t.Helper()
	for _, c := range Templates().Characters {
		if c.ID == id {
			return c
		}
	}
	t.Fatalf("missing builtin %s", id)
	return Character{}
}

func TestLocalGoAcceptsNativeAliasesAndTemplates(t *testing.T) {
	for _, base := range []string{"daili", "jiang", "lanping", "wangyq", "luxun", "zhangxl", "shinji", "wangjw", "songml"} {
		t.Run(base, func(t *testing.T) {
			c := capabilityCharacter(t, base)
			c.ID = "new_actor"
			c.ModeProfiles = map[string]ModeProfile{}
			for i := range c.Skills {
				key := SkillKey(c.Skills[i])
				c.Skills[i].ID = "alias_" + key
				c.Skills[i].Implementation = &SkillImplementation{Type: "native", Handler: "builtin/" + key + "@1"}
			}
			for _, mode := range []string{"local.identity5", "local.team4", "local.landlord3"} {
				c.ModeProfiles[mode] = ModeProfile{Enabled: true}
				if !LocalSupported(c, mode) {
					t.Fatalf("Go native alias unexpectedly unsupported in %s", mode)
				}
				resolved, ok := ResolveMode(c, mode)
				if !ok || resolved.ID != "new_actor" || len(resolved.Skills) != len(c.Skills) {
					t.Fatalf("mode alias resolution failed: %s", mode)
				}
			}
			if err := ValidateCharacter(c); err != nil {
				t.Fatal("valid local aliases rejected", err)
			}
		})
	}
	for _, key := range []string{"start_draw", "hand_limit", "immune_sha", "immune_ansha", "immune_juedou", "immune_nanman", "immune_wanjian"} {
		t.Run(key, func(t *testing.T) {
			c := capabilityCharacter(t, "du")
			c.ID = "template_actor"
			c.ModeProfiles = map[string]ModeProfile{}
			c.Skills = []Skill{{ID: "alias_" + key, Name: "模板能力", Tag: "锁定技", Text: "使用引擎注册能力。", Implementation: &SkillImplementation{Type: "template", Handler: "template/" + key + "@1"}}}
			for _, mode := range []string{"local.identity5", "local.team4", "local.landlord3"} {
				c.ModeProfiles[mode] = ModeProfile{Enabled: true}
				if !LocalSupported(c, mode) {
					t.Fatalf("template %s unsupported in %s", key, mode)
				}
				if _, ok := ResolveMode(c, mode); !ok {
					t.Fatalf("template mode resolution failed: %s", mode)
				}
			}
			if err := ValidateCharacter(c); err != nil {
				t.Fatal(err)
			}
		})
	}
}

func TestLocalGoRejectsUnknownAbilityAndMissingDependencies(t *testing.T) {
	for _, kind := range []string{"unknown", "missing_dependency", "duplicate_ability", "invalid_parameter"} {
		t.Run(kind, func(t *testing.T) {
			c := capabilityCharacter(t, "daili")
			c.ID = "invalid_actor"
			c.ModeProfiles = map[string]ModeProfile{"local.identity5": {Enabled: true}}
			switch kind {
			case "unknown":
				c.Skills[0].Implementation = &SkillImplementation{Type: "native", Handler: "builtin/not_registered@1"}
			case "missing_dependency":
				for _, skill := range capabilityCharacter(t, "jiang").Skills {
					if SkillKey(skill) == "huidi" {
						c.Skills = []Skill{skill}
						break
					}
				}
			case "duplicate_ability":
				copy := c.Skills[0]
				copy.ID = "alias_anliu"
				copy.Implementation = &SkillImplementation{Type: "native", Handler: "builtin/anliu@1"}
				c.Skills = append(c.Skills, copy)
			case "invalid_parameter":
				c.Skills = []Skill{{ID: "bad_draw", Name: "摸牌", Tag: "锁定技", Text: "无效超限参数。", Implementation: &SkillImplementation{Type: "template", Handler: "template/start_draw@1"}, Params: map[string]int{"amount": 999}}}
			}
			if LocalSupported(c, "local.identity5") {
				t.Fatal("unsupported skill list reported as locally executable")
			}
			if _, ok := ResolveMode(c, "local.identity5"); ok {
				t.Fatal("invalid skills resolved for local play")
			}
			if ValidateCharacter(c) == nil {
				t.Fatal("invalid enabled local package passed publishing validation")
			}
		})
	}
	if LocalSupported(capabilityCharacter(t, "daili"), "online.identity5") || LocalSupported(capabilityCharacter(t, "daili"), "local.unknown") {
		t.Fatal("local eligibility accepted a non-local or unknown mode")
	}
}

// This is the previous online-only resolution contract. The local engine
// migration must not alter online enable flags, profile selection or snapshots.
func previousOnlineResolution(c Character) (Character, bool) {
	if c.Enabled != nil && !*c.Enabled {
		return Character{}, false
	}
	p, exists := c.ModeProfiles["online.identity5"]
	if !exists {
		for _, base := range Templates().Characters {
			if base.ID == c.ID {
				p, exists = base.ModeProfiles["online.identity5"]
				break
			}
		}
	}
	if exists {
		if !p.Enabled {
			return Character{}, false
		}
		if p.InitialHP != nil {
			c.HP = *p.InitialHP
			c.InitialHP = p.InitialHP
		}
		if p.MaxHP != nil {
			c.MaxHP = *p.MaxHP
		}
		if p.Skills != nil {
			c.Skills = *p.Skills
		}
	}
	b, _ := json.Marshal(c)
	var result Character
	_ = json.Unmarshal(b, &result)
	return result, true
}

func TestLocalMigrationKeepsOnlineModeResolutionUnchanged(t *testing.T) {
	for _, base := range Templates().Characters {
		for _, variant := range []string{"default", "missing_profiles", "online_overrides", "online_disabled", "global_disabled"} {
			t.Run(base.ID+"/"+variant, func(t *testing.T) {
				c := base
				switch variant {
				case "missing_profiles":
					c.ModeProfiles = nil
				case "online_overrides":
					initial, maxHP := 2, 5
					skills := []Skill{}
					c.ModeProfiles = map[string]ModeProfile{"online.identity5": {Enabled: true, InitialHP: &initial, MaxHP: &maxHP, Skills: &skills}}
				case "online_disabled":
					c.ModeProfiles = map[string]ModeProfile{"online.identity5": {Enabled: false}}
				case "global_disabled":
					disabled := false
					c.Enabled = &disabled
				}
				want, wantOK := previousOnlineResolution(c)
				got, ok := ResolveMode(c, "online.identity5")
				if ok != wantOK || !reflect.DeepEqual(got, want) {
					t.Fatal("local migration changed an online profile/snapshot")
				}
			})
		}
	}
	for _, mode := range []string{"local.identity5", "local.team4", "local.landlord3"} {
		ids := []string{}
		for _, c := range Templates().Characters {
			if resolved, ok := ResolveMode(c, mode); ok {
				ids = append(ids, resolved.ID)
			}
		}
		want := []string{"jiang", "songml", "daili", "zhangxl", "luxun", "lanping", "wangyq", "shinji", "wangjw"}
		if !reflect.DeepEqual(ids, want) {
			t.Fatalf("builtin default %s roster changed: %+v", mode, ids)
		}
	}
}
