package current

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"mingrensha/backend/internal/basepack"
	"mingrensha/backend/internal/content"
)

// A trial always starts with a new detached match. The workbench has no way
// to name a live room, load a player save, or install these fixtures on either.
type TrialConfig struct {
	Mode       string     `json:"mode"`
	Platform   string     `json:"platform"`
	Seed       int        `json:"seed"`
	Characters []string   `json:"characters"`
	Play       *TrialPlay `json:"play,omitempty"`
}
type TrialPlay struct {
	Hands   [][]string `json:"hands"`
	Health  []*int     `json:"health,omitempty"`
	Targets []int      `json:"targets"`
}
type TrialCard struct {
	Kind string `json:"kind"`
	Suit string `json:"suit"`
	Rank int    `json:"rank"`
}
type TrialSeat struct {
	ID    string      `json:"id"`
	Name  string      `json:"name"`
	HP    int         `json:"hp"`
	MaxHP int         `json:"maxHp"`
	Hand  []TrialCard `json:"hand"`
}
type TrialResult struct {
	Players     []TrialSeat `json:"players"`
	Deck        []TrialCard `json:"deck"`
	Log         []string    `json:"log"`
	Responders  []int       `json:"responders"`
	Phase       string      `json:"phase"`
	RulesDigest string      `json:"rulesDigest"`
}

func RunDraftTrial(ctx context.Context, doc content.Document, cfg TrialConfig) (out TrialResult, err error) {
	defer guard(&err)
	n := Capacity(cfg.Mode)
	if n == 0 || !basepack.SupportsMode(cfg.Platform, cfg.Mode) || cfg.Seed < 1 || cfg.Seed > 1<<30 {
		return out, errors.New("请选择支持的模式、入口及有效种子")
	}
	rows := doc.SalonCharacters
	if rows == nil {
		rows = content.BuiltinSalonCharacters()
	}
	digest := SalonRulesDigest(rows, doc.BaseRules)
	envelope, err := json.Marshal(map[string]any{"id": doc.ID, "characters": rows, "baseRules": FreezeBaseRules(doc.BaseRules), "rulesDigest": digest})
	if err != nil {
		return out, err
	}
	catalog, err := NewCatalog(envelope)
	if err != nil {
		return out, err
	}
	pool := items(catalogIDs(catalog.resolve(cfg.Mode, cfg.Platform)))
	chars := cfg.Characters
	if len(chars) == 0 {
		if len(pool) < n {
			return out, fmt.Errorf("此模式需 %d 名可用角色，目前有 %d 名", n, len(pool))
		}
		for _, id := range pool[:n] {
			chars = append(chars, str(id))
		}
	}
	if len(chars) != n {
		return out, fmt.Errorf("此模式需 %d 个座位", n)
	}
	var roles []string
	if cfg.Mode == "identity5" || cfg.Mode == "identity8" {
		args := []json.RawMessage{json.RawMessage(fmt.Sprint(cfg.Seed)), json.RawMessage(fmt.Sprintf("%q", cfg.Mode))}
		raw, e := catalog.Call("rollIdentity", args)
		if e != nil {
			return out, e
		}
		var dealt struct{ Roles []string }
		if e = json.Unmarshal(raw, &dealt); e != nil {
			return out, e
		}
		roles = dealt.Roles
	}
	var match *Match
	if cfg.Platform == "online" {
		seats := make([]int, n)
		for i := range seats {
			seats[i] = i
		}
		match, err = NewMatchWithCatalog(cfg.Mode, cfg.Seed, chars, roles, seats, envelope, doc.BaseRules)
	} else {
		var state json.RawMessage
		setup, _ := json.Marshal(map[string]any{"mode": cfg.Mode, "seed": cfg.Seed, "chars": chars, "roles": roles, "humanSeat": 1, "openingMulligan": true})
		state, err = catalog.Call("createGame", []json.RawMessage{setup})
		if err == nil {
			match = new(Match)
			err = json.Unmarshal(state, match)
		}
	}
	if err != nil {
		return out, err
	}
	out.RulesDigest = digest
	if cfg.Play != nil {
		if err = trialPlay(ctx, match, cfg.Play, &out); err != nil {
			return out, err
		}
	}
	project := func(cards V) []TrialCard {
		result := make([]TrialCard, 0, len(items(cards)))
		for _, c := range items(cards) {
			result = append(result, TrialCard{str(field(c, "kind")), str(field(c, "suit")), idx(field(c, "rank"))})
		}
		return result
	}
	for i, p := range items(field(match.state, "players")) {
		out.Players = append(out.Players, TrialSeat{str(field(p, "charId")), str(nameOf(match.state, float64(i))), idx(field(p, "hp")), idx(field(p, "maxHp")), project(field(p, "hand"))})
	}
	out.Deck = project(field(match.state, "deck"))
	for _, line := range items(field(match.state, "log")) {
		out.Log = append(out.Log, str(field(line, "text")))
	}
	out.Phase = match.Phase()
	return out, nil
}

