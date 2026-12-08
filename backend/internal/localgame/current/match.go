package current

import (
	"bytes"
	"crypto/rand"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"reflect"
	"strings"
)

// Saved matches only contain the authoritative record. Views are produced afresh per seat.
type Match struct{ state *record }

// jsonb reorders object keys. Store the private rules snapshot as ordered JSON text
// inside the room envelope so a restart preserves equipment and decision order.
func (m Match) MarshalJSON() ([]byte, error) {
	state, err := encodeValue(m.state)
	if err != nil {
		return nil, err
	}
	return json.Marshal(string(state))
}
func (m *Match) UnmarshalJSON(b []byte) error {
	b = bytes.TrimSpace(b)
	if len(b) > 0 && b[0] == '"' {
		var ordered string
		if err := json.Unmarshal(b, &ordered); err != nil {
			return err
		}
		b = []byte(ordered)
	}
	v, e := readValue(json.NewDecoder(bytes.NewReader(b)))
	if e != nil {
		return e
	}
	var ok bool
	m.state, ok = v.(*record)
	if !ok {
		return errors.New("缺少对局快照")
	}
	if v := field(m.state, "packRuntimeVersion"); !missing(v) && v != float64(PackageRuntimeVersion) {
		return errors.New("此存档需要兼容的角色包运行时")
	}
	// Client-only reconciliation facts never belong to an authoritative match.
	delField(m.state, "viewerAttackRange")
	for _, player := range items(field(m.state, "players")) {
		lp := field(player, "lp")
		if truth(field(lp, "awakened")) && truth(field(lp, "xigu")) {
			setField(lp, "xigu", false)
		}
	}
	m.state = restoreDuelState(resumeLegacyFenggong(m.state)).(*record)
	return nil
}
func fromWire(x any) V {
	b, e := json.Marshal(x)
	if e != nil {
		panic(e)
	}
	v, e := readValue(json.NewDecoder(bytes.NewReader(b)))
	if e != nil {
		panic(e)
	}
	return v
}
func guard(err *error) {
	if x := recover(); x != nil {
		*err = fmt.Errorf("牌局请求无效：%v", x)
	}
}
func NewMatch(mode string, seed int, chars, roles []string, humans []int) (match *Match, err error) {
	return NewMatchWithCatalog(mode, seed, chars, roles, humans, nil, nil)
}

func NewMatchWithCatalog(mode string, seed int, chars, roles []string, humans []int, roster, base json.RawMessage) (match *Match, err error) {
	defer guard(&err)
	var pool V = modePool()
	config := map[string]any{"mode": mode, "seed": seed, "chars": chars, "roles": roles, "humanIds": humans, "humanSeat": 1, "openingMulligan": true}
	if len(roster) > 0 {
		c, e := NewCatalog(roster)
		if e != nil {
			return nil, e
		}
		rows := c.resolve(mode, "online")
		pool = catalogIDs(rows)
		config["packRoster"] = plain(rows)
		config["packCatalogId"] = c.id
		config["packRulesDigest"] = c.digest
	}
	if len(base) > 0 {
		if e := ValidateBaseRules(base); e != nil {
			return nil, e
		}
		config["baseRules"] = base
	}
	capacity := Capacity(mode)
	if capacity == 0 || len(chars) != capacity {
		return nil, errors.New("人数和模式不符")
	}
	seen := map[string]bool{}
	for _, id := range chars {
		if seen[id] || !truth(method(pool, "includes", id)) {
			return nil, errors.New("角色无效或重复")
		}
		seen[id] = true
	}
	state := newGame(fromWire(config), true).(*record)
	return &Match{state}, nil
}

