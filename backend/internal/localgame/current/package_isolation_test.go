package current

import (
	"encoding/json"
	"fmt"
	"testing"

	"mingrensha/backend/internal/content"
)

func TestServerOpaqueCardsDoNotRewritePublishedIdentifiers(t *testing.T) {
	c := content.Character{ID: "c0", Name: "测试", HP: 4, MaxHP: 4, Skills: []content.Skill{{ID: "c1", Name: "同名规则", Program: json.RawMessage(`{"triggers":[{"event":"active","effects":[{"op":"gainArmor","amount":1}]}]}`)}}}
	m := frozenTestMatch(t, c)
	if m.Player(0, "charId") != "c0" || missing(findPack(packageActions(m.state, 0.), "c1")) {
		t.Fatalf("immutable character or skill ID was changed: %v", m.Player(0, "charId"))
	}
	for _, c := range items(field(m.state, "deck")) {
		if id, _ := field(c, "id").(string); len(id) != 32 {
			t.Fatalf("non-opaque card ID %q", id)
		}
	}
}

func TestIndependentCatalogRoomsStartConcurrently(t *testing.T) {
	for i := 1; i <= 12; i++ {
		t.Run(fmt.Sprintf("room-%02d", i), func(t *testing.T) {
			t.Parallel()
			p := fmt.Sprintf(`{"triggers":[{"event":"active","effects":[{"op":"gainArmor","amount":%d}]}]}`, i)
			c := content.Character{ID: "shared_scholar", Name: "异版角色", HP: 4, MaxHP: 4, Skills: []content.Skill{{ID: "assist", Name: "支援", Program: json.RawMessage(p)}}}
			r := persistedMatch(t, frozenTestMatch(t, c))
			if e := r.Act(0, json.RawMessage(`{"type":"PACKAGE_USE","playerId":0,"skillId":"assist"}`)); e != nil {
				t.Fatal(e)
			}
			if r.Player(0, "armorPoints") != float64(i) {
				t.Fatalf("concurrent room used the wrong catalog: %v", r.Player(0, "armorPoints"))
			}
		})
	}
}
