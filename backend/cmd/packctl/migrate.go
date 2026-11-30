package main

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"sort"
	"strings"

	"mingrensha/backend/internal/characterpkg"
	"mingrensha/backend/internal/content"
)

// Migration retains the source archive's ownership, mode overrides and original
// media. A missing equivalent is reported as an unfinished skill in the draft.
func migrate(src, dst string) error {
	raw, err := readLimited(src, characterpkg.MaxCompressed)
	if err != nil {
		return err
	}
	var engine []string
	for _, cap := range content.Capabilities() {
		engine = append(engine, cap.Handler)
	}
	old, err := characterpkg.Read(raw, engine, characterpkg.V2UICapabilities)
	if err != nil {
		return err
	}
	if old.Manifest.FormatVersion != 1 {
		return fmt.Errorf("migrate 需要 v1 包")
	}
	z, err := zip.NewReader(bytes.NewReader(raw), int64(len(raw)))
	if err != nil {
		return err
	}
	files := map[string][]byte{}
	for _, entry := range z.File {
		r, err := entry.Open()
		if err != nil {
			return err
		}
		b, err := io.ReadAll(io.LimitReader(r, characterpkg.MaxExpanded+1))
		r.Close()
		if err != nil {
			return err
		}
		files[entry.Name] = b
	}
	delete(files, "checksums.sha256")
	var c content.Character
	if err = json.Unmarshal(files[old.Manifest.Entry], &c); err != nil {
		return err
	}
	c.FormatVersion = 2
	c.DefaultSkin = "default"
	c.PackageRef = nil
	c.Skills = nil
	m := old.Manifest
	m.FormatVersion = 2
	m.Kind = "character"
	m.Origin = old.Character.PackageRef
	m.Version = strings.Split(m.Version, "-")[0] + "-v2draft.1"
	m.Requires.EngineCapabilities = []string{"rules.v2"}
	var pending []string
	convert := func(path string, s *content.Skill) {
		handler := ""
		if s.Implementation != nil {
			handler = s.Implementation.Handler
		}
		var amount int
		for _, cap := range content.Capabilities() {
			if cap.Handler == handler {
				amount = cap.Params["amount"].Default
			}
		}
		if n, ok := s.Params["amount"]; ok {
			amount = n
		}
		switch handler {
		case "template/start_draw@1":
			s.Program = pretty(map[string]any{"triggers": []any{map[string]any{"event": "game.start", "effects": []any{map[string]any{"op": "draw", "amount": amount}, map[string]any{"op": "cue"}}}}})
		case "template/immune_sha@1", "template/immune_ansha@1", "template/immune_juedou@1", "template/immune_nanman@1", "template/immune_wanjian@1":
			kind := strings.TrimSuffix(strings.TrimPrefix(handler, "template/immune_"), "@1")
			s.Program = pretty(map[string]any{"immuneTo": []string{kind}})
		case "template/hand_limit@1":
			s.Program = pretty(map[string]any{"modifiers": map[string]int{"handLimit": amount}})
		default:
			pending = append(pending, path+" ("+handler+")")
			// Preserve the v1 descriptor for inspection until the author supplies program.
			return
		}
		s.Implementation = nil
		s.Params = nil
	}
	m.SkillOrder = nil
	for _, s := range old.Character.Skills {
		m.SkillOrder = append(m.SkillOrder, s.ID)
		n := "skills/" + s.ID + ".json"
		convert(n, &s)
		files[n] = pretty(s)
	}
	var modes map[string]content.ModeProfile
	if err = json.Unmarshal(files["modes.json"], &modes); err != nil {
		return err
	}
	for mode, p := range modes {
		if p.Skills != nil {
			for i := range *p.Skills {
				s := &(*p.Skills)[i]
				convert("modes.json/"+mode+"/skills/"+s.ID, s)
			}
		}
	}
	files["modes.json"] = pretty(modes)
	files[m.Entry] = pretty(c)
	files["manifest.json"] = pretty(m)
	files["skins/default.json"] = pretty(content.Skin{ID: "default", Name: "原画", Portrait: c.Portrait, Focus: c.Focus})
	sort.Strings(pending)
	note := "\n\n## v2 迁移记录\n\n原包 " + old.Manifest.PackageID + " " + old.Manifest.Version + "，SHA-256 `" + old.Digest + "`。\n"
	if len(pending) > 0 {
		note += "\n以下技能需要作者核对原规则并填写 program，然后运行 validate。\n\n- " + strings.Join(pending, "\n- ") + "\n"
	}
	files["README.md"] = append(files["README.md"], []byte(note)...)
	if len(pending) == 0 {
		packed, err := characterpkg.Zip(files, true)
		if err != nil {
			return err
		}
		if _, err = characterpkg.DecodeV2(packed); err != nil {
			return err
		}
	}
	if err := writeTree(dst, files); err != nil {
		return err
	}
	return json.NewEncoder(os.Stdout).Encode(map[string]any{"origin": m.Origin, "directory": dst, "manualReview": pending})
}
