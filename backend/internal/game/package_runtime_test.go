package game

import (
	"encoding/json"
	"fmt"
	"mingrensha/backend/internal/content"
	"strings"
	"testing"
)

func packageSkill(id, handler string, amount *int) content.Skill {
	typ := "native"
	if strings.HasPrefix(handler, "template/") {
		typ = "template"
	}
	s := content.Skill{ID: id, Name: "测试" + id, Tag: "锁定技", Text: "测试技能", Implementation: &content.SkillImplementation{Type: typ, Handler: handler}}
	if amount != nil {
		s.Params = map[string]int{"amount": *amount}
	}
	return s
}
func packageInt(n int) *int { return &n }
func packageCharacter(doc content.Document, skills ...content.Skill) content.Character {
	c := doc.Characters[0]
	c.ID = "package_test"
	c.Skills = skills
	c.ModeProfiles = map[string]content.ModeProfile{"online.identity5": {Enabled: true}, "local.identity5": {}, "local.team4": {}, "local.landlord3": {}}
	c.PackageRef = &content.PackageRef{ID: "org.test.character", Version: "1.0.0", Checksum: strings.Repeat("a", 64)}
	return c
}
func packageRoom(t *testing.T, doc content.Document) *Room {
	t.Helper()
	r, e := NewRulesRoom(RandomID(), "123456", "pinned", doc, Member{UserID: "u0"}, rulesNow)
	if e != nil {
		t.Fatal(e)
	}
	roles := []string{"commander", "staff", "rebel", "rebel", "agent"}
	for i := range 5 {
		id := r.Characters[i].ID
		if i == 1 {
			id = "package_test"
		}
		r.Members[i] = &Member{UserID: fmt.Sprint("u", i), UID: fmt.Sprint(12345678 + i), Nickname: fmt.Sprint("玩家", i), Seat: i, CharID: id, Role: roles[i], Ready: true, Confirmed: true, Alive: true}
	}
	return r
}
func TestPackageTemplatesExecuteAndRestore(t *testing.T) {
	d := content.Templates()
	c := packageCharacter(d, packageSkill("supply", "template/start_draw@1", packageInt(2)), packageSkill("reserve", "template/hand_limit@1", packageInt(3)), packageSkill("ward", "template/immune_sha@1", nil))
	d.Characters = append(d.Characters, c)
	if err := content.Validate(d, true); err != nil {
		t.Fatal(err)
	}
	r := packageRoom(t, d)
	if err := r.startRules(rulesNow); err != nil {
		t.Fatal(err)
	}
	if r.Engine != PackagesEngine || len(r.Members[1].Hand) != 6 || r.handLimit(1) != r.Members[1].HP+3 {
		t.Fatal("template parameters did not affect rules")
	}
	before := r.Members[1].HP
	r.effectRules(Step{Card: testCard("immune", "sha"), Source: 0, Target: 1, Amount: 1}, rulesNow)
	if r.Members[1].HP != before || r.Rules.Decision != nil {
		t.Fatal("immunity did not cancel card")
	}
	raw, _ := json.Marshal(r)
	var restored Room
	if err := json.Unmarshal(raw, &restored); err != nil {
		t.Fatal(err)
	}
	if !SupportedEngine(restored.Engine) || restored.handLimit(1) != r.handLimit(1) {
		t.Fatal("package rules failed snapshot restore")
	}
	v := restored.View("u0", rulesNow)
	if len(v.Hand) != len(r.Members[0].Hand) || v.Members[1].Role != "" || len(v.Members[1].ActiveSkills) != 3 {
		t.Fatal("package projection changed privacy or lost skills")
	}
	// The v2 executor remains deliberately unaware of template behavior.
	restored.Engine = SkillsEngine
	if restored.handLimit(1) != restored.Members[1].HP {
		t.Fatal("template executed in legacy v2")
	}
}
func TestPackageNativeAliasDispatchAndProjection(t *testing.T) {
	d := content.Templates()
	c := packageCharacter(d, packageSkill("river", "builtin/anliu@1", nil))
	d.Characters = append(d.Characters, c)
	r := packageRoom(t, d)
	if err := r.startRules(rulesNow); err != nil {
		t.Fatal(err)
	}
	clearRules(r)
	r.Members[0].CharID = "package_test"
	r.Members[0].Hand = []Card{testCard("cost", "sha")}
	v := r.View("u0", rulesNow)
	if len(v.SkillActions) != 1 || v.SkillActions[0].ID != "river" || v.SkillActions[0].Kind != "anliu" {
		t.Fatal("alias action not projected", v.SkillActions)
	}
	if !r.has(0, "anliu") {
		t.Fatal("ability lookup still depends on skill ID")
	}
	rulesApply(t, r, 0, Command{Kind: "skill", Skill: "river", CardID: "cost", Targets: []int{2, 3}})
	if r.Members[2].HP != 3 || r.Members[3].HP != 3 || !r.Members[0].Skills.Used["anliu"] {
		t.Fatal("alias did not execute native implementation")
	}
	if len(r.View("u0", rulesNow).SkillActions) != 0 {
		t.Fatal("used alias still advertised")
	}
	if !strings.Contains(strings.Join(r.Log, "\n"), "测试river") {
		t.Fatal("alias name missing from public skill log")
	}
}
func TestPackageModeOverridesPinnedToRoom(t *testing.T) {
	d := content.Templates()
	c := packageCharacter(d, packageSkill("supply", "template/start_draw@1", packageInt(2)))
	c.Presentation = &content.Presentation{Forms: map[string]content.PresentationForm{"awakened": {Condition: "awakened", Name: "新形态", Portrait: c.Portrait}}}
	c.ModeProfiles["online.identity5"] = content.ModeProfile{Enabled: true, InitialHP: packageInt(2), MaxHP: packageInt(5)}
	d.Characters = append(d.Characters, c)
	r := packageRoom(t, d)
	source := &d.Characters[len(d.Characters)-1]
	source.Skills[0].Params["amount"] = 4
	source.PackageRef.Version = "2.0.0"
	source.Presentation.Forms["awakened"] = content.PresentationForm{Condition: "awakened", Name: "已修改", Portrait: c.Portrait}
	if err := r.startRules(rulesNow); err != nil {
		t.Fatal(err)
	}
	if r.Members[1].HP != 2 || r.Members[1].MaxHP != 5 || len(r.Members[1].Hand) != 6 || r.character(1).PackageRef.Version != "1.0.0" {
		t.Fatal("catalog edit changed pinned room config")
	}
	r.Members[1].Skills.Flags["awakened"] = true
	if f := r.View("u0", rulesNow).Members[1].CurrentForm; f == nil || f.Name != "新形态" {
		t.Fatal("generic public form not pinned", f)
	}
	source.ModeProfiles["online.identity5"] = content.ModeProfile{}
	next := packageRoom(t, d)
	for _, ch := range next.Characters {
		if ch.ID == source.ID {
			t.Fatal("disabled character entered new room")
		}
	}
	// Clearing a profile's skills must not mean inheriting the base list.
	empty := []content.Skill{}
	source.ModeProfiles["online.identity5"] = content.ModeProfile{Enabled: true, Skills: &empty}
	effective, ok := content.ResolveMode(*source, "online.identity5")
	if !ok || len(effective.Skills) != 0 {
		t.Fatal("empty skill override inherited base")
	}
}
func TestPackageValidationRejectsUnknownOrMisleadingCapabilities(t *testing.T) {
	d := content.Templates()
	c := packageCharacter(d, packageSkill("supply", "template/start_draw@1", packageInt(5)))
	if content.ValidateCharacter(c) == nil {
		t.Fatal("out of range parameter accepted")
	}
	c.Skills[0] = packageSkill("supply", "native/execute@1", nil)
	if content.ValidateCharacter(c) == nil {
		t.Fatal("unknown executable handler accepted")
	}
	c.Skills[0] = packageSkill("river", "builtin/anliu@1", nil)
	c.Skills[0].Params = map[string]int{"damage": 5}
	if content.ValidateCharacter(c) == nil {
		t.Fatal("ignored native parameter accepted")
	}
	c.Skills[0].Params = nil
	c.ModeProfiles["online.team4"] = content.ModeProfile{Enabled: true}
	if content.ValidateCharacter(c) == nil {
		t.Fatal("unimplemented network mode accepted")
	}
	delete(c.ModeProfiles, "online.team4")
	c.ModeProfiles["local.identity5"] = content.ModeProfile{Enabled: true}
	if err := content.ValidateCharacter(c); err != nil {
		t.Fatal("registered local Go alias rejected", err)
	}
	c.ModeProfiles = nil
	if _, ok := content.ResolveMode(c, "local.identity5"); !ok {
		t.Fatal("registered ability unavailable in local Go engine")
	}
	var builtin content.Character
	for _, ch := range d.Characters {
		if ch.ID == "jiang" {
			builtin = ch
		}
	}
	builtin.Skills = builtin.Skills[:1]
	builtin.ModeProfiles = map[string]content.ModeProfile{"local.identity5": {Enabled: true}}
	if err := content.ValidateCharacter(builtin); err != nil {
		t.Fatal("valid local Go skill override rejected", err)
	}
}
func TestLegacyRulesAndBasicSnapshotsStillSupported(t *testing.T) {
	for _, engine := range []string{Engine, SkillsEngine, PackagesEngine} {
		if !SupportedEngine(engine) {
			t.Fatal("lost engine", engine)
		}
	}
	if SupportedEngine("unknown") {
		t.Fatal("unknown engine supported")
	}
	r := rulesFixture(t)
	r.Engine = SkillsEngine
	clearRules(r)
	skillCharacter(t, r, 0, "daili")
	r.Members[0].Hand = []Card{testCard("legacy", "sha")}
	rulesApply(t, r, 0, Command{Kind: "skill", Skill: "anliu", CardID: "legacy", Targets: []int{2, 3}})
	if r.Members[2].HP != 3 || r.Members[3].HP != 3 {
		t.Fatal("legacy v2 behavior changed")
	}
}

