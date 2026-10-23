package localgame

import (
	"bytes"
	"encoding/json"
	"image"
	"image/png"
	"testing"

	"mingrensha/backend/internal/characterpkg"
	"mingrensha/backend/internal/content"
)

func packageFixture(t *testing.T, base string) (*Engine, *State) {
	t.Helper()
	chars := content.Templates().Characters
	var actor content.Character
	for _, c := range chars {
		if c.ID == base {
			actor = c
			break
		}
	}
	if actor.ID == "" {
		t.Fatalf("missing builtin %s", base)
	}
	actor.ID = "package_actor"
	actor.Name = "角色包测试"
	actor.Enabled = nil
	actor.ModeProfiles = map[string]content.ModeProfile{}
	for i := range actor.Skills {
		key := content.SkillKey(actor.Skills[i])
		actor.Skills[i].ID = "package_" + key
		actor.Skills[i].Implementation = &content.SkillImplementation{Type: "native", Handler: "builtin/" + key + "@1"}
	}
	e := NewEngine(append(chars, actor))
	s := &State{Mode: "identity5", Players: []*Player{{ID: 0, CharID: actor.ID, HP: actor.HP, MaxHP: actor.MaxHP, Alive: true, IsHuman: true, Hand: []*Card{}}}, Phase: "play", Deck: []*Card{}, Discard: []*Card{}, Table: []TableCard{}, EffectQueue: []*Pending{}, Log: []LogEntry{}}
	e.initialisePlayerSkills(s, 0)
	return e, s
}

func templateSkill(key string, amount int) content.Skill {
	s := content.Skill{ID: "custom_" + key, Name: "角色包能力 " + key, Tag: "锁定技", Text: "能力行为验证。", Implementation: &content.SkillImplementation{Type: "template", Handler: "template/" + key + "@1"}}
	if key == "start_draw" || key == "hand_limit" {
		s.Params = map[string]int{"amount": amount}
	}
	return s
}

func TestPackageTemplateActualDrawAndHandLimit(t *testing.T) {
	chars := content.Templates().Characters
	actor := chars[0]
	actor.ID = "package_actor"
	actor.Enabled = nil
	actor.ModeProfiles = map[string]content.ModeProfile{}
	actor.Skills = []content.Skill{templateSkill("start_draw", 2), templateSkill("hand_limit", 3)}
	e := NewEngine(append(chars, actor))
	s, err := e.createGame(GameConfig{Mode: "identity5", Seed: 83, Chars: []string{actor.ID, "huang", "zhang", "hudie", "ruan"}, Roles: []string{"commander", "staff", "agent", "rebel", "rebel"}})
	if err != nil {
		t.Fatal(err)
	}
	if len(realHand(s.Players[0])) != 8 {
		t.Fatalf("4 starting + 2 template + 2 turn cards expected, got %d", len(realHand(s.Players[0])))
	}
	if n := e.handLimit(s, 0); n != s.Players[0].HP+3 {
		t.Fatalf("template hand limit not executed: %d", n)
	}
	if s.CardMoveSeq != 4 || len(s.CardMoves) != 4 {
		t.Fatalf("template draws must emit actual draw events: %+v", s.CardMoves)
	}
	actor.Skills = []content.Skill{templateSkill("start_draw", 0), templateSkill("hand_limit", -3)}
	e = NewEngine(append(chars, actor))
	c, err := e.resolveCharacter(actor.ID, "identity5")
	if err != nil {
		t.Fatal(err)
	}
	probe := &State{Mode: "identity5", Players: []*Player{{ID: 0, CharID: c.ID, HP: 1, MaxHP: 4, Alive: true, Hand: []*Card{}}}}
	if n := e.handLimit(probe, 0); n != 0 {
		t.Fatalf("negative modifier must clamp to 0, got %d", n)
	}
}

func TestPackageTemplateActualCardImmunities(t *testing.T) {
	for _, kind := range []string{"sha", "ansha", "juedou", "nanman", "wanjian"} {
		t.Run(kind, func(t *testing.T) {
			e, s := packageFixture(t, "du")
			actor := &e.Catalog[len(e.Catalog)-1]
			actor.Skills = []content.Skill{templateSkill("immune_"+kind, 0)}
			e.Resolved = nil
			s.Players = append(s.Players, &Player{ID: 1, CharID: "huang", HP: 4, MaxHP: 4, Alive: true, Hand: []*Card{}}, &Player{ID: 2, CharID: "zhang", HP: 4, MaxHP: 4, Alive: true, Hand: []*Card{}})
			s.Turn = 1
			s.Phase = "resolving"
			hp := s.Players[0].HP
			pd := &Pending{Type: kind, Source: 1, Target: 0, Dmg: 1, Black: true}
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
			e.resolve(s)
			if s.Players[0].HP != hp || s.Phase != "play" || s.Ask != nil || s.SkillPrompt != nil {
				t.Fatalf("immunity did not stop card resolution: hp%d phase%s", s.Players[0].HP, s.Phase)
			}
			if len(s.Log) != 1 || s.Log[0].Text == "" {
				t.Fatal("immunity must emit its observable log")
			}
		})
	}
}

