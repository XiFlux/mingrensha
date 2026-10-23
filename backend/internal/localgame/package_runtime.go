package localgame

import (
	"encoding/json"
	"fmt"
	"strings"

	"mingrensha/backend/internal/content"
	"mingrensha/backend/internal/localcaps"
)

// The browser and native test runner use the same data-only package schema.
// This resolver intentionally does not call content.ResolveMode: its legacy
// local-ID guard belongs to the previous TS implementation, not this engine.
func (e *Engine) resolveCharacter(id, mode string) (*content.Character, error) {
	cacheKey := mode + "\x00" + id
	if c := e.Resolved[cacheKey]; c != nil {
		return c, nil
	}
	for _, source := range e.Catalog {
		if source.ID != id {
			continue
		}
		var c content.Character
		b, err := json.Marshal(source)
		if err != nil {
			return nil, err
		}
		if err = json.Unmarshal(b, &c); err != nil {
			return nil, err
		}
		if profile, ok := localProfile(c, mode); ok {
			if profile.InitialHP != nil {
				v := *profile.InitialHP
				c.InitialHP = &v
				c.HP = v
			}
			if profile.MaxHP != nil {
				c.MaxHP = *profile.MaxHP
			}
			if profile.Skills != nil {
				c.Skills = *profile.Skills
			}
		}
		for _, skill := range c.Skills {
			if err := content.ValidateSkill(skill); err != nil {
				return nil, err
			}
		}
		if e.Resolved == nil {
			e.Resolved = map[string]*content.Character{}
		}
		e.Resolved[cacheKey] = &c
		return &c, nil
	}
	return nil, fmt.Errorf("角色不存在：%s", id)
}

func localProfile(c content.Character, mode string) (content.ModeProfile, bool) {
	if p, ok := c.ModeProfiles["local."+mode]; ok {
		return p, true
	}
	for _, base := range content.Templates().Characters {
		if base.ID == c.ID {
			p, ok := base.ModeProfiles["local."+mode]
			return p, ok
		}
	}
	return content.ModeProfile{}, false
}

// Explicit historical/tutorial configurations may name a disabled character;
// eligibility is enforced at the draft pool rather than breaking saved fixtures.
func (e *Engine) eligibleCharacter(c content.Character, mode string) bool {
	if c.Enabled != nil && !*c.Enabled {
		return false
	}
	if profile, ok := localProfile(c, mode); ok && !profile.Enabled {
		return false
	}
	_, err := e.resolveCharacter(c.ID, mode)
	return err == nil
}

func (e *Engine) character(s *State, pid int) *content.Character {
	if pid < 0 || pid >= len(s.Players) {
		return nil
	}
	c, _ := e.resolveCharacter(s.Players[pid].CharID, s.Mode)
	return c
}

func (e *Engine) declaredSkill(s *State, pid int, key string) *content.Skill {
	c := e.character(s, pid)
	if c == nil {
		return nil
	}
	for _, skill := range c.Skills {
		if content.SkillKey(skill) == key {
			copy := skill
			return &copy
		}
	}
	return nil
}

func (e *Engine) has(s *State, pid int, key string) bool {
	if pid < 0 || pid >= len(s.Players) {
		return false
	}
	p := s.Players[pid]
	if key == "chongyan" {
		return p.Chongyan
	}
	if key == "yuhuo" {
		return p.Yuhuo
	}
	if e.declaredSkill(s, pid, key) == nil {
		return false
	}
	switch key {
	case "weian":
		return p.LP != nil && !p.LP.WeianLost
	case "xigu":
		return p.LP != nil && p.LP.Xigu
	case "fenggong":
		return p.LP != nil && !p.LP.Awakened
	case "luanquan":
		return p.LP != nil && p.LP.Luanquan
	case "guilu":
		return p.WJW != nil && p.WJW.Mission != "fail"
	case "chaocuo":
		return p.WJW != nil && p.WJW.Mission == "pending"
	case "kaige":
		return p.WJW != nil && p.WJW.Mission == "success"
	case "xuni", "moshui":
		return false // description-only derivative, not a trigger
	}
	return true
}

func (e *Engine) initialisePlayerSkills(s *State, pid int) {
	p := s.Players[pid]
	if e.declaredSkill(s, pid, "weian") != nil || e.declaredSkill(s, pid, "fenggong") != nil || e.declaredSkill(s, pid, "xigu") != nil {
		p.LP = &LanpingState{Weian: 1, Xigu: e.declaredSkill(s, pid, "xigu") != nil}
	}
	if e.declaredSkill(s, pid, "guilu") != nil || e.declaredSkill(s, pid, "chaocuo") != nil {
		p.WJW = &WangjwState{Mission: "pending"}
	}
}

func (e *Engine) currentSkills(s *State, pid int) []content.Skill {
	out := []content.Skill{}
	c := e.character(s, pid)
	if c == nil {
		return out
	}
	p := s.Players[pid]
	for _, skill := range c.Skills {
		key := content.SkillKey(skill)
		if skill.Derived && key != "luanquan" && key != "kaige" {
			continue
		}
		if !e.has(s, pid, key) {
			continue
		}
		if key == "weian" && p.LP != nil && p.LP.Weian == 2 {
			skill.Name += "·二"
		}
		if key == "chaocuo" && p.WJW != nil {
			skill.Name = fmt.Sprintf("%s %d/2", skill.Name, p.WJW.HitStreak)
		}
		out = append(out, skill)
	}
	return out
}

func (e *Engine) currentForm(s *State, pid int) string {
	p := s.Players[pid]
	if p.LP != nil && p.LP.Awakened {
		return "awakened"
	}
	if p.WJW != nil && p.WJW.Mission != "pending" {
		return "mission_" + p.WJW.Mission
	}
	return ""
}

func (e *Engine) displayName(s *State, pid int) string {
	c := e.character(s, pid)
	if c == nil {
		return s.Players[pid].CharID
	}
	condition := e.currentForm(s, pid)
	if c.Presentation != nil {
		for _, f := range c.Presentation.Forms {
			if f.Condition == condition && f.Name != "" {
				return f.Name
			}
		}
	}
	if condition == "awakened" && c.AwakenedName != "" {
		return c.AwakenedName
	}
	if strings.HasPrefix(condition, "mission_") {
		if f, ok := c.Forms[strings.TrimPrefix(condition, "mission_")]; ok && f.Name != "" {
			return f.Name
		}
	}
	return c.Name
}

func (e *Engine) templateAmount(s *State, pid int, key string) int {
	if skill := e.declaredSkill(s, pid, key); skill != nil {
		return content.SkillParam(*skill, "amount")
	}
	return 0
}

func (e *Engine) templateImmune(s *State, pid int, kind string) bool {
	return e.has(s, pid, "immune_"+kind)
}

// LocalCapabilityHandlers is also used by the generated editor capability
// manifest. There is no executable source code inside a character ZIP.
func LocalCapabilityHandlers() []string {
	return localcaps.Handlers()
}
