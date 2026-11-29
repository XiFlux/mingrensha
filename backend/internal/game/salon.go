package game

import (
	"encoding/json"
	"mingrensha/backend/internal/content"
	"mingrensha/backend/internal/localgame/current"
	"time"
)

const SalonEngine = "salon-v4"

// A published expansion room pins its content revision. Standard rooms use the same
// roster and skill definitions as the portable game. Existing snapshots carry their own engine ID.
func NewSalonRoom(id, code, catalogID string, _ content.Document, host Member, now time.Time) (*Room, error) {
	r := newLobby(id, code, catalogID, host, now)
	defs, e := current.Call("CHARACTERS", nil)
	if e != nil {
		return nil, e
	}
	var chars []Character
	if e = json.Unmarshal(defs, &chars); e != nil {
		return nil, e
	}
	for i := range chars {
		c := &chars[i]
		id, _ := json.Marshal(c.ID)
		args := []json.RawMessage{id}
		health, e := current.Call("startingHealth", args)
		if e != nil {
			return nil, e
		}
		var h struct{ HP, MaxHP int }
		if e = json.Unmarshal(health, &h); e != nil {
			return nil, e
		}
		c.HP, c.MaxHP = h.HP, h.MaxHP
		s, e := current.Call("skillsOf", args)
		if e != nil {
			return nil, e
		}
		if e = json.Unmarshal(s, &c.Skills); e != nil {
			return nil, e
		}
	}
	r.Engine = SalonEngine
	r.Characters = chars
	r.Template = nil
	return r, nil
}
func (r *Room) startSalon(now time.Time) error {
	var chars, roles []string
	var seats []int
	for i, p := range r.Members {
		chars = append(chars, p.CharID)
		roles = append(roles, p.Role)
		seats = append(seats, i)
	}
	m, e := current.NewMatch("identity5", random(1<<30), chars, roles, seats)
	if e != nil {
		return e
	}
	r.Salon = m
	r.Status = "playing"
	r.syncSalon(now)
	return nil
}
func (r *Room) syncSalon(now time.Time) {
	m := r.Salon
	r.Turn = m.Turn()
	r.Round = m.Round()
	for i, p := range r.Members {
		p.Alive = m.Player(i, "alive").(bool)
		p.HP = int(m.Player(i, "hp").(float64))
		p.MaxHP = int(m.Player(i, "maxHp").(float64))
	}
	if m.Phase() == "over" {
		r.Status = "finished"
		r.Result = m.ResultTitle()
		r.Deadline = 0
		return
	}
	key := ""
	if c := m.Clock(); c != nil {
		key = c["key"].(string)
	}
	if key != r.SalonWindow || r.Deadline == 0 {
		r.SalonWindow = key
		r.Deadline = now.Add(r.salonDuration()).UnixMilli()
	}
}
func (r *Room) salonDuration() time.Duration {
	if r.Salon.Phase() == "play" {
		return TurnTime
	}
	return ResponseTime
}

func (r *Room) salonClock() *SalonClock {
	c := r.Salon.Clock()
	if c == nil || r.Deadline == 0 {
		return nil
	}
	duration := r.salonDuration().Milliseconds()
	return &SalonClock{ID: r.Deadline, Actor: r.Salon.Owner(), Kind: c["kind"].(string),
		Shared: c["shared"] == true, StartedAt: r.Deadline - duration, DurationMs: duration}
}
func (r *Room) tickSalon(now time.Time) bool {
	left := make([]bool, len(r.Members))
	changed := false
	for i, p := range r.Members {
		if !p.Departed && p.OfflineAt != 0 && now.UnixMilli() >= p.OfflineAt+Grace.Milliseconds() {
			p.Departed = true
			changed = true
		}
		left[i] = p.Departed
	}
	did, e := r.Salon.Advance(now.UnixMilli() >= r.Deadline, left)
	if e == nil && did {
		r.syncSalon(now)
		return true
	}
	return changed
}