func TestPackageRemovingNativeSkillAndCombiningAbilities(t *testing.T) {
	chars := content.Templates().Characters
	for i, c := range chars {
		if c.ID == "daili" {
			chars[i].Skills = []content.Skill{}
			chars[i].ModeProfiles = map[string]content.ModeProfile{}
		}
	}
	e := NewEngine(chars)
	s := &State{Mode: "identity5", Players: []*Player{{ID: 0, CharID: "daili", Alive: true, HP: 4, MaxHP: 4, Hand: []*Card{{ID: "removed", Kind: "sha", Suit: "club", Rank: 3}}}}, Phase: "play"}
	if e.has(s, 0, "anliu") || e.anliuUsability(s, 0).OK {
		t.Fatal("original character ID must not retain a removed package skill")
	}
	e, s = packageFixture(t, "luxun")
	actor := &e.Catalog[len(e.Catalog)-1]
	actor.Skills = append(actor.Skills, content.Skill{ID: "mix_anliu", Name: "暗流", Tag: "出牌阶段限一次", Text: "将手牌当暗杀。", Implementation: &content.SkillImplementation{Type: "native", Handler: "builtin/anliu@1"}})
	e.Resolved = nil
	s.Players = append(s.Players, &Player{ID: 1, CharID: "huang", Alive: true, HP: 4, MaxHP: 4, Hand: []*Card{}}, &Player{ID: 2, CharID: "zhang", Alive: true, HP: 4, MaxHP: 4, Hand: []*Card{}})
	s.Players[0].Hand = []*Card{{ID: "mixed", Kind: "sha", Suit: "club", Rank: 3}}
	e.humanOrAiPlay(s, 0, "mixed", []int{1}, true, "")
	if !s.Players[0].AnliuUsed || s.Pending == nil || s.Pending.Type != "ansha" {
		t.Fatal("mixed native alias did not play as assassination")
	}
	if len(s.Players[0].Hand) != 1 || !s.Players[0].Hand[0].Virtual || s.Players[0].Hand[0].Kind != "sha" {
		t.Fatal("second native ability must produce the original card's virtual copy")
	}
	if s.Players[0].CharID != "package_actor" {
		t.Fatal("combining native abilities must not rewrite character identity")
	}
}

func TestStandardPackageZIPRoundTripExecutesLocally(t *testing.T) {
	e, _ := packageFixture(t, "daili")
	actor := e.Catalog[len(e.Catalog)-1]
	actor.PackageRef = nil
	var pixels bytes.Buffer
	if err := png.Encode(&pixels, image.NewRGBA(image.Rect(0, 0, 32, 32))); err != nil {
		t.Fatal(err)
	}
	raw, err := characterpkg.Build(actor, characterpkg.Manifest{PackageID: "test.local.actor", Version: "1.0.0", Requires: characterpkg.Requirements{EngineCapabilities: []string{"builtin/anliu@1"}, UICapabilities: []string{}}}, func(string) ([]byte, string, error) { return pixels.Bytes(), "image/png", nil })
	if err != nil {
		t.Fatal(err)
	}
	pkg, err := characterpkg.Read(raw, LocalCapabilityHandlers(), nil)
	if err != nil {
		t.Fatal(err)
	}
	engine := NewEngine(append(content.Templates().Characters, pkg.Character))
	s, err := engine.createGame(GameConfig{Mode: "identity5", Seed: 11, Chars: []string{actor.ID, "huang", "zhang", "hudie", "ruan"}, Roles: []string{"commander", "staff", "agent", "rebel", "rebel"}})
	if err != nil {
		t.Fatal(err)
	}
	if !engine.has(s, 0, "anliu") || !engine.anliuUsability(s, 0).OK {
		t.Fatal("re-imported standard package failed to execute local native behavior")
	}
}

func TestInkCleanupDoesNotRewriteHistoricalCardMove(t *testing.T) {
	e, s := packageFixture(t, "du")
	var original Card
	if err := json.Unmarshal([]byte(`{"id":"history","kind":"sha","suit":"diamond","rank":2}`), &original); err != nil {
		t.Fatal(err)
	}
	before, _ := json.Marshal(&original)
	inkCopy := original
	inkCopy.Ink = true
	s.CardMoves = []CardMove{{ID: 1, Reason: "draw", From: MoveLocation{Area: "deck"}, To: MoveLocation{PID: intp(0), Area: "hand"}, Card: &original}}
	s.Discard = []*Card{&inkCopy}
	e.dafen(cloneState(s), s)
	after, _ := json.Marshal(s.CardMoves[0].Card)
	if !bytes.Equal(before, after) {
		t.Fatalf("cleaning the discarded copy rewrote a historical draw event: before %s after %s", before, after)
	}
	if s.Discard[0].Ink {
		t.Fatal("discarded card ink must be removed")
	}
}

