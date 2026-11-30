package game

import (
	"encoding/json"
	"fmt"
	"math/rand"
	"mingrensha/backend/internal/content"
	"strings"
	"testing"
	"time"
)

var rulesNow = time.Unix(100000, 0)

func rulesFixture(t *testing.T) *Room {
	t.Helper()
	r, e := NewRulesRoom(RandomID(), "123456", "test", content.Templates(), Member{UserID: "u0", UID: "12345678", Nickname: "甲"}, rulesNow)
	if e != nil {
		t.Fatal(e)
	}
	roles := []string{"commander", "staff", "rebel", "rebel", "agent"}
	for i := 0; i < 5; i++ {
		r.Members[i] = &Member{UserID: fmt.Sprint("u", i), UID: fmt.Sprint(12345678 + i), Nickname: fmt.Sprint("玩家", i), Seat: i, CharID: r.Characters[i].ID, Role: roles[i], Ready: true, Confirmed: true, Alive: true}
	}
	r.MatchID = RandomID()
	if e = r.startRules(rulesNow); e != nil {
		t.Fatal(e)
	}
	return r
}
func skillCharacter(t *testing.T, r *Room, seat int, id string) {
	t.Helper()
	for _, ch := range r.Characters {
		if ch.ID == id {
			r.Members[seat].CharID = id
			return
		}
	}
	t.Fatalf("missing character %s", id)
}
func rulesApply(t *testing.T, r *Room, actor int, c Command) {
	t.Helper()
	if e := r.Apply(actor, c, rulesNow); e != nil {
		t.Fatalf("%s seat %d: %v", c.Kind, actor, e)
	}
}
func decision(t *testing.T, r *Room, kind string, c Command) {
	t.Helper()
	d := r.Rules.Decision
	if d == nil || d.Step.Kind != kind {
		t.Fatalf("wanted %s, got %#v", kind, d)
	}
	c.PromptID = d.ID
	if c.Kind == "" {
		c.Kind = "decide"
	}
	rulesApply(t, r, d.Step.Target, c)
}
func clearRules(r *Room) {
	r.Rules.Queue = nil
	r.Rules.Decision = nil
	r.Rules.Phase = "play"
	r.Turn = 0
	r.Discarding = false
	r.Deadline = rulesNow.Add(TurnTime).UnixMilli()
	for _, p := range r.Members {
		p.Hand = []Card{}
		p.Equips = map[string]Card{}
		p.HP = 4
		p.MaxHP = 4
		p.Skills = SkillState{Used: map[string]bool{}, Flags: map[string]bool{}, Jian: []Card{}}
	}
}
func testCard(id, kind string) Card { return Card{ID: id, Kind: kind, Suit: "heart", Rank: 7} }

