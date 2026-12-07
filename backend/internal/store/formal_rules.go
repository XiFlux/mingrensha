package store

import (
	"context"
	"encoding/json"
	"fmt"
	"strconv"

	"mingrensha/backend/internal/basepack"
	"mingrensha/backend/internal/content"
)

type ruleFields map[string]json.RawMessage

var builtinFormalCards = func() ruleFields {
	var pack struct{ Cards ruleFields }
	if err := json.Unmarshal(basepack.Freeze(nil), &pack); err != nil {
		panic(err)
	}
	return pack.Cards
}()

// Workbench edits address a single card or mode. The rest of the pinned package,
// including fields introduced by newer pack tools, is carried forward verbatim.
func (s *Store) SaveFormalRules(ctx context.Context, actor string, revision int64, section, id string, raw json.RawMessage, reason string) (Draft, error) {
	if section == "cards" {
		var item struct{ Card json.RawMessage }
		if err := json.Unmarshal(raw, &item); err != nil || len(item.Card) == 0 {
			return Draft{}, ErrInvalid
		}
		// Verify before opening the mutation transaction: package media lookup
		// uses its own DB connection. The actual save still checks actor and revision.
		media, err := json.Marshal(map[string]any{"cards": map[string]json.RawMessage{id: item.Card}})
		if err != nil {
			return Draft{}, ErrInvalid
		}
		if err = s.VerifyFormalMedia(ctx, media); err != nil {
			return Draft{}, err
		}
	}
	return s.mutateDraft(ctx, actor, revision, reason, "formal/"+section+"/"+id, func(d *content.Document) error {
		next, err := editFormalRules(d.BaseRules, section, id, raw)
		if err == nil {
			d.BaseRules = next
		}
		return err
	})
}

