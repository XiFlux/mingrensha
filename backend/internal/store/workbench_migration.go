package store

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"reflect"
	"sort"
	"strings"

	"mingrensha/backend/internal/basepack"
	"mingrensha/backend/internal/content"
)

// Keys identify the server-generated patch, never a client-supplied replacement.
type MigrationItem struct {
	Key        string `json:"key"`
	Label      string `json:"label"`
	Status     string `json:"status"`
	Selectable bool   `json:"selectable"`
	Detail     string `json:"detail"`
}
type migrationPlan struct {
	rows  []MigrationItem
	apply map[string]func()
	rules map[string]any
}

func jsonObject(value any) map[string]any {
	b, _ := json.Marshal(value)
	var o map[string]any
	_ = json.Unmarshal(b, &o)
	return o
}
func (p *migrationPlan) add(key, label, status, detail string, apply func()) {
	p.rows = append(p.rows, MigrationItem{key, label, status, apply != nil, detail})
	if apply != nil {
		p.apply[key] = apply
	}
}
func (p *migrationPlan) card(source, original content.Card) {
	if reflect.DeepEqual(source, original) {
		return
	}
	label := source.Name + " · " + source.ID
	cards := p.rules["cards"].(map[string]any)
	current, _ := cards[source.ID].(map[string]any)
	key := "card/" + source.ID
	if original.ID == "" || source.Kind != source.ID || current == nil || source.BehaviorKey != original.BehaviorKey {
		p.add(key, label, "unsupported", "缺少确定的正式映射。摸牌锦囊可在游戏牌页从【无中生有】复制，其余自定义行为需要对应的正式规则支持。", nil)
		return
	}
	before, after := jsonObject(original), jsonObject(source)
	for _, field := range []string{"name", "text", "artwork", "rules"} {
		oldValue, newValue := before[field], after[field]
		if oldFields, nested := oldValue.(map[string]any); nested {
			nextFields, _ := newValue.(map[string]any)
			currentFields, _ := current[field].(map[string]any)
			keys := map[string]bool{}
			for k := range oldFields {
				keys[k] = true
			}
			for k := range nextFields {
				keys[k] = true
			}
			for k := range keys {
				old, new := oldFields[k], nextFields[k]
				if reflect.DeepEqual(old, new) || reflect.DeepEqual(currentFields[k], new) {
					continue
				}
				p.cardField(key+"/"+field+"/"+k, label, field+"."+k, currentFields[k], old, new, func() {
					if currentFields == nil {
						currentFields = map[string]any{}
						current[field] = currentFields
					}
					if new == nil {
						delete(currentFields, k)
					} else {
						currentFields[k] = new
					}
				})
			}
		} else if !reflect.DeepEqual(oldValue, newValue) && !reflect.DeepEqual(current[field], newValue) {
			p.cardField(key+"/"+field, label, field, current[field], oldValue, newValue, func() { current[field] = newValue })
		}
		delete(before, field)
		delete(after, field)
	}
	if !reflect.DeepEqual(before, after) {
		p.add(key+"/mechanics", label, "unsupported", "启停、装备或行为差异需在正式玩法中重新配置。", nil)
	}
}
func (p *migrationPlan) cardField(key, label, field string, current, before, next any, apply func()) {
	status := "mapped"
	detail := fmt.Sprintf("%s · %v → %v", field, current, next)
	if !reflect.DeepEqual(current, before) {
		status = "conflict"
		detail += "（勾选后采用右侧值）"
	}
	p.add(key, label, status, detail, apply)
}
func planMigration(source content.Document, target *content.Document) (migrationPlan, error) {
	p := migrationPlan{rows: []MigrationItem{}, apply: map[string]func(){}}
	if err := json.Unmarshal(basepack.Freeze(target.BaseRules), &p.rules); err != nil {
		return p, err
	}
	cards, ok := p.rules["cards"].(map[string]any)
	decks, okDeck := p.rules["decks"].(map[string]any)
	if !ok || !okDeck {
		return p, fmt.Errorf("%w: 正式玩法缺少卡表或牌堆", ErrInvalid)
	}
	seed := content.Templates()
	originalCards := map[string]content.Card{}
	for _, v := range seed.Cards {
		originalCards[v.ID] = v
	}
	for _, c := range source.Cards {
		p.card(c, originalCards[c.ID])
	}
	for id, entries := range source.Decks {
		if reflect.DeepEqual(entries, seed.Decks[id]) {
			continue
		}
		dst := "legacy_" + id
		key := "deck/" + id
		var list any
		raw, _ := json.Marshal(entries)
		_ = json.Unmarshal(raw, &list)
		if reflect.DeepEqual(list, decks[dst]) {
			continue
		}
		if _, used := decks[dst]; used {
			p.add(key, id, "conflict", "已有不同的 "+dst+"，请在牌堆页核对。", nil)
			continue
		}
		missing := ""
		for _, e := range entries {
			if cards[e.Kind] == nil {
				missing = e.Kind
				break
			}
		}
		if missing != "" {
			p.add(key, id, "unsupported", "须先映射卡牌 "+missing, nil)
			continue
		}
		p.add(key, id, "mapped", "复制为 "+dst+"。随后在牌堆与模式页选择使用它的模式。", func() { decks[dst] = list })
	}
	originalChars := map[string]content.Character{}
	for _, c := range seed.Characters {
		originalChars[c.ID] = c
	}
	formal := map[string]*content.Character{}
	for i := range target.SalonCharacters {
		c := &target.SalonCharacters[i]
		formal[c.ID] = c
	}
	for _, c := range source.Characters {
		orig := originalChars[c.ID]
		if reflect.DeepEqual(jsonObject(c), jsonObject(orig)) {
			continue
		}
		key := "character/" + c.ID
		label := c.Name + " · " + c.ID
		current := formal[c.ID]
		if current == nil || current.PackageRef == nil {
			status := "unsupported"
			detail := "兼容角色尚无对应的 v2 正式包，请导入后核对技能。"
			if c.PackageRef == nil || c.PackageRef.Checksum == "" {
				status = "missing"
				detail = "缺少原包引用，请先取得角色包。"
			}
			p.add(key, label, status, detail, nil)
			continue
		}
		enabled := func(v *bool) bool { return v == nil || *v }
		if enabled(c.Enabled) != enabled(orig.Enabled) && enabled(c.Enabled) != enabled(current.Enabled) {
			p.add(key+"/enabled", label, "mapped", "迁移本服角色启停设置", func() { current.Enabled = c.Enabled })
		}
		orig.Enabled = c.Enabled
		if !reflect.DeepEqual(jsonObject(c), jsonObject(orig)) {
			p.add(key, label, "unsupported", "同标识角色由正式包管理。请在角色包页派生版本并核对体力、技能与素材。", nil)
		}
	}
	for field, values := range map[string][2]json.RawMessage{"modes": {source.Modes, seed.Modes}, "modeBalance": {source.ModeBalance, seed.ModeBalance}} {
		var a, b any
		_ = json.Unmarshal(values[0], &a)
		_ = json.Unmarshal(values[1], &b)
		if !reflect.DeepEqual(a, b) {
			p.add(field, field, "unsupported", "旧模式结构不同，请在牌堆与模式页核对。", nil)
		}
	}
	sort.Slice(p.rows, func(i, j int) bool { return p.rows[i].Key < p.rows[j].Key })
	return p, nil
}
func (s *Store) MigrationPreview(ctx context.Context, actor, sourceID string) (int64, []MigrationItem, error) {
	d, err := s.CatalogDraft(ctx, actor)
	if err != nil {
		return 0, nil, err
	}
	source := d.Document
	if sourceID != "" {
		source, err = s.CatalogRelease(ctx, sourceID)
		if err != nil {
			return 0, nil, err
		}
	}
	plan, err := planMigration(source, &d.Document)
	if err == nil {
		// A version number is not proof that a legacy installation still has the original ZIP.
		origins := map[string]*content.PackageRef{}
		for _, c := range source.Characters {
			origins["character/"+c.ID] = c.PackageRef
		}
		for i := range plan.rows {
			row := &plan.rows[i]
			ref, role := origins[row.Key]
			if !role || row.Selectable || ref == nil || !content.AssetID.MatchString(ref.Checksum) {
				continue
			}
			root, e := s.packageRoot()
			if e != nil {
				return 0, nil, e
			}
			stat, e := root.Stat(ref.Checksum + ".zip")
			_ = root.Close()
			if errors.Is(e, fs.ErrNotExist) || (e == nil && (!stat.Mode().IsRegular() || stat.Size() == 0)) {
				row.Status = "missing"
				row.Detail = "缺少旧包原件 " + ref.ID + " " + ref.Version + "。请从备份导入后核对。"
			} else if e != nil {
				return 0, nil, e
			}
		}
	}
	return d.Revision, plan.rows, err
}
func (s *Store) ApplyMigration(ctx context.Context, actor string, revision int64, reason, sourceID string, keys []string) (Draft, error) {
	if len(keys) == 0 || len(keys) > 10000 {
		return Draft{}, ErrInvalid
	}
	var historic content.Document
	if sourceID != "" {
		var err error
		historic, err = s.CatalogRelease(ctx, sourceID)
		if err != nil {
			return Draft{}, err
		}
	}
	return s.mutateDraft(ctx, actor, revision, reason, "migration/"+sourceID, func(d *content.Document) error {
		source := d
		if sourceID != "" {
			source = &historic
		}
		plan, err := planMigration(*source, d)
		if err != nil {
			return err
		}
		baseChanged := false
		for _, key := range keys {
			patch := plan.apply[key]
			if patch == nil {
				return fmt.Errorf("%w: 迁移项无效或不能自动映射: %s", ErrInvalid, key)
			}
			patch()
			delete(plan.apply, key)
			if strings.HasPrefix(key, "deck/") || strings.HasPrefix(key, "card/") {
				baseChanged = true
			}
		}
		if baseChanged {
			d.BaseRules, err = json.Marshal(plan.rules)
		}
		return err
	})
}
