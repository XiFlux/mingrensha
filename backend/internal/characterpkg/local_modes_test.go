package characterpkg_test

import (
	"testing"

	"mingrensha/backend/internal/characterpkg"
	"mingrensha/backend/internal/content"
)

func TestStandardArchiveSharesNativeAliasesAcrossLocalAndOnlineModes(t *testing.T) {
	c, picture := fixture(t)
	c.ID = "cross_mode_actor"
	for i := range c.Skills {
		key := content.SkillKey(c.Skills[i])
		c.Skills[i].ID = "alias_" + key
		c.Skills[i].Implementation = &content.SkillImplementation{Type: "native", Handler: "builtin/" + key + "@1"}
	}
	c.ModeProfiles = map[string]content.ModeProfile{}
	for _, mode := range []string{"online.identity5", "local.identity5", "local.team4", "local.landlord3"} {
		c.ModeProfiles[mode] = content.ModeProfile{Enabled: true}
	}
	raw := build(t, c, picture)
	pkg, err := characterpkg.Read(raw, capabilities(), nil)
	if err != nil {
		t.Fatal(err)
	}
	for _, mode := range []string{"online.identity5", "local.identity5", "local.team4", "local.landlord3"} {
		resolved, ok := content.ResolveMode(pkg.Character, mode)
		if !ok || resolved.ID != c.ID || len(resolved.Skills) != len(c.Skills) {
			t.Fatalf("same standard package failed to resolve %s", mode)
		}
		for i, s := range resolved.Skills {
			if s.ID != c.Skills[i].ID || content.SkillKey(s) != content.SkillKey(c.Skills[i]) {
				t.Fatalf("skill identity or implementation binding changed in %s", mode)
			}
		}
		if resolved.PackageRef == nil || resolved.PackageRef.Checksum != characterpkg.Digest(raw) {
			t.Fatal("mode resolution lost the package snapshot")
		}
	}
}

func TestStandardArchiveSupportsLocalTemplateModeOverrides(t *testing.T) {
	c, picture := fixture(t)
	c.ID = "local_template_actor"
	c.Skills = []content.Skill{}
	templates := []content.Skill{}
	for _, key := range []string{"start_draw", "hand_limit", "immune_sha", "immune_ansha", "immune_juedou", "immune_nanman", "immune_wanjian"} {
		templates = append(templates, content.Skill{ID: "local_" + key, Name: "通用能力", Tag: "锁定技", Text: "标准角色包通用模板。", Implementation: &content.SkillImplementation{Type: "template", Handler: "template/" + key + "@1"}})
	}
	c.ModeProfiles = map[string]content.ModeProfile{"online.identity5": {Enabled: true}}
	for _, mode := range []string{"local.identity5", "local.team4", "local.landlord3"} {
		c.ModeProfiles[mode] = content.ModeProfile{Enabled: true, Skills: &templates}
	}
	pkg, err := characterpkg.Read(build(t, c, picture), capabilities(), nil)
	if err != nil {
		t.Fatal(err)
	}
	for _, mode := range []string{"local.identity5", "local.team4", "local.landlord3"} {
		resolved, ok := content.ResolveMode(pkg.Character, mode)
		if !ok || len(resolved.Skills) != 7 {
			t.Fatalf("local template profile not imported for %s", mode)
		}
	}
	online, ok := content.ResolveMode(pkg.Character, "online.identity5")
	if !ok || len(online.Skills) != 0 {
		t.Fatal("local-only template override leaked into the unchanged online mode")
	}
}

func TestStandardArchiveRejectsInvalidLocalCapabilityProfile(t *testing.T) {
	for _, scenario := range []string{"unknown", "missing_dependency"} {
		t.Run(scenario, func(t *testing.T) {
			c, picture := fixture(t)
			c.ID = "invalid_local_actor"
			c.Skills = []content.Skill{}
			skills := []content.Skill{{ID: "invalid_native", Name: "错误能力", Tag: "锁定技", Text: "此能力不可执行。", Implementation: &content.SkillImplementation{Type: "native", Handler: "builtin/not_registered@1"}}}
			if scenario == "missing_dependency" {
				for _, base := range content.Templates().Characters {
					if base.ID == "jiang" {
						for _, skill := range base.Skills {
							if content.SkillKey(skill) == "huidi" {
								skills = []content.Skill{skill}
								break
							}
						}
					}
				}
			}
			c.ModeProfiles = map[string]content.ModeProfile{"local.identity5": {Enabled: true, Skills: &skills}}
			if _, err := characterpkg.Read(build(t, c, picture), capabilities(), nil); err == nil {
				t.Fatal("import accepted an invalid local skill profile")
			}
		})
	}
}
