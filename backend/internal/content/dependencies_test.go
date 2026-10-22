package content

import "testing"

func TestPackageSkillDependenciesAndDerivedFlags(t *testing.T) {
	for _, id := range []string{"jiang", "lanping", "wangjw", "luxun", "shinji"} {
		d := Templates()
		for _, c := range d.Characters {
			if c.ID != id {
				continue
			}
			if err := ValidateCharacter(c); err != nil {
				t.Fatal(err)
			}
			for i := range c.Skills {
				broken := c
				broken.Skills = append([]Skill(nil), c.Skills...)
				broken.Skills[i].Derived = !broken.Skills[i].Derived
				if ValidateCharacter(broken) == nil {
					t.Fatalf("accepted derived toggle %s", c.Skills[i].ID)
				}
			}
		}
	}
	d := Templates()
	for _, c := range d.Characters {
		if c.ID != "lanping" {
			continue
		}
		c.ModeProfiles = nil
		c.Skills = c.Skills[:3]
		if ValidateCharacter(c) == nil {
			t.Fatal("accepted awakening without derived ability")
		}
	}
}
