package current

import (
	"context"
	"encoding/json"
	"reflect"
	"testing"

	"mingrensha/backend/internal/content"
)

func TestWorkbenchPreviewUsesTheDraftForBothEntrypoints(t *testing.T) {
	rows := content.BuiltinSalonCharacters()
	config := TrialConfig{Mode: "landlord3", Seed: 1931, Characters: []string{"caiyp", "daili", "lanping"}}
	base := clone(standardBase)
	profile := modeProfile(base, config.Mode)
	original := field(field(base, "decks"), field(profile, "deck"))
	deck := clone(original).(*list)
	deck.values = append(deck.values, object(pair{"kind", "wuxie"}, pair{"rank", 13.}, pair{"suit", "spade"}, pair{"id", "trial_wuxie"}))
	setField(field(base, "decks"), "landlord_trial", deck)
	setField(profile, "deck", "landlord_trial")
	raw, err := encodeValue(base)
	if err != nil {
		t.Fatal(err)
	}
	draft := content.Document{SalonCharacters: rows, BaseRules: raw}
	var online TrialResult
	for _, platform := range []string{"online", "local"} {
		config.Platform = platform
		result, e := RunDraftTrial(context.Background(), draft, config)
		if e != nil {
			t.Fatal(platform, e)
		}
		if len(result.Players) != 3 || len(result.Deck) == 0 {
			t.Fatal("missing deal")
		}
		if platform == "online" {
			online = result
		} else if !reflect.DeepEqual(online.Deck, result.Deck) || !reflect.DeepEqual(online.Players, result.Players) {
			t.Fatalf("different opening deal online/local, decks %d/%d", len(online.Deck), len(result.Deck))
		}
	}
	config.Platform = "online"
	baseline, err := RunDraftTrial(context.Background(), content.Document{SalonCharacters: rows}, config)
	if err != nil || len(baseline.Deck)+1 != len(online.Deck) {
		t.Fatal("mode did not pick copied deck", err)
	}
	config.Mode = "identity5"
	config.Characters = nil
	other, err := RunDraftTrial(context.Background(), draft, config)
	if err != nil {
		t.Fatal(err)
	}
	before, err := RunDraftTrial(context.Background(), content.Document{SalonCharacters: rows}, config)
	if err != nil || !reflect.DeepEqual(other.Deck, before.Deck) {
		t.Fatal("another mode changed", err)
	}
}

func TestWorkbenchTrialShowsActualResponses(t *testing.T) {
	hp := 1
	ids := []string{"caiyp", "daili", "lanping"}
	for _, rows := range [][]content.Character{content.BuiltinSalonCharacters(), {officialSheet(t, ids[0]), officialSheet(t, ids[1]), officialSheet(t, ids[2])}} {
		for _, example := range [][2]string{{"nanman", "sha"}, {"wanjian", "shan"}} {
			for _, platform := range []string{"online", "local"} {
				doc := content.Document{SalonCharacters: rows}
				before, _ := json.Marshal(doc)
				cfg := TrialConfig{Mode: "landlord3", Platform: platform, Seed: 117, Characters: ids, Play: &TrialPlay{Hands: [][]string{{example[0]}, {example[1]}, {}}, Health: []*int{nil, nil, &hp}}}
				report, err := RunDraftTrial(context.Background(), doc, cfg)
				if err != nil || report.Phase != "play" || !reflect.DeepEqual(report.Responders, []int{1}) || report.Players[2].HP != 1 {
					t.Fatal(platform, example, report.Responders, report.Phase, err)
				}
				after, _ := json.Marshal(doc)
				if string(before) != string(after) {
					t.Fatal("trial modified draft")
				}
			}
		}
	}
}
