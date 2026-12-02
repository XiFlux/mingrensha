// Package content describes editable content, never executable rule code.
package content

import (
	"encoding/json"
	"fmt"
	"regexp"
	"strings"
	"unicode/utf8"

	"mingrensha/backend/internal/basepack"
	"mingrensha/backend/seed"
)

type Artwork struct {
	Scene string  `json:"scene,omitempty"`
	Path  string  `json:"path"`
	Zoom  float64 `json:"zoom"`
	Focus string  `json:"focus"`
}
type Equipment struct {
	Slot  string `json:"slot"`
	Range int    `json:"range,omitempty"`
}
type Rules struct {
	Timing string `json:"timing"`
	Target string `json:"target"`
	Effect string `json:"effect"`
}
type Card struct {
	ID          string     `json:"id"`
	BehaviorKey string     `json:"behaviorKey"`
	Kind        string     `json:"kind"`
	Name        string     `json:"name"`
	Type        string     `json:"type"`
	Text        string     `json:"text"`
	NeedsTarget bool       `json:"needsTarget"`
	Equip       *Equipment `json:"equip,omitempty"`
	Rules       Rules      `json:"rules"`
	Enabled     bool       `json:"enabled"`
	Artwork     Artwork    `json:"artwork"`
}
type Skill struct {
	Program        json.RawMessage      `json:"program,omitempty"`
	ID             string               `json:"id"`
	Name           string               `json:"name"`
	Tag            string               `json:"tag"`
	Text           string               `json:"text"`
	Derived        bool                 `json:"derived,omitempty"`
	Implementation *SkillImplementation `json:"implementation,omitempty"`
	Params         map[string]int       `json:"params,omitempty"`
}
type Form struct {
	Name     string `json:"name,omitempty"`
	Portrait string `json:"portrait"`
}
type Character struct {
	FormatVersion    int                    `json:"formatVersion,omitempty"`
	InitialArmor     int                    `json:"initialArmor,omitempty"`
	DefaultSkin      string                 `json:"defaultSkin,omitempty"`
	Voices           []VoiceLine            `json:"voices,omitempty"`
	Skins            []Skin                 `json:"skins,omitempty"`
	AI               map[string]int         `json:"ai,omitempty"`
	Dependencies     map[string]string      `json:"dependencies,omitempty"`
	ID               string                 `json:"id"`
	Name             string                 `json:"name"`
	Faction          string                 `json:"faction"`
	Female           bool                   `json:"female"`
	Portrait         string                 `json:"portrait"`
	Focus            string                 `json:"focus"`
	Tone             []string               `json:"tone"`
	Brief            string                 `json:"brief"`
	Biography        string                 `json:"biography"`
	HP               int                    `json:"hp"`
	MaxHP            int                    `json:"maxHp"`
	InitialHP        *int                   `json:"initialHp,omitempty"`
	Skills           []Skill                `json:"skills"`
	Enabled          *bool                  `json:"enabled,omitempty"`
	AwakenedName     string                 `json:"awakenedName,omitempty"`
	AwakenedPortrait string                 `json:"awakenedPortrait,omitempty"`
	Forms            map[string]Form        `json:"forms,omitempty"`
	PackageRef       *PackageRef            `json:"packageRef,omitempty"`
	ModeProfiles     map[string]ModeProfile `json:"modeProfiles,omitempty"`
	Presentation     *Presentation          `json:"presentation,omitempty"`
}
type DeckCard struct {
	ID   string `json:"id"`
	Kind string `json:"kind"`
	Suit string `json:"suit"`
	Rank int    `json:"rank"`
}
type Document struct {
	SalonCharacters []Character           `json:"salonCharacters,omitzero"`
	BaseRules       json.RawMessage       `json:"baseRules,omitempty"`
	ID              string                `json:"id"`
	SchemaVersion   int                   `json:"schemaVersion"`
	Cards           []Card                `json:"cards"`
	Characters      []Character           `json:"characters"`
	Decks           map[string][]DeckCard `json:"decks"`
	Modes           json.RawMessage       `json:"modes"`
	ModeBalance     json.RawMessage       `json:"modeBalance"`
}

