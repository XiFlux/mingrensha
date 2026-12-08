// Package basepack owns the versioned data shared by desktop, browser and room servers.
package basepack

import (
	"bytes"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"path"
	"regexp"
	"strings"
)

//go:embed standard.json
var standard []byte

func Freeze(raw json.RawMessage) json.RawMessage {
	if len(bytes.TrimSpace(raw)) == 0 || bytes.Equal(bytes.TrimSpace(raw), []byte("null")) {
		raw = standard
	}
	return bytes.Clone(raw)
}

type card struct {
	ID   string `json:"id"`
	Kind string `json:"kind"`
	Suit string `json:"suit"`
	Rank int    `json:"rank"`
}

type cardPresentation struct {
	Name    string            `json:"name"`
	Type    string            `json:"type"`
	Equip   *equipment        `json:"equip"`
	Voices  map[string]string `json:"voices"`
	Artwork *struct {
		Path  string   `json:"path"`
		Scene string   `json:"scene"`
		Zoom  *float64 `json:"zoom"`
	} `json:"artwork"`
	Rules *struct {
		Timing string `json:"timing"`
		Target string `json:"target"`
		Effect string `json:"effect"`
	} `json:"rules"`
}

var uploadedArtwork = regexp.MustCompile(`^/api/v1/assets/[0-9a-f]{64}$`)
var packageMedia = regexp.MustCompile(`^/api/v1/package-assets/[0-9a-f]{64}/[0-9a-f]{64}$`)

func validMediaPath(value string) bool {
	if packageMedia.MatchString(value) {
		return true
	}
	value = strings.TrimPrefix(value, "/")
	decoded, err := url.PathUnescape(value)
	return err == nil && strings.HasPrefix(value, "assets/") && path.Clean(decoded) == decoded &&
		strings.Count(decoded, "/") == strings.Count(value, "/") && !strings.ContainsAny(decoded, "\\?#:\x00\r\n")
}

func validArtworkPath(value string) bool {
	return uploadedArtwork.MatchString(value) || validMediaPath(value)
}

type profile struct {
	Count     int      `json:"count"`
	Family    string   `json:"family"`
	Deck      string   `json:"deck"`
	SkillDeck string   `json:"skillDeck"`
	Hand      int      `json:"hand"`
	Roles     []string `json:"roles"`
	SeatTeams []string `json:"seatTeams"`
	Victory   string   `json:"victory"`
}

// IdentityRoles returns an independent deck for the room or browser's pinned mode.
func IdentityRoles(raw json.RawMessage, mode string) ([]string, error) {
	var pack struct {
		Profiles map[string]profile `json:"profiles"`
	}
	if err := json.Unmarshal(Freeze(raw), &pack); err != nil {
		return nil, err
	}
	p := pack.Profiles[mode]
	if err := validateIdentityProfile(mode, p); err != nil {
		return nil, err
	}
	return p.Roles, nil
}

func validateIdentityProfile(mode string, p profile) error {
	if p.Family != "identity" || p.Count < 2 || len(p.Roles) != p.Count ||
		(mode == "identity5" && p.Count != 5) || (mode == "identity8" && p.Count != 8) {
		return fmt.Errorf("模式 %s 的身份数量与座位不符", mode)
	}
	if mode != "identity5" && mode != "identity8" {
		return nil
	}
	commanders := 0
	for _, role := range p.Roles {
		if role == "commander" {
			commanders++
		}
	}
	if commanders != 1 {
		return fmt.Errorf("模式 %s 需要恰好一名司令", mode)
	}
	return nil
}

type effect struct {
	Use         string `json:"use"`
	Amount      int    `json:"amount"`
	Response    string `json:"response"`
	NeedsTarget bool   `json:"needsTarget"`
	equipment
}

type equipment struct {
	Slot  string `json:"slot"`
	Range int    `json:"range"`
}

