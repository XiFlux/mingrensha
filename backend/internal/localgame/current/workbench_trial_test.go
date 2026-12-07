package current

import (
	"context"
	"encoding/json"
	"reflect"
	"strings"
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

func TestWorkbenchTrialHandBoundHealthUsesFixtureBeforeValidatingBothPlatforms(t *testing.T) {
	ids := []string{"daili", "gaoyu_haosi", "lanping"}
	doc := content.Document{SalonCharacters: []content.Character{officialSheet(t, ids[0]), officialSheet(t, ids[1]), officialSheet(t, ids[2])}}
	one, two, five := 1, 2, 5
	for _, platform := range []string{"local", "online"} {
		for _, tc := range []struct {
			name  string
			hand  []string
			hp    *int
			valid bool
		}{
			{"one_dodge_clamps_to_one", []string{"shan"}, nil, true},
			{"one_is_valid_at_the_cap", []string{"shan"}, &one, true},
			{"two_is_above_the_cap", []string{"shan"}, &two, false},
			{"larger_hand_accepts_hp_above_opening_limit", []string{"shan", "shan", "shan", "shan", "shan"}, &five, true},
			{"empty_hand_starts_at_zero", nil, nil, true},
			{"empty_hand_cannot_set_positive_hp", nil, &one, false},
		} {
			t.Run(platform+"/"+tc.name, func(t *testing.T) {
				cfg := TrialConfig{Mode: "landlord3", Platform: platform, Seed: 117, Characters: ids,
					Play: &TrialPlay{Hands: [][]string{{"wuzhong"}, tc.hand, {}}, Health: []*int{nil, tc.hp}}}
				report, err := RunDraftTrial(context.Background(), doc, cfg)
				if !tc.valid {
					if err == nil || !strings.Contains(err.Error(), "2 号位体力超出范围") {
						t.Fatal("expected the recomputed maximum to reject the requested HP", err)
					}
					return
				}
				if err != nil || report.Phase != "play" {
					t.Fatal(report.Phase, err)
				}
				limit := len(tc.hand)
				seat := report.Players[1]
				if seat.HP != limit || seat.MaxHP != limit || len(seat.Hand) != limit || len(report.Players[0].Hand) != 2 {
					t.Fatalf("second seat = %+v, first seat drew %d cards", seat, len(report.Players[0].Hand))
				}
			})
		}
	}
}
