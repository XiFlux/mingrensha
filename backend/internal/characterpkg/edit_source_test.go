package characterpkg_test

import (
	"encoding/json"
	"testing"

	"mingrensha/backend/internal/characterpkg"
)

func TestMergePackageSourceKeepsChosenFiles(t *testing.T) {
	original := sourceArchive(t, "official/lanping")
	base, err := characterpkg.Source(original)
	if err != nil {
		t.Fatal(err)
	}
	var entry map[string]json.RawMessage
	if err = json.Unmarshal(base.Documents["character.json"], &entry); err != nil {
		t.Fatal(err)
	}
	entry["name"] = json.RawMessage(`"本服名"`)
	entryJSON, _ := json.Marshal(entry)
	var ability map[string]json.RawMessage
	if err = json.Unmarshal(base.Documents["skills/xigu.json"], &ability); err != nil {
		t.Fatal(err)
	}
	ability["text"] = json.RawMessage(`"新版说明"`)
	abilityJSON, _ := json.Marshal(ability)
	_, local, err := characterpkg.Derive(original, characterpkg.SourceEdits{Version: "2.0.1", Documents: map[string]json.RawMessage{"character.json": entryJSON}})
	if err != nil {
		t.Fatal(err)
	}
	_, upstream, err := characterpkg.Derive(original, characterpkg.SourceEdits{Version: "2.1.0", Documents: map[string]json.RawMessage{"skills/xigu.json": abilityJSON}})
	if err != nil {
		t.Fatal(err)
	}
	merged, _, err := characterpkg.MergeSource(local, upstream, []string{"character.json"}, "2.1.1")
	if err != nil {
		t.Fatal(err)
	}
	if merged.Character.Name != "本服名" || merged.Manifest.Origin.Checksum != characterpkg.Digest(local) || merged.Character.Skills[0].Text != "新版说明" {
		t.Fatal("incorrect selection or provenance")
	}
	for _, c := range []struct{ keep, version string }{{"manifest.json", "2.1.1"}, {"character.json", "2.1.0"}, {"missing", "2.1.1"}} {
		if _, _, err = characterpkg.MergeSource(local, upstream, []string{c.keep}, c.version); err == nil {
			t.Fatal("invalid merge accepted", c)
		}
	}
}
