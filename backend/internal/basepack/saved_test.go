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
		name, effect, want string
	}{
		{"explicit range", "3", "3"},
		{"missing range", "", "1"},
		{"zero", "0", ""},
		{"negative", "-1", ""},
		{"too large", "33", ""},
		{"null", "null", ""},
		{"string", `"3"`, ""},
		{"fraction", "1.5", ""},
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
			card := readObject(readObject(result["cards"])["browning"])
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
