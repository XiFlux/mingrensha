// Package localgame is the browser-local rules engine. It has no network or database dependency.
package localgame

import (
	"encoding/json"
	"mingrensha/backend/internal/content"
	"mingrensha/backend/internal/localgame/current"
)

const HUMAN = 0
const START_HAND = 4
const DRAW_PER_TURN = 2

type Card struct {
	Present   map[string]bool `json:"-"`
	ID        string          `json:"id"`
	Kind      string          `json:"kind"`
	Suit      string          `json:"suit"`
	Rank      int             `json:"rank"`
	Virtual   bool            `json:"virtual,omitempty"`
	Ink       bool            `json:"ink,omitempty"`
	Converted bool            `json:"converted,omitempty"`
}
type Equips struct {
	Weapon *Card `json:"weapon,omitempty"`
	Armor  *Card `json:"armor,omitempty"`
	Plus   *Card `json:"plus,omitempty"`
	Minus  *Card `json:"minus,omitempty"`
}

func (q Equips) Get(k string) *Card {
	switch k {
	case "weapon":
		return q.Weapon
	case "armor":
		return q.Armor
	case "plus":
		return q.Plus
	case "minus":
		return q.Minus
	}
	return nil
}
func (q *Equips) Set(k string, c *Card) {
	switch k {
	case "weapon":
		q.Weapon = c
	case "armor":
		q.Armor = c
	case "plus":
		q.Plus = c
	case "minus":
		q.Minus = c
	}
}

