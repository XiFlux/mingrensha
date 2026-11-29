// Package salonroom serves short-lived invitation tables, including offline Windows hosts.
package salonroom

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"math/big"
	"mingrensha/backend/internal/localgame/current"
	"slices"
	"time"
)

func token(n int) string {
	b := make([]byte, n)
	if _, e := rand.Read(b); e != nil {
		panic(e)
	}
	return hex.EncodeToString(b)
}
func seed() int {
	v, e := rand.Int(rand.Reader, big.NewInt(2147483645))
	if e != nil {
		panic(e)
	}
	return int(v.Int64()) + 1
}

type member struct {
	ID                        int
	Name, Token               string
	Bot, Left, Ready, Offline bool
	Seen                      time.Time
}
type clock struct {
	ID       int    `json:"id"`
	Actor    int    `json:"actor"`
	Kind     string `json:"kind"`
	Shared   bool   `json:"shared"`
	Started  int64  `json:"startedAt"`
	Duration int64  `json:"durationMs"`
}
type room struct {
	code, mode, phase          string
	members                    []*member
	host, version, match, seed int
	roles                      []string
	order                      []int
	plan                       any
	picks                      map[int]string
	state                      *current.Match
	votes                      map[int]bool
	clockKey                   string
	clock                      *clock
	touched, next              time.Time
}
type command struct {
	Command        string
	Ready, Vote    *bool
	Version, Match *int
	CharID         string
	Action         json.RawMessage
}

var bad = errors.New("当前不能操作")
var stale = errors.New("牌局已更新")
var forbidden = errors.New("尚未轮到你或权限不足")

