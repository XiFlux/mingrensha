package characterpkg

import (
	"encoding/json"
	"fmt"
	"path"
	"slices"
	"sort"
	"strings"

	"mingrensha/backend/internal/content"
	"mingrensha/backend/internal/ruleprogram"
)

type Media struct {
	MIME  string `json:"mime"`
	Bytes []byte `json:"bytes"`
}
type DecodedV2 struct {
	Manifest  Manifest           `json:"manifest"`
	Character *content.Character `json:"character,omitempty"`
	Skin      *content.Skin      `json:"skin,omitempty"`
	Assets    map[string]Media   `json:"assets"`
}

var V2EngineCapabilities = append([]string{"rules.v2"}, ruleprogram.Capabilities...)
var V2UICapabilities = strings.Fields("wave petals transform form-change table-target voice skin effect armor ink yince seal bingjian flood aftermath place-jian image icon familiar-status volley-projectile")

func allowedV2(n string) bool {
	if allowed(n) {
		return true
	}
	switch n {
	case "skin.json", "voices.json", "ai.json":
		return true
	}
	for _, dir := range []string{"skins/", "tests/"} {
		if strings.HasPrefix(n, dir) && path.Ext(n) == ".json" {
			return content.Identifier.MatchString(strings.TrimSuffix(strings.TrimPrefix(n, dir), ".json"))
		}
	}
	return strings.HasPrefix(n, "assets/") && slices.Contains([]string{".webp", ".ogg"}, path.Ext(n))
}