var fixedCardEffects = map[string]string{"ansha": "assassination", "shan": "dodge", "wuxie": "counter"}

func validateCardEffect(kind string, card cardPresentation, e effect, cards map[string]json.RawMessage) error {
	for id, use := range fixedCardEffects {
		if (kind == id) != (e.Use == use) {
			return fmt.Errorf("牌 %s 的特殊使用窗口与结算效果不匹配", kind)
		}
	}
	targeted := false
	switch e.Use {
	case "attack", "duel", "assassination", "discardTarget", "steal":
		targeted = true
	}
	if targeted != e.NeedsTarget {
		return fmt.Errorf("牌 %s 的效果目标规则无效", kind)
	}
	switch e.Use {
	case "draw", "heal", "drink", "attack", "duel", "assassination", "areaResponse":
		if e.Amount < 1 || e.Amount > 32 {
			return fmt.Errorf("牌 %s 效果数量无效", kind)
		}
	case "dodge", "counter", "discardTarget", "steal", "equip":
	default:
		return fmt.Errorf("牌 %s 使用了未注册的效果 %s", kind, e.Use)
	}
	if e.Use == "areaResponse" && cards[e.Response] == nil {
		return fmt.Errorf("牌 %s 的响应牌无效", kind)
	}
	if e.Use != "equip" {
		if card.Equip != nil || card.Type == "装备牌" || e.Slot != "" || e.Range != 0 {
			return fmt.Errorf("牌 %s 的装备资料与效果不符", kind)
		}
		return nil
	}
	if card.Type != "装备牌" || card.Equip == nil || *card.Equip != e.equipment {
		return fmt.Errorf("牌 %s 的装备资料与效果不符", kind)
	}
	switch e.Slot {
	case "weapon":
		if e.Range < 1 || e.Range > 32 {
			return fmt.Errorf("牌 %s 的武器射程无效", kind)
		}
	case "armor", "minus", "plus":
		if e.Range != 0 {
			return fmt.Errorf("牌 %s 的装备射程无效", kind)
		}
	default:
		return fmt.Errorf("牌 %s 缺少有效装备槽", kind)
	}
	return nil
}

type outcome struct {
	When             string   `json:"when"`
	Winners          string   `json:"winners"`
	Roles            []string `json:"roles"`
	Role             string   `json:"role"`
	OnlySurvivorRole string   `json:"onlySurvivorRole"`
	Title            string   `json:"title"`
}

// DefaultWeaponRange is the range of an unarmed player or an old weapon with no range.
const DefaultWeaponRange = 1

const maxBaseBytes = 4 << 20

