package characterpkg

import (
	"encoding/json"
	"fmt"
	"mingrensha/backend/internal/ruleprogram"
	"path"
	"sort"
	"strings"

	"mingrensha/backend/internal/content"
)

// BuildV2 exports an editable, self-contained snapshot. Installed skin overlays
// are embedded by value so the archive can be imported on an unrelated server.
func BuildV2(c content.Character, manifest Manifest, read AssetReader) ([]byte, error) {
	clone, err := json.Marshal(c)
	if err != nil {
		return nil, err
	}
	var source content.Character
	if err = json.Unmarshal(clone, &source); err != nil {
		return nil, err
	}
	c = source
	files := map[string][]byte{}
	seen := map[string]string{}
	d := DecodedV2{Character: &c}
	if err = d.transformAssets(func(p string, audio bool) (string, error) {
		if n, ok := seen[p]; ok {
			return n, nil
		}
		b, mime, e := read(p)
		if e != nil {
			return "", e
		}
		ext := map[string]string{"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "audio/ogg": ".ogg"}[mime]
		if ext == "" || audio != (ext == ".ogg") {
			return "", fmt.Errorf("不支持的素材类型 %s", mime)
		}
		n := "assets/" + Digest(b) + ext
		files[n] = b
		seen[p] = n
		return n, nil
	}); err != nil {
		return nil, err
	}
	put := func(file string, v any) error {
		b, e := json.MarshalIndent(v, "", "  ")
		if e != nil {
			return e
		}
		if len(b) > MaxJSON {
			return fmt.Errorf("%s 超过大小限制", file)
		}
		files[file] = append(b, '\n')
		return nil
	}
	manifest.FormatVersion = 2
	manifest.Kind = "character"
	manifest.CharacterID = c.ID
	manifest.Entry = "character.json"
	manifest.Dependencies = c.Dependencies
	manifest.SkillOrder = nil
	if manifest.PackageID == "" {
		manifest.PackageID = "export." + c.ID
	}
	if manifest.Version == "" {
		manifest.Version = "1.0.0"
	}
	required := map[string]bool{"rules.v2": true}
	for _, cap := range manifest.Requires.EngineCapabilities {
		required[cap] = true
	}
	requirements := func(skills []content.Skill) error {
		for _, s := range skills {
			program, err := ruleprogram.Decode(s.Program)
			if err != nil {
				return issue("INVALID_RULE", "skills/"+s.ID+".json", "program", err)
			}
			for _, cap := range program.Capabilities {
				required[cap] = true
			}
		}
		return nil
	}
	if err = requirements(c.Skills); err != nil {
		return nil, err
	}
	for _, p := range c.ModeProfiles {
		if p.Skills != nil {
			if err = requirements(*p.Skills); err != nil {
				return nil, err
			}
		}
	}
	manifest.Requires.EngineCapabilities = nil
	for key := range required {
		manifest.Requires.EngineCapabilities = append(manifest.Requires.EngineCapabilities, key)
	}
	sort.Strings(manifest.Requires.EngineCapabilities)
	for _, s := range c.Skills {
		manifest.SkillOrder = append(manifest.SkillOrder, s.ID)
		if err = put("skills/"+s.ID+".json", s); err != nil {
			return nil, err
		}
	}
	for _, s := range c.Skins {
		s.PackageRef = nil
		s.Dependencies = nil
		if err = put("skins/"+s.ID+".json", s); err != nil {
			return nil, err
		}
	}
	for _, item := range []struct {
		name string
		v    any
		show bool
	}{{"voices.json", c.Voices, len(c.Voices) > 0}, {"ai.json", c.AI, len(c.AI) > 0}, {"presentation.json", c.Presentation, c.Presentation != nil}, {"modes.json", c.ModeProfiles, len(c.ModeProfiles) > 0}} {
		if item.show {
			if err = put(item.name, item.v); err != nil {
				return nil, err
			}
		}
	}
	c.PackageRef = nil
	c.Dependencies = nil
	c.Skins = nil
	c.Voices = nil
	c.Skills = nil
	c.ModeProfiles = nil
	c.Presentation = nil
	c.AI = nil
	if err = put("manifest.json", manifest); err != nil {
		return nil, err
	}
	if err = put(manifest.Entry, c); err != nil {
		return nil, err
	}
	b, err := Zip(files, true)
	if err != nil {
		return nil, err
	}
	if _, err = DecodeV2(b); err != nil {
		return nil, err
	}
	return b, nil
}

func OfficialMediaHash(p string) (string, bool) {
	if !strings.HasPrefix(p, "assets/packages/media/") {
		return "", false
	}
	id := strings.TrimSuffix(path.Base(p), path.Ext(p))
	return id, content.AssetID.MatchString(id)
}
