package content

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"regexp"
	"slices"
	"sort"
	"strconv"
	"strings"

	"mingrensha/backend/internal/basepack"
	"mingrensha/backend/internal/ruleprogram"
	"mingrensha/backend/seed"
)

type VoiceLine struct {
	ID    string `json:"id"`
	Skill string `json:"skill"`
	Text  string `json:"text"`
	Asset string `json:"asset"`
	Form  string `json:"form,omitempty"`
	Level int    `json:"level,omitempty"`
}
type SkinForm struct {
	Portrait string `json:"portrait"`
	Focus    string `json:"focus,omitempty"`
}
type Skin struct {
	ID             string              `json:"id"`
	Name           string              `json:"name"`
	Portrait       string              `json:"portrait,omitempty"`
	FullPortrait   string              `json:"fullPortrait,omitempty"`
	Focus          string              `json:"focus,omitempty"`
	GalleryOffsetX int                 `json:"galleryOffsetX,omitempty"`
	PortraitInset  []int               `json:"portraitInset,omitempty"`
	Forms          map[string]SkinForm `json:"forms,omitempty"`
	Voices         map[string]string   `json:"voices,omitempty"`
	Effects        map[string]string   `json:"effects,omitempty"`
	PackageRef     *PackageRef         `json:"packageRef,omitempty"`
	Dependencies   map[string]string   `json:"dependencies,omitempty"`
}
type PackageEntry struct {
	Kind        string `json:"kind"`
	ID          string `json:"id"`
	Version     string `json:"version"`
	CharacterID string `json:"characterId"`
	Filename    string `json:"filename"`
	SHA256      string `json:"sha256"`
}
type PackageIndex struct {
	BaseRules     json.RawMessage `json:"baseRules,omitempty"`
	FormatVersion int             `json:"formatVersion"`
	ID            string          `json:"id"`
	RulesDigest   string          `json:"rulesDigest"`
	Packages      []PackageEntry  `json:"packages"`
	Characters    []Character     `json:"characters"`
}

// BuiltinSalonIndex describes v0.1.5.17 compatibility snapshots without a roster.
// New installations and new rooms load the published external catalog.
func BuiltinSalonIndex() PackageIndex {
	var v PackageIndex
	if err := json.Unmarshal(seed.LegacySalon, &v); err != nil {
		panic(err)
	}
	return v
}
func BuiltinSalonCharacters() []Character { return BuiltinSalonIndex().Characters }

var component = regexp.MustCompile(`^[a-zA-Z][a-zA-Z0-9_-]{0,63}$`)
var versionSpec = regexp.MustCompile(`^(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})(?:-([a-zA-Z0-9]+(?:[.-][a-zA-Z0-9]+)*))?$`)

func ValidPackageVersion(v string) bool { return len(v) <= 96 && versionSpec.MatchString(v) }
func ValidateDependencySpec(id string, deps map[string]string) error {
	if len(deps) > 32 {
		return fmt.Errorf("依赖数量超过32")
	}
	for key, v := range deps {
		if key == id || !packageIdentifier.MatchString(key) || !ValidPackageVersion(strings.TrimPrefix(v, "^")) {
			return fmt.Errorf("依赖 %s 的标识或版本范围无效", key)
		}
	}
	return nil
}
func satisfies(v, spec string) bool {
	if v == spec {
		return true
	}
	if !strings.HasPrefix(spec, "^") {
		return false
	}
	min := versionSpec.FindStringSubmatch(spec[1:])
	got := versionSpec.FindStringSubmatch(v)
	if min == nil || got == nil {
		return false
	}
	if spec[1:] == v {
		return true
	}
	// Caret permits updates only to the right of the first nonzero component.
	if min[1] != got[1] || (min[1] == "0" && (min[2] != got[2] || (min[2] == "0" && min[3] != got[3]))) {
		return false
	}
	// Prerelease versions must be explicitly selected.
	if got[4] != "" {
		return false
	}
	for i := 1; i <= 3; i++ {
		a, _ := strconv.Atoi(got[i])
		b, _ := strconv.Atoi(min[i])
		if a != b {
			return a > b
		}
	}
	return true
}

const MaxSalonCharacters = 500
const maxSalonRosterBytes = 16 << 20

func ValidateSalonCharacterCount(count int) error {
	if count > MaxSalonCharacters {
		return fmt.Errorf("正式角色目录最多支持 %d 人，当前有 %d 人", MaxSalonCharacters, count)
	}
	return nil
}

func ValidateSalonRosterBytes(size int) error {
	if size > maxSalonRosterBytes {
		return fmt.Errorf("正式角色目录的角色数据不能超过 16 MiB")
	}
	return nil
}

