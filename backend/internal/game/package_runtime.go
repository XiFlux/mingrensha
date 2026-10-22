package game

import (
	"mingrensha/backend/internal/content"
	"sort"
	"strings"
)

type CurrentForm struct {
	Form     string `json:"form"`
	Name     string `json:"name"`
	Portrait string `json:"portrait"`
}
type SkillAction struct {
	ID      string `json:"id"`
	Handler string `json:"handler"`
	Name    string `json:"name"`
	Kind    string `json:"kind"`
}

var fallbackStatusSkills = func() map[string]content.Skill {
	out := map[string]content.Skill{}
	for _, ch := range content.Templates().Characters {
		for _, s := range ch.Skills {
			key := content.SkillKey(s)
			if key == "chongyan" || key == "yuhuo" {
				out[key] = s
			}
		}
	}
	return out
}()

func (r *Room) character(seat int) *Character {
	if seat < 0 || seat >= len(r.Members) || r.Members[seat] == nil {
		return nil
	}
	for i := range r.Characters {
		if r.Characters[i].ID == r.Members[seat].CharID {
			return &r.Characters[i]
		}
	}
	return nil
}
func (r *Room) characterSkills(seat int) []content.Skill {
	if ch := r.character(seat); ch != nil {
		return ch.Skills
	}
	return nil
}
func (r *Room) commandSkillKey(seat int, id string) string {
	for _, s := range r.characterSkills(seat) {
		if s.ID == id {
			return content.SkillKey(s)
		}
	}
	// Canonical keys remain accepted for older clients and fixed engine decisions.
	return id
}
func (r *Room) currentSkills(seat int) []content.Skill {
	out := []content.Skill{}
	for _, s := range r.characterSkills(seat) {
		key := content.SkillKey(s)
		state := r.Members[seat].Skills
		if key == "fenggong" && state.Flags["awakened"] {
			continue
		}
		if key == "chaocuo" && state.Mission != "" && state.Mission != "pending" {
			continue
		}
		if key == "weian" && state.Flags["weianUp"] {
			s.Name += "·二"
		}
		if s.Derived {
			active := r.has(seat, key)
			if key == "chongyan" || key == "yuhuo" {
				active = r.Members[seat].Skills.Flags[key]
			}
			if !active {
				continue
			}
		} else if key == "weian" || key == "xigu" || key == "guilu" {
			if !r.has(seat, key) {
				continue
			}
		}
		// Normalize the binding for legacy snapshots as well, keeping ID/name intact.
		if s.Implementation == nil {
			s.Implementation = &content.SkillImplementation{Type: "native", Handler: "builtin/" + key + "@1"}
		}
		out = append(out, s)
	}
	// Floods apply public derived status to every affected player, including one
	// whose character did not originally own the flood source skill.
	for _, key := range []string{"chongyan", "yuhuo"} {
		if !r.Members[seat].Skills.Flags[key] {
			continue
		}
		found := false
		for _, s := range out {
			if content.SkillKey(s) == key {
				found = true
			}
		}
		if found {
			continue
		}
		var definition *content.Skill
		for _, ch := range r.Characters {
			for _, s := range ch.Skills {
				if content.SkillKey(s) == key {
					copy := s
					definition = &copy
					break
				}
			}
			if definition != nil {
				break
			}
		}
		if definition == nil {
			if s, ok := fallbackStatusSkills[key]; ok {
				definition = &s
			}
		}
		if definition != nil {
			definition.Derived = true
			if definition.Implementation == nil {
				definition.Implementation = &content.SkillImplementation{Type: "native", Handler: "builtin/" + key + "@1"}
			}
			out = append(out, *definition)
		}
	}
	return out
}
func (r *Room) currentForm(seat int) *CurrentForm {
	ch := r.character(seat)
	if ch == nil {
		return nil
	}
	state := r.Members[seat].Skills
	if ch.Presentation != nil {
		// Only public flags are used; hidden roles/cards never affect this projection.
		keys := []string{}
		for key := range ch.Presentation.Forms {
			keys = append(keys, key)
		}
		// Deterministic ordering when a pack defines several matching forms.
		sort.Strings(keys)
		for _, key := range keys {
			f := ch.Presentation.Forms[key]
			if (f.Condition == "awakened" && state.Flags["awakened"]) || (f.Condition == "mission_success" && state.Mission == "success") || (f.Condition == "mission_fail" && state.Mission == "fail") {
				name := f.Name
				if name == "" {
					name = ch.Name
				}
				return &CurrentForm{Form: key, Name: name, Portrait: f.Portrait}
			}
		}
	}
	if state.Flags["awakened"] && ch.AwakenedPortrait != "" {
		return &CurrentForm{Form: "awakened", Name: ch.AwakenedName, Portrait: ch.AwakenedPortrait}
	}
	if f, ok := ch.Forms[state.Mission]; ok {
		name := f.Name
		if name == "" {
			name = ch.Name
		}
		return &CurrentForm{Form: state.Mission, Name: name, Portrait: f.Portrait}
	}
	return nil
}
func (r *Room) skillActions(seat int) []SkillAction {
	out := []SkillAction{}
	if r.Status != "playing" || !r.living(seat) || r.Turn != seat || r.Discarding || r.Rules == nil || r.Rules.Decision != nil || r.Rules.Phase != "play" {
		return out
	}
	p := r.Members[seat]
	for _, s := range r.currentSkills(seat) {
		key := content.SkillKey(s)
		switch key {
		case "anliu", "huidi", "bangzhu", "wanzun", "huomo", "chujian":
			if key == "huidi" && p.Skills.Flags["huidiUsed"] {
				continue
			}
			if key != "chujian" && p.Skills.Used[key] {
				continue
			}
			out = append(out, SkillAction{ID: s.ID, Handler: s.Implementation.Handler, Name: s.Name, Kind: key})
		}
	}
	return out
}
func (r *Room) cardImmunity(seat int, kind string) (content.Skill, bool) {
	if r.Engine != PackagesEngine {
		return content.Skill{}, false
	}
	for _, s := range r.characterSkills(seat) {
		if !s.Derived && s.Implementation != nil && s.Implementation.Type == "template" && content.SkillKey(s) == "immune_"+kind {
			return s, true
		}
	}
	return content.Skill{}, false
}
func (r *Room) decisionTitle(x Step) string {
	key := strings.Split(x.Kind, "-")[0]
	// These decision families use the initiating skill's name.
	switch key {
	case "ciyou", "qibi", "huomo", "weian", "fenggong", "guilu", "wanzun", "shouxi", "fudi", "kaige", "chujian", "chongyan", "lianmou":
		for _, seat := range []int{x.Target, x.Source} {
			for _, s := range r.characterSkills(seat) {
				if content.SkillKey(s) == key {
					return s.Name
				}
			}
		}
	}
	return ""
}