type GameConfig struct {
	Mode      string   `json:"mode"`
	Seed      int64    `json:"seed"`
	Chars     []string `json:"chars"`
	Roles     []string `json:"roles,omitempty"`
	HumanSeat int      `json:"humanSeat,omitempty"`
	SkillDemo bool     `json:"skillDemo,omitempty"`
	Tutorial  bool     `json:"tutorial,omitempty"`
	LPTurns   int      `json:"lpTurns,omitempty"`
	HandDemo  int      `json:"handDemo,omitempty"`
	InkDemo   bool     `json:"inkDemo,omitempty"`
	EquipDemo bool     `json:"equipDemo,omitempty"`
}
type WangjwState struct {
	Present     map[string]bool `json:"-"`
	Lost        int             `json:"lost"`
	Converted   int             `json:"converted"`
	Dealt       int             `json:"dealt"`
	PrepDone    bool            `json:"prepDone"`
	HitThisTurn bool            `json:"hitThisTurn,omitempty"`
	HitStreak   int             `json:"hitStreak"`
	MissStreak  int             `json:"missStreak"`
	Mission     string          `json:"mission"`
	KaigeUsed   bool            `json:"kaigeUsed"`
}
type LanpingState struct {
	Awakened  bool `json:"awakened"`
	Weian     int  `json:"weian"`
	WeianLost bool `json:"weianLost"`
	Xigu      bool `json:"xigu"`
	Luanquan  bool `json:"luanquan"`
}
type FudiEffect struct {
	PID  int    `json:"pid"`
	Type string `json:"type"`
}
type Player struct {
	Present         map[string]bool `json:"-"`
	ID              int             `json:"id"`
	CharID          string          `json:"charId"`
	HP              int             `json:"hp"`
	MaxHP           int             `json:"maxHp"`
	Hand            []*Card         `json:"hand"`
	Alive           bool            `json:"alive"`
	Seat            string          `json:"seat"`
	IsHuman         bool            `json:"isHuman"`
	Equips          Equips          `json:"equips"`
	Drunk           int             `json:"drunk"`
	JiuUsed         bool            `json:"jiuUsed"`
	Role            string          `json:"role"`
	RoleOpen        bool            `json:"roleOpen"`
	LogicalSeat     int             `json:"logicalSeat,omitempty"`
	Team            string          `json:"team,omitempty"`
	ModePrepareDone bool            `json:"modePrepareDone,omitempty"`
	NormalDraws     int             `json:"normalDraws,omitempty"`
	Meng            bool            `json:"meng"`
	Chongyan        bool            `json:"chongyan"`
	Yuhuo           bool            `json:"yuhuo"`
	HuidiUsed       bool            `json:"huidiUsed"`
	AnliuUsed       bool            `json:"anliuUsed"`
	WanzunUsed      bool            `json:"wanzunUsed"`
	Turns           int             `json:"turns"`
	LP              *LanpingState   `json:"lp,omitempty"`
	Jian            []*Card         `json:"jian,omitempty"`
	ChujianUsed     bool            `json:"chujianUsed,omitempty"`
	ZhijianDone     []int           `json:"zhijianDone,omitempty"`
	HuomoPrep       bool            `json:"huomoPrep,omitempty"`
	HuomoPlay       bool            `json:"huomoPlay,omitempty"`
	WJW             *WangjwState    `json:"wjw,omitempty"`
	BangzhuUsed     bool            `json:"bangzhuUsed,omitempty"`
	Fudi            []FudiEffect    `json:"fudi,omitempty"`
}
type Pending struct {
	Present map[string]bool `json:"-"`
	Type    string          `json:"type"`
	Source  int             `json:"source"`
	Target  int             `json:"target"`
	Dmg     int             `json:"dmg,omitempty"`
	Black   bool            `json:"black,omitempty"`
	Kind    string          `json:"kind,omitempty"`
	Queue   []int           `json:"queue,omitempty"`
	Cur     int             `json:"cur,omitempty"`
	Mode    string          `json:"mode,omitempty"`
	Context string          `json:"context,omitempty"`
	Chujian bool            `json:"chujian,omitempty"`
}
type ResumePrompt struct {
	Phase       string       `json:"phase"`
	SkillPrompt *SkillPrompt `json:"skillPrompt"`
}
type SkillPrompt struct {
	Type       string        `json:"type"`
	Source     int           `json:"source"`
	Queue      []int         `json:"queue,omitempty"`
	Bonus      int           `json:"bonus,omitempty"`
	Card       *Card         `json:"card,omitempty"`
	Targets    []int         `json:"targets,omitempty"`
	Original   *Pending      `json:"original,omitempty"`
	Operation  string        `json:"operation,omitempty"`
	Candidate  *int          `json:"candidate"`
	PlayerID   int           `json:"playerId,omitempty"`
	KeepHand   string        `json:"keepHand"`
	KeepEquip  string        `json:"keepEquip"`
	Picks      []int         `json:"-"`
	Selected   []string      `json:"-"`
	Target     *int          `json:"target"`
	Amount     int           `json:"amount,omitempty"`
	BySha      bool          `json:"bySha,omitempty"`
	Max        int           `json:"max,omitempty"`
	User       int           `json:"user,omitempty"`
	Kind       string        `json:"kind,omitempty"`
	When       string        `json:"when,omitempty"`
	Order      []string      `json:"order,omitempty"`
	CardID     string        `json:"cardId"`
	Count      int           `json:"count,omitempty"`
	SelectedID string        `json:"selectedId"`
	Stage      string        `json:"stage,omitempty"`
	End        string        `json:"end"`
	Cards      []*Card       `json:"cards,omitempty"`
	Recipients []int         `json:"recipients,omitempty"`
	Resume     *ResumePrompt `json:"resume,omitempty"`
}