// Rooms freeze the mode-specific skills and HP into each character before
// starting a match. Check the size of that roster as well as the release.
func validateSalonRosterSizes(chars []Character) error {
	raw, err := json.Marshal(chars)
	if err != nil {
		return err
	}
	if err := ValidateSalonRosterBytes(len(raw)); err != nil {
		return err
	}
	// All fields copied by a mode override already occur inside the same JSON.
	if len(raw) <= maxSalonRosterBytes/2 {
		return nil
	}
	modes := map[string]bool{}
	for _, c := range chars {
		for mode, profile := range c.ModeProfiles {
			if profile.Enabled && (profile.Skills != nil || profile.InitialHP != nil || profile.MaxHP != nil) {
				modes[mode] = true
			}
		}
	}
	for mode := range modes {
		resolved := make([]Character, 0, len(chars))
		for _, c := range chars {
			p, ok := c.ModeProfiles[mode]
			if c.Enabled != nil && !*c.Enabled || ok && !p.Enabled {
				continue
			}
			resolved = append(resolved, p.applyOverrides(c))
		}
		raw, err := json.Marshal(resolved)
		if err != nil {
			return err
		}
		if err := ValidateSalonRosterBytes(len(raw)); err != nil {
			return fmt.Errorf("%s：%w", mode, err)
		}
	}
	return nil
}

func ValidateSalonPackages(chars []Character, base ...json.RawMessage) error {
	if err := ValidateSalonCharacterCount(len(chars)); err != nil {
		return err
	}
	type node struct {
		version string
		deps    map[string]string
	}
	nodes := map[string]node{}
	var raw json.RawMessage
	if len(base) > 0 {
		raw = base[0]
	}
	var standard struct {
		ID      string `json:"id"`
		Version string `json:"version"`
	}
	if err := json.Unmarshal(basepack.Freeze(raw), &standard); err != nil {
		return err
	}
	if !packageIdentifier.MatchString(standard.ID) || !ValidPackageVersion(standard.Version) {
		return fmt.Errorf("基础玩法依赖标识或版本无效")
	}
	nodes[standard.ID] = node{version: standard.Version}

	seen := map[string]bool{}
	add := func(r *PackageRef, deps map[string]string) error {
		if r == nil || !packageIdentifier.MatchString(r.ID) || !ValidPackageVersion(r.Version) || !AssetID.MatchString(r.Checksum) {
			return fmt.Errorf("正式包缺少有效版本和摘要")
		}
		if _, ok := nodes[r.ID]; ok {
			return fmt.Errorf("包 %s 存在多个提供者", r.ID)
		}
		if err := ValidateDependencySpec(r.ID, deps); err != nil {
			return err
		}
		nodes[r.ID] = node{r.Version, deps}
		return nil
	}
	for _, c := range chars {
		if seen[c.ID] {
			return fmt.Errorf("重复角色 %s", c.ID)
		}
		seen[c.ID] = true
		if err := ValidateSalonCharacter(c); err != nil {
			return err
		}
		if err := add(c.PackageRef, c.Dependencies); err != nil {
			return err
		}
		for _, skin := range c.Skins {
			if skin.PackageRef != nil {
				if err := add(skin.PackageRef, skin.Dependencies); err != nil {
					return err
				}
			}
		}
	}
	visiting := map[string]int{}
	var walk func(string) error
	walk = func(id string) error {
		if visiting[id] == 2 {
			return nil
		}
		if visiting[id] == 1 {
			return fmt.Errorf("包 %s 存在循环依赖", id)
		}
		visiting[id] = 1
		for dep, spec := range nodes[id].deps {
			n, ok := nodes[dep]
			if !ok || !satisfies(n.version, spec) {
				return fmt.Errorf("包 %s 需要 %s %s", id, dep, spec)
			}
			if err := walk(dep); err != nil {
				return err
			}
		}
		visiting[id] = 2
		return nil
	}
	for id := range nodes {
		if err := walk(id); err != nil {
			return err
		}
	}
	return validateSalonRosterSizes(chars)
}