func trialPlay(ctx context.Context, m *Match, play *TrialPlay, out *TrialResult) error {
	players := items(field(m.state, "players"))
	if len(play.Hands) != len(players) || len(play.Hands[0]) == 0 || len(play.Health) > len(players) {
		return errors.New("请为每席填写手牌，首席至少需要一张牌")
	}
	// Redistribute real physical cards, preserving their release-defined suit and rank.
	pool := append([]V(nil), items(field(m.state, "deck"))...)
	for _, p := range players {
		pool = append(pool, items(field(p, "hand"))...)
	}
	for seat, kinds := range play.Hands {
		if len(kinds) > 32 {
			return errors.New("每席试打手牌最多 32 张")
		}
		hand := array()
		for _, kind := range kinds {
			found := -1
			for i, card := range pool {
				if field(card, "kind") == kind {
					found = i
					break
				}
			}
			if found < 0 {
				return fmt.Errorf("此牌堆没有足够的 %s", kind)
			}
			hand.values = append(hand.values, pool[found])
			pool = append(pool[:found], pool[found+1:]...)
		}
		p := players[seat]
		setField(p, "hand", hand)
		setField(p, "isHuman", true)
		initializeHandHealth(p)
	}
	for seat, p := range players {
		if seat < len(play.Health) && play.Health[seat] != nil {
			hp := *play.Health[seat]
			if hp < 1 || hp > idx(field(p, "maxHp")) {
				return fmt.Errorf("%d 号位体力超出范围", seat+1)
			}
			setField(p, "hp", float64(hp))
		}
		if field(p, "maxHp") == 0. {
			// This seat starts out eliminated. The fixture does not represent a
			// card loss during play and does not trigger death compensation.
			setField(p, "alive", false)
			setField(p, "roleOpen", true)
		}
	}
	deck := array()
	deck.values = pool
	setField(m.state, "deck", deck)
	setField(m.state, "mulligan", nil)
	setField(m.state, "turn", 0.)
	setField(m.state, "phase", "play")
	if result := checkResult(m.state); truth(result) {
		setField(m.state, "result", result)
		setField(m.state, "phase", "over")
		return nil
	}
	targets := play.Targets
	if targets == nil {
		targets = []int{}
	}
	id := str(field(items(field(players[0], "hand"))[0], "id"))
	if err := m.ActWithSelection(0, []byte(`{"type":"PLAY"}`), &LocalSelection{id, targets}); err != nil {
		return fmt.Errorf("首席出牌失败：%w", err)
	}
	for step := 0; step < 96; step++ {
		if err := ctx.Err(); err != nil {
			return err
		}
		phase := m.Phase()
		if phase == "over" || phase == "play" {
			return nil
		}
		if phase == "skill" && field(field(m.state, "skillPrompt"), "type") == "wuxie" {
			owner := m.Owner()
			if owner >= 0 && owner < len(players) {
				// Prefer the physical counter explicitly supplied in a trial hand.
				for _, card := range items(field(field(field(m.state, "players"), owner), "hand")) {
					if field(card, "kind") != "wuxie" {
						continue
					}
					action, _ := json.Marshal(map[string]any{"type": "WUXIE", "use": true, "cardId": field(card, "id")})
					if m.Act(owner, action) == nil {
						out.Responders = append(out.Responders, owner)
						break
					}
				}
				if m.Phase() != phase || m.Owner() != owner {
					continue
				}
			}
		}
		if phase == "respond" {
			owner := m.Owner()
			if owner < 0 || owner >= len(players) {
				return errors.New("响应席位无效")
			}
			out.Responders = append(out.Responders, owner)
			// Try the fixture's cards in the order supplied. Act validates each response.
			used := false
			for _, card := range items(field(field(field(m.state, "players"), owner), "hand")) {
				action, _ := json.Marshal(map[string]string{"type": "RESPOND", "cardId": str(field(card, "id"))})
				if m.Act(owner, action) == nil {
					used = true
					break
				}
			}
			if used {
				continue
			}
		}
		changed, err := m.Advance(true, nil)
		if err != nil {
			return err
		}
		if !changed {
			return fmt.Errorf("试打停在 %s，无法自动继续", phase)
		}
	}
	return errors.New("试打超过单次结算步数上限")
}
