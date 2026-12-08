package game

import (
	"encoding/json"
	"mingrensha/backend/internal/basepack"
	"mingrensha/backend/internal/content"
	"mingrensha/backend/internal/localgame/current"
	"slices"
	"time"
)

const SalonEngine = "salon-v4"
const draftTime = 30 * time.Second

// A published expansion room pins its content revision. Standard rooms use the same
// roster and skill definitions as the portable game. Existing snapshots carry their own engine ID.
func NewSalonRoom(id, code, catalogID, mode string, host Member, now time.Time, published ...content.Document) (*Room, error) {
	capacity := current.Capacity(mode)
	if !basepack.SupportsMode("online", mode) {
		return nil, invalid("不支持的联机模式")
	}
	r := newLobby(id, code, catalogID, host, now)
	r.Members = r.Members[:capacity]
	r.Mode = mode
	var doc content.Document
	if len(published) > 0 {
		doc = published[0]
	}
	roster := doc.SalonCharacters
	if roster == nil {
		roster = content.BuiltinSalonCharacters()
	}
	raw, e := json.Marshal(roster)
	if e != nil {
		return nil, e
	}
	catalog, e := current.NewCatalog(raw)
	if e != nil {
		return nil, e
	}
	resolved := catalog.Roster("online." + mode)
	if e = json.Unmarshal(resolved, &r.SalonCharacters); e != nil {
		return nil, e
	}
	if len(r.SalonCharacters) < capacity {
		return nil, invalid("当前目录启用的角色不足以开始此模式")
	}
	var chars []Character
	if e = json.Unmarshal(resolved, &chars); e != nil {
		return nil, e
	}
	for i, ch := range r.SalonCharacters {
		for j := range chars[i].Skills {
			chars[i].Skills[j].Program = nil
		}
		if ch.InitialHP != nil {
			chars[i].HP = *ch.InitialHP
		}
	}
	// The active release can predate today's publishing validation. Pin its
	// original rules and digest after checking that they can still be played.
	r.SalonBaseRules = current.FreezeBaseRules(doc.BaseRules)
	if _, err := basepack.RestoreSaved(r.SalonBaseRules); err != nil {
		return nil, err
	}
	if mode == "identity5" {
		if _, err := basepack.IdentityRoles(r.SalonBaseRules, mode); err != nil {
			return nil, err
		}
	}
	r.SalonRulesDigest = current.SalonRulesDigest(r.SalonCharacters, r.SalonBaseRules)
	r.Engine = SalonEngine
	r.Characters = chars
	r.Template = nil
	return r, nil
}
func (r *Room) salonPool() []string {
	if r.SalonCharacters == nil {
		return nil
	}
	out := make([]string, 0, len(r.SalonCharacters))
	for _, c := range r.SalonCharacters {
		out = append(out, c.ID)
	}
	return out
}
func (r *Room) validSalonSkin(id, skin string) bool {
	if skin == "" || skin == "default" {
		return true
	}
	for _, c := range r.SalonCharacters {
		if c.ID == id {
			for _, s := range c.Skins {
				if s.ID == skin {
					return true
				}
			}
		}
	}
	return false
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
	var catalog json.RawMessage
	if r.SalonCharacters != nil {
		catalog, _ = json.Marshal(map[string]any{"id": r.CatalogID, "rulesDigest": r.SalonRulesDigest, "characters": r.SalonCharacters})
	}
	// Keep the original room rules and digest pinned for reconnects. The match
	// gets a compatible copy of the old data before applying current validation.
	base, e := basepack.RestoreSaved(r.SalonBaseRules)
	if e != nil {
		return e
	}
	m, e := current.NewMatchWithCatalog(r.mode(), seed, chars, roles, seats, catalog, base)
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
	_, order, plan := current.Draft(r.Mode, seed, r.salonPool())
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
	return current.Options(r.Mode, r.Draft.Seed, seat, picks, r.Draft.Plan, r.salonPool())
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
	if !r.validSalonSkin(c.CharID, c.SkinID) {
		return invalid("该角色没有这款皮肤")
	}
	r.Members[actor].SkinID = c.SkinID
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
