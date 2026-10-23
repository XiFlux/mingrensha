package localgame

import "sort"

// aiEnemies preserves the original TypeScript role priority and stable seat order.
// Team allegiance is independent of temporary skill marks such as “盟”.
func (e *Engine) aiEnemies(s *State, me *Player) []*Player {
	others := filter(s.Players, func(p *Player) bool { return p.Alive && p.ID != me.ID })
	if isTeamMode(s.Mode) {
		return filter(others, func(p *Player) bool { return !allied(s, me.ID, p.ID) })
	}
	if s.Mode == "demo6" || me.Role == "" {
		return others
	}
	by := func(roles ...string) []*Player {
		out := make([]*Player, 0)
		for _, role := range roles {
			out = append(out, filter(others, func(p *Player) bool { return p.Role == role })...)
		}
		return out
	}
	switch me.Role {
	case "rebel":
		return by("commander", "staff", "agent")
	case "commander", "staff":
		rebels := by("rebel")
		if len(rebels) > 0 {
			return rebels
		}
		return by("agent")
	case "agent":
		// 特务：哪边强就削哪边，保持均势；只剩司令时才对司令下手。
		hp := func(ps []*Player) int {
			n := 0
			for _, p := range ps {
				n += p.HP
			}
			return n
		}
		rebels, staff := by("rebel"), by("staff")
		loyal := append(by("commander"), staff...)
		if len(rebels) > 0 && (len(staff) == 0 || hp(rebels) >= hp(loyal)) {
			return rebels
		}
		if len(staff) > 0 {
			return staff
		}
		return by("commander")
	}
	return []*Player{}
}

func (e *Engine) aiWantsSave(s *State, saver, victim int) bool {
	if saver == victim {
		return true
	}
	if s.Mode == "demo6" {
		return false
	}
	if allied(s, saver, victim) {
		return true
	}
	// 特务在叛徒尚存时保住司令，避免叛徒提前获胜。
	return s.Players[saver].Role == "agent" && s.Players[victim].Role == "commander" &&
		find(s.Players, func(p *Player) bool { return p.Alive && p.Role == "rebel" }) != nil
}

// shaFor chooses a currently legal attack and keeps the TS preference for black
// attacks except when the target's vest requires a red one.
func (e *Engine) shaFor(s *State, me, target *Player) *Card {
	shas := filter(me.Hand, func(c *Card) bool {
		return c.Kind == "sha" && e.cardUsability(s, me.ID, c).OK && includes(e.legalTargets(s, me.ID, c), target.ID)
	})
	vest := target.Equips.Armor != nil && target.Equips.Armor.Kind == "vest" && !hasWeapon(s, me.ID, "browning")
	if vest {
		return find(shas, func(c *Card) bool { return isRed(c.Suit) })
	}
	if black := find(shas, func(c *Card) bool { return !isRed(c.Suit) }); black != nil {
		return black
	}
	if len(shas) > 0 {
		return shas[0]
	}
	return nil
}

