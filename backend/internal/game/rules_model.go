package game

import (
	"mingrensha/backend/internal/content"
	"time"
)

const SkillsEngine = "identity5-skills-v2"
const PackagesEngine = "identity5-packages-v3"

func IsRulesEngine(engine string) bool { return engine == SkillsEngine || engine == PackagesEngine }
func SupportedEngine(engine string) bool {
	return engine == Engine || engine == SalonEngine || IsRulesEngine(engine)
}

type SkillState struct {
	Used                                          map[string]bool `json:"used"`
	Flags                                         map[string]bool `json:"flags"`
	Turns                                         int             `json:"turns"`
	Jian                                          []Card          `json:"jian"`
	Placed                                        []int           `json:"placed"`
	Fudi                                          []FudiLock      `json:"fudi"`
	Mission                                       string          `json:"mission"`
	Lost, Converted, Dealt, HitStreak, MissStreak int
	HitThisTurn                                   bool
	ShaCount, Drunk                               int
}
type FudiLock struct {
	Actor int    `json:"actor"`
	Type  string `json:"type"`
}
type SkillPublic struct {
	Used       map[string]bool `json:"used"`
	Flags      map[string]bool `json:"flags"`
	Turns      int             `json:"turns"`
	JianCount  int             `json:"jianCount"`
	Fudi       []FudiLock      `json:"fudi"`
	Mission    string          `json:"mission"`
	Lost       int             `json:"lost"`
	Converted  int             `json:"converted"`
	Dealt      int             `json:"dealt"`
	HitStreak  int             `json:"hitStreak"`
	MissStreak int             `json:"missStreak"`
}

// CombatView describes only the viewer's own current combat modifiers. Rules
// remain authoritative; the UI must not reconstruct them from character IDs.
type CombatView struct {
	AttackRange int `json:"attackRange"`
	HandLimit   int `json:"handLimit"`
	Drunk       int `json:"drunk"`
}

// Step is an internal continuation, never serialized into a player's projection.
type Step struct {
	Kind                                 string
	Source, Target, Amount, Count, Index int
	Mode                                 string
	Card                                 Card
	Cards                                []Card
	Targets                              []int
	Actors                               []int
	Options                              []string
	Free, BySha                          bool
}
type Decision struct {
	ID       string
	Deadline int64
	Step     Step
}
type DecisionView struct {
	Title             string    `json:"title,omitempty"`
	ID                string    `json:"id"`
	Kind              string    `json:"kind"`
	Responder         int       `json:"responder"`
	Source            int       `json:"source"`
	Target            int       `json:"target"`
	Deadline          int64     `json:"deadline"`
	Options           []string  `json:"options"`
	Cards             []Card    `json:"cards,omitempty"`
	Top               []Card    `json:"top,omitempty"`
	Targets           []int     `json:"targets,omitempty"`
	Count             int       `json:"count"`
	Required          string    `json:"required,omitempty"`
	Card              *Card     `json:"card,omitempty"`
	SelectableCardIDs *[]string `json:"selectableCardIds,omitempty"`
}
type VisualEvent struct {
	Seq     int64  `json:"seq"`
	Kind    string `json:"kind"`
	Actor   int    `json:"actor"`
	Targets []int  `json:"targets,omitempty"`
	Count   int    `json:"count,omitempty"`
	Card    *Card  `json:"card,omitempty"`
	Skill   string `json:"skill,omitempty"`
}
type TablePlay struct {
	Card Card   `json:"card"`
	From int    `json:"from"`
	Seq  int64  `json:"seq"`
	Note string `json:"note"`
}
type Flood struct{ Source, FloodRound, AfterRound int }
type RulesState struct {
	Queue    []Step        `json:"queue"`
	Decision *Decision     `json:"decision"`
	Phase    string        `json:"phase"`
	Table    []TablePlay   `json:"table"`
	Pending  []Card        `json:"pending"` // Physical cards on the table; not recyclable until turn end.
	Events   []VisualEvent `json:"events"`
	Seq      int64         `json:"seq"`
	Floods   []Flood       `json:"floods"`
}