func (p SkillPrompt) MarshalJSON() ([]byte, error) {
	m := map[string]any{"type": p.Type}
	nullable := func(s string) any {
		if s == "" {
			return nil
		}
		return s
	}
	ints := func(xs []int) []int {
		if xs == nil {
			return []int{}
		}
		return xs
	}
	switch p.Type {
	case "lianmou":
		m["source"] = p.Source
		m["queue"] = ints(p.Queue)
		m["bonus"] = p.Bonus
	case "target":
		m["source"] = p.Source
		m["queue"] = ints(p.Queue)
		m["card"] = p.Card
		m["targets"] = ints(p.Targets)
		m["original"] = p.Original
		m["operation"] = p.Operation
		m["candidate"] = p.Candidate
	case "chongyan":
		m["playerId"] = p.PlayerID
		m["keepHand"] = nullable(p.KeepHand)
		m["keepEquip"] = nullable(p.KeepEquip)
	case "fenggong":
		if p.When != "" {
			m["when"] = p.When
		}
		m["source"] = p.Source
		m["picks"] = ints(p.Picks)
	case "shouxi", "jianswap":
		m["target"] = p.Target
		m["source"] = p.Source
		m["amount"] = p.Amount
		m["bySha"] = p.BySha
		if p.Type == "jianswap" {
			m["card"] = p.Card
			m["queue"] = ints(p.Queue)
		}
	case "jianbonus":
		m["source"] = p.Source
		m["target"] = p.Target
	case "guilu":
		m["source"] = p.Source
		m["max"] = p.Max
	case "kaige":
		m["source"] = p.Source
		m["user"] = p.User
		m["target"] = p.Target
		m["kind"] = p.Kind
	case "huomo":
		m["source"] = p.Source
		m["when"] = p.When
		m["target"] = p.Target
		m["picks"] = choose(p.Selected == nil, []string{}, p.Selected)
		if p.Order != nil {
			m["order"] = p.Order
		}
	case "fudi":
		m["source"] = p.Source
		m["cardId"] = nullable(p.CardID)
		m["target"] = p.Target
	case "wanzun":
		m["source"] = p.Source
		m["queue"] = ints(p.Queue)
		m["count"] = p.Count
		m["selectedId"] = nullable(p.SelectedID)
	case "ciyou":
		m["source"] = p.Source
		m["count"] = p.Count
		m["stage"] = p.Stage
		m["end"] = nullable(p.End)
		m["cards"] = choose(p.Cards == nil, []*Card{}, p.Cards)
		m["recipients"] = ints(p.Recipients)
		m["resume"] = p.Resume
	}
	return json.Marshal(m)
}
func (p *SkillPrompt) UnmarshalJSON(b []byte) error {
	type alias SkillPrompt
	var a struct {
		*alias
		Picks json.RawMessage `json:"picks"`
	}
	a.alias = (*alias)(p)
	if err := json.Unmarshal(b, &a); err != nil {
		return err
	}
	if len(a.Picks) > 0 {
		if p.Type == "huomo" {
			return json.Unmarshal(a.Picks, &p.Selected)
		}
		return json.Unmarshal(a.Picks, &p.Picks)
	}
	return nil
}