func TestSkillsDailiTargetsAndValidation(t *testing.T) {
	r := rulesFixture(t)
	clearRules(r)
	skillCharacter(t, r, 0, "daili")
	r.Members[0].HP = 4
	r.Members[2].HP = 2
	r.Members[3].HP = 2
	r.Members[0].Hand = []Card{testCard("a", "shan"), testCard("b", "tao")}
	before, _ := json.Marshal(r)
	if e := r.Apply(0, Command{Kind: "play", Skill: "anliu", CardID: "a", Targets: []int{2, 2}}, rulesNow); e == nil {
		t.Fatal("duplicate targets accepted")
	}
	after, _ := json.Marshal(r)
	if string(before) != string(after) {
		t.Fatal("invalid action mutated state")
	}
	rulesApply(t, r, 0, Command{Kind: "play", Skill: "anliu", CardID: "a", Targets: []int{2, 3}})
	if r.Members[2].HP != 1 || r.Members[3].HP != 1 || !r.Members[0].Skills.Used["anliu"] {
		t.Fatal("distance/HP/two-target conversion failed")
	}
	if e := r.Apply(0, Command{Kind: "play", Skill: "anliu", CardID: "b", Targets: []int{2}}, rulesNow); e == nil {
		t.Fatal("used twice")
	}
}
func TestSkillsLuxunVirtualZonesAndResponse(t *testing.T) {
	r := rulesFixture(t)
	clearRules(r)
	skillCharacter(t, r, 0, "luxun")
	r.Members[0].Hand = []Card{testCard("a", "sha")}
	rulesApply(t, r, 0, Command{Kind: "play", CardID: "a", Targets: []int{1}})
	decision(t, r, "response", Command{Kind: "pass"})
	if len(r.Members[0].Hand) != 1 || !r.Members[0].Hand[0].Virtual || r.realCount(0) != 0 || r.handSize(0) != 0 {
		t.Fatal("virtual zones")
	}
	if r.View("u1", rulesNow).Members[0].HandCount != 0 {
		t.Fatal("virtual hand count leaked")
	}
	id := r.Members[0].Hand[0].ID
	rulesApply(t, r, 0, Command{Kind: "play", CardID: id, Targets: []int{2}})
	decision(t, r, "response", Command{Kind: "pass"})
	if len(r.Rules.Pending) != 1 || len(r.Members[0].Hand) != 0 {
		t.Fatal("virtual card entered discard or copied itself")
	}
	r.Members[0].Hand = []Card{{ID: "virtual", Kind: "tao", Virtual: true}}
	r.endRules(0, rulesNow)
	if len(r.Members[0].Hand) != 0 {
		t.Fatal("virtual cleanup")
	}
	r.Rules.Queue = nil
	r.Rules.Decision = &Decision{ID: "d", Deadline: 1, Step: Step{Kind: "response", Source: 1, Target: 0, Mode: "shan", BySha: true, Amount: 1}}
	r.Members[0].Hand = []Card{testCard("dodge", "shan")}
	decision(t, r, "response", Command{CardID: "dodge"})
	if len(r.Members[0].Hand) != 0 {
		t.Fatal("playing a response incorrectly generated huobi")
	}
}
func TestSkillsSongLizhiWanzunCiyou(t *testing.T) {
	r := rulesFixture(t)
	skillCharacter(t, r, 0, "songml")
	if e := r.startRules(rulesNow); e != nil {
		t.Fatal(e)
	}
	if len(r.Members[0].Hand) != 8 || r.handLimit(0) != r.Members[0].HP+2 {
		t.Fatal("initial +2 or limit +2 missing")
	}
	clearRules(r)
	r.Members[0].HP = 2
	r.Members[1].Hand = []Card{testCard("secret", "sha")}
	r.Members[2].HP = 2
	r.Members[3].HP = 1
	r.Members[4].HP = 2
	rulesApply(t, r, 0, Command{Kind: "skill", Skill: "wanzun"})
	decision(t, r, "wanzun", Command{CardID: "secret"})
	if r.Deck[0].ID != "secret" {
		t.Fatal("not placed on bottom")
	}
	decision(t, r, "ciyou", Command{Choice: "bottom"})
	d := r.Rules.Decision
	if d == nil || len(d.Step.Cards) != 1 || d.Step.Cards[0].ID != "secret" {
		t.Fatal("wrong revealed batch")
	}
	decision(t, r, "ciyou-order", Command{Order: []string{"secret"}})
	if len(r.Members[0].Hand) != 1 || r.Members[0].Hand[0].ID != "secret" {
		t.Fatal("first recipient should be Song")
	}
}
func TestSkillsJiangAlliesAndFloods(t *testing.T) {
	r := rulesFixture(t)
	clearRules(r)
	skillCharacter(t, r, 0, "jiang")
	r.Rules.Queue = []Step{{Kind: "draw-phase", Source: 0, Count: 2}}
	before := len(r.Deck)
	r.runRules(rulesNow)
	for i := 0; i < 4; i++ {
		decision(t, r, "offers", Command{Choice: "yes"})
	}
	if len(r.Members[0].Hand) != 6 || len(r.Deck) != before-6 {
		t.Fatal("allied extra draw")
	}
	r.Members[0].Hand = []Card{testCard("sha", "sha")}
	rulesApply(t, r, 0, Command{Kind: "play", CardID: "sha", Targets: []int{1}})
	decision(t, r, "targets", Command{Choice: "add", Targets: []int{3}})
	for i := 0; i < 3; i++ {
		decision(t, r, "targets", Command{Kind: "pass"})
	}
	decision(t, r, "response", Command{Kind: "pass"})
	decision(t, r, "response", Command{Kind: "pass"})
	if r.Members[1].HP != 3 || r.Members[3].HP != 3 {
		t.Fatal("allied added target not resolved")
	}
	rulesApply(t, r, 0, Command{Kind: "skill", Skill: "huidi"})
	if e := r.Apply(0, Command{Kind: "skill", Skill: "huidi"}, rulesNow); e == nil {
		t.Fatal("limited skill repeated")
	}
	r.Turn = 4
	r.Round = 1
	r.nextRules(rulesNow)
	if !r.Members[1].Skills.Flags["chongyan"] || r.Members[0].Skills.Flags["chongyan"] {
		t.Fatal("flood next round")
	}
	r.Rules.Queue = nil
	r.Round = 2
	r.Turn = 4
	r.nextRules(rulesNow)
	if !r.Members[0].Skills.Flags["yuhuo"] || r.Members[1].Skills.Flags["chongyan"] {
		t.Fatal("after flood")
	}
	r.Rules.Queue = nil
	r.Members[1].Hand = []Card{testCard("keep", "sha"), testCard("drop", "tao")}
	r.Members[1].Equips["armor"] = testCard("armor", "vest")
	r.Members[1].Skills.Flags["chongyan"] = true
	r.Members[1].Skills.Flags["meng"] = true
	r.prepend(Step{Kind: "prepare-flood", Source: 1})
	r.runRules(rulesNow)
	decision(t, r, "chongyan", Command{CardIDs: []string{"keep", "armor"}})
	if len(r.Members[1].Hand) != 1 || len(r.Members[1].Equips) != 1 {
		t.Fatal("flood keep zones")
	}
}
func TestSkillsLanpingAwakeningWeianAndXigu(t *testing.T) {
	r := rulesFixture(t)
	clearRules(r)
	skillCharacter(t, r, 1, "lanping")
	r.Members[0].Hand = []Card{testCard("attack", "sha")}
	r.Members[1].Hand = []Card{testCard("cost", "tao")}
	rulesApply(t, r, 0, Command{Kind: "play", CardID: "attack", Targets: []int{1}})
	decision(t, r, "response", Command{Choice: "weian"})
	if r.Members[1].HP != 4 || len(r.Members[1].Hand) != 0 {
		t.Fatal("weian 1")
	}
	if containsInt(r.legalTargets(0, testCard("aoe", "nanman"), true), 1) {
		t.Fatal("xigu targeted")
	}
	r.Rules.Queue = nil
	r.Members[1].Skills.Turns = 2
	r.prepend(Step{Kind: "begin", Source: 1})
	r.runRules(rulesNow)
	if r.Rules.Phase != "play" || len(r.Members[1].Hand) != 2 {
		t.Fatal("new package must finish its normal draw before awakening")
	}
	decision(t, r, "fenggong", Command{Order: []string{"1", "2"}})
	if r.has(1, "xigu") || !r.has(1, "luanquan") || !r.Members[1].Skills.Flags["weianUp"] {
		t.Fatal("awakening flags")
	}
	r.Rules.Queue = nil
	r.Rules.Decision = &Decision{ID: "weian", Step: Step{Kind: "response", Source: 0, Target: 1, Mode: "shan", BySha: true, Amount: 1}}
	r.Members[0].Hand = []Card{testCard("enemy", "sha")}
	decision(t, r, "response", Command{Choice: "weian"})
	decision(t, r, "weian-take", Command{CardID: "enemy"})
	if r.has(1, "weian") || len(r.Members[0].Hand) != 0 {
		t.Fatal("upgraded weian")
	}
	r.prepend(Step{Kind: "damage", Source: 0, Target: 1, Amount: 1})
	r.runRules(rulesNow)
	if r.Members[1].HP != 2 {
		t.Fatal("luanquan lost-weian damage +1")
	}
}
func TestFenggongPinnedVersions(t *testing.T) {
	for _, version := range []string{"1", "2"} {
		t.Run("v"+version, func(t *testing.T) {
			r := rulesFixture(t)
			clearRules(r)
			skillCharacter(t, r, 1, "lanping")
			for i := range r.character(1).Skills {
				s := &r.character(1).Skills[i]
				if s.ID == "fenggong" {
					s.Implementation.Handler = "builtin/fenggong@" + version
				}
			}
			p := r.Members[1]
			p.Skills.Turns = 2
			r.prepend(Step{Kind: "begin", Source: 1})
			r.runRules(rulesNow)
			atPlay := version == "2"
			if (r.Rules.Phase == "play") != atPlay || (len(p.Hand) == 2) != atPlay {
				t.Fatal("wrong awakening phase for pinned package")
			}
			hp, maxHP := p.HP, p.MaxHP
			decision(t, r, "fenggong", Command{Order: []string{"1", "3"}})
			if r.has(1, "xigu") == atPlay || !p.Skills.Flags["weianUp"] || p.Skills.Flags["luanquan"] || p.HP != hp+1 || p.MaxHP != maxHP+1 {
				t.Fatal("wrong awakening effects for pinned package")
			}
		})
	}
}
func containsInt(xs []int, n int) bool {
	for _, x := range xs {
		if x == n {
			return true
		}
	}
	return false
}
func TestSkillsWangyqHiddenJianAndJudgment(t *testing.T) {
	r := rulesFixture(t)
	clearRules(r)
	skillCharacter(t, r, 0, "wangyq")
	r.Members[0].Hand = []Card{testCard("j1", "sha"), testCard("j2", "tao"), testCard("j3", "shan")}
	rulesApply(t, r, 0, Command{Kind: "skill", Skill: "chujian", Choice: "place", CardIDs: []string{"j1", "j2"}, Target: 1})
	raw, _ := json.Marshal(r.View("u1", rulesNow))
	if strings.Contains(string(raw), "j1") || strings.Contains(string(raw), "j2") {
		t.Fatal("hidden Jian IDs leaked")
	}
	if e := r.Apply(0, Command{Kind: "skill", Skill: "chujian", Choice: "assassinate", Target: 1, Targets: []int{1}}, rulesNow); e == nil {
		t.Fatal("target must retain Jian after cost")
	}
	rulesApply(t, r, 0, Command{Kind: "skill", Skill: "chujian", Choice: "place", CardIDs: []string{"j3"}, Target: 2})
	rulesApply(t, r, 0, Command{Kind: "skill", Skill: "chujian", Choice: "assassinate", Target: 1, Targets: []int{2}})
	decision(t, r, "jianbonus", Command{Choice: "yes"})
	if r.Members[2].HP != 2 {
		t.Fatal("ansha Jian damage +1")
	}
	r.Deck = append(r.Deck, Card{ID: "red", Kind: "tao", Suit: "heart", Rank: 3})
	r.Members[3].Skills.Jian = []Card{{ID: "black", Kind: "sha", Suit: "spade", Rank: 1}}
	r.prepend(Step{Kind: "damage", Source: 1, Target: 0, Amount: 1})
	r.runRules(rulesNow)
	decision(t, r, "shouxi", Command{Choice: "yes"})
	decision(t, r, "jianswap", Command{Choice: "yes"})
	if r.Members[0].HP != 2 || len(r.Members[3].Skills.Jian) != 0 {
		t.Fatal("seat ordered replacement judgment")
	}
}
func TestSkillsZhangDamageFudiAndBangzhu(t *testing.T) {
	r := rulesFixture(t)
	clearRules(r)
	skillCharacter(t, r, 1, "zhangxl")
	r.Members[1].HP = 3
	r.Members[0].Hand = []Card{testCard("a", "sha"), testCard("b", "tao")}
	r.Members[1].Hand = []Card{testCard("gift", "sha")}
	r.prepend(Step{Kind: "damage", Source: 0, Target: 1, Amount: 1})
	r.runRules(rulesNow)
	if r.Members[1].HP != 1 {
		t.Fatal("juqiang")
	}
	decision(t, r, "fudi", Command{CardID: "gift", Targets: []int{0}})
	if !r.blocked(0, 1, "tao") || r.blocked(0, 1, "juedou") {
		t.Fatal("fudi card type restriction")
	}
	r.endRules(1, rulesNow)
	if r.blocked(0, 1, "sha") {
		t.Fatal("fudi expiry")
	}
	clearRules(r)
	skillCharacter(t, r, 0, "zhangxl")
	rulesApply(t, r, 0, Command{Kind: "skill", Skill: "bangzhu"})
	if r.Members[0].HP != 3 {
		t.Fatal("bangzhu HP cost")
	}
	for i := 0; i < 4; i++ {
		decision(t, r, "response", Command{Kind: "pass"})
	}
	if r.Members[2].HP != 3 {
		t.Fatal("virtual AOE")
	}
}
func TestSkillsShinjiPrivacyInkAndHuomo(t *testing.T) {
	r := rulesFixture(t)
	clearRules(r)
	skillCharacter(t, r, 0, "shinji")
	r.Members[1].Hand = []Card{testCard("secret", "ansha")}
	r.prepend(Step{Kind: "prepare-qibi", Source: 0})
	r.runRules(rulesNow)
	decision(t, r, "qibi", Command{Targets: []int{1}})
	own := r.View("u0", rulesNow)
	other := r.View("u2", rulesNow)
	if len(own.Decision.Cards) != 1 || len(other.Decision.Cards) != 0 || len(other.Decision.Top) != 0 {
		t.Fatal("viewing permission")
	}
	top := idsOf(own.Decision.Top)
	decision(t, r, "qibi-pool", Command{CardIDs: []string{"secret"}, Order: top})
	c := r.View("u1", rulesNow).Hand[0]
	if !c.Hidden || c.Kind != "sha" || c.Rank != 0 {
		t.Fatal("owner saw ink content")
	}
	rulesApply(t, r, 0, Command{Kind: "skill", Skill: "huomo"})
	decision(t, r, "huomo", Command{Targets: []int{1}})
	decision(t, r, "huomo-pool", Command{CardID: "secret", Targets: []int{2}})
	if len(r.Members[1].Hand) != 0 || r.Members[2].HP != 3 {
		t.Fatal("using foreign ink card")
	}
	r.Members[1].Hand = []Card{{ID: "ink", Kind: "tao", Ink: true, Suit: "diamond", Rank: 7}}
	r.prepend(Step{Kind: "damage", Source: 0, Target: 1, Amount: 1})
	r.runRules(rulesNow)
	if r.Members[1].Hand[0].Ink {
		t.Fatal("damage did not reveal ink")
	}
	r.Members[1].Hand[0].Ink = true
	card := r.take(1, 0)
	r.dropRules(1, []Card{card}, false)
	r.runRules(rulesNow)
	if r.Members[1].HP != 2 {
		t.Fatal("dafen discard HP loss")
	}
	r.Members[0].Hand = []Card{{ID: "ownink", Kind: "tao", Ink: true}}
	if r.handSize(0) != 0 || r.View("u0", rulesNow).Hand[0].Hidden {
		t.Fatal("dafen owner")
	}
}
func TestSkillsInkWrongDeclarationAndResponse(t *testing.T) {
	r := rulesFixture(t)
	clearRules(r)
	r.Members[0].Hand = []Card{{ID: "ink", Kind: "tao", Ink: true}}
	rulesApply(t, r, 0, Command{Kind: "play", CardID: "ink", Choice: "sha", Targets: []int{1}})
	if r.Members[1].HP != 4 || r.Rules.Decision != nil || len(r.Members[0].Hand) != 0 {
		t.Fatal("wrong gamble did not fizzle")
	}
	r.Members[0].Hand = []Card{testCard("sha", "sha")}
	r.Members[1].Hand = []Card{{ID: "bad", Kind: "tao", Ink: true}}
	rulesApply(t, r, 0, Command{Kind: "play", CardID: "sha", Targets: []int{1}})
	decision(t, r, "response", Command{CardID: "bad"})
	if r.Members[1].HP != 3 {
		t.Fatal("wrong ink response retried or dodged")
	}
}
func TestSkillsWangjwMissionConversionAndKaige(t *testing.T) {
	r := rulesFixture(t)
	clearRules(r)
	skillCharacter(t, r, 0, "wangjw")
	r.Members[0].Skills.Mission = "pending"
	r.prepend(Step{Kind: "prepare-guilu", Source: 0})
	r.runRules(rulesNow)
	decision(t, r, "guilu", Command{Number: 1})
	r.Members[0].Hand = []Card{testCard("c", "shan")}
	rulesApply(t, r, 0, Command{Kind: "play", CardID: "c", Choice: "ansha", Targets: []int{2}})
	if r.Members[0].Skills.HitStreak != 1 || r.Members[0].Skills.Converted != 1 {
		t.Fatal("first mission turn")
	}
	r.Members[0].Skills.HitThisTurn = false
	r.Members[0].Skills.Dealt = 0
	r.Members[0].Skills.Lost = 1
	r.prepend(Step{Kind: "damage", Source: 0, Target: 2, Amount: 1})
	r.runRules(rulesNow)
	if r.Members[0].Skills.Mission != "success" || !r.has(0, "kaige") || r.Members[0].MaxHP != 3 {
		t.Fatal("immediate mission success")
	}
	r.Rules.Decision = nil
	r.Rules.Queue = nil
	r.Turn = 1
	r.Members[1].Hand = []Card{testCard("other", "sha")}
	r.Members[0].Hand = []Card{testCard("follow", "sha")}
	rulesApply(t, r, 1, Command{Kind: "play", CardID: "other", Targets: []int{2}})
	decision(t, r, "kaige-check", Command{Choice: "yes"})
	decision(t, r, "response", Command{Kind: "pass"})
	decision(t, r, "response", Command{Kind: "pass"})
	if !r.Members[0].Skills.Used["kaige"] {
		t.Fatal("kaige once per global turn")
	}
	clearRules(r)
	r.Members[0].Skills.Mission = "pending"
	r.Members[0].HP = 1
	r.loseRules(0, 1, 0)
	r.runRules(rulesNow)
	if r.Members[0].HP != 1 || r.has(0, "guilu") || r.Rules.Decision != nil {
		t.Fatal("mission dying failure")
	}
}
func TestSkillsEquipmentAndTimeoutRestore(t *testing.T) {
	r := rulesFixture(t)
	clearRules(r)
	r.Members[0].Hand = []Card{testCard("gun", "tommy"), testCard("a", "sha"), testCard("b", "sha")}
	rulesApply(t, r, 0, Command{Kind: "play", CardID: "gun"})
	rulesApply(t, r, 0, Command{Kind: "play", CardID: "a", Targets: []int{1}})
	decision(t, r, "response", Command{Kind: "pass"})
	rulesApply(t, r, 0, Command{Kind: "play", CardID: "b", Targets: []int{1}})
	blob, _ := json.Marshal(r)
	var restored Room
	if e := json.Unmarshal(blob, &restored); e != nil {
		t.Fatal(e)
	}
	if !restored.Tick(rulesNow.Add(ResponseTime)) || restored.Members[1].HP != 2 || restored.Rules.Decision != nil {
		t.Fatal("persisted deadline/continuation")
	}
	r = rulesFixture(t)
	clearRules(r)
	r.Members[1].Equips["armor"] = testCard("mirror", "mirror")
	r.Deck = append(r.Deck, testCard("red", "tao"))
	r.Members[0].Hand = []Card{testCard("a", "sha")}
	rulesApply(t, r, 0, Command{Kind: "play", CardID: "a", Targets: []int{1}})
	decision(t, r, "response", Command{Choice: "mirror"})
	if r.Members[1].HP != 4 {
		t.Fatal("mirror")
	}
}
func TestSkillsCardConservationAndAutomaticProgress(t *testing.T) {
	r := rulesFixture(t)
	chars := []string{"jiang", "songml", "wangyq", "shinji", "wangjw"}
	for i, id := range chars {
		skillCharacter(t, r, i, id)
	}
	if e := r.startRules(rulesNow); e != nil {
		t.Fatal(e)
	}
	total := len(r.Template)
	for tick := 0; tick < 160 && r.Status == "playing"; tick++ {
		seen := map[string]bool{}
		count := 0
		add := func(c Card) {
			if c.Virtual {
				return
			}
			if seen[c.ID] {
				t.Fatalf("duplicate physical card %s at tick %d", c.ID, tick)
			}
			seen[c.ID] = true
			count++
		}
		for _, c := range r.Deck {
			add(c)
		}
		for _, c := range r.Discard {
			add(c)
		}
		for _, c := range r.Rules.Pending {
			add(c)
		}
		for _, p := range r.Members {
			for _, c := range p.Hand {
				add(c)
			}
			for _, c := range p.Equips {
				add(c)
			}
			for _, c := range p.Skills.Jian {
				add(c)
			}
		}
		if d := r.Rules.Decision; d != nil && d.Step.Kind == "ciyou-order" {
			for _, c := range d.Step.Cards {
				add(c)
			}
		}
		if count != total {
			t.Fatalf("physical count %d != %d at tick %d", count, total, tick)
		}
		if d := r.Rules.Decision; d != nil {
			decision(t, r, d.Step.Kind, Command{Kind: "pass"})
		} else {
			r.Tick(time.UnixMilli(r.Deadline).Add(time.Millisecond))
		}
	}
	if r.Turns < 12 {
		t.Fatal("default choices stalled game")
	}
}

