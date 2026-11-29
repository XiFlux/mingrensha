package current

import (
	"encoding/json"
	"reflect"
	"testing"
)

func TestPrivateSnapshotPreservesEquipmentOrder(t *testing.T) {
	var match Match
	if err := json.Unmarshal([]byte(`{"players":[{"equips":{"weapon":"A","armor":"B","plus":"C"}}]}`), &match); err != nil {
		t.Fatal(err)
	}
	b, err := json.Marshal(match)
	if err != nil {
		t.Fatal(err)
	}
	var restored Match
	if err = json.Unmarshal(b, &restored); err != nil {
		t.Fatal(err)
	}
	player := items(field(restored.state, "players"))[0]
	equips := field(player, "equips").(*record)
	if !reflect.DeepEqual(equips.keys, []string{"weapon", "armor", "plus"}) {
		t.Fatalf("restored order %v", equips.keys)
	}
}
