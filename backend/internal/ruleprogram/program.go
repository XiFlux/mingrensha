// Package ruleprogram validates the same bounded rule language used by the server and Wasm.
package ruleprogram

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"regexp"
	"slices"
	"strings"
)

type Response struct {
	Card    string `json:"card"`
	Level   int    `json:"level"`
	Cost    string `json:"cost"`
	Suspend string `json:"suspend,omitempty"`
}
type Adjustment struct {
	When        []Condition `json:"when,omitempty"`
	Stat        string      `json:"stat"`
	Amount      int         `json:"amount"`
	UnlessSkill string      `json:"unlessSkill"`
}
type TargetRule struct {
	Card     string `json:"card"`
	Extra    int    `json:"extraTargets,omitempty"`
	IgnoreHP bool   `json:"ignoreHP,omitempty"`
}
type DeckAddition struct {
	Kind string `json:"kind"`
	Suit string `json:"suit"`
	Rank int    `json:"rank"`
}
type Program struct {
	Procedures    map[string][]Step `json:"procedures,omitempty"`
	UsableZones   []string          `json:"usableZones,omitempty"`
	TargetRules   []TargetRule      `json:"targetRules,omitempty"`
	DeckAdditions []DeckAddition    `json:"deckAdditions,omitempty"`
	ImmuneTo      []string          `json:"immuneTo,omitempty"`
	Responses     []Response        `json:"responses,omitempty"`
	Adjustments   []Adjustment      `json:"adjustments,omitempty"`
	Modifiers     map[string]int    `json:"modifiers,omitempty"`
	Capabilities  []string          `json:"capabilities,omitempty"`
	Triggers      []Trigger         `json:"triggers,omitempty"`
}
type Trigger struct {
	Event string `json:"event"`
	Limit *struct {
		Scope string `json:"scope"`
		Count int    `json:"count"`
	} `json:"limit,omitempty"`
	Actor   string      `json:"actor,omitempty"`
	When    []Condition `json:"when,omitempty"`
	Effects []Step      `json:"effects"`
}
type Condition struct {
	Left    any    `json:"left"`
	Compare string `json:"compare"`
	Right   any    `json:"right"`
}
type Option struct {
	ID    string `json:"id"`
	Label string `json:"label"`
}
type Step struct {
	Procedure string         `json:"procedure,omitempty"`
	In        string         `json:"in,omitempty"`
	As        string         `json:"as,omitempty"`
	Bound     *int           `json:"bound,omitempty"`
	With      map[string]any `json:"with,omitempty"`
	Decider   string         `json:"decider,omitempty"`
	OnPass    string         `json:"onPass,omitempty"`
	AI        *struct {
		Strategy string   `json:"strategy"`
		Order    []string `json:"order,omitempty"`
	} `json:"ai,omitempty"`
	Op       string   `json:"op"`
	Target   string   `json:"target,omitempty"`
	From     string   `json:"from,omitempty"`
	Amount   any      `json:"amount,omitempty"`
	Value    any      `json:"value,omitempty"`
	Save     string   `json:"save,omitempty"`
	Scope    string   `json:"scope,omitempty"`
	Key      string   `json:"key,omitempty"`
	Title    string   `json:"title,omitempty"`
	Kind     string   `json:"kind,omitempty"`
	Options  []Option `json:"options,omitempty"`
	Min      any      `json:"min,omitempty"`
	Max      any      `json:"max,omitempty"`
	Optional bool     `json:"optional,omitempty"`
	Contest  *struct {
		Left  string `json:"left"`
		Right string `json:"right"`
		Suit  string `json:"suit"`
	} `json:"contest,omitempty"`
	When []Condition `json:"when,omitempty"`
}

var events = strings.Fields("active game.start turn.start turn.end cards.gained cards.lost health.capLoss dying.enter damage.received damage.dealt phase.prepare phase.play phase.playEnd phase.draw phase.discard card.used card.responded player.died attack.dodged card.spent ink.played armor.depleted ink.discarded")
var modifierKinds = strings.Fields("handLimit drawCount slashUses skipDiscard damageTaken responseLock seeInk inkHandExempt virtualNoDistance")
var operations = strings.Fields("call forEach return draw drawTo recover gainArmor changeMaxHP changeHP choose give discard discardSuit virtualCopy remember unlimitType inkCards loseHP set mark form grantSkill loseSkill levelSkill cue")
var name = regexp.MustCompile(`^[a-zA-Z][a-zA-Z0-9_-]{0,63}$`)
var ref = regexp.MustCompile(`^\$(owner|other|event|var|state|mark|game)(\.[a-zA-Z][a-zA-Z0-9_-]{0,63}){0,3}$`)