func ValidateSalonCharacter(c Character) error {
	if c.FormatVersion != 2 || !Identifier.MatchString(c.ID) || !Text(c.Name, 1, 40) || !Text(c.Faction, 1, 40) || !Text(c.Brief, 0, 500) || !Text(c.Biography, 0, 10000) || c.HP < 1 || c.HP > c.MaxHP || c.MaxHP > 20 || c.InitialArmor < 0 || c.InitialArmor > 20 || c.Portrait == "" || !ValidFocus(c.Focus) || len(c.Tone) != 2 || !colorPattern.MatchString(c.Tone[0]) || !colorPattern.MatchString(c.Tone[1]) {
		return fmt.Errorf("角色 %s 的基础资料、体力或立绘不合法", c.ID)
	}
	if c.InitialHP != nil && *c.InitialHP != c.HP {
		return fmt.Errorf("初始体力与 hp 不一致")
	}
	if len(c.Forms) > 16 || len(c.Skills) > 32 || len(c.Voices) > 128 || len(c.Skins) > 64 {
		return fmt.Errorf("角色条目过多")
	}
	forms := map[string]bool{"default": true}
	if c.AwakenedName != "" || c.AwakenedPortrait != "" {
		if !Text(c.AwakenedName, 1, 40) || c.AwakenedPortrait == "" {
			return fmt.Errorf("觉醒形态缺少名称或立绘")
		}
		forms["awakened"] = true
	}
	for k, f := range c.Forms {
		if !component.MatchString(k) || f.Portrait == "" || !Text(f.Name, 0, 40) {
			return fmt.Errorf("无效形态 %s", k)
		}
		forms[k] = true
	}
	checkSkills := func(ss []Skill) error {
		used := map[string]bool{}
		for _, s := range ss {
			if !Identifier.MatchString(s.ID) || !Text(s.Name, 1, 40) || !Text(s.Text, 1, 4000) || !Text(s.Tag, 0, 40) || used[s.ID] {
				return fmt.Errorf("技能 %s 无效或重复", s.ID)
			}
			used[s.ID] = true
			if s.Implementation != nil || len(s.Params) > 0 {
				return fmt.Errorf("技能 %s 需用 program 声明规则", s.ID)
			}
			if err := ruleprogram.Validate(s.Program); err != nil {
				return fmt.Errorf("技能 %s: %w", s.ID, err)
			}
		}
		return nil
	}
	if err := checkSkills(c.Skills); err != nil {
		return err
	}
	for k, p := range c.ModeProfiles {
		if !slices.Contains([]string{"online.identity5", "online.identity8", "online.team4", "online.landlord3", "local.identity5", "local.identity8", "local.team4", "local.landlord3"}, k) {
			return fmt.Errorf("未知模式 %s", k)
		}
		hp, mx := c.HP, c.MaxHP
		if p.InitialHP != nil {
			hp = *p.InitialHP
		}
		if p.MaxHP != nil {
			mx = *p.MaxHP
		}
		if hp < 1 || hp > mx || mx > 20 {
			return fmt.Errorf("模式 %s 的体力无效", k)
		}
		if p.Skills != nil {
			if err := checkSkills(*p.Skills); err != nil {
				return err
			}
		}
	}
	skillIDs := map[string]bool{"death": true}
	for _, s := range c.Skills {
		skillIDs[s.ID] = true
	}
	voices := map[string]bool{}
	for _, v := range c.Voices {
		if !component.MatchString(v.ID) || voices[v.ID] || !skillIDs[v.Skill] || !Text(v.Text, 0, 500) || v.Asset == "" || v.Level < 0 || v.Level > 20 || (v.Form != "" && !forms[v.Form]) {
			return fmt.Errorf("语音 %s 的事件、形态或文件无效", v.ID)
		}
		voices[v.ID] = true
	}
	skins := map[string]bool{}
	for _, s := range c.Skins {
		if skins[s.ID] {
			return fmt.Errorf("重复皮肤 %s", s.ID)
		}
		skins[s.ID] = true
		if err := ValidateSkin(s); err != nil {
			return err
		}
		for k := range s.Forms {
			if !forms[k] {
				return fmt.Errorf("皮肤 %s 引用未知形态 %s", s.ID, k)
			}
		}
		for k := range s.Voices {
			if !voices[k] {
				return fmt.Errorf("皮肤 %s 引用未知语音 %s", s.ID, k)
			}
		}
	}
	if c.DefaultSkin != "" && !skins[c.DefaultSkin] {
		return fmt.Errorf("默认皮肤 %s 不存在", c.DefaultSkin)
	}
	for k, n := range c.AI {
		if !component.MatchString(k) || n < -100 || n > 100 {
			return fmt.Errorf("AI 偏好 %s 无效", k)
		}
	}
	if p := c.Presentation; p != nil {
		if len(p.Forms) > 16 || len(p.Effects) > 64 {
			return fmt.Errorf("演出条目过多")
		}
		for k, f := range p.Forms {
			if !component.MatchString(k) || !Text(f.Condition, 1, 100) || f.Portrait == "" {
				return fmt.Errorf("演出形态无效 %s", k)
			}
		}
		for k, e := range p.Effects {
			if !Text(k, 1, 100) || !component.MatchString(e.Preset) || e.DurationMS < 0 || e.DurationMS > 10000 || !Text(e.Anchor, 0, 80) || !Text(e.ToAnchor, 0, 80) || !Text(e.Fallback, 0, 80) {
				return fmt.Errorf("演出绑定无效 %s", k)
			}
		}
	}
	return nil
}
func ValidateSkin(s Skin) error {
	if s.GalleryOffsetX != 0 && (len(s.PortraitInset) != 4 || s.GalleryOffsetX < -100 || s.GalleryOffsetX > 100) {
		return fmt.Errorf("画廊偏移须配合角色牌裁切，且不超过一个卡面宽度")
	}
	if inset := s.PortraitInset; inset != nil {
		if len(inset) != 4 || slices.Min(inset) < 0 || slices.Max(inset) >= 100 || inset[0]+inset[2] >= 100 || inset[1]+inset[3] >= 100 {
			return fmt.Errorf("皮肤裁切须为上、右、下、左四个有效百分比")
		}
	}
	if !component.MatchString(s.ID) || !Text(s.Name, 1, 40) || (s.Focus != "" && !ValidFocus(s.Focus)) || len(s.Forms) > 16 || len(s.Voices) > 128 || len(s.Effects) > 64 {
		return fmt.Errorf("皮肤资料无效 %s", s.ID)
	}
	for k, f := range s.Forms {
		if !component.MatchString(k) || f.Portrait == "" || (f.Focus != "" && !ValidFocus(f.Focus)) {
			return fmt.Errorf("皮肤形态无效 %s", k)
		}
	}
	for k, v := range s.Voices {
		if !component.MatchString(k) || v == "" {
			return fmt.Errorf("皮肤语音无效 %s", k)
		}
	}
	for k, v := range s.Effects {
		if !Text(k, 1, 100) || v == "" {
			return fmt.Errorf("皮肤演出无效 %s", k)
		}
	}
	return nil
}