func TestSkillsPendingCardsAreNotRecycledEarly(t *testing.T) {
	r := rulesFixture(t)
	clearRules(r)
	r.Deck = nil
	r.Discard = nil
	r.Members[0].Hand = []Card{testCard("last", "wuzhong")}
	rulesApply(t, r, 0, Command{Kind: "play", CardID: "last"})
	if len(r.Members[0].Hand) != 0 || len(r.Rules.Pending) != 1 || len(r.Discard) != 0 {
		t.Fatal("used card was recycled during its own resolution")
	}
	r.endRules(0, rulesNow)
	if len(r.Rules.Pending) != 0 || len(r.Discard) != 1 {
		t.Fatal("table card not released at turn end")
	}
}
func TestSkillsInkDiscardCanLowerLimitAndKill(t *testing.T) {
	r := rulesFixture(t)
	clearRules(r)
	skillCharacter(t, r, 1, "shinji")
	r.Members[0].HP = 1
	r.Members[0].Hand = []Card{{ID: "ink", Kind: "shan", Ink: true}, testCard("spare", "sha")}
	rulesApply(t, r, 0, Command{Kind: "discard", CardID: "ink"})
	if r.Members[0].HP != 0 || r.Rules.Decision == nil || r.Rules.Decision.Step.Kind != "save" {
		t.Fatal("discard HP cost did not enter rescue")
	}
	for r.Rules.Decision != nil {
		decision(t, r, "save", Command{Kind: "pass"})
	}
	if r.Members[0].Alive || r.Status != "finished" {
		t.Fatal("unrescued commander did not die")
	}
	for _, c := range r.Discard {
		if c.Ink || c.Virtual {
			t.Fatal("death left ink or virtual cards in discard")
		}
	}
}