type TableCard struct {
	Card *Card  `json:"card"`
	From int    `json:"from"`
	Seq  int    `json:"seq"`
	Note string `json:"note"`
}
type LogEntry struct {
	ID    int    `json:"id"`
	Round int    `json:"round"`
	Text  string `json:"text"`
	Tone  string `json:"tone"`
}
type Dying struct {
	Victim int   `json:"victim"`
	Source int   `json:"source"`
	Queue  []int `json:"queue"`
}
type GameResult struct {
	Winners []int  `json:"winners"`
	Title   string `json:"title"`
	Detail  string `json:"detail"`
}
type FxHurt struct {
	PlayerID int `json:"playerId"`
	Key      int `json:"key"`
	Amount   int `json:"amount"`
}
type DrawEvent struct {
	PID   int `json:"pid"`
	Count int `json:"count"`
	Key   int `json:"key"`
}
type Aim struct {
	Source  int   `json:"source"`
	Target  int   `json:"target"`
	Key     int   `json:"key"`
	Targets []int `json:"targets,omitempty"`
}
type DiscardEvent struct {
	PID   int     `json:"pid"`
	Cards []*Card `json:"cards"`
	Key   int     `json:"key"`
}
type TakeRequest struct {
	ID        int               `json:"id"`
	Revision  int               `json:"revision"`
	Source    int               `json:"source"`
	Target    int               `json:"target"`
	Mode      string            `json:"mode"`
	Context   string            `json:"context,omitempty"`
	HandIDs   []string          `json:"handIds"`
	Equipment map[string]string `json:"equipment"`
}
type MoveLocation struct {
	PID  *int   `json:"pid,omitempty"`
	Area string `json:"area"`
}
type CardMove struct {
	ID        int          `json:"id"`
	RequestID int          `json:"requestId,omitempty"`
	Reason    string       `json:"reason"`
	From      MoveLocation `json:"from"`
	To        MoveLocation `json:"to"`
	Card      *Card        `json:"card"`
}
type HuidiState struct {
	Source         int `json:"source"`
	FloodRound     int `json:"floodRound"`
	AftermathRound int `json:"aftermathRound"`
}
type RescueReturn struct {
	Pending     *Pending   `json:"pending"`
	EffectQueue []*Pending `json:"effectQueue"`
}
type Ask struct {
	Present map[string]bool `json:"-"`
	Need    string          `json:"need"`
	Text    string          `json:"text"`
	Mirror  bool            `json:"mirror,omitempty"`
	Weian   int             `json:"weian,omitempty"`
}
type WyqState struct {
	Mode   string   `json:"mode"`
	Cards  []string `json:"cards"`
	From   *int     `json:"from"`
	Target *int     `json:"target"`
}
type State struct {
	Present           map[string]bool `json:"-"`
	Mode              string          `json:"mode"`
	Players           []*Player       `json:"players"`
	Deck              []*Card         `json:"deck"`
	Discard           []*Card         `json:"discard"`
	Turn              int             `json:"turn"`
	FirstTurn         int             `json:"firstTurn"`
	RoundQueue        []int           `json:"roundQueue,omitempty"`
	Round             int             `json:"round"`
	Phase             string          `json:"phase"`
	Pending           *Pending        `json:"pending"`
	EffectQueue       []*Pending      `json:"effectQueue"`
	SkillPrompt       *SkillPrompt    `json:"skillPrompt"`
	Huidi             *HuidiState     `json:"huidi"`
	RescueReturn      *RescueReturn   `json:"rescueReturn"`
	Dying             *Dying          `json:"dying"`
	Ask               *Ask            `json:"ask"`
	ShaUsed           bool            `json:"shaUsed"`
	Table             []TableCard     `json:"table"`
	Seq               int             `json:"seq"`
	SelectedCardID    string          `json:"selectedCardId"`
	SelectedTargets   []int           `json:"selectedTargets"`
	DiscardSel        []string        `json:"discardSel"`
	Log               []LogEntry      `json:"log"`
	LogSeq            int             `json:"logSeq"`
	Hurt              *FxHurt         `json:"hurt"`
	LastDraw          *DrawEvent      `json:"lastDraw"`
	Aim               *Aim            `json:"aim"`
	DiscardFx         *DiscardEvent   `json:"discardFx"`
	TakeRequest       *TakeRequest    `json:"takeRequest"`
	TakeSeq           int             `json:"takeSeq"`
	CardMoves         []CardMove      `json:"cardMoves"`
	CardMoveSeq       int             `json:"cardMoveSeq"`
	AnliuMode         bool            `json:"anliuMode"`
	Wyq               *WyqState       `json:"wyq,omitempty"`
	ShaTimes          int             `json:"shaTimes,omitempty"`
	PrepareAfterDying bool            `json:"prepareAfterDying,omitempty"`
	GuiluAs           string          `json:"guiluAs,omitempty"`
	HuomoFree         string          `json:"huomoFree,omitempty"`
	InkCommit         string          `json:"inkCommit,omitempty"`
	RNG               int64           `json:"rng"`
	Result            *GameResult     `json:"result"`
}