// RulesDigest deliberately omits all media, subtitles, prose and cosmetic package versions.
func RulesDigest(chars []Character) string {
	rows := []any{}
	skills := func(ss []Skill) []any {
		out := []any{}
		for _, s := range ss {
			var prog any
			_ = json.Unmarshal(s.Program, &prog)
			out = append(out, map[string]any{"id": s.ID, "derived": s.Derived, "program": prog})
		}
		return out
	}
	for _, c := range chars {
		modes := map[string]any{}
		for k, p := range c.ModeProfiles {
			v := map[string]any{"enabled": p.Enabled}
			if p.InitialHP != nil {
				v["initialHp"] = *p.InitialHP
			}
			if p.MaxHP != nil {
				v["maxHp"] = *p.MaxHP
			}
			if p.Skills != nil {
				v["skills"] = skills(*p.Skills)
			}
			modes[k] = v
		}
		ai := c.AI
		if ai == nil {
			ai = map[string]int{}
		}
		rows = append(rows, map[string]any{"id": c.ID, "hp": c.HP, "maxHp": c.MaxHP, "initialArmor": c.InitialArmor, "female": c.Female, "faction": c.Faction, "enabled": c.Enabled == nil || *c.Enabled, "skills": skills(c.Skills), "modeProfiles": modes, "ai": ai})
	}
	// Character order controls deterministic draft pools.
	b, _ := json.Marshal(rows)
	h := sha256.Sum256(b)
	return hex.EncodeToString(h[:])
}
func IndexForDocument(d Document) PackageIndex {
	if d.SalonCharacters == nil {
		x := BuiltinSalonIndex()
		x.ID = d.ID
		x.BaseRules = basepack.Freeze(d.BaseRules)
		return x
	}
	chars := d.SalonCharacters
	entries := []PackageEntry{}
	add := func(kind, id string, r *PackageRef, portrait string) {
		if r == nil {
			return
		}
		file := r.ID + "-" + r.Version + ".mrs-" + kind + ".zip"
		if !strings.HasPrefix(portrait, "assets/packages/") {
			file = "/api/v1/catalog/releases/" + d.ID + "/packages/" + r.Checksum
		}
		entries = append(entries, PackageEntry{kind, r.ID, r.Version, id, file, r.Checksum})
	}
	for _, c := range chars {
		add("character", c.ID, c.PackageRef, c.Portrait)
		for _, skin := range c.Skins {
			if skin.PackageRef != nil {
				add("skin", c.ID, skin.PackageRef, skin.Portrait)
			}
		}
	}
	sort.Slice(entries, func(i, j int) bool { return entries[i].ID < entries[j].ID })
	return PackageIndex{FormatVersion: 2, ID: d.ID, RulesDigest: RulesDigest(chars), Packages: entries, Characters: chars, BaseRules: basepack.Freeze(d.BaseRules)}
}