func TestSkillsMixedGamesConservePhysicalCards(t *testing.T) {
	groups := [][]string{{"jiang", "daili", "songml", "lanping", "wangyq"}, {"luxun", "shinji", "zhangxl", "wangjw", "du"}, {"shinji", "songml", "wangyq", "luxun", "lanping"}}
	for run := 0; run < 12; run++ {
		r := rulesFixture(t)
		for i, id := range groups[run%len(groups)] {
			skillCharacter(t, r, i, id)
		}
		if e := r.startRules(rulesNow); e != nil {
			t.Fatal(e)
		}
		rng := rand.New(rand.NewSource(int64(100 + run)))
		for step := 0; step < 500 && r.Status == "playing"; step++ {
			seen := map[string]bool{}
			add := func(c Card) {
				if c.Virtual {
					return
				}
				if c.ID == "" || seen[c.ID] {
					t.Fatalf("run %d step %d duplicate/empty physical card: %s", run, step, c.ID)
				}
				seen[c.ID] = true
			}
			for _, zone := range [][]Card{r.Deck, r.Discard, r.Rules.Pending} {
				for _, c := range zone {
					add(c)
				}
			}
			for _, p := range r.Members {
				for _, c := range p.Hand {
					add(c)
				}
				for _, c := range p.Equips {
					add(c)
				}
				for _, c := range p.Skills.Jian {
					add(c)
				}
			}
			if d := r.Rules.Decision; d != nil && d.Step.Kind == "ciyou-order" {
				for _, c := range d.Step.Cards {
					add(c)
				}
			}
			if len(seen) != len(r.Template) {
				t.Fatalf("run %d step %d physical count %d != %d", run, step, len(seen), len(r.Template))
			}
			if d := r.Rules.Decision; d != nil {
				c := Command{Kind: "pass", PromptID: d.ID}
				if d.Step.Kind == "response" || d.Step.Kind == "save" {
					for _, card := range r.Members[d.Step.Target].Hand {
						if card.Kind == d.Step.Mode {
							c.Kind = "respond"
							c.CardID = card.ID
							break
						}
					}
				}
				if d.Step.Kind == "offers" {
					c.Kind = "decide"
					c.Choice = "yes"
				}
				if e := r.Apply(d.Step.Target, c, rulesNow); e != nil {
					t.Fatal(e)
				}
				continue
			}
			actor := r.Turn
			p := r.Members[actor]
			if r.has(actor, "bangzhu") && !p.Skills.Used["bangzhu"] && p.HP > 1 {
				rulesApply(t, r, actor, Command{Kind: "skill", Skill: "bangzhu"})
				continue
			}
			if r.has(actor, "wanzun") && !p.Skills.Used["wanzun"] {
				rulesApply(t, r, actor, Command{Kind: "skill", Skill: "wanzun"})
				continue
			}
			played := false
			if !r.Discarding && len(p.Hand) > 0 && rng.Intn(4) != 0 {
				card := p.Hand[rng.Intn(len(p.Hand))]
				c := Command{Kind: "play", CardID: card.ID, Targets: []int{(actor + 1) % 5}, Choice: "ansha"}
				before, _ := json.Marshal(r)
				e := r.Apply(actor, c, rulesNow)
				if e == nil {
					played = true
				} else {
					after, _ := json.Marshal(r)
					if string(before) != string(after) {
						t.Fatalf("rejected move mutated state: %v", e)
					}
				}
			}
			if played {
				continue
			}
			if !r.has(actor, "luanquan") && r.handSize(actor) > r.handLimit(actor) {
				for _, c := range p.Hand {
					if !c.Virtual && !(c.Ink && r.has(actor, "dafen")) {
						rulesApply(t, r, actor, Command{Kind: "discard", CardID: c.ID})
						break
					}
				}
			} else {
				rulesApply(t, r, actor, Command{Kind: "end"})
			}
		}
	}
}

