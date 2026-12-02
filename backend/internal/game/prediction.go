package game

import (
	"os"
	"strings"
	"time"

	"mingrensha/backend/internal/localgame/current"
)

type PredictionCapability struct {
	RulesDigest string `json:"rulesDigest,omitempty"`
	Schema      int    `json:"schema"`
	Revision    string `json:"revision"`
	CatalogID   string `json:"catalogId"`
	Equipment   bool   `json:"equipment"`
	Draft       string `json:"draft,omitempty"`
	WindowID    int64  `json:"windowId,omitempty"`
}

type PredictionFacts struct {
	AttackRange int `json:"attackRange"`
}

type CommandReceipt struct {
	MatchID        string `json:"matchId"`
	CommandID      string `json:"commandId"`
	AppliedVersion int64  `json:"appliedVersion"`
}

// A comma-separated list of all, mode, action or mode/action. Disabling
// prediction changes neither the authoritative engine nor legacy commands.
func (r *Room) predictionCapability(seat int, now time.Time) *PredictionCapability {
	if seat < 0 || r.Engine != SalonEngine || r.Salon == nil || r.Status != "playing" {
		return nil
	}
	mode := r.mode()
	cap := &PredictionCapability{RulesDigest: r.SalonRulesDigest, Schema: 1, Revision: current.PredictionRevision, CatalogID: r.CatalogID, Equipment: true}
	if now.UnixMilli() < r.Deadline {
		cap.Draft = r.Salon.DraftKind(seat)
	}
	for _, token := range strings.Split(os.Getenv("MRS_DISABLE_PREDICTION"), ",") {
		key := strings.TrimSpace(token)
		switch {
		case key == "all" || key == mode:
			return nil
		case key == "equipment" || key == mode+"/equipment":
			cap.Equipment = false
		case key == cap.Draft || key == mode+"/"+cap.Draft:
			cap.Draft = ""
		}
	}
	if cap.Draft != "" {
		cap.WindowID = r.Deadline
	}
	return cap
}