func (e *Engine) aiDecide(s *State) *Action {
	if s.Phase != "play" || s.Turn < 0 || s.Turn >= len(s.Players) {
		return nil
	}
	me := s.Players[s.Turn]
	if me.IsHuman || !me.Alive {
		return nil
	}
	if e.wanzunUsability(s, me.ID).OK {
		return &Action{Type: "USE_WANZUN", PlayerID: me.ID}
	}
	if e.huidiUsability(s, me.ID).OK {
		return &Action{Type: "USE_HUIDI", PlayerID: me.ID}
	}
	if e.has(s, me.ID, "chujian") {
		if a := e.aiWangyq(s, me); a != nil {
			return a
		}
	}
	if e.guiluActive(s, me.ID) {
		// 转化期用最不值钱的牌，依次尝试暗杀、决斗；同分保持手牌顺序。
		fodder := append([]*Card{}, realHand(me)...)
		sort.SliceStable(fodder, func(i, j int) bool { return e.cheapness(me, fodder[i]) > e.cheapness(me, fodder[j]) })
		if len(fodder) == 0 {
			return &Action{Type: "END_TURN"}
		}
		foes := e.aiEnemies(s, me)
		for _, kind := range []string{"ansha", "juedou"} {
			converted := *fodder[0]
			converted.Kind, converted.Converted = kind, true
			legal := e.legalTargets(s, me.ID, &converted)
			targets := filter(foes, func(p *Player) bool { return includes(legal, p.ID) })
			sort.SliceStable(targets, func(i, j int) bool { return targets[i].HP < targets[j].HP })
			if len(targets) > 0 {
				return &Action{Type: "AI_PLAY", PlayerID: me.ID, CardID: fodder[0].ID, Target: intp(targets[0].ID), As: kind}
			}
		}
		return &Action{Type: "END_TURN"}
	}
	if ink := find(me.Hand, func(c *Card) bool { return e.inkHidden(s, me.ID, c) }); ink != nil {
		return &Action{Type: "INK_REVEAL", PlayerID: me.ID, CardID: ink.ID}
	}
	if e.huomoUsability(s, me.ID).OK && find(e.aiEnemies(s, me), func(p *Player) bool {
		return find(realHand(p), func(c *Card) bool { return !c.Ink }) != nil
	}) != nil {
		return &Action{Type: "HUOMO_START", PlayerID: me.ID}
	}
	if e.bangzhuUsability(s, me.ID).OK && me.HP >= 3 && len(e.aiEnemies(s, me)) > 0 {
		return &Action{Type: "BANGZHU", PlayerID: me.ID}
	}
	usable := func(kind string) *Card {
		return find(me.Hand, func(c *Card) bool { return c.Kind == kind && e.cardUsability(s, me.ID, c).OK })
	}
	for _, c := range me.Hand {
		eq := cardDefs[c.Kind].Equip
		if eq == nil {
			continue
		}
		if me.Equips.Get(eq.Slot) == nil || eq.Slot == "weapon" && max(1, eq.Range) > e.attackRange(s, me.ID) {
			return &Action{Type: "AI_PLAY", PlayerID: me.ID, CardID: c.ID}
		}
	}
	if tao := usable("tao"); tao != nil && me.HP < me.MaxHP {
		return &Action{Type: "AI_PLAY", PlayerID: me.ID, CardID: tao.ID}
	}
	if wz := usable("wuzhong"); wz != nil {
		return &Action{Type: "AI_PLAY", PlayerID: me.ID, CardID: wz.ID}
	}
	foes := e.aiEnemies(s, me)
	foeIDs := make([]int, 0, len(foes))
	for _, p := range foes {
		foeIDs = append(foeIDs, p.ID)
	}
	for _, kind := range []string{"shun", "chai"} {
		if c := usable(kind); c != nil {
			targets := make([]*Player, 0)
			for _, id := range e.legalTargets(s, me.ID, c) {
				if includes(foeIDs, id) {
					targets = append(targets, s.Players[id])
				}
			}
			sort.SliceStable(targets, func(i, j int) bool { return targets[i].Equips.Armor != nil && targets[j].Equips.Armor == nil })
			if len(targets) > 0 {
				return &Action{Type: "AI_PLAY", PlayerID: me.ID, CardID: c.ID, Target: intp(targets[0].ID)}
			}
		}
	}
	maxTargets := 1
	if e.has(s, me.ID, "anliu") {
		maxTargets = 2
	}
	pickTargets := func(c *Card) []int {
		legal := e.legalTargets(s, me.ID, c)
		targets := filter(foes, func(p *Player) bool { return includes(legal, p.ID) })
		sort.SliceStable(targets, func(i, j int) bool { return targets[i].HP < targets[j].HP })
		out := make([]int, 0, min(maxTargets, len(targets)))
		for _, p := range targets[:min(maxTargets, len(targets))] {
			out = append(out, p.ID)
		}
		return out
	}
	if real := usable("ansha"); real != nil {
		if targets := pickTargets(real); len(targets) > 0 {
			return &Action{Type: "AI_PLAY", PlayerID: me.ID, CardID: real.ID, Targets: targets}
		}
	}
	if e.anliuUsability(s, me.ID).OK {
		targets := pickTargets(&Card{ID: "probe", Kind: "ansha", Suit: "spade", Rank: 1})
		fodder := append([]*Card{}, me.Hand...)
		sort.SliceStable(fodder, func(i, j int) bool { return e.cheapness(me, fodder[i]) > e.cheapness(me, fodder[j]) })
		if len(targets) > 0 && len(fodder) > 0 && fodder[0].Kind != "tao" {
			return &Action{Type: "AI_PLAY", PlayerID: me.ID, CardID: fodder[0].ID, Targets: targets, Anliu: true}
		}
	}
	if duel := usable("juedou"); duel != nil && len(foes) > 0 {
		mySha := len(filter(me.Hand, func(c *Card) bool { return c.Kind == "sha" }))
		legal := e.legalTargets(s, me.ID, duel)
		targets := filter(foes, func(p *Player) bool { return includes(legal, p.ID) })
		sort.SliceStable(targets, func(i, j int) bool {
			if len(targets[i].Hand) != len(targets[j].Hand) {
				return len(targets[i].Hand) < len(targets[j].Hand)
			}
			return targets[i].HP < targets[j].HP
		})
		if len(targets) > 0 && (mySha >= 1 || len(targets[0].Hand) <= 1) {
			return &Action{Type: "AI_PLAY", PlayerID: me.ID, CardID: duel.ID, Target: intp(targets[0].ID)}
		}
	}
	for _, kind := range []string{"nanman", "wanjian"} {
		if c := usable(kind); c != nil {
			others := len(filter(s.Players, func(p *Player) bool { return p.Alive && p.ID != me.ID }))
			if s.Mode == "demo6" || len(foes)*2 >= others {
				return &Action{Type: "AI_PLAY", PlayerID: me.ID, CardID: c.ID}
			}
		}
	}
	if sha := usable("sha"); sha != nil {
		legal := e.legalTargets(s, me.ID, sha)
		enemies := filter(e.aiEnemies(s, me), func(p *Player) bool { return includes(legal, p.ID) })
		if len(enemies) > 0 {
			var pick *Player
			if s.Mode == "demo6" {
				minHP := enemies[0].HP
				for _, p := range enemies {
					minHP = min(minHP, p.HP)
				}
				_, bias := nextRng(s.RNG + int64(me.ID*131+s.Round*7))
				pool := enemies
				if bias < .5 {
					pool = filter(enemies, func(p *Player) bool { return p.HP == minHP })
				}
				_, random := nextRng(s.RNG + int64(me.ID*977+s.Round*31))
				pick = pool[int(random*float64(len(pool)))]
			} else {
				viable := filter(enemies, func(p *Player) bool { return e.shaFor(s, me, p) != nil })
				if len(viable) == 0 {
					return &Action{Type: "END_TURN"}
				}
				rank := func(p *Player) int {
					for i, enemy := range enemies {
						if enemy.Role == p.Role {
							return i
						}
					}
					return -1
				}
				sort.SliceStable(viable, func(i, j int) bool {
					if rank(viable[i]) != rank(viable[j]) {
						return rank(viable[i]) < rank(viable[j])
					}
					return viable[i].HP < viable[j].HP
				})
				pick = viable[0]
			}
			card := e.shaFor(s, me, pick)
			if card == nil {
				card = sha
			}
			if jiu := usable("jiu"); jiu != nil && me.Drunk == 0 {
				return &Action{Type: "AI_PLAY", PlayerID: me.ID, CardID: jiu.ID}
			}
			return &Action{Type: "AI_PLAY", PlayerID: me.ID, CardID: card.ID, Target: intp(pick.ID)}
		}
	}
	return &Action{Type: "END_TURN"}
}

// cheapness keeps equal-score cards in their existing hand order at each caller.
func (e *Engine) cheapness(me *Player, c *Card) int {
	if eq := cardDefs[c.Kind].Equip; eq != nil {
		if me.Equips.Get(eq.Slot) != nil {
			return 9
		}
		return 4
	}
	same := len(filter(me.Hand, func(x *Card) bool { return x.Kind == c.Kind }))
	switch c.Kind {
	case "tao":
		return 0
	case "shan":
		return choose(same > 1, 6, 2)
	case "sha":
		return choose(same > 1, 7, 3)
	default:
		return 5
	}
}
