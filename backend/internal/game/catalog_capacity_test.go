package game

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"
	"time"

	"mingrensha/backend/internal/content"
	"mingrensha/backend/internal/localgame"
)

func TestPublishedSalonRosterCapacity(t *testing.T) {
	prototype := content.BuiltinSalonCharacters()[0]
	prototype.Skills = []content.Skill{}
	prototype.Skins, prototype.Voices, prototype.Dependencies = nil, nil, nil
	prototype.DefaultSkin = ""
	prototype.ModeProfiles = map[string]content.ModeProfile{
		"online.team4": {Enabled: true, Skills: &prototype.Skills},
		"local.team4":  {Enabled: true, Skills: &prototype.Skills},
	}
	for _, size := range []int{256, 257, 500, 501} {
		t.Run(fmt.Sprint(size), func(t *testing.T) {
			doc := content.Templates()
			doc.SalonCharacters = make([]content.Character, size)
			for i := range doc.SalonCharacters {
				c, ref := prototype, *prototype.PackageRef
				c.ID = fmt.Sprintf("role_%d", i)
				ref.ID, c.PackageRef = "test."+c.ID, &ref
				doc.SalonCharacters[i] = c
			}
			publishErr := content.Validate(doc, true)
			now := time.Now()
			room, roomErr := NewSalonRoom("capacity", "123456", "release", "team4", Member{UserID: "host", Nickname: "房主"}, now, doc)
			local := localgame.NewEngine(doc.Characters)
			raw, err := json.Marshal(map[string]any{"id": "release", "characters": doc.SalonCharacters})
			if err != nil {
				t.Fatal(err)
			}
			_, installErr := local.Call("salon/installCatalog", []json.RawMessage{raw})
			if size == 501 {
				for _, err := range []error{publishErr, roomErr, installErr} {
					if err == nil || !strings.Contains(err.Error(), "500") || !strings.Contains(err.Error(), "501") {
						t.Fatalf("expected an explicit capacity error, got %v", err)
					}
				}
				return
			}
			if publishErr != nil || roomErr != nil || installErr != nil {
				t.Fatalf("publish=%v room=%v local=%v", publishErr, roomErr, installErr)
			}
			if len(room.SalonCharacters) != size {
				t.Fatalf("room retained %d characters, want %d", len(room.SalonCharacters), size)
			}
			room.Members[0].OfflineAt = 0
			for _, kind := range []string{"bots", "ready"} {
				if err := room.Apply(0, Command{Kind: kind}, now); err != nil {
					t.Fatal(err)
				}
			}
			if !room.Tick(time.UnixMilli(room.Deadline)) || room.Salon == nil || room.Status != "playing" {
				t.Fatalf("room did not reach play: %s", room.Status)
			}
			config, err := json.Marshal(map[string]any{"mode": "team4", "seed": 31, "chars": []string{"role_0", "role_1", "role_2", fmt.Sprintf("role_%d", size-1)}})
			if err != nil {
				t.Fatal(err)
			}
			state, err := local.Call("salon/createGame", []json.RawMessage{config})
			if err != nil {
				t.Fatal(err)
			}
			var started struct{ Players []struct{ CharID string } }
			if err := json.Unmarshal(state.(json.RawMessage), &started); err != nil || len(started.Players) != 4 || started.Players[3].CharID != fmt.Sprintf("role_%d", size-1) {
				t.Fatalf("local game did not start with the last character: %+v, %v", started, err)
			}
		})
	}
}
