package content

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestReleaseChecksModeSpecificCardReferences(t *testing.T) {
	skills := []Skill{{ID: "response_test", Program: json.RawMessage(`{"immuneTo":["missing_trick"]}`)}}
	doc := Document{SalonCharacters: []Character{{ID: "sample", ModeProfiles: map[string]ModeProfile{"local.team4": {Enabled: true, Skills: &skills}}}}}
	err := validateCardReferences(doc)
	if err == nil || !strings.Contains(err.Error(), "local.team4") || !strings.Contains(err.Error(), "missing_trick") {
		t.Fatal(err)
	}
	skills[0].Program = json.RawMessage(`{"immuneTo":["wuxie"]}`)
	if err := validateCardReferences(doc); err != nil {
		t.Fatal(err)
	}
}
