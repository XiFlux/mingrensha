package content

import (
	"encoding/json"
	"fmt"
	"mingrensha/backend/internal/basepack"
	"mingrensha/backend/internal/ruleprogram"
)

// Declarative skills can name cards outside of a deck; validate against the
// formal definitions, including cards used only by skills.
func validateCardReferences(d Document) error {
	var base struct{ Cards map[string]json.RawMessage }
	if err := json.Unmarshal(basepack.Freeze(d.BaseRules), &base); err != nil {
		return err
	}
	check := func(character, scope string, skills []Skill) error {
		for _, sk := range skills {
			if len(sk.Program) == 0 {
				continue
			}
			var p ruleprogram.Program
			if err := json.Unmarshal(sk.Program, &p); err != nil {
				return fmt.Errorf("%s %s %s: %w", character, scope, sk.ID, err)
			}
			ids := append([]string(nil), p.ImmuneTo...)
			for _, r := range p.TargetRules {
				ids = append(ids, r.Card)
			}
			for _, r := range p.DeckAdditions {
				ids = append(ids, r.Kind)
			}
			for _, r := range p.Responses {
				ids = append(ids, r.Card)
			}
			for _, id := range ids {
				if _, ok := base.Cards[id]; !ok {
					return fmt.Errorf("角色 %s %s 技能 %s 引用了未定义的游戏牌 %s", character, scope, sk.ID, id)
				}
			}
		}
		return nil
	}
	for _, ch := range d.SalonCharacters {
		if err := check(ch.ID, "", ch.Skills); err != nil {
			return err
		}
		for scope, p := range ch.ModeProfiles {
			if p.Skills != nil {
				if err := check(ch.ID, scope, *p.Skills); err != nil {
					return err
				}
			}
		}
	}
	return nil
}