// Each card batch is freshly allocated by the deck recipe or by a declared
// opening addition. Assign public-safe IDs before a choice can reference a card.
func initializeCardIDs(cards V, privateIDs bool) V {
	if !privateIDs {
		return cards
	}
	for _, card := range items(cards) {
		var token [16]byte
		if _, err := rand.Read(token[:]); err != nil {
			panic(err)
		}
		setField(card, "id", hex.EncodeToString(token[:]))
	}
	return cards
}
func Capacity(mode string) int {
	p := modeProfile(standardBase, mode)
	if field(p, "family") == "practice" || missing(p) {
		return 0
	}
	return idx(field(p, "count"))
}
func (m *Match) Phase() string { return str(field(m.state, "phase")) }
func (m *Match) Owner() int {
	v := decisionOwner(m.state)
	if v == nil || missing(v) {
		return -1
	}
	return idx(v)
}
func (m *Match) Turn() int  { return idx(field(m.state, "turn")) }
func (m *Match) Round() int { return idx(field(m.state, "round")) }
func (m *Match) Player(seat int, key string) V {
	return plain(field(field(field(m.state, "players"), seat), key))
}
func (m *Match) PlayerView(seat int) any {
	view := plain(playerView(m.state, float64(seat))).(map[string]any)
	// Older room clients interpret unknown board cue kinds as an aftermath event.
	// Partition only the projected history, preserving private state and cue IDs.
	cues, _ := view["boardCues"].([]any)
	board := cues[:0]
	var skills []any
	for _, cue := range cues {
		event, _ := cue.(map[string]any)
		switch event["kind"] {
		case "skill-voice", "skill-activation":
			skills = append(skills, cue)
		default:
			board = append(board, cue)
		}
	}
	if len(skills) != 0 {
		view["boardCues"], view["skillCues"] = board, skills
	}
	return view
}
func (m *Match) Clock() map[string]any {
	r, _ := plain(timedDecision(m.state)).(map[string]any)
	return r
}
func (m *Match) ResultTitle() string { return str(field(field(m.state, "result"), "title")) }
func (m *Match) setActor(seat int) *record {
	return object(spread{m.state}, pair{"viewerId", float64(seat)})
}

// LocalSelection holds only the inputs a player could have selected on this turn.
type LocalSelection struct {
	CardID  string `json:"cardId"`
	Targets []int  `json:"targets"`
}

func (s *LocalSelection) UnmarshalJSON(data []byte) error {
	// Decoding directly into []int would turn a JSON null target into seat 0.
	var wire struct {
		CardID  string `json:"cardId"`
		Targets []*int `json:"targets"`
	}
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&wire); err != nil {
		return err
	}
	if wire.Targets == nil {
		return errors.New("缺少目标数组")
	}
	targets := make([]int, len(wire.Targets))
	for i, target := range wire.Targets {
		if target == nil {
			return errors.New("目标座位无效")
		}
		targets[i] = *target
	}
	*s = LocalSelection{wire.CardID, targets}
	return nil
}

func (m *Match) CanSelectLocally(seat int) bool {
	if m.Phase() != "play" || m.Turn() != seat || m.Owner() != seat ||
		!truth(field(field(field(m.state, "players"), seat), "isHuman")) {
		return false
	}
	for _, key := range []string{"selectedCardId", "wyq", "juntongMode", "inkCommit", "inkDeclare", "huomoFree", "ask", "skillPrompt", "pending", "takeRequest", "dying", "wuxie"} {
		if truth(field(m.state, key)) {
			return false
		}
	}
	return len(items(field(m.state, "selectedTargets"))) == 0 && !truth(guiluActive(m.state, float64(seat)))
}

