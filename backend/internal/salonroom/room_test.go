package salonroom

import (
	"bytes"
	"encoding/json"
	"testing"
	"time"

	"mingrensha/backend/internal/localgame/current"
)

func TestGuestDraftAndPrivateRedraw(t *testing.T) {
	for _, mode := range []string{"team4", "landlord3", "identity5", "identity8"} {
		t.Run(mode, func(t *testing.T) {
			now := time.Unix(1234567, 0)
			table := room{mode: mode, phase: "lobby", picks: map[int]string{}, votes: map[int]bool{}}
			host := table.add("房主", now)
			guest := table.add("客人", now)
			ready := true
			submit := func(m *member, c command) error {
				c.Version, c.Match = &table.version, &table.match
				return table.act(m, c, now)
			}
			require := func(m *member, c command) {
				t.Helper()
				if err := submit(m, c); err != nil {
					t.Fatalf("%s: %v", c.Command, err)
				}
			}
			require(host, command{Command: "bots"})
			for _, m := range []*member{host, guest} {
				require(m, command{Command: "ready", Ready: &ready})
			}
			require(host, command{Command: "start"})
			for table.phase == "draft" {
				seat := table.drafting()
				options := table.options(seat)
				require(table.members[seat], command{Command: "pick", CharID: options[0]})
			}
			if len(table.members) != current.Capacity(mode) || table.state.Phase() != "mulligan" {
				t.Fatal("draft failed")
			}
			owner := table.state.Owner()
			other := 1 - owner
			redact := func(seat int) []byte {
				b, e := json.Marshal(table.view(table.members[seat], now))
				if e != nil {
					t.Fatal(e)
				}
				return b
			}
			redraw := command{Command: "action", Action: json.RawMessage(`{"type":"MULLIGAN_REDRAW"}`)}
			if submit(table.members[other], redraw) == nil {
				t.Fatal("other seat took private decision")
			}
			for range 5 {
				require(table.members[owner], redraw)
			}
			if submit(table.members[owner], redraw) == nil {
				t.Fatal("sixth redraw accepted")
			}
			hand := table.state.Player(owner, "hand").([]any)
			card := hand[0].(map[string]any)["id"].(string)
			if !bytes.Contains(redact(owner), []byte(card)) || bytes.Contains(redact(other), []byte(card)) {
				t.Fatal("hand projection failed")
			}
		})
	}
}