// Capability names describe reusable game mechanics. The catalog opts in per skill.
var Capabilities = strings.Fields("aftermath alliance-mark armor-donation armor-ink assassination-stock chain-ambush collector-mode conversion-mission copy-lost-kind damage-choice damage-judgment damage-retaliation-volley delayed-flood deposit-bottom end-deck-poison exchange-ink flood-discard gift-type-truce global-draw-assault hand-health-cap healing-to-attack health-cost-volley highest-health-response-lock ink-conversion ink-declaration ink-discard-loss loot-unharmed lord-assist mark-prey matching-pair-volley mission-assault out-of-turn-dodge phase-use-awakening place-building punishment-record punishment-targeting red-heal redistribute-deck-entries restore-chain-option search-and-play single-damage-guard skill-path-choice slash-levy superior-attacker-damage target-ink-arrange turn-loss-reclaim use-buildings use-other-ink virtual-card-zone virtual-use-limit")

func Decode(raw json.RawMessage) (Program, error) {
	var p Program
	if len(raw) == 0 || len(raw) > 32768 {
		return p, errors.New("技能规则为空或过长")
	}
	d := json.NewDecoder(bytes.NewReader(raw))
	d.DisallowUnknownFields()
	if err := d.Decode(&p); err != nil {
		return p, err
	}
	if d.Decode(new(any)) != io.EOF {
		return p, errors.New("规则存在多余内容")
	}
	if len(p.UsableZones)+len(p.DeckAdditions)+len(p.TargetRules)+len(p.ImmuneTo)+len(p.Responses)+len(p.Adjustments)+len(p.Modifiers)+len(p.Triggers)+len(p.Capabilities) == 0 || len(p.Triggers) > 16 || len(p.Capabilities) > 12 {
		return p, errors.New("技能需要有限数量的规则")
	}
	for _, zone := range p.UsableZones {
		if zone != "buildings" {
			return p, errors.New("未注册的扩展牌区")
		}
	}
	if len(p.DeckAdditions) > 32 || len(p.TargetRules) > 16 {
		return p, errors.New("牌组或指定目标声明太多")
	}
	for _, c := range p.DeckAdditions {
		if !name.MatchString(c.Kind) || !slices.Contains(strings.Fields("heart diamond club spade"), c.Suit) || c.Rank < 1 || c.Rank > 13 {
			return p, errors.New("牌组声明无效")
		}
	}
	for _, r := range p.TargetRules {
		if !name.MatchString(r.Card) || r.Extra < 0 || r.Extra > 7 {
			return p, errors.New("目标声明无效")
		}
	}
	if len(p.ImmuneTo) > 20 || len(p.Responses) > 8 || len(p.Adjustments) > 8 {
		return p, errors.New("技能修正项过多")
	}
	for _, id := range p.ImmuneTo {
		if !name.MatchString(id) {
			return p, errors.New("牌名无效")
		}
	}
	for _, r := range p.Responses {
		if r.Card != "sha" || r.Level < 1 || r.Level > 4 || !slices.Contains([]string{"all-hand", "source-card"}, r.Cost) || (r.Suspend != "" && r.Suspend != "next-turn") {
			return p, errors.New("响应规则无效")
		}
	}
	validStat := func(k string) bool { return slices.Contains(modifierKinds, k) }
	for _, a := range p.Adjustments {
		if !validStat(a.Stat) || a.Amount < -16 || a.Amount > 16 || (a.UnlessSkill != "" && !name.MatchString(a.UnlessSkill)) || validConditions(a.When) != nil {
			return p, errors.New("条件修正项无效")
		}
	}
	for k, v := range p.Modifiers {
		if !validStat(k) || v < -16 || v > 16 {
			return p, errors.New("修正项无效")
		}
	}
	seen := map[string]bool{}
	for _, c := range p.Capabilities {
		if !slices.Contains(Capabilities, c) || seen[c] {
			return p, fmt.Errorf("未登记或重复的能力 %q", c)
		}
		seen[c] = true
	}
	if err := validateCalls(p); err != nil {
		return p, err
	}
	blocks := append([]Trigger(nil), p.Triggers...)
	for _, body := range p.Procedures {
		blocks = append(blocks, Trigger{Event: "active", Effects: body})
	}
	for _, t := range blocks {
		if !slices.Contains(events, t.Event) || !slices.Contains([]string{"", "owner", "any"}, t.Actor) || len(t.Effects) == 0 || len(t.Effects) > 32 {
			return p, fmt.Errorf("不支持的事件或效果数量 %q", t.Event)
		}
		if t.Limit != nil && (t.Event != "active" || !slices.Contains([]string{"turn", "round", "game"}, t.Limit.Scope) || t.Limit.Count < 1 || t.Limit.Count > 16) {
			return p, errors.New("技能次数无效")
		}
		if err := validConditions(t.When); err != nil {
			return p, err
		}
		for _, s := range t.Effects {
			if s.Op == "call" || s.Op == "forEach" {
				if !name.MatchString(s.Procedure) || len(s.With) > 12 {
					return p, errors.New("子过程名称或实参无效")
				}
				for k, v := range s.With {
					if !name.MatchString(k) || !validValue(v) {
						return p, errors.New("子过程实参无效")
					}
				}
			}
			if s.Op == "forEach" {
				if !name.MatchString(s.As) || (s.Bound != nil && (*s.Bound < 1 || *s.Bound > MaxLoopSeats)) || (!slices.Contains([]string{"alive", "others", "clockwise"}, s.In) && !(strings.HasPrefix(s.In, "$") && validValue(s.In))) {
					return p, errors.New("有界席位遍历无效")
				}
			}
			if (s.Decider != "" && (s.Op != "choose" || !validValue(s.Decider) || !strings.HasPrefix(s.Decider, "$"))) || (s.OnPass != "" && (s.Op != "choose" || !s.Optional || !slices.Contains([]string{"return", "continue"}, s.OnPass))) {
				return p, errors.New("决策归属或放弃行为无效")
			}
			if !slices.Contains(operations, s.Op) {
				return p, fmt.Errorf("不支持的操作 %q", s.Op)
			}
			if err := validConditions(s.When); err != nil {
				return p, err
			}
			for _, v := range []any{s.Amount, s.Min, s.Max, s.Value, s.Target, s.From} {
				if !validValue(v) {
					return p, fmt.Errorf("无效的参数 %v", v)
				}
			}
			if (s.Save != "" && !name.MatchString(s.Save)) || (s.Key != "" && !name.MatchString(s.Key)) || len([]rune(s.Title)) > 100 {
				return p, errors.New("规则字段名或标题无效")
			}
			if (s.Op == "set" || s.Op == "mark" || s.Op == "loseSkill" || s.Op == "grantSkill") && !name.MatchString(s.Key) {
				return p, errors.New("缺少状态或技能名称")
			}
			if s.Scope != "" && !slices.Contains([]string{"turn", "round", "game"}, s.Scope) {
				return p, errors.New("状态期限无效")
			}
			if s.Op == "form" {
				switch v := s.Value.(type) {
				case bool:
				case string:
					if !name.MatchString(v) {
						return p, errors.New("形态需要一个固定名称")
					}
				default:
					return p, errors.New("形态名称无效")
				}
			}
			if s.Op == "cue" && s.Kind == "discardContest" {
				if s.Contest == nil || !validValue(s.Contest.Left) || !validValue(s.Contest.Right) || !validValue(s.Contest.Suit) {
					return p, errors.New("弃牌比较需要双方结果及花色")
				}
			}
			if s.AI != nil && (s.Op != "choose" || !slices.Contains(strings.Fields("own-suit low-cost discard-cost ally opponent preference"), s.AI.Strategy) || len(s.AI.Order) > 32) {
				return p, errors.New("AI 的选择策略无效")
			}
			if s.Op == "choose" {
				if !name.MatchString(s.Save) || !slices.Contains([]string{"option", "suit", "target", "cards"}, s.Kind) || len(s.Options) > 32 {
					return p, errors.New("决策声明无效")
				}
				used := map[string]bool{}
				for _, o := range s.Options {
					if !name.MatchString(o.ID) || used[o.ID] || o.Label == "" || len([]rune(o.Label)) > 60 {
						return p, errors.New("决策选项无效")
					}
					used[o.ID] = true
				}
				if s.Kind == "option" && len(s.Options) == 0 {
					return p, errors.New("选项为空")
				}
			}
		}
	}
	return p, nil
}
func Validate(raw json.RawMessage) error { _, err := Decode(raw); return err }
func validValue(v any) bool {
	switch x := v.(type) {
	case nil, bool:
		return true
	case float64:
		return x == float64(int(x)) && x >= -128 && x <= 128
	case string:
		if len(x) > 128 {
			return false
		}
		if !strings.HasPrefix(x, "$") {
			return true
		}
		if !ref.MatchString(x) {
			return false
		}
		parts := strings.Split(x[1:], ".")
		switch parts[0] {
		case "owner", "other":
			return len(parts) == 1 || len(parts) == 2 && slices.Contains(strings.Fields("id hp lostHp maxHp handCount excessHand armorPoints turns form alive"), parts[1])
		case "game":
			return len(parts) == 2 && slices.Contains(strings.Fields("round turn turnSerial highestHp"), parts[1])
		case "event":
			return len(parts) == 2 && slices.Contains(strings.Fields("id actor source target targets count amount kind card cardType virtual equipped cards area turn round skill"), parts[1])
		case "var":
			return len(parts) >= 2
		case "state", "mark":
			return len(parts) == 2
		}
		return false
	}
	return false
}
func validConditions(cs []Condition) error {
	if len(cs) > 12 {
		return errors.New("条件过多")
	}
	for _, c := range cs {
		if !slices.Contains([]string{"eq", "ne", "lt", "lte", "gt", "gte", "contains", "excludes"}, c.Compare) || !validValue(c.Left) || !validValue(c.Right) {
			return errors.New("比较条件无效")
		}
	}
	return nil
}