func NewRulesRoom(id, code, catalogID string, doc content.Document, host Member, now time.Time) (*Room, error) {
	r, err := New(id, code, catalogID, doc, host, now)
	if err != nil {
		return nil, err
	}
	r.Engine = PackagesEngine
	r.Rules = &RulesState{Phase: "waiting", Events: []VisualEvent{}, Table: []TablePlay{}, Queue: []Step{}}
	r.Template = nil
	enabled := map[string]bool{}
	for _, c := range doc.Cards {
		if c.Enabled && c.ID == c.BehaviorKey {
			enabled[c.ID] = true
			r.CardFaces[c.ID] = CardFace{Name: c.Name, Type: c.Type, Artwork: c.Artwork}
		}
	}
	for _, c := range doc.Decks["junzheng"] {
		if enabled[c.Kind] {
			r.Template = append(r.Template, Card{Kind: c.Kind, Suit: c.Suit, Rank: c.Rank})
		}
	}
	return r, nil
}
func (r *Room) has(seat int, skill string) bool {
	if seat < 0 || seat >= len(r.Members) || r.Members[seat] == nil {
		return false
	}
	p := r.Members[seat]
	if skill == "luanquan" {
		return p.Skills.Flags["luanquan"]
	}
	if skill == "kaige" {
		return p.Skills.Mission == "success"
	}
	if skill == "weian" && p.Skills.Flags["weianLost"] {
		return false
	}
	if skill == "xigu" && p.Skills.Flags["xiguLost"] {
		return false
	}
	if skill == "guilu" && p.Skills.Mission == "fail" {
		return false
	}
	for _, ch := range r.Characters {
		if ch.ID == p.CharID {
			for _, s := range ch.Skills {
				if content.SkillKey(s) == skill && !s.Derived {
					return true
				}
			}
		}
	}
	return false
}
func (r *Room) realCount(seat int) int {
	n := 0
	for _, c := range r.Members[seat].Hand {
		if !c.Virtual {
			n++
		}
	}
	return n
}
func (r *Room) skillPublic(seat int) SkillPublic {
	s := r.Members[seat].Skills
	return SkillPublic{Used: s.Used, Flags: s.Flags, Turns: s.Turns, JianCount: len(s.Jian), Fudi: s.Fudi, Mission: s.Mission, Lost: s.Lost, Converted: s.Converted, Dealt: s.Dealt, HitStreak: s.HitStreak, MissStreak: s.MissStreak}
}
func (r *Room) projectRules(v *View, self int) {
	if r.Rules == nil {
		return
	}
	s := r.Rules
	v.Phase = s.Phase
	v.Events = s.Events
	v.EventSeq = s.Seq
	v.Table = s.Table
	v.PlayOptions = r.playOptions(self)
	for i := range v.Members {
		seat := v.Members[i].Seat
		v.Members[i].ActiveSkills = r.currentSkills(seat)
		v.Members[i].CurrentForm = r.currentForm(seat)
	}
	v.SkillActions = r.skillActions(self)
	if self >= 0 && self < len(r.Members) && r.Members[self] != nil {
		v.Combat = &CombatView{AttackRange: r.attackRangeRules(self), HandLimit: r.handLimit(self), Drunk: r.Members[self].Skills.Drunk}
	}
	// Ink hides actual kind, suit and rank even from the card's owner. Stable opaque
	// IDs permit choosing a gamble without revealing its contents through the API.
	for i, c := range v.Hand {
		if c.Ink && !r.has(self, "dafen") {
			v.Hand[i] = Card{ID: c.ID, Kind: "sha", Suit: "spade", Ink: true, Hidden: true}
		}
	}
	d := s.Decision
	if d == nil {
		return
	}
	x := d.Step
	v.Decision = &DecisionView{ID: d.ID, Kind: x.Kind, Responder: x.Target, Source: x.Source, Target: x.Target, Deadline: d.Deadline, Options: x.Options, Count: x.Count, Required: x.Mode}
	v.Decision.Title = r.decisionTitle(x)
	if x.Kind == "save" {
		v.Decision.Target = x.Index
	}
	if self != x.Target {
		return
	}
	if x.Kind == "response" || x.Kind == "save" {
		ids := []string{}
		for _, card := range r.Members[self].Hand {
			if r.canRespondCard(self, x, card) {
				ids = append(ids, card.ID)
			}
		}
		v.Decision.SelectableCardIDs = &ids
	}
	if validKind(x.Card.Kind) {
		c := x.Card
		c.Ink = false
		c.Hidden = false
		v.Decision.Card = &c
	}
	if x.Kind == "response" {
		if x.BySha && r.has(self, "weian") && (r.Members[self].Skills.Flags["weianUp"] && r.ownedCount(x.Source) > 0 || !r.Members[self].Skills.Flags["weianUp"] && r.realCount(self) > 0) {
			v.Decision.Options = append(v.Decision.Options, "weian")
		}
		if x.Mode == "shan" && !x.Free && r.Members[self].Equips["armor"].Kind == "mirror" && !(x.BySha && r.Members[x.Source].Equips["weapon"].Kind == "browning") && !r.blocked(self, x.Source, "shan") {
			v.Decision.Options = append(v.Decision.Options, "mirror")
		}
	}
	v.Decision.Targets = append([]int(nil), x.Targets...)
	switch x.Kind {
	case "qibi-pool":
		v.Decision.Cards = r.realCards(x.Source)
		v.Decision.Top = r.deckTop(x.Count)
	case "huomo-pool":
		v.Decision.Cards = r.realCards(x.Source)
	case "ciyou-order":
		v.Decision.Cards = append([]Card(nil), x.Cards...)
	case "take", "weian-take":
		for _, c := range r.Members[x.Source].Hand {
			if !c.Virtual {
				v.Decision.Cards = append(v.Decision.Cards, Card{ID: c.ID, Kind: "sha", Suit: "spade", Hidden: true})
			}
		}
		for _, c := range r.Members[x.Source].Equips {
			v.Decision.Cards = append(v.Decision.Cards, c)
		}
	case "jianswap":
		for _, c := range r.Members[self].Skills.Jian {
			v.Decision.Cards = append(v.Decision.Cards, Card{ID: c.ID, Kind: "sha", Suit: "spade", Hidden: true})
		}
	}
}
func (r *Room) realCards(seat int) []Card {
	out := []Card{}
	for _, c := range r.Members[seat].Hand {
		if !c.Virtual {
			out = append(out, c)
		}
	}
	return out
}
func (r *Room) deckTop(n int) []Card {
	out := []Card{}
	for i := len(r.Deck) - 1; i >= 0 && len(out) < n; i-- {
		out = append(out, r.Deck[i])
	}
	return out
}
func (r *Room) emit(kind string, actor int, targets []int, count int, card *Card, skill string) {
	if r.Rules == nil {
		return
	}
	s := r.Rules
	s.Seq++
	s.Events = append(s.Events, VisualEvent{s.Seq, kind, actor, targets, count, card, skill})
	if note := r.publicEventNote(s.Events[len(s.Events)-1]); note != "" {
		r.note(note)
	}
	if len(s.Events) > 128 {
		s.Events = s.Events[len(s.Events)-128:]
	}
}
func (r *Room) publicCard(seat int, c Card, note string) {
	c.Ink = false
	c.Hidden = false
	r.emit("play", seat, nil, 1, &c, note)
	r.Rules.Table = append(r.Rules.Table, TablePlay{c, seat, r.Rules.Seq, note})
	if len(r.Rules.Table) > 10 {
		r.Rules.Table = r.Rules.Table[len(r.Rules.Table)-10:]
	}
}
func (r *Room) prepend(xs ...Step) { r.Rules.Queue = append(xs, r.Rules.Queue...) }
func (r *Room) ask(x Step, now time.Time) {
	r.Rules.Decision = &Decision{RandomID(), now.Add(ResponseTime).UnixMilli(), x}
	r.Deadline = 0
}
func (r *Room) living(seat int) bool {
	return seat >= 0 && seat < 5 && r.Members[seat] != nil && r.Members[seat].Alive
}
func (r *Room) sequence(from int, include bool) []int {
	xs := []int{}
	start := 1
	if include {
		start = 0
	}
	for i := start; i < 5; i++ {
		p := (from + i) % 5
		if r.living(p) {
			xs = append(xs, p)
		}
	}
	return xs
}