func TestPackageAliasesExecuteNativeLocalSkills(t *testing.T) {
	e, s := packageFixture(t, "daili")
	s.Players = append(s.Players, &Player{ID: 1, CharID: "du", HP: 4, MaxHP: 4, Alive: true}, &Player{ID: 2, CharID: "huang", HP: 4, MaxHP: 4, Alive: true})
	s.Players[0].Hand = []*Card{{ID: "native_alias", Kind: "sha", Suit: "spade", Rank: 4}}
	if !e.has(s, 0, "anliu") || !e.anliuUsability(s, 0).OK {
		t.Fatal("native alias must execute without impersonating the original character ID")
	}
	if s.Players[0].CharID != "package_actor" {
		t.Fatal("runtime replaced package identity")
	}
	if got := e.currentSkills(s, 0); len(got) != 1 || got[0].ID != "package_anliu" {
		t.Fatalf("active aliases not projected: %+v", got)
	}
}

func TestPackageAwakeningStateAndFormUseCapabilities(t *testing.T) {
	e, s := packageFixture(t, "lanping")
	if s.Players[0].LP == nil || !e.has(s, 0, "weian") || !e.has(s, 0, "xigu") {
		t.Fatal("package native state not initialized")
	}
	s.Players[0].Turns = 3
	e.checkFenggong(s)
	if s.SkillPrompt == nil || s.SkillPrompt.Type != "fenggong" {
		t.Fatal("alias awakening did not offer choices")
	}
	e.applyFenggong(s, 0, []int{1, 2})
	if e.has(s, 0, "fenggong") || e.has(s, 0, "xigu") || !e.has(s, 0, "luanquan") || s.Players[0].LP.Weian != 2 || e.currentForm(s, 0) != "awakened" {
		t.Fatal("package awakening state mismatch")
	}
	got := e.currentSkills(s, 0)
	if len(got) != 2 || got[0].ID != "package_weian" || got[0].Name != "危安·二" || got[1].ID != "package_luanquan" {
		t.Fatalf("derived skill projection mismatch %+v", got)
	}
}

func TestPackageModeOverridesAndFrozenCatalog(t *testing.T) {
	chars := content.Templates().Characters
	actor := chars[0]
	actor.ID = "package_actor"
	actor.Name = "包内名称"
	actor.Enabled = nil
	initial, maxHP := 2, 5
	skills := []content.Skill{{ID: "extra_cards", Name: "额外摸牌", Tag: "锁定技", Text: "游戏开始时额外摸两张牌。", Implementation: &content.SkillImplementation{Type: "template", Handler: "template/start_draw@1"}, Params: map[string]int{"amount": 2}}}
	actor.ModeProfiles = map[string]content.ModeProfile{"local.identity5": {Enabled: true, InitialHP: &initial, MaxHP: &maxHP, Skills: &skills}, "local.team4": {Enabled: false}}
	chars = append(chars, actor)
	e := NewEngine(chars)
	chars[len(chars)-1].Name = "后台之后修改"
	skills[0].Params["amount"] = 4
	c, err := e.resolveCharacter(actor.ID, "identity5")
	if err != nil {
		t.Fatal(err)
	}
	if *c.InitialHP != 2 || c.MaxHP != 5 || len(c.Skills) != 1 || c.Name != "包内名称" {
		t.Fatalf("profile/snapshot mismatch %+v", c)
	}
	s := &State{Mode: "identity5", Players: []*Player{{ID: 0, CharID: actor.ID}}}
	if e.templateAmount(s, 0, "start_draw") != 2 {
		t.Fatal("mutable package parameters leaked into an engine snapshot")
	}
	if e.eligibleCharacter(actor, "team4") {
		t.Fatal("disabled mode must not enter draft pool")
	}
	if _, err := e.resolveCharacter(actor.ID, "team4"); err != nil {
		t.Fatal("explicit historical practice must remain loadable")
	}
	if first, _ := e.resolveCharacter(actor.ID, "identity5"); first != c {
		t.Fatal("immutable mode resolution should be cached")
	}
}

func TestPackageTemplatesBindAllSupportedLocalCapabilities(t *testing.T) {
	e, s := packageFixture(t, "du")
	c := &e.Catalog[len(e.Catalog)-1]
	for _, key := range []string{"start_draw", "hand_limit", "immune_sha", "immune_ansha", "immune_juedou", "immune_nanman", "immune_wanjian"} {
		c.Skills = append(c.Skills, content.Skill{ID: "custom_" + key, Name: key, Tag: "锁定技", Text: "能力验证。", Implementation: &content.SkillImplementation{Type: "template", Handler: "template/" + key + "@1"}})
	}
	e.Resolved = nil
	if e.templateAmount(s, 0, "start_draw") != 1 || e.templateAmount(s, 0, "hand_limit") != 1 {
		t.Fatal("template default parameters were not resolved")
	}
	for _, kind := range []string{"sha", "ansha", "juedou", "nanman", "wanjian"} {
		if !e.templateImmune(s, 0, kind) {
			t.Fatalf("missing immunity %s", kind)
		}
	}
	if e.templateImmune(s, 0, "chai") {
		t.Fatal("unknown immunity accepted")
	}
}