func DecodeV2(raw []byte) (*DecodedV2, error) {
	files, err := archiveFiles(raw, allowedV2)
	if err != nil {
		return nil, err
	}
	return decodeV2(files, Digest(raw), V2EngineCapabilities, V2UICapabilities)
}
func decodeV2(files map[string][]byte, digest string, engine, ui []string) (*DecodedV2, error) {
	if err := verifyChecksums(files); err != nil {
		return nil, err
	}
	out := &DecodedV2{Assets: map[string]Media{}}
	read := func(name string, v any) error {
		b, ok := files[name]
		if !ok {
			return missing(name)
		}
		if err := StrictJSON(b, v); err != nil {
			return jsonIssue(name, err)
		}
		return nil
	}
	if err := read("manifest.json", &out.Manifest); err != nil {
		return nil, err
	}
	m := out.Manifest
	if m.FormatVersion != 2 || !packageID.MatchString(m.PackageID) || !content.ValidPackageVersion(m.Version) || !content.Identifier.MatchString(m.CharacterID) || !slices.Contains([]string{"character", "skin"}, m.Kind) || m.Entry != m.Kind+".json" {
		return nil, fmt.Errorf("manifest.json: 包标识、版本或入口无效")
	}
	if err := content.ValidateDependencySpec(m.PackageID, m.Dependencies); err != nil {
		return nil, issue("INVALID_DEPENDENCY", "manifest.json", "dependencies", err)
	}
	if err := require(m.Requires.EngineCapabilities, engine, "规则"); err != nil {
		return nil, issue("UNSUPPORTED_CAPABILITY", "manifest.json", "requires.engineCapabilities", err)
	}
	if err := require(m.Requires.UICapabilities, ui, "表现"); err != nil {
		return nil, issue("UNSUPPORTED_CAPABILITY", "manifest.json", "requires.uiCapabilities", err)
	}
	ref := &content.PackageRef{ID: m.PackageID, Version: m.Version, Checksum: digest}
	keys := make([]string, 0, len(files))
	for n := range files {
		keys = append(keys, n)
	}
	sort.Strings(keys)
	if m.Kind == "skin" {
		if len(m.SkillOrder) != 0 {
			return nil, fmt.Errorf("皮肤包不能定义技能")
		}
		var s content.Skin
		if err := read(m.Entry, &s); err != nil {
			return nil, err
		}
		if s.PackageRef != nil || len(s.Dependencies) > 0 {
			return nil, fmt.Errorf("skin.json: 依赖与包信息必须由清单派生")
		}
		if err := content.ValidateSkin(s); err != nil {
			return nil, err
		}
		for _, n := range keys {
			if n != "manifest.json" && n != "skin.json" && n != "checksums.sha256" && n != "README.md" && !strings.HasPrefix(n, "assets/") {
				return nil, fmt.Errorf("皮肤包不能含有 %s", n)
			}
		}
		s.PackageRef = ref
		s.Dependencies = m.Dependencies
		out.Skin = &s
	} else {
		var c content.Character
		if err := read(m.Entry, &c); err != nil {
			return nil, err
		}
		if c.ID != m.CharacterID || len(c.Skills) != 0 || c.PackageRef != nil || len(c.Dependencies) > 0 || len(c.Skins) > 0 || len(c.Voices) > 0 || len(c.ModeProfiles) > 0 || len(c.AI) > 0 || c.Presentation != nil {
			return nil, fmt.Errorf("character.json: 角色标识不同或应使用独立文件")
		}
		for _, mod := range []struct {
			name string
			dest any
		}{{"voices.json", &c.Voices}, {"modes.json", &c.ModeProfiles}, {"ai.json", &c.AI}, {"presentation.json", &c.Presentation}} {
			if _, ok := files[mod.name]; ok {
				if err := read(mod.name, mod.dest); err != nil {
					return nil, err
				}
			}
		}
		skills := map[string]content.Skill{}
		for _, n := range keys {
			switch {
			case n == "skin.json":
				return nil, fmt.Errorf("角色包的皮肤应放在 skins/")
			case strings.HasPrefix(n, "skills/"):
				var s content.Skill
				if err := read(n, &s); err != nil {
					return nil, err
				}
				if n != "skills/"+s.ID+".json" {
					return nil, fmt.Errorf("%s: 技能标识不符", n)
				}
				if err := ruleprogram.Validate(s.Program); err != nil {
					return nil, issue("INVALID_RULE", n, "program", err)
				}
				skills[s.ID] = s
			case strings.HasPrefix(n, "skins/"):
				var s content.Skin
				if err := read(n, &s); err != nil {
					return nil, err
				}
				if n != "skins/"+s.ID+".json" || s.PackageRef != nil || len(s.Dependencies) > 0 {
					return nil, fmt.Errorf("%s: 皮肤标识或来源无效", n)
				}
				c.Skins = append(c.Skins, s)
			case strings.HasPrefix(n, "tests/"):
				var scenario Scenario
				if err := read(n, &scenario); err != nil {
					return nil, err
				}
				if err := scenario.Validate(); err != nil {
					return nil, fmt.Errorf("%s: %w", n, err)
				}
			}
		}
		for _, id := range m.SkillOrder {
			s, ok := skills[id]
			if !ok {
				return nil, fmt.Errorf("manifest.json/skillOrder: 重复或缺失技能 %s", id)
			}
			c.Skills = append(c.Skills, s)
			delete(skills, id)
		}
		if len(skills) > 0 {
			return nil, fmt.Errorf("manifest.json/skillOrder: 未列全技能")
		}
		if err := validateCombatCapabilities(c.Skills, m.Requires.EngineCapabilities); err != nil {
			return nil, err
		}
		for _, profile := range c.ModeProfiles {
			if profile.Skills != nil {
				if err := validateCombatCapabilities(*profile.Skills, m.Requires.EngineCapabilities); err != nil {
					return nil, err
				}
			}
		}
		if err := content.ValidateSalonCharacter(c); err != nil {
			return nil, fmt.Errorf("character.json: %w", err)
		}
		c.PackageRef = ref
		c.Dependencies = m.Dependencies
		out.Character = &c
	}
	resolve := func(n string, isAudio bool) (string, error) {
		b, ok := files[n]
		if !ok || !strings.HasPrefix(n, "assets/") {
			return "", fmt.Errorf("缺少包内素材 %s", n)
		}
		if isAudio != (path.Ext(n) == ".ogg") {
			return "", fmt.Errorf("素材类型与引用不符 %s", n)
		}
		if _, ok := out.Assets[n]; !ok {
			mime, err := validateMedia(n, b)
			if err != nil {
				return "", issue("INVALID_MEDIA", n, "", err)
			}
			out.Assets[n] = Media{mime, b}
		}
		return n, nil
	}
	if err := out.transformAssets(resolve); err != nil {
		return nil, err
	}
	for _, n := range keys {
		if strings.HasPrefix(n, "assets/") {
			if _, ok := out.Assets[n]; !ok {
				return nil, fmt.Errorf("未引用素材 %s", n)
			}
		}
	}
	return out, nil
}

