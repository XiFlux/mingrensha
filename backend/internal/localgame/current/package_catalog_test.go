package current

import (
	"encoding/json"
	"testing"

	"mingrensha/backend/internal/basepack"
	"mingrensha/backend/internal/content"
)

func TestSalonDigestIgnoresMediaAndRetainsRules(t *testing.T) {
	c := officialSheet(t, "lanping")
	chars := []content.Character{c}
	var b map[string]any
	if e := json.Unmarshal(FreezeBaseRules(nil), &b); e != nil {
		t.Fatal(e)
	}
	digest := func() string {
		raw, e := json.Marshal(b)
		if e != nil {
			t.Fatal(e)
		}
		d := SalonRulesDigest(chars, raw)
		if d == "" {
			t.Fatal("digest missing")
		}
		return d
	}
	initial := digest()
	b["version"] = "2.0.1"
	card := b["cards"].(map[string]any)["sha"].(map[string]any)
	card["name"] = "画廊中的杀"
	card["voices"] = map[string]any{"female": "assets/audio/updated.ogg"}
	card["artwork"] = map[string]any{"path": "assets/cards/updated.jpg", "zoom": 1.8}
	card["rules"] = map[string]any{"timing": "新版说明", "target": "选一人", "effect": "伤害"}
	b["teams"].(map[string]any)["alpha"] = "新的队伍名"
	rows := b["victories"].(map[string]any)["teams"].([]any)
	rows[0].(map[string]any)["detail"] = "新的结算文案"
	chars[0].Portrait = "assets/portraits/alternate.webp"
	chars[0].Name = "画廊中的蓝萍"
	if digest() != initial {
		t.Fatal("cosmetic media or labels changed the rule identity")
	}
	effect := b["effects"].(map[string]any)["sha"].(map[string]any)
	amount := effect["amount"]
	effect["amount"] = 7
	if digest() == initial {
		t.Fatal("changing a real card effect kept the old digest")
	}
	effect["amount"] = amount
	chars[0].MaxHP++
	if digest() == initial {
		t.Fatal("changing a character's health kept the old digest")
	}
}

func TestFrozenRoomCatalogKeepsHistoricalDigest(t *testing.T) {
	base := clone(standardBase)
	weapon := field(field(base, "effects"), "browning")
	setField(weapon, "range", 3.)
	raw, err := encodeValue(base)
	if err != nil {
		t.Fatal(err)
	}
	roster := []content.Character{officialSheet(t, "du")}
	release, err := json.Marshal(map[string]any{"characters": roster, "baseRules": raw})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := NewCatalog(release); err == nil {
		t.Fatal("normal catalog installation accepted stale equipment metadata")
	}
	result, err := ResolveFrozenRoomCatalog(release, json.RawMessage(`"identity5"`))
	if err != nil {
		t.Fatal(err)
	}
	var resolved struct {
		Characters  []content.Character
		RulesDigest string
	}
	if err := json.Unmarshal(result, &resolved); err != nil || len(resolved.Characters) != 1 {
		t.Fatal("invalid resolved catalog", err)
	}
	if resolved.RulesDigest != SalonRulesDigest(resolved.Characters, raw) {
		t.Fatal("reconnecting clients must verify the original rules digest")
	}
	normalized, err := basepack.RestoreSaved(raw)
	if err != nil {
		t.Fatal(err)
	}
	if resolved.RulesDigest == SalonRulesDigest(resolved.Characters, normalized) {
		t.Fatal("fixture did not distinguish original rules from normalized presentation")
	}
}