func editFormalRules(original json.RawMessage, section, id string, input json.RawMessage) (json.RawMessage, error) {
	var rules ruleFields
	if err := json.Unmarshal(basepack.Freeze(original), &rules); err != nil {
		return nil, err
	}
	put := func(section, key string, value json.RawMessage, create bool) error {
		var entries ruleFields
		if err := json.Unmarshal(rules[section], &entries); err != nil {
			return err
		}
		_, exists := entries[key]
		if create && exists {
			return ErrConflict
		}
		if !create && !exists {
			return ErrNotFound
		}
		entries[key] = value
		updated, err := json.Marshal(entries)
		rules[section] = updated
		return err
	}
	switch section {
	case "cards":
		var in struct {
			CopyFrom string          `json:"copyFrom,omitempty"`
			Card     json.RawMessage `json:"card"`
			Effect   json.RawMessage `json:"effect"`
		}
		if err := strictContent(input, &in); err != nil {
			return nil, err
		}
		var def struct {
			Kind        string          `json:"kind"`
			Name        string          `json:"name"`
			Type        string          `json:"type"`
			Equip       json.RawMessage `json:"equip"`
			NeedsTarget bool            `json:"needsTarget"`
		}
		var executable struct {
			Use         string `json:"use"`
			NeedsTarget bool   `json:"needsTarget"`
			Range       int    `json:"range"`
		}
		if json.Unmarshal(in.Card, &def) != nil || def.Kind != id || !content.Text(def.Name, 1, 40) || json.Unmarshal(in.Effect, &executable) != nil {
			return nil, fmt.Errorf("%w: 游戏牌标识、名称或效果无效", ErrInvalid)
		}
		var priorEffects map[string]struct {
			Use         string
			NeedsTarget bool
		}
		if err := json.Unmarshal(rules["effects"], &priorEffects); err != nil {
			return nil, err
		}
		key := id
		copying := in.CopyFrom != ""
		if copying {
			key = in.CopyFrom
			if !content.Identifier.MatchString(id) || id == "constructor" {
				return nil, fmt.Errorf("%w: 新牌标识需要以小写字母开头，仅含小写字母、数字、下划线，最多64位", ErrInvalid)
			}
			if _, exists := priorEffects[id]; exists {
				return nil, ErrConflict
			}
			if builtinFormalCards[id] != nil {
				return nil, fmt.Errorf("%w: 新牌不能使用内置牌标识", ErrInvalid)
			}
		}
		previous, exists := priorEffects[key]
		if !exists {
			return nil, ErrNotFound
		}
		// A host-special card may have an edited effect but its ID still activates
		// other mechanics. Only the generic draw template can create new identities.
		if copying && (previous.Use != "draw" || (key != "wuzhong" && builtinFormalCards[key] != nil)) {
			return nil, fmt.Errorf("%w: 仅能从摸牌锦囊复制新牌，宿主专属规则依赖原标识", ErrInvalid)
		}
		if copying || (builtinFormalCards[id] == nil && previous.Use == "draw") {
			if executable.Use != "draw" || executable.NeedsTarget || def.Type != "锦囊牌" || len(def.Equip) != 0 {
				return nil, fmt.Errorf("%w: 自定义摸牌锦囊仅能配置通用摸牌结算", ErrInvalid)
			}
		}
		fixedWindow := func(use string) bool { return use == "dodge" || use == "counter" || use == "assassination" }
		if previous.Use != executable.Use && (fixedWindow(previous.Use) || fixedWindow(executable.Use)) {
			return nil, fmt.Errorf("%w: 此效果需保留牌本身的特殊使用窗口", ErrInvalid)
		}
		targeted := false
		switch executable.Use {
		case "attack", "duel", "assassination", "steal", "discardTarget":
			targeted = true
		}
		// A historical pack can pin a different target flag. Preserve that flag
		// on presentation edits while keeping a newly selected effect usable.
		if previous.Use == executable.Use && previous.NeedsTarget == executable.NeedsTarget {
			targeted = previous.NeedsTarget
		}
		if targeted != executable.NeedsTarget || executable.NeedsTarget != def.NeedsTarget || executable.Range < 0 || executable.Range > 32 {
			return nil, fmt.Errorf("%w: 效果的目标规则或射程无效", ErrInvalid)
		}
		if err := put("cards", id, in.Card, copying); err != nil {
			return nil, err
		}
		if err := put("effects", id, in.Effect, copying); err != nil {
			return nil, err
		}
	case "modes":
		var in struct {
			Deck       string          `json:"deck"`
			Hand       int             `json:"hand"`
			Roles      []string        `json:"roles,omitempty"`
			SeatHands  map[string]int  `json:"seatHands,omitempty"`
			Cards      json.RawMessage `json:"cards,omitempty"`
			CreateDeck bool            `json:"createDeck,omitempty"`
		}
		if err := strictContent(input, &in); err != nil {
			return nil, err
		}
		var profiles map[string]ruleFields
		if err := json.Unmarshal(rules["profiles"], &profiles); err != nil {
			return nil, err
		}
		p, ok := profiles[id]
		if !ok {
			return nil, ErrNotFound
		}
		if in.CreateDeck && (!content.Identifier.MatchString(in.Deck) || len(in.Cards) == 0) {
			return nil, fmt.Errorf("%w: 新牌堆需要合法的标识和实体牌", ErrInvalid)
		}
		if len(in.Cards) > 0 {
			if err := put("decks", in.Deck, in.Cards, in.CreateDeck); err != nil {
				return nil, err
			}
		}
		if in.Roles != nil {
			if string(p["family"]) != `"identity"` {
				return nil, fmt.Errorf("%w: 此模式不使用身份牌", ErrInvalid)
			}
			p["roles"], _ = json.Marshal(in.Roles)
		}
		if in.SeatHands != nil {
			var count int
			if err := json.Unmarshal(p["count"], &count); err != nil {
				return nil, err
			}
			for seat, hand := range in.SeatHands {
				n, err := strconv.Atoi(seat)
				if err != nil || strconv.Itoa(n) != seat || n < 1 || n > count || hand < 0 || hand > 32 {
					return nil, fmt.Errorf("%w: 座位起手牌设置无效", ErrInvalid)
				}
			}
			p["seatHands"], _ = json.Marshal(in.SeatHands)
		}
		p["deck"], _ = json.Marshal(in.Deck)
		p["hand"], _ = json.Marshal(in.Hand)
		profile, err := json.Marshal(p)
		if err != nil {
			return nil, err
		}
		if err := put("profiles", id, profile, false); err != nil {
			return nil, err
		}
	default:
		return nil, fmt.Errorf("%w: 未知正式配置分区", ErrInvalid)
	}
	next, err := json.Marshal(rules)
	if err != nil {
		return nil, err
	}
	if err = basepack.Validate(next); err != nil {
		return nil, fmt.Errorf("%w: %s", ErrInvalid, err)
	}
	return next, nil
}
