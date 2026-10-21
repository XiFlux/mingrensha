package game

import (
	"encoding/json"
	"reflect"
	"slices"
	"testing"
)

func cardAuditRoom(t *testing.T) *Room {
	r := rulesFixture(t)
	clearRules(r)
	for _, p := range r.Members {
		p.CharID = "huang"
	}
	return r
}

func assertRejectedUnchanged(t *testing.T, r *Room, actor int, c Command) {
	t.Helper()
	before, _ := json.Marshal(r)
	if err := r.Apply(actor, c, rulesNow); err == nil {
		t.Fatal("illegal command accepted")
	}
	after, _ := json.Marshal(r)
	if string(before) != string(after) {
		t.Fatal("rejected command changed the room")
	}
}

// Every published behavior is covered by an actual command and its resulting
// zones/decision/effect, rather than just checking the card registry.
func TestCardAuditAllTwentyKinds(t *testing.T) {
	if len(cardKinds) != 20 {
		t.Fatal("update the full card audit when adding cards")
	}
	for _, kind := range cardKinds {
		t.Run(kind, func(t *testing.T) {
			r := cardAuditRoom(t)
			card := testCard("audit-card", kind)
			r.Members[0].Hand = []Card{card}
			r.Members[0].HP = 3
			r.Members[1].Equips["weapon"] = testCard("target-gun", "tommy")
			cmd := Command{Kind: "play", CardID: card.ID, Targets: []int{1}}
			option := r.View("u0", rulesNow).PlayOptions[card.ID]["play"]
			if kind == "shan" {
				if option.OK {
					t.Fatal("ordinary shan marked playable")
				}
				assertRejectedUnchanged(t, r, 0, cmd)
				return
			}
			if !option.OK {
				t.Fatalf("play option: %+v", option)
			}
			rulesApply(t, r, 0, cmd)
			switch kind {
			case "sha", "juedou":
				if r.Rules.Decision == nil || r.Rules.Decision.Step.Target != 1 {
					t.Fatal("missing response")
				}
				want := "shan"
				if kind == "juedou" {
					want = "sha"
				}
				if r.Rules.Decision.Step.Mode != want {
					t.Fatal("wrong required card")
				}
				decision(t, r, "response", Command{Kind: "pass"})
				if r.Members[1].HP != 3 {
					t.Fatal("damage")
				}
			case "nanman", "wanjian":
				want := "sha"
				if kind == "wanjian" {
					want = "shan"
				}
				for seat := 1; seat < 5; seat++ {
					if d := r.Rules.Decision; d == nil || d.Step.Target != seat || d.Step.Mode != want {
						t.Fatalf("AOE response %d: %#v", seat, d)
					}
					decision(t, r, "response", Command{Kind: "pass"})
					if r.Members[seat].HP != 3 {
						t.Fatal("AOE damage")
					}
				}
			case "ansha":
				if r.Members[1].HP != 3 || r.Rules.Decision != nil {
					t.Fatal("assassination must directly damage")
				}
			case "tao":
				if r.Members[0].HP != 4 {
					t.Fatal("peach did not heal self")
				}
			case "jiu":
				if r.Members[0].Skills.Drunk != 1 || !r.Members[0].Skills.Used["jiu"] {
					t.Fatal("wine state")
				}
			case "wuzhong":
				if len(r.Members[0].Hand) != 2 {
					t.Fatal("draw two")
				}
			case "chai", "shun":
				decision(t, r, "take", Command{CardID: "target-gun"})
				if len(r.Members[1].Equips) != 0 {
					t.Fatal("target equipment not removed")
				}
				if kind == "shun" && (len(r.Members[0].Hand) != 1 || r.Members[0].Hand[0].ID != "target-gun") {
					t.Fatal("stolen card missing")
				}
				if kind == "chai" && !slices.ContainsFunc(r.Discard, func(c Card) bool { return c.ID == "target-gun" }) {
					t.Fatal("dismantled card not discarded")
				}
			default:
				if r.Members[0].Equips[equipSlot(kind)].ID != card.ID {
					t.Fatal("wrong equipment slot")
				}
				if slices.ContainsFunc(r.Rules.Pending, func(c Card) bool { return c.ID == card.ID }) {
					t.Fatal("equipped card duplicated on table")
				}
			}
		})
	}
}

