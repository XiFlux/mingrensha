package characterpkg

import (
	"bytes"
	"encoding/json"
	"fmt"
	"strings"

	"mingrensha/backend/internal/content"
)

// The editor works on the source archive, before media URLs are rewritten for
// distribution. Files it does not edit (including scenarios) survive verbatim.
type EditorSource struct {
	Manifest  Manifest                   `json:"manifest"`
	Documents map[string]json.RawMessage `json:"documents"`
	Assets    map[string]string          `json:"assets"` // archive path -> content digest
}

func Source(raw []byte) (EditorSource, error) {
	out := EditorSource{Documents: map[string]json.RawMessage{}, Assets: map[string]string{}}
	files, err := archiveFiles(raw, allowedV2)
	if err != nil {
		return out, err
	}
	if err = StrictJSON(files["manifest.json"], &out.Manifest); err != nil {
		return out, err
	}
	if out.Manifest.FormatVersion != 2 {
		return out, fmt.Errorf("只能编辑正式 v2 角色或皮肤包")
	}
	for name, data := range files {
		switch {
		case strings.HasPrefix(name, "assets/"):
			out.Assets[name] = Digest(data)
		case editableDocument(name):
			out.Documents[name] = data
		}
	}
	return out, nil
}

func editableDocument(n string) bool {
	switch n {
	case "character.json", "skin.json", "modes.json", "voices.json", "presentation.json":
		return true
	}
	return (strings.HasPrefix(n, "skills/") || strings.HasPrefix(n, "skins/")) && strings.HasSuffix(n, ".json")
}

type SourceEdits struct {
	Version   string                     `json:"version"`
	Documents map[string]json.RawMessage `json:"documents"`
	Assets    map[string][]byte          `json:"assets"`
}

// Patch only the provenance and the version. Optional fields (including an
// explicitly empty list) and manifest extensions keep their original values.
func setDerivedVersion(files map[string][]byte, version string, origin content.PackageRef) error {
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(files["manifest.json"], &fields); err != nil {
		return err
	}
	fields["version"], _ = json.Marshal(version)
	fields["origin"], _ = json.Marshal(origin)
	raw, err := json.MarshalIndent(fields, "", "  ")
	if err == nil {
		files["manifest.json"] = raw
	}
	return err
}

func Derive(raw []byte, edit SourceEdits) (*Package, []byte, error) {
	fail := func(e error) (*Package, []byte, error) { return nil, nil, e }
	files, e := archiveFiles(raw, allowedV2)
	if e != nil {
		return fail(e)
	}
	var m Manifest
	if e = StrictJSON(files["manifest.json"], &m); e != nil {
		return fail(e)
	}
	if m.FormatVersion != 2 || !content.ValidPackageVersion(edit.Version) || m.Version == edit.Version {
		return fail(fmt.Errorf("请填写与原版本不同的有效包版本"))
	}
	if len(edit.Assets)+len(edit.Documents) == 0 {
		return fail(fmt.Errorf("请选择要修改的字段或素材"))
	}
	for n, data := range edit.Documents {
		if !editableDocument(n) || !allowedV2(n) || len(data) > MaxJSON {
			return fail(fmt.Errorf("不可编辑文件 %s", n))
		}
		// Skill, character and independent skin IDs stay stable across versions.
		if n == "skin.json" {
			var old, next content.Skin
			if json.Unmarshal(files[n], &old) != nil || StrictJSON(data, &next) != nil || old.ID != next.ID {
				return fail(fmt.Errorf("独立皮肤 ID 必须与原包一致"))
			}
		}
		files[n] = data
	}
	for n, data := range edit.Assets {
		if !validName(n) || !allowedV2(n) || !strings.HasPrefix(n, "assets/") || len(data) > content.MaxUpload {
			return fail(fmt.Errorf("无效素材 %s", n))
		}
		files[n] = data
	}
	e = setDerivedVersion(files, edit.Version, content.PackageRef{ID: m.PackageID, Version: m.Version, Checksum: Digest(raw)})
	if e != nil {
		return fail(e)
	}
	out, e := Zip(files, true)
	if e != nil {
		return fail(e)
	}
	p, e := Read(out, V2EngineCapabilities, V2UICapabilities)
	if e != nil {
		return fail(e)
	}
	return p, out, nil
}

// MergeSource imports the upstream archive with selected local files retained.
// Whole-archive validation catches references broken by an incompatible choice.
func MergeSource(local, incoming []byte, retain []string, version string) (*Package, []byte, error) {
	if !content.ValidPackageVersion(version) || len(retain) == 0 || len(retain) > MaxFiles {
		return nil, nil, fmt.Errorf("请指定保留项与新包版本")
	}
	old, err := archiveFiles(local, allowedV2)
	if err != nil {
		return nil, nil, err
	}
	files, err := archiveFiles(incoming, allowedV2)
	if err != nil {
		return nil, nil, err
	}
	var before, next Manifest
	if StrictJSON(old["manifest.json"], &before) != nil || StrictJSON(files["manifest.json"], &next) != nil || before.FormatVersion != 2 || next.FormatVersion != 2 || before.PackageID != next.PackageID || before.CharacterID != next.CharacterID || before.Kind != next.Kind || version == before.Version || version == next.Version {
		return nil, nil, fmt.Errorf("仅可合并同一正式包，合并结果需使用独立的新版本号")
	}
	for _, n := range retain {
		prev, had := old[n]
		_, has := files[n]
		if n == "manifest.json" || n == "checksums.sha256" || (!had && !has) {
			return nil, nil, fmt.Errorf("不能保留该文件 %s", n)
		}
		if had {
			files[n] = prev
		} else {
			delete(files, n)
		}
	}
	err = setDerivedVersion(files, version, content.PackageRef{ID: before.PackageID, Version: before.Version, Checksum: Digest(local)})
	if err != nil {
		return nil, nil, err
	}
	raw, err := Zip(files, true)
	if err != nil {
		return nil, nil, err
	}
	p, err := Read(raw, V2EngineCapabilities, V2UICapabilities)
	if err != nil {
		return nil, nil, err
	}
	return p, raw, nil
}

// SourceChanges compares original files, including scenarios and media a form
// cannot interpret. The caller verifies both archives before invoking it.
func SourceChanges(a, b []byte) (map[string]string, error) {
	prev, e := archiveFiles(a, allowedV2)
	if e != nil {
		return nil, e
	}
	next, e := archiveFiles(b, allowedV2)
	if e != nil {
		return nil, e
	}
	changes := map[string]string{}
	for n, data := range prev {
		switch {
		case next[n] == nil:
			changes[n] = "移除"
		case !bytes.Equal(data, next[n]):
			changes[n] = "修改"
		}
	}
	for n := range next {
		if prev[n] == nil {
			changes[n] = "新增"
		}
	}
	delete(changes, "checksums.sha256")
	return changes, nil
}