// ActWithSelection applies the same rules as successive clicks, publishing only the final state.
func (m *Match) ActWithSelection(seat int, raw json.RawMessage, selection *LocalSelection) (err error) {
	if selection == nil {
		return m.Act(seat, raw)
	}
	defer guard(&err)
	if !m.CanSelectLocally(seat) {
		return errors.New("当前窗口不能提交本地选牌")
	}
	seats := len(items(field(m.state, "players")))
	if selection.Targets == nil || len(selection.Targets) > seats || selection.CardID == "" ||
		len(selection.CardID) > 512 || !truth(playableCard(m.state, float64(seat), selection.CardID)) {
		return errors.New("选择的牌或目标无效")
	}
	draft := Match{clone(m.state).(*record)}
	draft.state = reducer(draft.setActor(seat), object(pair{"type", "SELECT_CARD"}, pair{"cardId", selection.CardID})).(*record)
	for i, target := range selection.Targets {
		if target < 0 || target >= seats {
			return errors.New("目标越界")
		}
		next := reducer(draft.state, object(pair{"type", "TOGGLE_TARGET"}, pair{"playerId", float64(target)})).(*record)
		// The interactive reducer can ignore, deselect or replace a target. An atomic
		// request must instead reconstruct the exact requested targets in order.
		targets := items(field(next, "selectedTargets"))
		if len(targets) != i+1 || targets[i] != float64(target) {
			return errors.New("选择的目标不合法或重复")
		}
		draft.state = next
	}
	if err := draft.Act(seat, raw); err != nil {
		return err
	}
	m.state = draft.state
	return nil
}

//go:embed actions.json
var actionJSON []byte

type schema struct {
	Type       string
	Const      json.RawMessage
	AnyOf      []schema
	Items      *schema
	Properties map[string]schema
	Required   []string
}

var schemas = func() map[string]schema {
	var m map[string]schema
	if err := json.Unmarshal(actionJSON, &m); err != nil {
		panic(err)
	}
	return m
}()

func (s schema) accepts(v V) bool {
	if s.Const != nil {
		var c any
		if json.Unmarshal(s.Const, &c) != nil {
			return false
		}
		return c == v
	}
	if len(s.AnyOf) > 0 {
		for _, c := range s.AnyOf {
			if c.accepts(v) {
				return true
			}
		}
		return false
	}
	switch s.Type {
	case "number":
		n, ok := v.(float64)
		return ok && math.Trunc(n) == n && math.Abs(n) <= 1e6
	case "null":
		return v == nil
	case "boolean":
		_, ok := v.(bool)
		return ok
	case "string":
		x, ok := v.(string)
		return ok && len(x) <= 512
	case "object":
		o, ok := v.(*record)
		if !ok {
			return false
		}
		for _, k := range s.Required {
			if missing(field(o, k)) {
				return false
			}
		}
		for k, x := range o.data {
			rule, ok := s.Properties[k]
			if !ok || !rule.accepts(x) {
				return false
			}
		}
		return true
	case "array":
		xs, ok := v.(*list)
		if !ok || len(xs.values) > 128 || s.Items == nil {
			return false
		}
		for _, x := range xs.values {
			if !s.Items.accepts(x) {
				return false
			}
		}
		return true
	}
	return false
}
func (m *Match) Act(seat int, raw json.RawMessage) (err error) {
	defer guard(&err)
	a, e := readValue(json.NewDecoder(bytes.NewReader(raw)))
	if e != nil {
		return e
	}
	t := str(field(a, "type"))
	rule, ok := schemas[t]
	if !ok || !rule.accepts(a) {
		return errors.New("操作参数不合法")
	}
	n := len(items(field(m.state, "players")))
	for _, key := range []string{"playerId", "target", "from"} {
		if v := field(a, key); !missing(v) && (idx(v) < 0 || idx(v) >= n) {
			return errors.New("座位越界")
		}
	}
	for _, v := range items(field(a, "targets")) {
		if idx(v) < 0 || idx(v) >= n {
			return errors.New("目标越界")
		}
	}
	if !truth(allowedAction(m.state, float64(seat), a)) {
		return errors.New("非当前席位或决策窗口")
	}
	if t == "BANGZHU" && (!missing(field(a, "cardId")) || !missing(field(a, "targets"))) || t == "USE_WANZUN" && !missing(field(a, "targets")) {
		return errors.New("请先选择目标")
	}
	base := m.setActor(seat)
	next := reducer(base, a).(*record)
	if next == base || reflect.DeepEqual(plain(next), plain(base)) {
		return errors.New("当前不可执行此操作")
	}
	m.state = next
	return nil
}

