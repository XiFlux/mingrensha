package httpapi

import (
	"encoding/json"
	"slices"
	"testing"

	"mingrensha/backend/internal/basepack"
	"mingrensha/backend/internal/content"
)

func TestWorkbenchDraftDiff(t *testing.T) {
	d := content.Templates()
	updated := d
	var p map[string]any
	_ = json.Unmarshal(basepack.Freeze(nil), &p)
	card := values(values(p["cards"])["sha"])
	card["name"] = "试演"
	values(card["artwork"])["path"] = "assets/cards/other.jpg"
	values(values(p["effects"])["sha"])["amount"] = 2
	updated.BaseRules, _ = json.Marshal(p)
	changes, err := releaseChangesBetween(d, updated)
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(changes.Resources, []string{"玩法/cards/sha/artwork/path"}) || !slices.Equal(changes.Presentation, []string{"cards/sha"}) || !slices.Equal(changes.Rules, []string{"effects/sha"}) || !slices.Contains(changes.Modes, "landlord3") {
		t.Fatalf("%+v", changes)
	}
}
