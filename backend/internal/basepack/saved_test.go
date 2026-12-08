package basepack

import (
	"encoding/json"
	"testing"
)

func TestRestoreSavedPreservesLegacyWeaponEffect(t *testing.T) {
	readObject := func(raw json.RawMessage) map[string]json.RawMessage {
		t.Helper()
		var value map[string]json.RawMessage
		if err := json.Unmarshal(raw, &value); err != nil {
			t.Fatal(err)
		}
		return value
	}
	encode := func(value any) json.RawMessage {
		t.Helper()
		raw, err := json.Marshal(value)
		if err != nil {
			t.Fatal(err)
		}
		return raw
	}
	for _, tc := range []struct {
		name, effect, display, want string
	}{
		{"explicit range", "3", "existing", "3"},
		{"missing range", "", "existing", "1"},
		{"missing presentation", "2", "omitted", "2"},
		{"missing effect range and presentation", "", "omitted", "1"},
		{"explicit null presentation", "2", "null", ""},
		{"zero", "0", "existing", ""},
		{"negative", "-1", "existing", ""},
		{"too large", "33", "existing", ""},
		{"null", "null", "existing", ""},
		{"string", `"3"`, "existing", ""},
		{"fraction", "1.5", "existing", ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			original := readObject(Freeze(nil))
			effects := readObject(original["effects"])
			weapon := readObject(effects["browning"])
			if tc.effect == "" {
				delete(weapon, "range")
			} else {
				weapon["range"] = json.RawMessage(tc.effect)
			}
			effects["browning"] = encode(weapon)
			original["effects"] = encode(effects)
			cards := readObject(original["cards"])
			card := readObject(cards["browning"])
			switch tc.display {
			case "omitted":
				delete(card, "equip")
			case "null":
				card["equip"] = json.RawMessage("null")
			}
			cards["browning"] = encode(card)
			original["cards"] = encode(cards)
			legacy := encode(original)
			if Validate(legacy) == nil {
				t.Fatal("new releases must provide a valid, consistent equipment range")
			}
			restored, err := RestoreSaved(legacy)
			if tc.want == "" {
				if err == nil {
					t.Fatal("an explicit invalid range must fail recovery")
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			result := readObject(restored)
			frozen := readObject(legacy)
			for _, section := range []string{"decks", "profiles"} {
				if string(result[section]) != string(frozen[section]) {
					t.Fatalf("restore changed the frozen %s", section)
				}
			}
			card = readObject(readObject(result["cards"])["browning"])
			if string(readObject(card["equip"])["range"]) != tc.want {
				t.Fatal("the displayed range must match the engine")
			}
			restoredWeapon := readObject(readObject(result["effects"])["browning"])
			if string(restoredWeapon["range"]) != tc.want || string(restoredWeapon["use"]) != string(weapon["use"]) ||
				string(restoredWeapon["slot"]) != string(weapon["slot"]) {
				t.Fatal("legacy weapon effect changed outside the default range")
			}
			if tc.effect != "" && string(result["effects"]) != string(frozen["effects"]) {
				t.Fatal("explicit valid effects should be left untouched")
			}
		})
	}
}

func TestStandardBrowningRangeIsTwo(t *testing.T) {
	rules := Freeze(nil)
	restored, err := RestoreSaved(rules)
	if err != nil || string(rules) != string(restored) {
		t.Fatal("the current standard pack should need no compatibility changes", err)
	}
	var data struct {
		Cards   map[string]cardPresentation
		Effects map[string]effect
	}
	if err := json.Unmarshal(restored, &data); err != nil {
		t.Fatal(err)
	}
	presentation := data.Cards["browning"].Equip
	if presentation == nil || presentation.Range != 2 || data.Effects["browning"].Range != 2 {
		t.Fatal("the standard Browning must show and use range 2")
	}
}