func validateCombatCapabilities(skills []content.Skill, declared []string) error {
	used := map[string]bool{}
	for _, skill := range skills {
		program, err := ruleprogram.Decode(skill.Program)
		if err != nil {
			return err
		}
		for _, capability := range program.Capabilities {
			switch capability {
			case "phase-use-awakening", "turn-loss-reclaim", "damage-retaliation-volley":
				if !slices.Contains(declared, capability) || used[capability] {
					return issue("INVALID_RULE", "skills/"+skill.ID+".json", "program.capabilities",
						fmt.Errorf("能力 %s 须在清单中声明，且同一角色只能绑定一次", capability))
				}
				used[capability] = true
			}
		}
	}
	if used["turn-loss-reclaim"] && !used["phase-use-awakening"] {
		return issue("INVALID_RULE", "manifest.json", "requires.engineCapabilities", fmt.Errorf("turn-loss-reclaim 需要 phase-use-awakening"))
	}
	return nil
}

type Scenario struct {
	Mode   string `json:"mode"`
	Seed   int    `json:"seed"`
	Steps  int    `json:"steps"`
	Expect struct {
		Skill    string `json:"skill,omitempty"`
		Winner   string `json:"winner,omitempty"`
		MinTurns int    `json:"minTurns,omitempty"`
	} `json:"expect"`
}

func (s Scenario) Validate() error {
	if !slices.Contains([]string{"identity5", "identity8", "team4", "landlord3"}, s.Mode) || s.Steps < 1 || s.Steps > 20000 || s.Expect.MinTurns < 0 || s.Expect.MinTurns > 1000 || (s.Expect.Skill != "" && !content.Identifier.MatchString(s.Expect.Skill)) {
		return fmt.Errorf("例局模式、步数或预期无效")
	}
	return nil
}

// transformAssets follows typed references so subtitles and rule text always remain literal.
func (d *DecodedV2) transformAssets(transform func(string, bool) (string, error)) error {
	var err error
	apply := func(s *string, audio bool) {
		if *s != "" && err == nil {
			*s, err = transform(*s, audio)
		}
	}
	skin := func(s *content.Skin) {
		apply(&s.Portrait, false)
		apply(&s.FullPortrait, false)
		for k, f := range s.Forms {
			apply(&f.Portrait, false)
			s.Forms[k] = f
		}
		for k, v := range s.Voices {
			apply(&v, true)
			s.Voices[k] = v
		}
		for k, v := range s.Effects {
			apply(&v, false)
			s.Effects[k] = v
		}
	}
	if s := d.Skin; s != nil {
		skin(s)
	}
	if c := d.Character; c != nil {
		apply(&c.Portrait, false)
		apply(&c.AwakenedPortrait, false)
		for k, f := range c.Forms {
			apply(&f.Portrait, false)
			c.Forms[k] = f
		}
		for i := range c.Skins {
			skin(&c.Skins[i])
		}
		for i := range c.Voices {
			apply(&c.Voices[i].Asset, true)
		}
		if p := c.Presentation; p != nil {
			for k, f := range p.Forms {
				apply(&f.Portrait, false)
				p.Forms[k] = f
			}
			for k, e := range p.Effects {
				apply(&e.Asset, false)
				p.Effects[k] = e
			}
		}
	}
	return err
}

func serverPackageV2(files map[string][]byte, raw []byte, engine, ui []string) (*Package, error) {
	id := Digest(raw)
	d, err := decodeV2(files, id, engine, ui)
	if err != nil {
		return nil, err
	}
	err = d.transformAssets(func(p string, _ bool) (string, error) {
		return "/api/v1/package-assets/" + id + "/" + Digest(d.Assets[p].Bytes), nil
	})
	if err != nil {
		return nil, err
	}
	result := &Package{Manifest: d.Manifest, Archive: d, Skin: d.Skin, Digest: id, Character: content.Character{ID: d.Manifest.CharacterID}}
	if d.Character != nil {
		result.Character = *d.Character
	}
	return result, nil
}

func V2Scenarios(raw []byte) (map[string]Scenario, error) {
	if _, err := DecodeV2(raw); err != nil {
		return nil, err
	}
	files, err := archiveFiles(raw, allowedV2)
	if err != nil {
		return nil, err
	}
	result := map[string]Scenario{}
	for n, b := range files {
		if strings.HasPrefix(n, "tests/") {
			var s Scenario
			if err = json.Unmarshal(b, &s); err != nil {
				return nil, err
			}
			result[n] = s
		}
	}
	return result, nil
}
