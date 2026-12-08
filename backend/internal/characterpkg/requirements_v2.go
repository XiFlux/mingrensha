package characterpkg

import (
	"fmt"
	"maps"
	"slices"
	"strings"

	"mingrensha/backend/internal/content"
	"mingrensha/backend/internal/ruleprogram"
)

func characterEngineCapabilities(c content.Character) ([]string, error) {
	needed := map[string]bool{ruleprogram.CoreCapability: true}
	validateTable := func(skills []content.Skill, mode string) error {
		bound := map[string]bool{}
		for _, skill := range skills {
			file, field := "skills/"+skill.ID+".json", "program"
			if mode != "" {
				file, field = "modes.json", mode+".skills."+skill.ID+".program"
			}
			program, err := ruleprogram.Decode(skill.Program)
			if err != nil {
				return issue("INVALID_RULE", file, field, err)
			}
			for _, capability := range program.Capabilities {
				if bound[capability] {
					return issue("INVALID_RULE", file, field+".capabilities", fmt.Errorf("同一技能表只能绑定一次 %s", capability))
				}
				bound[capability] = true
			}
			for _, capability := range ruleprogram.RequiredCapabilities(program) {
				needed[capability] = true
			}
		}
		if err := ruleprogram.ValidateBindings(bound); err != nil {
			if mode != "" {
				return issue("INVALID_RULE", "modes.json", mode+".skills", err)
			}
			return issue("INVALID_RULE", "manifest.json", "skillOrder", err)
		}
		return nil
	}
	if err := validateTable(c.Skills, ""); err != nil {
		return nil, err
	}
	for _, mode := range slices.Sorted(maps.Keys(c.ModeProfiles)) {
		if p := c.ModeProfiles[mode]; p.Skills != nil {
			if err := validateTable(*p.Skills, mode); err != nil {
				return nil, err
			}
		}
	}
	return slices.Sorted(maps.Keys(needed)), nil
}

func requireDeclaredCapabilities(needed, declared []string) error {
	var omitted []string
	for _, capability := range needed {
		if !slices.Contains(declared, capability) {
			omitted = append(omitted, capability)
		}
	}
	if len(omitted) > 0 {
		return issue("MISSING_CAPABILITY", "manifest.json", "requires.engineCapabilities", fmt.Errorf("缺少所需能力：%s", strings.Join(omitted, "、")))
	}
	return nil
}
