package ruleprogram

import (
	"encoding/json"
	"os"
	"reflect"
	"slices"
	"strings"
	"testing"
)

type editorSchema struct {
	Properties map[string]editorSchema `json:"properties"`
	Enum       []string                `json:"enum"`
	Items      *editorSchema           `json:"items"`
}

// A package can pass the engine and still be shown as invalid in the editor if
// a new capability was added without updating the public authoring schema.
func TestPublishedSchemaMatchesRuleRuntime(t *testing.T) {
	raw, err := os.ReadFile("../../../docs/schemas/character-package-v2.schema.json")
	if err != nil {
		t.Fatal(err)
	}
	var doc struct {
		Defs map[string]editorSchema `json:"$defs"`
	}
	if err = json.Unmarshal(raw, &doc); err != nil {
		t.Fatal(err)
	}
	for name, v := range map[string]any{"program": Program{}, "step": Step{}, "trigger": Trigger{}, "condition": Condition{}} {
		typ := reflect.TypeOf(v)
		props := doc.Defs[name].Properties
		if len(props) != typ.NumField() {
			t.Errorf("%s: schema has %d fields, engine has %d", name, len(props), typ.NumField())
		}
		for i := 0; i < typ.NumField(); i++ {
			key := strings.Split(typ.Field(i).Tag.Get("json"), ",")[0]
			if _, ok := props[key]; !ok {
				t.Errorf("missing %s.%s", name, key)
			}
		}
	}
	program := doc.Defs["program"].Properties
	caps := program["capabilities"].Items
	if caps == nil || !slices.Equal(caps.Enum, Capabilities) {
		t.Error("capabilities differ")
	}
	if !slices.Equal(doc.Defs["trigger"].Properties["event"].Enum, events) {
		t.Error("events differ")
	}
	if !slices.Equal(doc.Defs["step"].Properties["op"].Enum, operations) {
		t.Error("operations differ")
	}
	for _, name := range modifierKinds {
		if _, ok := program["modifiers"].Properties[name]; !ok {
			t.Errorf("missing modifier %s", name)
		}
	}
}