func TestSkillsForfeitCompletesNextPreparationBeforeAcceptingActions(t *testing.T) {
	r := rulesFixture(t)
	clearRules(r)
	skillCharacter(t, r, 1, "shinji")
	r.Members[0].Role = "rebel"
	r.Members[4].Role = "commander"
	r.Members[0].OfflineAt = rulesNow.UnixMilli()
	if !r.Tick(rulesNow.Add(Grace)) {
		t.Fatal("forfeit missing")
	}
	if r.Turn != 1 || r.Rules.Decision == nil || r.Rules.Decision.Step.Kind != "qibi" {
		t.Fatal("next player could act before mandatory preparation")
	}
	if e := r.Apply(1, Command{Kind: "end"}, rulesNow); e == nil {
		t.Fatal("skipped mandatory preparation")
	}
}

func TestFirstEquipmentAfterSnapshotReload(t *testing.T) {
	for _, kind := range []string{"tommy", "browning", "mauser", "sniper", "vest", "mirror", "car", "moto", "shinjibag"} {
		t.Run(kind, func(t *testing.T) {
			r := rulesFixture(t)
			clearRules(r)
			r.Members[0].Hand = []Card{testCard("first-equipment", kind), testCard("sha", "sha")}
			blob, e := json.Marshal(r)
			if e != nil {
				t.Fatal(e)
			}
			var restored Room
			if e = json.Unmarshal(blob, &restored); e != nil {
				t.Fatal(e)
			}
			if restored.Members[0].Equips != nil {
				t.Fatal("fixture did not reproduce the omitted empty equipment map")
			}
			rulesApply(t, &restored, 0, Command{Kind: "play", CardID: "first-equipment"})
			if restored.Members[0].Equips[equipSlot(kind)].ID != "first-equipment" || len(restored.Rules.Pending) != 0 {
				t.Fatal("first equipment not moved into its slot")
			}
			blob, _ = json.Marshal(restored)
			if e = json.Unmarshal(blob, &r); e != nil {
				t.Fatal(e)
			}
			if r.View("u1", rulesNow).Members[0].Equips[equipSlot(kind)].Kind != kind {
				t.Fatal("equipment did not persist or project publicly")
			}
			if kind == "mauser" {
				rulesApply(t, r, 0, Command{Kind: "play", CardID: "sha", Targets: []int{2}})
				decision(t, r, "response", Command{Kind: "pass"})
				if r.Members[2].HP != 2 {
					t.Fatal("mauser range or empty-hand damage bonus failed")
				}
			}
		})
	}
}
func TestNanmanResponseChoicesAndForgedEquipment(t *testing.T) {
	r := rulesFixture(t)
	clearRules(r)
	r.Members[0].Hand = []Card{testCard("aoe", "nanman")}
	r.Members[1].Hand = []Card{testCard("gun", "mauser"), testCard("peach", "tao"), testCard("assassination", "ansha"), testCard("wine", "jiu"), testCard("attack", "sha"), {ID: "virtual-attack", Kind: "sha", Virtual: true}, {ID: "unknown-ink", Kind: "tao", Ink: true}}
	rulesApply(t, r, 0, Command{Kind: "play", CardID: "aoe"})
	v := r.View("u1", rulesNow)
	if v.Decision == nil || v.Decision.Required != "sha" || v.Decision.SelectableCardIDs == nil {
		t.Fatal("missing authoritative response choices")
	}
	ids := *v.Decision.SelectableCardIDs
	if len(ids) != 3 || !subsetIDs([]Card{{ID: "attack"}, {ID: "virtual-attack"}, {ID: "unknown-ink"}}, ids) {
		t.Fatal("known wrong cards were enabled as responses", ids)
	}
	if r.View("u2", rulesNow).Decision.SelectableCardIDs != nil {
		t.Fatal("response hand IDs leaked to another player")
	}
	for _, id := range []string{"gun", "peach", "assassination", "wine"} {
		before, _ := json.Marshal(r)
		if e := r.Apply(1, Command{Kind: "respond", PromptID: r.Rules.Decision.ID, CardID: id}, rulesNow); e == nil {
			t.Fatalf("accepted %s as sha", id)
		}
		after, _ := json.Marshal(r)
		if string(before) != string(after) {
			t.Fatal("rejected response mutated state")
		}
	}
	decision(t, r, "response", Command{CardID: "attack"})
	if r.Members[1].HP != 4 || r.cardIndex(1, "gun") < 0 {
		t.Fatal("legal sha response consumed equipment or dealt damage")
	}
	for r.Rules.Decision != nil {
		decision(t, r, "response", Command{Kind: "pass"})
	}
}
func TestResponseChoicesRespectSelfWineAndFudi(t *testing.T) {
	r := rulesFixture(t)
	clearRules(r)
	r.Members[1].Hand = []Card{testCard("self-wine", "jiu"), testCard("self-peach", "tao")}
	r.Members[2].Hand = []Card{testCard("other-wine", "jiu"), testCard("other-peach", "tao")}
	r.ask(Step{Kind: "save", Source: 0, Target: 1, Index: 1, Mode: "tao"}, rulesNow)
	v := r.View("u1", rulesNow)
	if v.Decision.Target != 1 || len(*v.Decision.SelectableCardIDs) != 2 {
		t.Fatal("self-rescue wine disabled")
	}
	r.ask(Step{Kind: "save", Source: 0, Target: 2, Index: 1, Mode: "tao"}, rulesNow)
	v = r.View("u2", rulesNow)
	if v.Decision.Target != 1 || len(*v.Decision.SelectableCardIDs) != 1 || (*v.Decision.SelectableCardIDs)[0] != "other-peach" {
		t.Fatal("wine allowed to rescue another player")
	}
	r.Members[1].Skills.Fudi = []FudiLock{{Actor: 2, Type: "基本牌"}}
	v = r.View("u2", rulesNow)
	if v.Decision.SelectableCardIDs == nil || len(*v.Decision.SelectableCardIDs) != 0 {
		t.Fatal("fudi-blocked response enabled")
	}
}