func (s State) MarshalJSON() ([]byte, error) {
	type alias State
	w := struct {
		*alias
		SelectedCardID    *string         `json:"selectedCardId"`
		ShaTimes          *int            `json:"shaTimes,omitempty"`
		PrepareAfterDying *bool           `json:"prepareAfterDying,omitempty"`
		Wyq               json.RawMessage `json:"wyq,omitempty"`
		HuomoFree         json.RawMessage `json:"huomoFree,omitempty"`
		InkCommit         json.RawMessage `json:"inkCommit,omitempty"`
	}{alias: (*alias)(&s)}
	if s.SelectedCardID != "" {
		w.SelectedCardID = &s.SelectedCardID
	}
	if s.ShaTimes != 0 || s.Present["shaTimes"] {
		w.ShaTimes = &s.ShaTimes
	}
	if s.PrepareAfterDying || s.Present["prepareAfterDying"] {
		w.PrepareAfterDying = &s.PrepareAfterDying
	}
	if s.Wyq != nil || s.Present["wyq"] {
		w.Wyq, _ = json.Marshal(s.Wyq)
	}
	w.HuomoFree = nullableStringJSON(s.HuomoFree, s.Present["huomoFree"])
	w.InkCommit = nullableStringJSON(s.InkCommit, s.Present["inkCommit"])
	return json.Marshal(w)
}

type Action struct {
	Type      string      `json:"type"`
	CardID    string      `json:"cardId,omitempty"`
	PlayerID  int         `json:"playerId,omitempty"`
	Target    *int        `json:"target,omitempty"`
	Targets   []int       `json:"targets,omitempty"`
	Anliu     bool        `json:"anliu,omitempty"`
	As        string      `json:"as,omitempty"`
	Pick      int         `json:"pick,omitempty"`
	RequestID int         `json:"requestId,omitempty"`
	Revision  int         `json:"revision,omitempty"`
	Area      string      `json:"area,omitempty"`
	Slot      *int        `json:"slot,omitempty"`
	Config    *GameConfig `json:"config,omitempty"`
	Accept    bool        `json:"accept,omitempty"`
	Operation string      `json:"operation,omitempty"`
	End       string      `json:"end,omitempty"`
	Index     int         `json:"index,omitempty"`
	Direction int         `json:"direction,omitempty"`
	TargetID  string      `json:"targetId,omitempty"`
	Mode      string      `json:"mode,omitempty"`
	Judge     bool        `json:"judge,omitempty"`
	Use       bool        `json:"use,omitempty"`
	CardIDs   []string    `json:"cardIds,omitempty"`
	From      int         `json:"from,omitempty"`
	X         int         `json:"x,omitempty"`
	Dir       int         `json:"dir,omitempty"`
}
type Usability struct {
	OK     bool   `json:"ok"`
	Reason string `json:"reason,omitempty"`
}
type Engine struct {
	salonCatalog *current.Catalog
	Catalog      []content.Character
	Resolved     map[string]*content.Character
}

func NewEngine(chars []content.Character) *Engine {
	b, _ := json.Marshal(chars)
	var out []content.Character
	_ = json.Unmarshal(b, &out)
	return &Engine{Catalog: out}
}
func cloneState(s *State) *State {
	b, _ := json.Marshal(s)
	var n State
	_ = json.Unmarshal(b, &n)
	return &n
}
func intp(x int) *int { return &x }
func includes[T comparable](xs []T, v T) bool {
	for _, x := range xs {
		if x == v {
			return true
		}
	}
	return false
}
func filter[T any](xs []T, f func(T) bool) []T {
	o := make([]T, 0, len(xs))
	for _, x := range xs {
		if f(x) {
			o = append(o, x)
		}
	}
	return o
}
func find[T any](xs []T, f func(T) bool) (z T) {
	for _, x := range xs {
		if f(x) {
			return x
		}
	}
	return
}
func indexOf[T comparable](xs []T, v T) int {
	for i, x := range xs {
		if x == v {
			return i
		}
	}
	return -1
}
func choose[T any](b bool, a, c T) T {
	if b {
		return a
	}
	return c
}

