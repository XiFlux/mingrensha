package game

import (
	"encoding/json"
	"mingrensha/backend/internal/localgame/current"
	"slices"
	"time"
)

const SalonEngine = "salon-v4"
const draftTime = 30 * time.Second

// A published expansion room pins its content revision. Standard rooms use the same
// roster and skill definitions as the portable game. Existing snapshots carry their own engine ID.
func NewSalonRoom(id, code, catalogID, mode string, host Member, now time.Time) (*Room, error) {
	capacity := current.Capacity(mode)
	if mode != "identity5" && mode != "team4" && mode != "landlord3" {
		return nil, invalid("不支持的联机模式")
	}
	r := newLobby(id, code, catalogID, host, now)
	r.Members = r.Members[:capacity]
	r.Mode = mode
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
		if !p.Bot {
			seats = append(seats, i)
		}
	}
	seed := random(1 << 30)
	if r.Draft != nil {
		seed = r.Draft.Seed
	}
	m, e := current.NewMatch(r.mode(), seed, chars, roles, seats)
	if e != nil {
		return e
	}
	r.Draft, r.Deadline = nil, 0
	r.Salon = m
	r.Status = "playing"
	r.syncSalon(now)
	return nil
}
func (r *Room) syncSalon(now time.Time) {
	m := r.Salon
	r.settleSurrender()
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
	if changed && r.orderedDraft() {
		r.electHost()
		if r.Status == "closed" {
			return true
		}
	}
	did, e := r.Salon.Advance(now.UnixMilli() >= r.Deadline, left)
	if e == nil && (did || changed) {
		r.syncSalon(now)
		return true
	}
	return changed
}

// Persist the shuffled pool and seat order so a reconnect sees the same choices.
type SalonDraft struct {
	Seed  int   `json:"seed"`
	Order []int `json:"order"`
	Plan  any   `json:"plan"`
}
type SalonDraftView struct {
	Seat       int      `json:"seat"`
	Candidates []string `json:"candidates"`
}

func (r *Room) mode() string {
	if r.Mode == "" {
		return "identity5"
	}
	return r.Mode
}

func (r *Room) orderedDraft() bool {
	return r.Engine == SalonEngine && (r.Mode == "team4" || r.Mode == "landlord3")
}

func (r *Room) beginDraft(now time.Time) {
	seed := 1 + random(1<<30)
	_, order, plan := current.Draft(r.Mode, seed)
	r.Draft = &SalonDraft{seed, order, plan}
	r.Preparation, r.MatchID = "choosing", RandomID()
	r.note("全桌已准备，按座次选角")
	r.nextHumanPick(now)
}

func (r *Room) draftingSeat() int {
	for _, seat := range r.Draft.Order {
		if !r.Members[seat].Confirmed {
			return seat
		}
	}
	return -1
}
func (r *Room) draftOptions(seat int) []string {
	picks := make(map[int]string)
	for i, p := range r.Members {
		if p.Confirmed {
			picks[i] = p.CharID
		}
	}
	return current.Options(r.Mode, r.Draft.Seed, seat, picks, r.Draft.Plan)
}
func (r *Room) draftView(self int) *SalonDraftView {
	seat := r.draftingSeat()
	view := &SalonDraftView{Seat: seat, Candidates: []string{}}
	if self >= 0 && self == seat {
		view.Candidates = r.draftOptions(seat)
	}
	return view
}

func (r *Room) pickSalon(actor int, c Command, now time.Time) error {
	if r.Draft == nil || c.Kind != "choose" || r.draftingSeat() != actor || now.UnixMilli() >= r.Deadline {
		return invalid("当前不能选择角色")
	}
	if !slices.Contains(r.draftOptions(actor), c.CharID) {
		return invalid("请选择自己的候选角色")
	}
	return r.finishPick(actor, c.CharID, now)
}

func (r *Room) finishPick(seat int, id string, now time.Time) error {
	p := r.Members[seat]
	p.CharID, p.Confirmed = id, true
	if r.nextHumanPick(now) {
		return nil
	}
	return r.startSalon(now)
}

// Bot picks are resolved in order before the next private human choice.
func (r *Room) nextHumanPick(now time.Time) bool {
	for {
		seat := r.draftingSeat()
		if seat < 0 {
			return false
		}
		p := r.Members[seat]
		if !p.Bot {
			r.Deadline = now.Add(draftTime).UnixMilli()
			return true
		}
		p.CharID, p.Confirmed = r.draftOptions(seat)[0], true
	}
}

func (r *Room) expireDraft(now time.Time) bool {
	seat := r.draftingSeat()
	if seat < 0 {
		return false
	}
	return r.finishPick(seat, r.draftOptions(seat)[0], now) == nil
}