func TestPackageImmunitiesAndGlobalDerivedStatuses(t *testing.T) {
	for _, kind := range []string{"sha", "ansha", "juedou", "nanman", "wanjian"} {
		t.Run(kind, func(t *testing.T) {
			d := content.Templates()
			c := packageCharacter(d, packageSkill("ward", "template/immune_"+kind+"@1", nil))
			d.Characters = append(d.Characters, c)
			r := packageRoom(t, d)
			if err := r.startRules(rulesNow); err != nil {
				t.Fatal(err)
			}
			clearRules(r)
			r.Members[1].CharID = "package_test"
			r.effectRules(Step{Card: testCard("attack", kind), Source: 0, Target: 1, Amount: 1}, rulesNow)
			if r.Rules.Decision != nil || len(r.Rules.Queue) != 0 || r.Members[1].HP != 4 {
				t.Fatal("immunity failed", kind)
			}
		})
	}
	r := rulesFixture(t)
	clearRules(r)
	r.Members[1].CharID = "huang"
	r.Members[1].Skills.Flags["chongyan"] = true
	v := r.View("u0", rulesNow)
	found := false
	for _, s := range v.Members[1].ActiveSkills {
		if content.SkillKey(s) == "chongyan" {
			found = true
		}
	}
	if !found {
		t.Fatal("flood status vanished on a character without native flood skill")
	}
}

func TestPackagePublishingRequiresEnoughCharactersPerMode(t *testing.T) {
	for _, mode := range []string{"online.identity5", "local.identity5", "local.team4", "local.landlord3"} {
		t.Run(mode, func(t *testing.T) {
			d := content.Templates()
			for i := range d.Characters {
				if d.Characters[i].ModeProfiles == nil {
					d.Characters[i].ModeProfiles = map[string]content.ModeProfile{}
				}
				d.Characters[i].ModeProfiles[mode] = content.ModeProfile{Enabled: false}
			}
			if err := content.Validate(d, false); err != nil {
				t.Fatal("incomplete draft must remain editable", err)
			}
			if content.Validate(d, true) == nil {
				t.Fatal("unplayable mode published", mode)
			}
		})
	}
}
