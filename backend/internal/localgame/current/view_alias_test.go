package current

import (
	"bytes"
	"encoding/json"
	"fmt"
	"testing"
)

// The alias map is built while masking cards. Both forward and backward
// references, even inside arrays, must use the alias in this viewer's tree.
func TestViewAliasesAreSeatLocal(t *testing.T) {
	for _, mode := range []string{"identity5", "team4", "landlord3"} {
		t.Run(mode, func(t *testing.T) {
			n := Capacity(mode)
			roles, _, _ := Draft(mode, 17)
			m, err := NewMatch(mode, 17, []string{"daili", "wangyq", "zhangxl", "du", "huang"}[:n], roles, []int{0, 1, 2, 3, 4}[:n])
			if err != nil {
				t.Fatal(err)
			}
			owner := field(field(m.state, "players"), 0)
			secret := field(field(field(owner, "hand"), 0), "id")
			if id, ok := secret.(string); !ok || id == "" {
				t.Fatal("fixture needs a real card ID")
			}
			m.state = object(pair{"earlyRef", array(secret)}, spread{m.state}, pair{"lateRef", object(pair{"value", secret})})
			before, err := json.Marshal(m)
			if err != nil {
				t.Fatal(err)
			}
			snapshots := map[int][]byte{}
			for pass := 0; pass < 2; pass++ {
				for i := 0; i < n; i++ {
					seat := i
					if pass == 1 {
						seat = n - 1 - i
					}
					projected := playerView(m.state, float64(seat))
					card := field(field(field(field(projected, "players"), 0), "hand"), 0)
					id := field(card, "id")
					if id == nil || missing(id) || (id == secret) != (seat == 0) {
						t.Fatalf("seat %d saw wrong card %v", seat, id)
					}
					if field(field(projected, "earlyRef"), 0) != id || field(field(projected, "lateRef"), "value") != id {
						t.Fatalf("seat %d has a mismatched alias", seat)
					}
					wire, err := encodeValue(projected)
					if err != nil {
						t.Fatal(err)
					}
					if seat != 0 && bytes.Contains(wire, []byte(secret.(string))) {
						t.Fatalf("seat %d received private card ID", seat)
					}
					if pass == 0 {
						snapshots[seat] = wire
					} else if !bytes.Equal(snapshots[seat], wire) {
						t.Fatalf("seat %d depended on previous viewer", seat)
					}
					setField(card, "id", fmt.Sprintf("view-only-%d", seat))
				}
			}
			after, err := json.Marshal(m)
			if err != nil || !bytes.Equal(before, after) {
				t.Fatal("projection changed the authoritative match", err)
			}
		})
	}
}

// One operation projects all seats from the same deterministic deal.
// The benchmark excludes room locks, network encoding and persistence.
func BenchmarkFiveSeatPlayerViews(b *testing.B) {
	roles, _, _ := Draft("identity5", 17)
	match, err := NewMatch("identity5", 17, []string{"daili", "wangyq", "zhangxl", "du", "huang"}, roles, []int{0, 1, 2, 3, 4})
	if err != nil {
		b.Fatal(err)
	}
	b.ReportAllocs()
	for b.Loop() {
		for seat := 0; seat < 5; seat++ {
			match.PlayerView(seat)
		}
	}
}
