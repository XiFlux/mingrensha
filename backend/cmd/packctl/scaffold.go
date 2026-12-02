package main

import (
	"bytes"
	"fmt"
	"image"
	"image/color"
	"image/png"

	"mingrensha/backend/internal/characterpkg"
	"mingrensha/backend/internal/content"
)

func scaffold(dir, id, name string) error {
	if !content.Identifier.MatchString(id) || !content.Text(name, 1, 40) {
		return fmt.Errorf("无效角色 ID 或名称")
	}
	const portrait = "assets/portrait.png"
	skill := map[string]any{"id": "opening", "name": "启幕", "tag": "锁定技", "text": "游戏开始时，你获得 1 点护甲。", "program": map[string]any{"triggers": []any{map[string]any{"event": "game.start", "effects": []any{map[string]any{"op": "gainArmor", "amount": 1}, map[string]any{"op": "cue"}}}}}}
	files := map[string][]byte{
		"manifest.json":       pretty(characterpkg.Manifest{FormatVersion: 2, Kind: "character", PackageID: "example.character." + id, Version: "1.0.0", CharacterID: id, Entry: "character.json", SkillOrder: []string{"opening"}, Requires: characterpkg.Requirements{EngineCapabilities: []string{"rules.v2"}, UICapabilities: []string{}}}),
		"character.json":      pretty(map[string]any{"formatVersion": 2, "id": id, "name": name, "hp": 4, "maxHp": 4, "faction": "中立", "brief": "作者示例角色", "portrait": portrait, "focus": "50% 50%", "tone": []string{"#28372f", "#a88851"}, "defaultSkin": "default"}),
		"skins/default.json":  pretty(content.Skin{ID: "default", Name: "原画", Portrait: portrait, Focus: "50% 50%"}),
		"skills/opening.json": pretty(skill),
		"tests/opening.json":  pretty(map[string]any{"mode": "team4", "seed": 1931, "steps": 25, "expect": map[string]any{"skill": "opening", "minTurns": 1}}),
	}
	img := image.NewRGBA(image.Rect(0, 0, 144, 196))
	for y := 0; y < 196; y++ {
		for x := 0; x < 144; x++ {
			c := color.RGBA{40, 55, 47, 255}
			dx := abs(x - 72)
			dy := abs(y - 94)
			if x == 6 || x == 137 || y == 6 || y == 189 || dx+dy == 41 || dx+dy == 34 || (dx < 7 && dy < 17) {
				c = color.RGBA{198, 164, 103, 255}
			}
			img.SetRGBA(x, y, c)
		}
	}
	var b bytes.Buffer
	if err := png.Encode(&b, img); err != nil {
		return err
	}
	files[portrait] = b.Bytes()
	// Validate the exact starter package before exposing it to the author.
	raw, err := characterpkg.Zip(files, true)
	if err != nil {
		return err
	}
	if _, err = characterpkg.DecodeV2(raw); err != nil {
		return err
	}
	return writeTree(dir, files)
}
func abs(n int) int {
	if n < 0 {
		return -n
	}
	return n
}
