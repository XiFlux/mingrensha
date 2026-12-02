package content

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"
)

func TestPublishAccountsForFrozenRosterBytes(t *testing.T) {
	prototype := BuiltinSalonCharacters()[0]
	skills := append([]Skill(nil), prototype.Skills[:1]...)
	skills[0].Text = strings.Repeat("典", 2500)
	prototype.Skills, prototype.Skins, prototype.Voices = nil, nil, nil
	prototype.DefaultSkin = ""
	prototype.Biography = strings.Repeat("传", 7500)
	prototype.ModeProfiles = map[string]ModeProfile{"online.team4": {Enabled: true, Skills: &skills}}
	doc := Templates()
	doc.SalonCharacters = make([]Character, MaxSalonCharacters)
	for i := range doc.SalonCharacters {
		c, ref := prototype, *prototype.PackageRef
		c.ID = fmt.Sprintf("role_%d", i)
		ref.ID, c.PackageRef = "test."+c.ID, &ref
		doc.SalonCharacters[i] = c
	}
	raw, err := json.Marshal(doc.SalonCharacters)
	if err != nil || len(raw) > maxSalonRosterBytes {
		t.Fatalf("unresolved fixture must fit: bytes=%d, error=%v", len(raw), err)
	}
	if err := Validate(doc, true); err == nil || !strings.Contains(err.Error(), "online.team4") || !strings.Contains(err.Error(), "16 MiB") {
		t.Fatalf("publish must identify the overflowing mode: %v", err)
	}
	for i := range doc.SalonCharacters {
		doc.SalonCharacters[i].ModeProfiles = nil
	}
	if err := Validate(doc, true); err != nil {
		t.Fatal(err)
	}
	if ValidateSalonRosterBytes(maxSalonRosterBytes) != nil || ValidateSalonRosterBytes(maxSalonRosterBytes+1) == nil {
		t.Fatal("16 MiB must be an inclusive boundary")
	}
}
