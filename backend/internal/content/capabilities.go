package content

import (
	"encoding/json"
	"fmt"
	"mingrensha/backend/internal/localcaps"
	"regexp"
	"strings"
)

type PackageRef struct {
	ID       string `json:"id"`
	Version  string `json:"version"`
	Checksum string `json:"checksum"`
}
type SkillImplementation struct {
	Type    string `json:"type"`
	Handler string `json:"handler"`
}
type ModeProfile struct {
	Enabled   bool     `json:"enabled"`
	InitialHP *int     `json:"initialHp,omitempty"`
	MaxHP     *int     `json:"maxHp,omitempty"`
	Skills    *[]Skill `json:"skills,omitempty"`
}

func (p ModeProfile) applyOverrides(c Character) Character {
	if p.InitialHP != nil {
		c.InitialHP = p.InitialHP
	}
	if p.MaxHP != nil {
		c.MaxHP = *p.MaxHP
	}
	if p.Skills != nil {
		c.Skills = *p.Skills
	}
	return c
}

type PresentationForm struct {
	Condition string `json:"condition"`
	Name      string `json:"name,omitempty"`
	Portrait  string `json:"portrait"`
}
type Effect struct {
	Anchor     string `json:"anchor,omitempty"`
	ToAnchor   string `json:"toAnchor,omitempty"`
	Fallback   string `json:"fallback,omitempty"`
	Preset     string `json:"preset"`
	Asset      string `json:"asset,omitempty"`
	DurationMS int    `json:"durationMs,omitempty"`
}
type Presentation struct {
	Forms   map[string]PresentationForm `json:"forms,omitempty"`
	Effects map[string]Effect           `json:"effects,omitempty"`
}
type ParameterRange struct {
	Min     int `json:"min"`
	Max     int `json:"max"`
	Default int `json:"default"`
}
type Capability struct {
	Type    string                    `json:"type"`
	Handler string                    `json:"handler"`
	Modes   []string                  `json:"modes"`
	Params  map[string]ParameterRange `json:"params,omitempty"`
}

var packageIdentifier = regexp.MustCompile(`^[a-z][a-z0-9_.-]{0,127}$`)
var packageVersion = regexp.MustCompile(`^[0-9]+\.[0-9]+\.[0-9]+(?:-[a-zA-Z0-9.-]+)?$`)
var supportedModes = []string{"online.identity5", "local.identity5", "local.team4", "local.landlord3"}
var nativeKeys = []string{"lianmou", "huidi", "chongyan", "yuhuo", "lizhi", "wanzun", "ciyou", "anliu", "juqiang", "bangzhu", "fudi", "huobi", "hengmei", "xuni", "fenggong", "weian", "xigu", "luanquan", "chujian", "shouxi", "dafen", "qibi", "huomo", "moshui", "chaocuo", "guilu", "kaige"}

// Capabilities is the single import/publish/runtime contract. Every advertised
// parameter is consumed by the engine; native rules retain their fixed v1 values.
func buildCapabilities() []Capability {
	out := []Capability{}
	for _, key := range nativeKeys {
		out = append(out, Capability{Type: "native", Handler: "builtin/" + key + "@1", Modes: append([]string(nil), supportedModes...)})
	}
	out = append(out, Capability{Type: "native", Handler: "builtin/fenggong@2", Modes: append([]string(nil), supportedModes...)})
	out = append(out, Capability{Type: "template", Handler: "template/start_draw@1", Modes: []string{"online.identity5"}, Params: map[string]ParameterRange{"amount": {0, 4, 1}}}, Capability{Type: "template", Handler: "template/hand_limit@1", Modes: []string{"online.identity5"}, Params: map[string]ParameterRange{"amount": {-3, 5, 1}}})
	for _, key := range []string{"sha", "ansha", "juedou", "nanman", "wanjian"} {
		out = append(out, Capability{Type: "template", Handler: "template/immune_" + key + "@1", Modes: []string{"online.identity5"}})
	}
	for i := range out {
		if out[i].Type == "template" && localcaps.Supports(out[i].Handler) {
			out[i].Modes = append(out[i].Modes, "local.identity5", "local.team4", "local.landlord3")
		}
	}
	return out
}