func TestCardAuditAoeSeatOrderAndRescueOrder(t *testing.T) {
	for _, kind := range []string{"nanman", "wanjian"} {
		r := cardAuditRoom(t)
		r.Turn = 3
		r.Members[3].Hand = []Card{testCard("aoe", kind)}
		rulesApply(t, r, 3, Command{Kind: "play", CardID: "aoe"})
		for _, seat := range []int{4, 0, 1, 2} {
			if r.Rules.Decision == nil || r.Rules.Decision.Step.Target != seat {
				t.Fatalf("%s did not follow living seat order", kind)
			}
			decision(t, r, "response", Command{Kind: "pass"})
		}
	}
	r := cardAuditRoom(t)
	r.Turn = 1
	r.Members[3].HP = 1
	r.prepend(Step{Kind: "damage", Source: 1, Target: 3, Amount: 2})
	r.runRules(rulesNow)
	if d := r.Rules.Decision; d == nil || d.Step.Kind != "save" || d.Step.Target != 1 || d.Step.Index != 3 {
		t.Fatal("rescue must start at current turn, preserving actual victim")
	}
	r.Members[1].Hand = []Card{testCard("wrong-wine", "jiu"), testCard("rescue-peach", "tao")}
	assertRejectedUnchanged(t, r, 1, Command{Kind: "respond", PromptID: r.Rules.Decision.ID, CardID: "wrong-wine"})
	decision(t, r, "save", Command{CardID: "rescue-peach"})
	if r.Members[3].HP != 0 || r.Rules.Decision.Step.Target != 1 {
		t.Fatal("negative HP needs multiple saves")
	}
	decision(t, r, "save", Command{Kind: "pass"})
	decision(t, r, "save", Command{Kind: "pass"})
	r.Members[3].Hand = []Card{testCard("self-wine", "jiu")}
	decision(t, r, "save", Command{CardID: "self-wine"})
	if r.Members[3].HP != 1 || r.Rules.Decision != nil || !r.Members[3].Alive {
		t.Fatal("self wine did not finish rescue")
	}
}

func TestCardAuditDuelAndWineDoNotAffectResponses(t *testing.T) {
	r := cardAuditRoom(t)
	r.Members[0].Hand = []Card{testCard("wine", "jiu"), testCard("duel", "juedou"), testCard("a-sha", "sha")}
	r.Members[1].Hand = []Card{testCard("b-sha", "sha")}
	rulesApply(t, r, 0, Command{Kind: "play", CardID: "wine"})
	rulesApply(t, r, 0, Command{Kind: "play", CardID: "duel", Targets: []int{1}})
	decision(t, r, "response", Command{CardID: "b-sha"})
	decision(t, r, "response", Command{CardID: "a-sha"})
	decision(t, r, "response", Command{Kind: "pass"})
	if r.Members[1].HP != 3 || r.Members[0].Skills.ShaCount != 0 || r.Members[0].Skills.Drunk != 1 {
		t.Fatal("duel response spent turn sha/wine or used wrong damage")
	}
	r.Members[0].Hand = []Card{testCard("attack", "sha")}
	rulesApply(t, r, 0, Command{Kind: "play", CardID: "attack", Targets: []int{1}})
	decision(t, r, "response", Command{Kind: "pass"})
	if r.Members[1].HP != 1 || r.Members[0].Skills.Drunk != 0 {
		t.Fatal("wine must enhance only next sha")
	}
}

func TestCardAuditArmorWeaponAndVehicles(t *testing.T) {
	for _, gun := range []string{"tommy", "browning", "mauser", "sniper"} {
		t.Run(gun, func(t *testing.T) {
			r := cardAuditRoom(t)
			r.Members[0].Equips["weapon"] = testCard("gun", gun)
			r.Members[0].Hand = []Card{testCard("attack", "sha")}
			r.Members[1].Equips["plus"] = testCard("car", "car")
			r.Members[1].Equips["minus"] = testCard("moto", "moto")
			if gun == "tommy" {
				r.Members[0].Skills.ShaCount = 2
				delete(r.Members[1].Equips, "plus")
			}
			rulesApply(t, r, 0, Command{Kind: "play", CardID: "attack", Targets: []int{1}})
			decision(t, r, "response", Command{Kind: "pass"})
			want := 3
			if gun == "mauser" {
				want = 2
			}
			if r.Members[1].HP != want {
				t.Fatal("weapon damage")
			}
			if gun == "sniper" && len(r.Members[1].Equips) != 1 {
				t.Fatal("sniper must discard exactly one vehicle")
			}
		})
	}
	for _, armor := range []string{"vest", "mirror", "shinjibag"} {
		for _, gun := range []string{"tommy", "browning"} {
			t.Run(armor+"/"+gun, func(t *testing.T) {
				r := cardAuditRoom(t)
				r.Members[0].Equips["weapon"] = testCard("gun", gun)
				r.Members[1].Equips["armor"] = testCard("armor", armor)
				attack := testCard("attack", "sha")
				attack.Suit = "spade"
				r.Members[0].Hand = []Card{attack, testCard("remaining", "tao")}
				rulesApply(t, r, 0, Command{Kind: "play", CardID: "attack", Targets: []int{1}})
				if armor == "vest" && gun != "browning" {
					if r.Rules.Decision != nil || r.Members[1].HP != 4 {
						t.Fatal("black sha not stopped")
					}
					return
				}
				v := r.View("u1", rulesNow)
				if slices.Contains(v.Decision.Options, "mirror") != (armor == "mirror" && gun != "browning") {
					t.Fatal("armor bypass mirror option")
				}
				decision(t, r, "response", Command{Kind: "pass"})
				if r.Members[1].HP != 3 {
					t.Fatal("attack damage")
				}
				if r.Members[0].Hand[0].Ink != (armor == "shinjibag" && gun != "browning") {
					t.Fatal("armor bypass ink")
				}
				if armor == "shinjibag" && r.handLimit(1) != 5 {
					t.Fatal("bag hand limit")
				}
			})
		}
	}
	for _, suit := range []string{"heart", "spade"} {
		t.Run("mirror-"+suit, func(t *testing.T) {
			r := cardAuditRoom(t)
			r.Members[1].Equips["armor"] = testCard("mirror", "mirror")
			r.Members[0].Hand = []Card{testCard("attack", "sha")}
			judge := testCard("judge", "tao")
			judge.Suit = suit
			r.Deck = append(r.Deck, judge)
			rulesApply(t, r, 0, Command{Kind: "play", CardID: "attack", Targets: []int{1}})
			decision(t, r, "response", Command{Choice: "mirror"})
			if suit == "heart" {
				if r.Rules.Decision != nil || r.Members[1].HP != 4 {
					t.Fatal("red mirror failed")
				}
			} else {
				if slices.Contains(r.View("u1", rulesNow).Decision.Options, "mirror") {
					t.Fatal("mirror can retry same attack")
				}
				decision(t, r, "response", Command{Kind: "pass"})
				if r.Members[1].HP != 3 {
					t.Fatal("black mirror failed to continue")
				}
			}
		})
	}
	r := cardAuditRoom(t)
	r.Members[0].Hand = []Card{testCard("attack", "sha"), testCard("steal", "shun")}
	r.Members[1].Equips["plus"] = testCard("car", "car")
	if r.distanceRules(0, 1) != 2 || slices.Contains(r.legalTargets(0, r.Members[0].Hand[0], false), 1) || slices.Contains(r.legalTargets(0, r.Members[0].Hand[1], false), 1) {
		t.Fatal("defensive vehicle range")
	}
	r.Members[0].Equips["minus"] = testCard("moto", "moto")
	if r.distanceRules(0, 1) != 1 || !slices.Contains(r.legalTargets(0, r.Members[0].Hand[0], false), 1) {
		t.Fatal("offensive vehicle range")
	}
}