var Identifier = regexp.MustCompile(`^[a-z][a-z0-9_]{0,63}$`)
var AssetID = regexp.MustCompile(`^[a-f0-9]{64}$`)
var focusPattern = regexp.MustCompile(`^(100|[0-9]{1,2})(\.[0-9]{1,2})?% (100|[0-9]{1,2})(\.[0-9]{1,2})?%$`)
var colorPattern = regexp.MustCompile(`^#[a-fA-F0-9]{6}$`)
var templates Document
var staticAssets = map[string]bool{}

func init() {
	if err := json.Unmarshal(seed.Catalog, &templates); err != nil {
		panic(err)
	}
	var walk func(any)
	walk = func(v any) {
		switch x := v.(type) {
		case string:
			if strings.HasPrefix(x, "assets/") {
				staticAssets[x] = true
			}
		case []any:
			for _, e := range x {
				walk(e)
			}
		case map[string]any:
			for _, e := range x {
				walk(e)
			}
		}
	}
	var baseline any
	_ = json.Unmarshal(seed.Catalog, &baseline)
	walk(baseline)
	var standard any
	if json.Unmarshal(basepack.Freeze(nil), &standard) == nil {
		walk(standard)
	}
}
func Templates() Document { var d Document; _ = json.Unmarshal(seed.Catalog, &d); return d }
func Text(s string, min, max int) bool {
	n := utf8.RuneCountInString(s)
	return utf8.ValidString(s) && n >= min && n <= max && !strings.ContainsRune(s, 0) && (min == 0 || strings.TrimSpace(s) != "")
}
func ValidFocus(s string) bool { return focusPattern.MatchString(s) && !strings.Contains(s, "100.") }
func asset(path string) bool {
	return staticAssets[path] || (strings.HasPrefix(path, "/api/v1/assets/") && AssetID.MatchString(strings.TrimPrefix(path, "/api/v1/assets/")))
}
func Assets(d Document) []string {
	raw, _ := json.Marshal(d)
	matches := regexp.MustCompile(`/api/v1/assets/([a-f0-9]{64})`).FindAllSubmatch(raw, -1)
	ids := []string{}
	seen := map[string]bool{}
	for _, m := range matches {
		id := string(m[1])
		if !seen[id] {
			ids = append(ids, id)
			seen[id] = true
		}
	}
	return ids
}
func Validate(d Document, publishing bool) error {
	if d.SalonCharacters != nil {
		if publishing {
			if err := ValidateSalonPackages(d.SalonCharacters, d.BaseRules); err != nil {
				return err
			}
			if err := validateCardReferences(d); err != nil {
				return err
			}
		} else {
			seen := map[string]bool{}
			for _, c := range d.SalonCharacters {
				if seen[c.ID] {
					return fmt.Errorf("正式角色标识重复 %s", c.ID)
				}
				seen[c.ID] = true
				if err := ValidateSalonCharacter(c); err != nil {
					return err
				}
			}
		}
	}
	if len(d.BaseRules) > 0 {
		if err := basepack.Validate(d.BaseRules); err != nil {
			return err
		}
	}

	if d.SchemaVersion != 1 || len(d.Cards) < 1 || len(d.Cards) > 500 || len(d.Characters) < 1 || len(d.Characters) > MaxSalonCharacters {
		return fmt.Errorf("目录需包含1至500种卡牌及1至%d位角色", MaxSalonCharacters)
	}
	cards := map[string]Card{}
	chars := map[string]bool{}
	for _, c := range d.Cards {
		if !Identifier.MatchString(c.ID) || cards[c.ID].ID != "" || !Text(c.Name, 1, 40) || !Text(c.Text, 1, 4000) || !Text(c.Rules.Timing, 0, 2000) || !Text(c.Rules.Target, 0, 2000) || !Text(c.Rules.Effect, 0, 4000) {
			return fmt.Errorf("卡牌 %s 的标识、名称或说明无效/重复", c.ID)
		}
		var t *Card
		for i := range templates.Cards {
			if templates.Cards[i].BehaviorKey == c.BehaviorKey {
				t = &templates.Cards[i]
				break
			}
		}
		if t == nil || c.Kind != c.BehaviorKey || c.Type != t.Type || c.NeedsTarget != t.NeedsTarget {
			return fmt.Errorf("卡牌 %s 必须使用受支持且类型匹配的行为模板", c.ID)
		}
		if (t.Equip == nil) != (c.Equip == nil) {
			return fmt.Errorf("卡牌 %s 的装备设置不匹配", c.ID)
		}
		if c.Equip != nil && (c.Equip.Slot != t.Equip.Slot || (c.Equip.Slot == "weapon" && (c.Equip.Range < 1 || c.Equip.Range > 10)) || (c.Equip.Slot != "weapon" && c.Equip.Range != 0)) {
			return fmt.Errorf("卡牌 %s 的装备槽或射程无效", c.ID)
		}
		if !asset(c.Artwork.Path) || (c.Artwork.Scene != "" && !asset(c.Artwork.Scene)) || c.Artwork.Zoom < 0.5 || c.Artwork.Zoom > 3 || !ValidFocus(c.Artwork.Focus) {
			return fmt.Errorf("卡牌 %s 的图片、缩放或焦点无效", c.ID)
		}
		cards[c.ID] = c
	}
	for _, c := range d.Characters {
		if !Identifier.MatchString(c.ID) || chars[c.ID] || !Text(c.Name, 1, 40) || !Text(c.Faction, 1, 40) || !Text(c.Brief, 0, 500) || !Text(c.Biography, 0, 10000) || c.HP < 1 || c.MaxHP > 10 || c.HP > c.MaxHP {
			return fmt.Errorf("角色 %s 的标识、文字或体力设置无效/重复", c.ID)
		}
		if c.InitialHP != nil && *c.InitialHP != c.HP {
			return fmt.Errorf("角色 %s 的初始体力与hp必须一致", c.ID)
		}
		if !asset(c.Portrait) || !ValidFocus(c.Focus) || len(c.Tone) != 2 || !colorPattern.MatchString(c.Tone[0]) || !colorPattern.MatchString(c.Tone[1]) {
			return fmt.Errorf("角色 %s 的立绘、焦点或配色无效", c.ID)
		}
		if (c.AwakenedName == "") != (c.AwakenedPortrait == "") || !Text(c.AwakenedName, 0, 40) || (c.AwakenedPortrait != "" && !asset(c.AwakenedPortrait)) {
			return fmt.Errorf("角色 %s 的觉醒形态需同时填写名称和立绘", c.ID)
		}
		if len(c.Forms) > 2 {
			return fmt.Errorf("角色 %s 的形态过多", c.ID)
		}
		for key, f := range c.Forms {
			if (key != "success" && key != "fail") || !asset(f.Portrait) || !Text(f.Name, 0, 40) {
				return fmt.Errorf("角色 %s 的任务形态无效", c.ID)
			}
		}
		if err := ValidateCharacter(c); err != nil {
			return err
		}
		chars[c.ID] = true
	}
	if publishing {
		for _, mode := range []struct {
			key   string
			count int
		}{{"online.identity5", 5}, {"local.identity5", 5}, {"local.team4", 4}, {"local.landlord3", 3}} {
			count := 0
			for _, c := range d.Characters {
				if _, ok := ResolveMode(c, mode.key); ok {
					count++
				}
			}
			if count < mode.count {
				return fmt.Errorf("模式 %s 至少需要%d位可用角色（当前%d位）", mode.key, mode.count, count)
			}
		}
	}
	if len(d.Decks) != 2 {
		return fmt.Errorf("需保留basic和junzheng两种牌组")
	}
	for key, deck := range d.Decks {
		if (key != "basic" && key != "junzheng") || len(deck) < 1 || len(deck) > 1000 {
			return fmt.Errorf("牌组 %s 需包含1至1000张牌", key)
		}
		seen := map[string]bool{}
		for _, c := range deck {
			def, ok := cards[c.Kind]
			if !Identifier.MatchString(c.ID) || seen[c.ID] || !ok || c.Rank < 1 || c.Rank > 13 || (c.Suit != "spade" && c.Suit != "heart" && c.Suit != "club" && c.Suit != "diamond") {
				return fmt.Errorf("牌组 %s 含重复标识、失效卡牌或非法花色点数", key)
			}
			if publishing && !def.Enabled {
				return fmt.Errorf("牌组 %s 仍引用停用卡牌 %s，请先移除引用", key, c.Kind)
			}
			seen[c.ID] = true
		}
	}
	return nil
}