var registeredCapabilities = buildCapabilities()
var capabilityIndex = func() map[string]Capability {
	out := map[string]Capability{}
	for _, c := range registeredCapabilities {
		out[c.Type+"\x00"+c.Handler] = c
	}
	return out
}()

func Capabilities() []Capability {
	out := make([]Capability, len(registeredCapabilities))
	for i, c := range registeredCapabilities {
		c.Modes = append([]string(nil), c.Modes...)
		if c.Params != nil {
			params := map[string]ParameterRange{}
			for k, v := range c.Params {
				params[k] = v
			}
			c.Params = params
		}
		out[i] = c
	}
	return out
}
func capability(s Skill) (Capability, bool) {
	typ, handler := "native", "builtin/"+s.ID+"@1"
	if s.Implementation != nil {
		typ, handler = s.Implementation.Type, s.Implementation.Handler
	}
	c, ok := capabilityIndex[typ+"\x00"+handler]
	return c, ok
}

// SkillKey resolves old snapshots and package aliases through the same registry.
func SkillKey(s Skill) string {
	c, ok := capability(s)
	if !ok {
		return ""
	}
	prefix := "builtin/"
	if c.Type == "template" {
		prefix = "template/"
	}
	key, _, _ := strings.Cut(strings.TrimPrefix(c.Handler, prefix), "@")
	return key
}
func SkillParam(s Skill, key string) int {
	c, ok := capability(s)
	if !ok {
		return 0
	}
	p, ok := c.Params[key]
	if !ok {
		return 0
	}
	if v, ok := s.Params[key]; ok {
		return v
	}
	return p.Default
}
func ValidateSkill(s Skill) error {
	if !Identifier.MatchString(s.ID) || !Text(s.Name, 1, 40) || !Text(s.Tag, 1, 40) || !Text(s.Text, 1, 6000) {
		return fmt.Errorf("技能 %s 的标识或说明无效", s.ID)
	}
	c, ok := capability(s)
	if !ok {
		return fmt.Errorf("技能 %s 引用了未注册的能力", s.ID)
	}
	if c.Type == "template" && s.Derived {
		return fmt.Errorf("模板技能 %s 不支持派生状态", s.ID)
	}
	if c.Type == "native" {
		derived := map[string]bool{"chongyan": true, "yuhuo": true, "luanquan": true, "kaige": true, "xuni": true, "moshui": true}
		if s.Derived != derived[SkillKey(s)] {
			return fmt.Errorf("技能 %s 的派生属性与执行能力不一致", s.ID)
		}
	}
	for key, v := range s.Params {
		p, ok := c.Params[key]
		if !ok || v < p.Min || v > p.Max {
			return fmt.Errorf("技能 %s 参数 %s 不受支持或超出范围", s.ID, key)
		}
	}
	return nil
}
func validateSkillList(skills []Skill) error {
	if len(skills) > 12 {
		return fmt.Errorf("角色技能不能超过12项")
	}
	ids, keys := map[string]bool{}, map[string]bool{}
	for _, s := range skills {
		if err := ValidateSkill(s); err != nil {
			return err
		}
		key := SkillKey(s)
		if ids[s.ID] || keys[key] {
			return fmt.Errorf("角色包含重复技能标识或能力 %s", s.ID)
		}
		ids[s.ID], keys[key] = true, true
	}
	dependencies := map[string][]string{
		"huidi": {"chongyan", "yuhuo"}, "chongyan": {"huidi"}, "yuhuo": {"huidi"},
		"fenggong": {"weian", "xigu", "luanquan"}, "luanquan": {"fenggong"},
		"chaocuo": {"guilu", "kaige"}, "kaige": {"chaocuo"},
		"huobi": {"xuni"}, "xuni": {"huobi"}, "qibi": {"moshui"}, "huomo": {"moshui"}, "dafen": {"moshui"},
	}
	for _, s := range skills {
		for _, required := range dependencies[SkillKey(s)] {
			if !keys[required] {
				return fmt.Errorf("技能 %s 缺少关联能力 %s，请同时配置或一并移除", s.ID, required)
			}
		}
	}
	return nil
}