// Presence tracks optional JS object fields independently from their zero value.
// This is required at the compatibility boundary (false, null and absent differ).
func jsonPresence(b []byte) map[string]bool {
	var fields map[string]json.RawMessage
	_ = json.Unmarshal(b, &fields)
	out := map[string]bool{}
	for k := range fields {
		out[k] = true
	}
	return out
}
func mark(p *map[string]bool, keys ...string) {
	// Value copies model TS object spreads. Their presence maps must therefore
	// be copy-on-write too, or revealing a copied card mutates historical moves.
	out := make(map[string]bool, len(*p)+len(keys))
	for k, v := range *p {
		out[k] = v
	}
	for _, k := range keys {
		out[k] = true
	}
	*p = out
}
func (p *Player) mark(keys ...string)  { mark(&p.Present, keys...) }
func (s *State) mark(keys ...string)   { mark(&s.Present, keys...) }
func (p *Pending) mark(keys ...string) { mark(&p.Present, keys...) }
func (c *Card) mark(keys ...string)    { mark(&c.Present, keys...) }
func (c *Card) UnmarshalJSON(b []byte) error {
	type plain Card
	var x plain
	if err := json.Unmarshal(b, &x); err != nil {
		return err
	}
	*c = Card(x)
	c.Present = jsonPresence(b)
	return nil
}
func (c Card) MarshalJSON() ([]byte, error) {
	type plain Card
	return json.Marshal(struct {
		*plain
		Ink       *bool `json:"ink,omitempty"`
		Virtual   *bool `json:"virtual,omitempty"`
		Converted *bool `json:"converted,omitempty"`
	}{(*plain)(&c), optionalBool(c.Ink, c.Present["ink"]), optionalBool(c.Virtual, c.Present["virtual"]), optionalBool(c.Converted, c.Present["converted"])})
}
func (p *Player) UnmarshalJSON(b []byte) error {
	type plain Player
	var x plain
	if err := json.Unmarshal(b, &x); err != nil {
		return err
	}
	*p = Player(x)
	p.Present = jsonPresence(b)
	return nil
}
func (p Player) MarshalJSON() ([]byte, error) {
	type plain Player
	w := struct {
		*plain
		Role            *string         `json:"role"`
		ModePrepareDone *bool           `json:"modePrepareDone,omitempty"`
		NormalDraws     *int            `json:"normalDraws,omitempty"`
		ChujianUsed     *bool           `json:"chujianUsed,omitempty"`
		HuomoPrep       *bool           `json:"huomoPrep,omitempty"`
		HuomoPlay       *bool           `json:"huomoPlay,omitempty"`
		BangzhuUsed     *bool           `json:"bangzhuUsed,omitempty"`
		ZhijianDone     json.RawMessage `json:"zhijianDone,omitempty"`
		Jian            json.RawMessage `json:"jian,omitempty"`
		Fudi            json.RawMessage `json:"fudi,omitempty"`
	}{plain: (*plain)(&p)}
	if p.Role != "" {
		w.Role = &p.Role
	}
	w.ModePrepareDone = optionalBool(p.ModePrepareDone, p.Present["modePrepareDone"])
	if p.NormalDraws != 0 || p.Present["normalDraws"] {
		w.NormalDraws = &p.NormalDraws
	}
	w.ChujianUsed = optionalBool(p.ChujianUsed, p.Present["chujianUsed"])
	w.HuomoPrep = optionalBool(p.HuomoPrep, p.Present["huomoPrep"])
	w.HuomoPlay = optionalBool(p.HuomoPlay, p.Present["huomoPlay"])
	w.BangzhuUsed = optionalBool(p.BangzhuUsed, p.Present["bangzhuUsed"])
	if len(p.ZhijianDone) > 0 || p.Present["zhijianDone"] {
		w.ZhijianDone, _ = json.Marshal(p.ZhijianDone)
	}
	if len(p.Jian) > 0 || p.Present["jian"] {
		w.Jian, _ = json.Marshal(p.Jian)
	}
	if len(p.Fudi) > 0 || p.Present["fudi"] {
		w.Fudi, _ = json.Marshal(p.Fudi)
	}
	return json.Marshal(w)
}
func (p *Pending) UnmarshalJSON(b []byte) error {
	type plain Pending
	var x plain
	if err := json.Unmarshal(b, &x); err != nil {
		return err
	}
	*p = Pending(x)
	p.Present = jsonPresence(b)
	return nil
}
func (p Pending) MarshalJSON() ([]byte, error) {
	m := map[string]any{"type": p.Type, "source": p.Source}
	switch p.Type {
	case "sha":
		m["target"] = p.Target
		m["dmg"] = p.Dmg
		m["black"] = p.Black
	case "shan", "rescue":
		m["target"] = p.Target
	case "tao", "jiu", "wuzhong":
		if p.Present["target"] || p.Target != 0 {
			m["target"] = p.Target
		}
	case "aoe":
		m["kind"] = p.Kind
		m["queue"] = choose(p.Queue == nil, []int{}, p.Queue)
	case "duel":
		m["target"] = p.Target
		m["cur"] = p.Cur
	case "take":
		m["target"] = p.Target
		m["mode"] = p.Mode
		if p.Context != "" {
			m["context"] = p.Context
		}
	case "ansha":
		m["target"] = p.Target
		if p.Chujian || p.Present["chujian"] {
			m["chujian"] = p.Chujian
		}
	}
	return json.Marshal(m)
}
func (s *State) UnmarshalJSON(b []byte) error {
	type plain State
	var x plain
	if err := json.Unmarshal(b, &x); err != nil {
		return err
	}
	*s = State(x)
	s.Present = jsonPresence(b)
	return nil
}
func (a Action) MarshalJSON() ([]byte, error) {
	type plain Action
	b, _ := json.Marshal(plain(a))
	var m map[string]any
	_ = json.Unmarshal(b, &m)
	if includes([]string{"TOGGLE_TARGET", "AI_PLAY", "USE_HUIDI", "SKILL_SELECT", "USE_WANZUN", "AI_ZHIJIAN", "AI_CHUJIAN", "BANGZHU", "FUDI_TARGET", "HUOMO_START", "HUOMO_TARGET", "INK_REVEAL"}, a.Type) {
		m["playerId"] = a.PlayerID
	}
	if a.Type == "AI_CHUJIAN" {
		m["from"] = a.From
	}
	return json.Marshal(m)
}
func (w *WangjwState) mark(keys ...string) { mark(&w.Present, keys...) }
func (w *WangjwState) UnmarshalJSON(b []byte) error {
	type plain WangjwState
	var x plain
	if err := json.Unmarshal(b, &x); err != nil {
		return err
	}
	*w = WangjwState(x)
	w.Present = jsonPresence(b)
	return nil
}
func (w WangjwState) MarshalJSON() ([]byte, error) {
	type plain WangjwState
	b, _ := json.Marshal(plain(w))
	var m map[string]any
	_ = json.Unmarshal(b, &m)
	if w.Present["hitThisTurn"] {
		m["hitThisTurn"] = w.HitThisTurn
	}
	return json.Marshal(m)
}
func (a *Ask) mark(keys ...string) { mark(&a.Present, keys...) }
func (a *Ask) UnmarshalJSON(b []byte) error {
	type plain Ask
	var x plain
	if err := json.Unmarshal(b, &x); err != nil {
		return err
	}
	*a = Ask(x)
	a.Present = jsonPresence(b)
	return nil
}
func (a Ask) MarshalJSON() ([]byte, error) {
	type plain Ask
	b, _ := json.Marshal(plain(a))
	var m map[string]any
	_ = json.Unmarshal(b, &m)
	if a.Present["mirror"] {
		m["mirror"] = a.Mirror
	}
	if a.Present["weian"] {
		m["weian"] = a.Weian
	}
	return json.Marshal(m)
}
func optionalBool(v bool, present bool) *bool {
	if v || present {
		return &v
	}
	return nil
}
func nullableStringJSON(v string, present bool) json.RawMessage {
	if v != "" {
		b, _ := json.Marshal(v)
		return b
	}
	if present {
		return json.RawMessage("null")
	}
	return nil
}