func (r *room) add(name string, now time.Time) *member {
	m := &member{ID: len(r.members), Name: name, Token: token(32), Seen: now}
	r.members = append(r.members, m)
	return m
}
func (r *room) drafting() int {
	for _, s := range r.order {
		if r.picks[s] == "" {
			return s
		}
	}
	return -1
}
func (r *room) options(seat int) []string {
	return current.Options(r.mode, r.seed, seat, r.picks, r.plan)
}
func (r *room) fillDraft(now time.Time) error {
	for {
		seat := r.drafting()
		if seat < 0 {
			break
		}
		if !r.members[seat].Bot {
			return nil
		}
		r.picks[seat] = r.options(seat)[0]
	}
	chars := make([]string, len(r.members))
	humans := []int{}
	for _, m := range r.members {
		chars[m.ID] = r.picks[m.ID]
		if !m.Bot {
			humans = append(humans, m.ID)
		}
	}
	state, err := current.NewMatch(r.mode, r.seed, chars, r.roles, humans)
	if err != nil {
		return err
	}
	r.state = state
	r.phase = "game"
	r.next = now.Add(650 * time.Millisecond)
	return nil
}
func (r *room) syncClock(now time.Time) {
	key, kind, seat, shared := "", "", -1, false
	if r.phase == "draft" {
		seat = r.drafting()
		key = "draft/" + string(rune('0'+seat))
		kind = "draft"
	} else if r.state != nil {
		if c := r.state.Clock(); c != nil {
			seat = int(c["actor"].(float64))
			key = c["key"].(string)
			kind = c["kind"].(string)
			shared, _ = c["shared"].(bool)
		}
	}
	if key == r.clockKey {
		if r.clock != nil {
			r.clock.Actor = seat
		}
		return
	}
	r.clockKey = key
	r.clock = nil
	if seat >= 0 {
		ms := int64(20000)
		switch kind {
		case "play":
			ms = 45000
		case "draft":
			ms = 30000
		case "respond", "dying":
			ms = 15000
		}
		r.clock = &clock{r.version, seat, kind, shared, now.UnixMilli(), ms}
	}
}
func (r *room) expired(now time.Time) bool {
	return r.clock != nil && now.UnixMilli() >= r.clock.Started+r.clock.Duration
}
func (r *room) voters(seat int) []int {
	out := []int{}
	if r.state == nil || r.state.Phase() == "over" {
		return out
	}
	team := r.state.Player(seat, "team")
	if team == nil {
		return out
	}
	for _, m := range r.members {
		if !m.Bot && !m.Left && r.state.Player(m.ID, "alive") == true && r.state.Player(m.ID, "team") == team {
			out = append(out, m.ID)
		}
	}
	return out
}
func (r *room) settle() {
	for id := range r.votes {
		eligible := r.voters(id)
		if len(eligible) == 0 {
			continue
		}
		all := true
		for _, s := range eligible {
			all = all && r.votes[s]
		}
		if all {
			r.state.Surrender(r.state.Player(id, "team").(string))
			clear(r.votes)
			return
		}
	}
}
func (r *room) step(now time.Time) error {
	expired := r.expired(now)
	if r.phase == "draft" && expired {
		s := r.drafting()
		r.picks[s] = r.options(s)[0]
		if err := r.fillDraft(now); err != nil {
			return err
		}
	} else {
		if r.state == nil || now.Before(r.next) {
			return nil
		}
		left := make([]bool, len(r.members))
		for _, m := range r.members {
			left[m.ID] = m.Left
		}
		changed, e := r.state.Advance(expired, left)
		if e != nil {
			return e
		}
		if !changed {
			return nil
		}
		r.next = now.Add(650 * time.Millisecond)
	}
	r.settle()
	r.version++
	r.syncClock(now)
	return nil
}
func (r *room) act(m *member, c command, now time.Time) error {
	if m.Left {
		return forbidden
	}
	departure := c.Command == "leave"
	if departure && r.state != nil && r.state.Phase() != "over" {
		c.Command = "escape"
	}
	same := (c.Command == "escape" || c.Command == "surrender") && c.Match != nil && *c.Match == r.match
	if !departure && !same && (c.Version == nil || *c.Version != r.version) {
		return stale
	}
	if (c.Command == "action" || c.Command == "pick") && r.expired(now) {
		if err := r.step(now); err != nil {
			return err
		}
		return stale
	}
	switch c.Command {
	case "ready":
		if r.phase != "lobby" || c.Ready == nil {
			return bad
		}
		m.Ready = *c.Ready
	case "bots", "removeBot":
		if m.ID != r.host || r.phase != "lobby" {
			return forbidden
		}
		if c.Command == "removeBot" {
			if !r.members[len(r.members)-1].Bot {
				return bad
			}
			r.members = r.members[:len(r.members)-1]
		} else {
			for len(r.members) < current.Capacity(r.mode) {
				id := len(r.members)
				r.members = append(r.members, &member{ID: id, Name: "电脑 " + string(rune('1'+id)), Bot: true, Ready: true, Seen: now})
			}
		}
	case "start":
		if m.ID != r.host || r.phase != "lobby" || len(r.members) != current.Capacity(r.mode) {
			return forbidden
		}
		for _, p := range r.members {
			if !p.Ready || !p.Bot && now.Sub(p.Seen) > 15*time.Second {
				return bad
			}
		}
		r.seed = seed()
		r.roles, r.order, r.plan = current.Draft(r.mode, r.seed)
		r.phase = "draft"
		r.match++
		r.picks = map[int]string{}
		r.votes = map[int]bool{}
		if e := r.fillDraft(now); e != nil {
			return e
		}
	case "pick":
		if r.phase != "draft" || r.drafting() != m.ID || !slices.Contains(r.options(m.ID), c.CharID) {
			return forbidden
		}
		r.picks[m.ID] = c.CharID
		if e := r.fillDraft(now); e != nil {
			return e
		}
	case "action":
		if r.state == nil || r.phase != "game" {
			return bad
		}
		if e := r.state.Act(m.ID, c.Action); e != nil {
			return e
		}
		r.next = now.Add(650 * time.Millisecond)
	case "surrender":
		if r.state == nil || r.state.Phase() == "over" || c.Vote == nil || !slices.Contains(r.voters(m.ID), m.ID) {
			return bad
		}
		if *c.Vote {
			r.votes[m.ID] = true
		} else {
			delete(r.votes, m.ID)
		}
	case "escape", "leave":
		if c.Command == "escape" && (r.state == nil || r.state.Phase() == "over") {
			return bad
		}
		m.Token = ""
		m.Left = true
		m.Bot = true
		m.Ready = false
		delete(r.votes, m.ID)
		if m.ID == r.host {
			r.host = -1
			for _, p := range r.members {
				if !p.Bot && !p.Left {
					r.host = p.ID
					break
				}
			}
		}
		if r.state == nil {
			r.reset()
		}
		r.next = now
	case "rematch":
		if m.ID != r.host || r.state == nil || r.state.Phase() != "over" {
			return bad
		}
		r.reset()
	default:
		return bad
	}
	r.settle()
	r.version++
	r.touched = now
	r.syncClock(now)
	return nil
}
func (r *room) reset() {
	var kept []*member
	r.host = -1
	for _, p := range r.members {
		if p.Left {
			continue
		}
		p.ID = len(kept)
		p.Ready = p.Bot
		if !p.Bot && r.host < 0 {
			r.host = p.ID
		}
		kept = append(kept, p)
	}
	r.members = kept
	r.phase = "lobby"
	r.picks = map[int]string{}
	r.state = nil
	r.order = nil
	r.roles = nil
	r.plan = nil
	r.votes = nil
}
func optionalSeat(s int) any {
	if s < 0 {
		return nil
	}
	return s
}
func (r *room) view(m *member, now time.Time) any {
	members := []any{}
	for _, p := range r.members {
		var ch any
		if v := r.picks[p.ID]; v != "" {
			ch = v
		}
		members = append(members, map[string]any{"id": p.ID, "name": p.Name, "bot": p.Bot, "left": p.Left, "ready": p.Ready, "connected": !p.Left && (p.Bot || now.Sub(p.Seen) <= 15*time.Second), "charId": ch})
	}
	var state, draft any
	owner := -1
	if r.phase == "draft" {
		s := r.drafting()
		choices := []string{}
		if s == m.ID {
			choices = r.options(s)
		}
		var role any
		if len(r.roles) > m.ID {
			role = r.roles[m.ID]
		}
		draft = map[string]any{"seat": s, "candidates": choices, "role": role, "commander": optionalSeat(slices.Index(r.roles, "commander"))}
	}
	if r.state != nil {
		state = r.state.PlayerView(m.ID)
		owner = r.state.Owner()
	}
	eligible := r.voters(m.ID)
	n := 0
	for _, s := range eligible {
		if r.votes[s] {
			n++
		}
	}
	return map[string]any{"code": r.code, "mode": r.mode, "phase": r.phase, "version": r.version, "you": m.ID, "host": r.host, "capacity": current.Capacity(r.mode), "members": members, "draft": draft, "state": state, "actor": optionalSeat(owner), "canAct": owner == m.ID, "match": r.match, "clock": r.clock, "surrender": map[string]any{"required": len(eligible), "votes": n, "mine": r.votes[m.ID], "eligible": slices.Contains(eligible, m.ID)}, "serverTime": now.UnixMilli(), "openingProtection": false}
}