// ResolveMode produces a deep copy: editing the catalog after room creation can
// never change the skills, parameters, forms or package reference in that room.
func ResolveMode(c Character, mode string) (Character, bool) {
	known := false
	for _, key := range supportedModes {
		known = known || mode == key
	}
	if !known {
		return Character{}, false
	}
	if c.Enabled != nil && !*c.Enabled {
		return Character{}, false
	}
	p, profileExists := c.ModeProfiles[mode]
	if !profileExists {
		for _, base := range templates.Characters {
			if base.ID == c.ID {
				p, profileExists = base.ModeProfiles[mode]
				break
			}
		}
	}
	if profileExists {
		if !p.Enabled {
			return Character{}, false
		}
		c = p.applyOverrides(c)
		if p.InitialHP != nil {
			c.HP = *p.InitialHP
		}
	}
	if strings.HasPrefix(mode, "local.") && !LocalSupported(c, mode) {
		return Character{}, false
	}
	raw, _ := json.Marshal(c)
	var result Character
	_ = json.Unmarshal(raw, &result)
	return result, true
}
func ValidateCharacter(c Character) error {
	if err := validateSkillList(c.Skills); err != nil {
		return fmt.Errorf("角色 %s: %w", c.ID, err)
	}
	if p := c.PackageRef; p != nil {
		if !packageIdentifier.MatchString(p.ID) || !packageVersion.MatchString(p.Version) || (p.Checksum != "" && !AssetID.MatchString(p.Checksum)) {
			return fmt.Errorf("角色 %s 包引用无效", c.ID)
		}
	}
	for mode, p := range c.ModeProfiles {
		found := false
		for _, key := range supportedModes {
			found = found || mode == key
		}
		if !found {
			return fmt.Errorf("不支持模式 %s", mode)
		}
		hp, maxHP := c.HP, c.MaxHP
		if p.InitialHP != nil {
			hp = *p.InitialHP
		}
		if p.MaxHP != nil {
			maxHP = *p.MaxHP
		}
		if hp < 1 || maxHP > 10 || hp > maxHP {
			return fmt.Errorf("角色 %s 的模式 %s 体力设置无效", c.ID, mode)
		}
		if p.Skills != nil {
			if err := validateSkillList(*p.Skills); err != nil {
				return err
			}
		}
		if p.Enabled && strings.HasPrefix(mode, "local.") {
			effective := c
			if p.Skills != nil {
				effective.Skills = *p.Skills
			}
			if !LocalSupported(effective, mode) {
				return fmt.Errorf("角色 %s 的技能组合尚无本地模式适配，请关闭 %s", c.ID, mode)
			}
		}
	}
	// Mode-specific bindings use the same registered Go capability contract.
	if c.Presentation != nil {
		if len(c.Presentation.Forms) > 8 || len(c.Presentation.Effects) > 16 {
			return fmt.Errorf("角色 %s 的表现配置过多", c.ID)
		}
		conditions := map[string]bool{}
		for key, f := range c.Presentation.Forms {
			if !Identifier.MatchString(key) || !Text(f.Name, 0, 40) || !asset(f.Portrait) || (f.Condition != "awakened" && f.Condition != "mission_success" && f.Condition != "mission_fail") {
				return fmt.Errorf("角色 %s 的形态 %s 无效", c.ID, key)
			}
			if conditions[f.Condition] {
				return fmt.Errorf("角色 %s 存在重复形态条件 %s", c.ID, f.Condition)
			}
			conditions[f.Condition] = true
		}
		for key, e := range c.Presentation.Effects {
			if !Text(key, 1, 64) || (e.Preset != "wave" && e.Preset != "petals" && e.Preset != "transform" && e.Preset != "form-change") || (e.Asset != "" && !asset(e.Asset)) || (e.DurationMS != 0 && (e.DurationMS < 100 || e.DurationMS > 5000)) {
				return fmt.Errorf("角色 %s 的特效 %s 无效", c.ID, key)
			}
		}
	}
	return nil
}

// Local modes execute registered Go abilities rather than character-ID branches.
// This changes local eligibility only; online rule execution is untouched.
func LocalSupported(c Character, mode string) bool {
	if mode != "local.identity5" && mode != "local.team4" && mode != "local.landlord3" {
		return false
	}
	if validateSkillList(c.Skills) != nil {
		return false
	}
	for _, skill := range c.Skills {
		cap, ok := capability(skill)
		if !ok || !localcaps.Supports(cap.Handler) {
			return false
		}
	}
	return true
}