func TestCardAuditOptionsPrivacyAndRejection(t *testing.T) {
	r := cardAuditRoom(t)
	r.Members[0].Hand = []Card{testCard("shan", "shan"), testCard("peach", "tao"), testCard("sha", "sha"), testCard("wine", "jiu")}
	r.Members[0].Skills.ShaCount = 1
	r.Members[0].Skills.Used["jiu"] = true
	view := r.View("u0", rulesNow)
	for _, c := range r.Members[0].Hand {
		if view.PlayOptions[c.ID]["play"].OK {
			t.Fatalf("illegal card enabled: %s", c.Kind)
		}
		assertRejectedUnchanged(t, r, 0, Command{Kind: "play", CardID: c.ID, Targets: []int{1}})
	}
	if len(r.View("u1", rulesNow).PlayOptions) != 0 {
		t.Fatal("other player's options exposed")
	}
	r.Members[0].Hand = []Card{{ID: "ink", Kind: "sha", Ink: true}}
	options := r.View("u0", rulesNow).PlayOptions
	for _, kind := range cardKinds {
		r.Members[0].Hand[0].Kind = kind
		if !reflect.DeepEqual(options, r.View("u0", rulesNow).PlayOptions) {
			t.Fatal("ink options reveal concealed kind")
		}
	}
	r.Members[0].Skills.ShaCount = 0
	r.Members[0].Skills.Used["jiu"] = false
	r.Members[0].Hand = []Card{testCard("steal", "shun")}
	r.Members[1].Hand = []Card{testCard("secret", "tao")}
	rulesApply(t, r, 0, Command{Kind: "play", CardID: "steal", Targets: []int{1}})
	d := r.View("u0", rulesNow).Decision
	if len(d.Cards) != 1 || !d.Cards[0].Hidden || d.Cards[0].Kind == "tao" {
		t.Fatal("taking reveals target hand")
	}
	assertRejectedUnchanged(t, r, 0, Command{Kind: "decide", PromptID: d.ID, CardID: "forged"})
}

func TestCardAuditVirtualEquipmentNeverEntersDeck(t *testing.T) {
	r := cardAuditRoom(t)
	skillCharacter(t, r, 0, "songml")
	r.Members[0].HP = 2
	virtual := testCard("temporary", "mauser")
	virtual.Virtual = true
	r.Members[1].Equips["weapon"] = virtual
	rulesApply(t, r, 0, Command{Kind: "skill", Skill: "wanzun"})
	decision(t, r, "wanzun", Command{CardID: virtual.ID})
	if slices.ContainsFunc(r.Deck, func(c Card) bool { return c.Virtual }) || len(r.Members[1].Equips) != 0 {
		t.Fatal("temporary equipment entered physical deck or remained equipped")
	}
}
