package httpapi

import (
	"bytes"
	"encoding/json"
	"reflect"
	"testing"
	"time"

	"mingrensha/backend/internal/game"
)

func TestRoomCharacterRefs(t *testing.T) {
	for _, mode := range []string{"identity5", "team4", "landlord3"} {
		t.Run(mode, func(t *testing.T) {
			now := time.Now()
			r, err := game.NewSalonRoom("room", "123456", "release", mode, game.Member{UserID: "p0"}, now)
			if err != nil {
				t.Fatal(err)
			}
			full := r.View("p0", now)
			key := characterRef(full)
			if key != "v1:123456:release:"+mode+":"+full.SalonRulesDigest || len(full.Characters) == 0 {
				t.Fatal("missing catalog identity")
			}
			if len(compactRoomView(full, key).Characters) == 0 {
				t.Fatal("initial and refresh frames must retain the roster")
			}
			v := full
			v.SalonCharacters, v.SalonBaseRules = nil, nil
			v.Receipt = &game.CommandReceipt{CommandID: "example", AppliedVersion: 7}
			for _, known := range []string{"", "legacy", key + "-other"} {
				if !reflect.DeepEqual(compactRoomView(v, known), v) {
					t.Fatal("legacy or mismatched clients must retain characters")
				}
			}
			compact := compactRoomView(v, key)
			fullJSON, err := json.Marshal(v)
			if err != nil {
				t.Fatal(err)
			}
			slimJSON, err := json.Marshal(compact)
			if err != nil {
				t.Fatal(err)
			}
			if !bytes.Contains(slimJSON, []byte(`"characters":null`)) || len(slimJSON) >= len(fullJSON) {
				t.Fatal("missing or ineffective static character reference")
			}
			t.Logf("legacy=%d negotiated=%d saved=%d bytes", len(fullJSON), len(slimJSON), len(fullJSON)-len(slimJSON))
			compact.Characters = v.Characters
			if !reflect.DeepEqual(compact, v) || len(v.Characters) == 0 {
				t.Fatal("compact encoding changed other fields or shared state")
			}
			for _, change := range []func(*game.View){
				func(x *game.View) { x.Engine = game.PackagesEngine },
				func(x *game.View) { x.Code = "345678" },
				func(x *game.View) { x.CatalogID = "new" },
				func(x *game.View) { x.Mode = "different" },
				func(x *game.View) { x.SalonRulesDigest = "changed" },
				func(x *game.View) { x.Status = "closed"; x.Characters = []game.Character{} },
			} {
				variant := v
				change(&variant)
				if compactRoomView(variant, key).Characters == nil {
					t.Fatal("reused reference across unrelated views")
				}
			}
		})
	}
}