// Advance takes a single timed choice or automatic step so clients see every resolution.
func (m *Match) Advance(expired bool, departed []bool) (changed bool, err error) {
	defer guard(&err)
	if m.Phase() == "over" {
		return false, nil
	}
	owner := m.Owner()
	for seat, left := range departed {
		if !left || m.Player(seat, "isHuman") != true {
			continue
		}
		if truth(method(field(field(m.state, "mulligan"), "queue"), "includes", float64(seat))) {
			continue
		}
		if owner != seat || m.Phase() == "play" && !truth(field(m.state, "inkCommit")) {
			if owner == seat && m.Phase() == "play" {
				for _, k := range []string{"selectedCardId", "inkDeclare", "wyq"} {
					setField(m.state, k, nil)
				}
				setField(m.state, "selectedTargets", array())
				setField(m.state, "juntongMode", false)
			}
			setField(field(field(m.state, "players"), seat), "isHuman", false)
			changed = true
		}
	}
	var action V
	if m.Phase() == "resolving" {
		action = object(pair{"type", "RESOLVE"})
	} else if m.Phase() == "play" && m.Player(m.Turn(), "isHuman") == false {
		action = aiDecide(m.state)
		if !truth(action) {
			action = object(pair{"type", "END_TURN"})
		}
	} else if owner >= 0 && (expired || owner < len(departed) && departed[owner]) {
		action = defaultDecision(m.setActor(owner), float64(owner))
	}
	if truth(action) {
		if owner < 0 {
			owner = m.Turn()
		}
		m.state = reducer(m.setActor(owner), action).(*record)
		changed = true
	}
	return changed, nil
}
func (m *Match) Surrender(team string) {
	winners := array()
	enemy := ""
	for _, p := range items(field(m.state, "players")) {
		if str(field(p, "team")) != team {
			winners.values = append(winners.values, field(p, "id"))
			enemy = str(field(p, "team"))
		}
	}
	m.state = object(spread{m.state}, pair{"phase", "over"}, pair{"mulligan", undef}, pair{"pending", nil}, pair{"ask", nil}, pair{"dying", nil}, pair{"skillPrompt", nil}, pair{"wuxie", nil}, pair{"takeRequest", nil}, pair{"effectQueue", array()}, pair{"result", object(pair{"winners", winners}, pair{"title", str(field(vTEAM_NAMES, enemy)) + "获胜"}, pair{"detail", str(field(vTEAM_NAMES, team)) + "投降，本局结束。"})})
	m.state = clearCombat(m.state).(*record)
}
func Draft(mode string, seed int, pools ...[]string) (roles []string, order []int, plan any) {
	if strings.HasPrefix(mode, "identity") {
		for _, x := range items(field(rollIdentity(float64(seed), mode), "roles")) {
			roles = append(roles, str(x))
		}
		first := 0
		for i, r := range roles {
			if r == "commander" {
				first = i
			}
		}
		for i := range roles {
			order = append(order, (first+i)%len(roles))
		}
		return
	}
	var pool V = undef
	if len(pools) > 0 && pools[0] != nil {
		pool = fromWire(pools[0])
	}
	p := createDraft(mode, float64(seed), undef, pool)
	for _, x := range items(field(p, "order")) {
		order = append(order, idx(x)-1)
	}
	return nil, order, plain(p)
}
func Options(mode string, seed, seat int, picks map[int]string, plan any, pools ...[]string) []string {
	var v V
	if strings.HasPrefix(mode, "identity") {
		used := array()
		for _, p := range picks {
			used.values = append(used.values, p)
		}
		pool := modePool()
		if len(pools) > 0 && pools[0] != nil {
			pool = fromWire(pools[0])
		}
		v = candidates(pool, used, float64(3), float64(seed+seat*31+13))
	} else {
		p := object()
		for i, k := range picks {
			setField(p, i+1, k)
		}
		v = draftCandidates(fromWire(plan), p, float64(seat+1))
	}
	out := []string{}
	for _, x := range items(v) {
		out = append(out, str(x))
	}
	return out
}