func Validate(raw json.RawMessage) error {
	var def struct {
		FormatVersion int                        `json:"formatVersion"`
		ID            string                     `json:"id"`
		Version       string                     `json:"version"`
		Cards         map[string]json.RawMessage `json:"cards"`
		Effects       map[string]effect          `json:"effects"`
		Roles         map[string]json.RawMessage `json:"roles"`
		Teams         map[string]string          `json:"teams"`
		Suits         map[string]string          `json:"suitNames"`
		Decks         map[string][]card          `json:"decks"`
		Seats         map[int][]string           `json:"seats"`
		Profiles      map[string]profile         `json:"profiles"`
		Victories     map[string][]outcome       `json:"victories"`
	}
	if len(raw) > maxBaseBytes {
		return errors.New("基础玩法包过大")
	}
	if err := json.Unmarshal(Freeze(raw), &def); err != nil {
		return err
	}
	if def.FormatVersion != 1 || def.ID == "" || def.Version == "" || len(def.Profiles) == 0 || len(def.Decks) == 0 {
		return errors.New("基础玩法缺少有效的标识、模式或牌组")
	}
	for kind, rawCard := range def.Cards {
		var card cardPresentation
		if err := json.Unmarshal(rawCard, &card); err != nil || strings.TrimSpace(card.Name) == "" {
			return fmt.Errorf("牌 %s 缺少有效的名称或展示资料", kind)
		}
		for _, v := range card.Voices {
			if !validMediaPath(v) {
				return fmt.Errorf("牌 %s 的读音需使用有效素材路径", kind)
			}
		}
		if art := card.Artwork; art != nil && (!validArtworkPath(art.Path) || (art.Scene != "" && !validArtworkPath(art.Scene)) || (art.Zoom != nil && (*art.Zoom <= 0 || *art.Zoom > 10))) {
			return fmt.Errorf("牌 %s 的牌面、场景或缩放无效", kind)
		}
		if r := card.Rules; r != nil && (r.Timing == "" || r.Target == "" || r.Effect == "") {
			return fmt.Errorf("牌 %s 的图鉴需填写时机、目标与效果", kind)
		}
		if err := validateCardEffect(kind, card, def.Effects[kind], def.Cards); err != nil {
			return err
		}
	}
	for id, cards := range def.Decks {
		if len(cards) == 0 || len(cards) > 4096 {
			return fmt.Errorf("牌组 %s 数量无效", id)
		}
		seen := make(map[string]bool, len(cards))
		for i, c := range cards {
			if c.ID == "" || seen[c.ID] || def.Cards[c.Kind] == nil || def.Suits[c.Suit] == "" || c.Rank < 1 || c.Rank > 13 {
				return fmt.Errorf("牌组 %s 第 %d 张实体牌无效", id, i+1)
			}
			seen[c.ID] = true
		}
	}
	for id, p := range def.Profiles {
		if p.Count < 2 || p.Count > 16 || len(def.Seats[p.Count]) != p.Count || p.Hand < 0 || p.Hand > 32 || len(def.Decks[p.Deck]) == 0 || (p.SkillDeck != "" && len(def.Decks[p.SkillDeck]) == 0) || len(def.Victories[p.Victory]) == 0 {
			return fmt.Errorf("模式 %s 的人数、牌组或胜负规则无效", id)
		}
		if p.Family == "identity" || id == "identity5" || id == "identity8" {
			if err := validateIdentityProfile(id, p); err != nil {
				return err
			}
		}
		switch p.Family {
		case "identity":
			for _, r := range p.Roles {
				if def.Roles[r] == nil {
					return fmt.Errorf("模式 %s 引用未知身份 %s", id, r)
				}
			}
		case "team":
			if len(p.SeatTeams) != p.Count {
				return fmt.Errorf("模式 %s 队伍座次无效", id)
			}
			for _, t := range p.SeatTeams {
				if def.Teams[t] == "" {
					return fmt.Errorf("模式 %s 引用未知队伍 %s", id, t)
				}
			}
		case "practice":
		default:
			return fmt.Errorf("模式 %s 类型无效", id)
		}
	}
	for id, rules := range def.Victories {
		for _, r := range rules {
			switch r.When {
			case "noneAlive", "oneTeam", "viewerDead", "oneAlive", "onlyRolesAlive", "roleEliminated":
			default:
				return fmt.Errorf("胜负规则 %s 含未知条件", id)
			}
			switch r.Winners {
			case "none", "alive", "survivingTeam", "roles":
			default:
				return fmt.Errorf("胜负规则 %s 含未知胜者选择", id)
			}
			if r.Title == "" || (r.When == "roleEliminated" && def.Roles[r.Role] == nil) || (r.OnlySurvivorRole != "" && def.Roles[r.OnlySurvivorRole] == nil) || ((r.Winners == "roles" || r.When == "onlyRolesAlive") && len(r.Roles) == 0) {
				return fmt.Errorf("胜负规则 %s 不完整", id)
			}
			for _, role := range r.Roles {
				if def.Roles[role] == nil {
					return fmt.Errorf("胜负规则 %s 引用未知身份 %s", id, role)
				}
			}
		}
	}
	return nil
}
