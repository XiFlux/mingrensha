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
	original := readObject(Freeze(nil))
	effects := readObject(original["effects"])
	browning := readObject(effects["browning"])
	browning["range"] = json.RawMessage("3")
	effects["browning"] = encode(browning)
	original["effects"] = encode(effects)
	legacy := encode(original)
	if Validate(legacy) == nil {
		t.Fatal("new releases must still supply consistent equipment metadata")
	}
	restored, err := RestoreSaved(legacy)
	if err != nil {
		t.Fatal(err)
	}
	result := readObject(restored)
	for _, section := range []string{"effects", "decks", "profiles"} {
		if string(result[section]) != string(readObject(legacy)[section]) {
			t.Fatalf("restore changed the frozen %s", section)
		}
	}
	card := readObject(readObject(result["cards"])["browning"])
	if string(readObject(card["equip"])["range"]) != "3" {
		t.Fatal("the displayed range must match the original effect")
	}

	browning["range"] = json.RawMessage("99")
	effects["browning"] = encode(browning)
	original["effects"] = encode(effects)
	if _, err := RestoreSaved(encode(original)); err == nil {
		t.Fatal("an effect unsupported by the current engine must still fail recovery")
	}
}
