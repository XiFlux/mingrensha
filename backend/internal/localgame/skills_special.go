package localgame

import (
	"fmt"
	"sort"
)

func (e *Engine) guiluActive(s *State, pid int) bool {
	w := s.Players[pid].WJW
	return w != nil && e.has(s, pid, "guilu") && s.Turn == pid && s.Phase == "play" && w.Mission != "fail" && w.Converted < w.Lost
}
func (e *Engine) guiluLose(s *State, pid, x int) *State {
	if x <= 0 {
		return e.pushLog(s, fmt.Sprintf("%s 的【归路】：本回合不失去体力。", e.nameOf(s, pid)), "system")
	}
	p := s.Players[pid]
	p.HP -= x
	p.WJW.Lost = x
	s.Hurt = &FxHurt{PlayerID: pid, Key: s.Seq, Amount: x}
	s.Seq++
	e.pushLog(s, fmt.Sprintf("%s 发动【归路】，失去 %d 点体力（%d/%d）：出牌阶段的前 %d 张牌视为【暗杀】或【决斗】。", e.nameOf(s, pid), x, max(0, p.HP), p.MaxHP, x), "system")
	if p.HP > 0 {
		return s
	}
	if p.WJW.Mission == "pending" {
		return e.chaocuoEnd(s, pid, "fail", "进入濒死状态")
	}
	if s.Mode == "demo6" {
		return e.kill(s, pid, pid)
	}
	q := []int{}
	for i := 0; i < len(s.Players); i++ {
		id := (s.Turn + i) % len(s.Players)
		if s.Players[id].Alive {
			q = append(q, id)
		}
	}
	s.Dying = &Dying{Victim: pid, Source: pid, Queue: q}
	s.Phase = "dying"
	s.PrepareAfterDying = true
	e.pushLog(s, fmt.Sprintf("%s 进入濒死状态，需要 %d 个【桃】。", e.nameOf(s, pid), 1-p.HP), "hurt")
	return e.processDying(s)
}
func (e *Engine) aiGuiluX(s *State, pid int) int {
	p := s.Players[pid]
	if p.WJW != nil && p.WJW.Mission == "pending" && p.HP >= 3 && len(realHand(p)) >= 1 {
		return 1
	}
	return 0
}
func (e *Engine) playConverted(s *State, pid int, cardID, kind string, target *int) *State {
	real := find(s.Players[pid].Hand, func(c *Card) bool { return c.ID == cardID })
	if real == nil || target == nil {
		return s
	}
	virt := *real
	virt.Kind = kind
	virt.Converted = true
	if !e.cardUsability(s, pid, &virt).OK || !includes(e.legalTargets(s, pid, &virt), *target) {
		return s
	}
	s.Players[pid].WJW.Converted++
	e.pushLog(s, fmt.Sprintf("%s 的【归路】：将%s当作%s对 %s 使用。", e.nameOf(s, pid), cardLabel(real), cardLabel(&virt), e.nameOf(s, *target)))
	s.Aim = &Aim{Source: pid, Target: *target, Key: s.Seq}
	s.SelectedTargets = []int{}
	pd := &Pending{Type: "ansha", Source: pid, Target: *target}
	if kind == "juedou" {
		pd.Type = "duel"
		pd.Cur = *target
	}
	return e.playCard(s, pid, real.ID, pd, fmt.Sprintf("归路·%s → %s", cardDefs[kind].Name, e.nameOf(s, *target)))
}
func (e *Engine) chaocuoHit(s *State, pid int) *State {
	w := s.Players[pid].WJW
	if w == nil || w.Mission != "pending" || s.Turn != pid || w.HitThisTurn || w.Dealt <= 0 || w.Dealt < w.Lost || !e.has(s, pid, "chaocuo") {
		return s
	}
	w.HitThisTurn = true
	w.HitStreak++
	w.MissStreak = 0
	if w.HitStreak >= 2 {
		return e.chaocuoEnd(s, pid, "success", "连续两回合达成")
	}
	return e.pushLog(s, fmt.Sprintf("%s 的【朝措】：本回合已造成 %d 点伤害，达成 %d/2。", e.nameOf(s, pid), w.Dealt, w.HitStreak), "system")
}
func (e *Engine) chaocuoTurn(s *State, pid int) *State {
	w := s.Players[pid].WJW
	if w == nil {
		return s
	}
	if !w.HitThisTurn {
		w.HitStreak = 0
	}
	if w.Dealt == 0 {
		w.MissStreak++
	} else {
		w.MissStreak = 0
	}
	if w.MissStreak >= 2 {
		return e.chaocuoEnd(s, pid, "fail", "连续两回合没有造成伤害")
	}
	return s
}
func (e *Engine) chaocuoEnd(s *State, pid int, result, why string) *State {
	p := s.Players[pid]
	name := e.nameOf(s, pid)
	if result == "success" {
		p.MaxHP = max(1, p.MaxHP-1)
		p.HP = min(p.HP, p.MaxHP)
	} else {
		p.HP = max(1, p.HP)
	}
	p.WJW.Mission = result
	if result == "success" {
		e.draw(s, pid, 2)
		return e.pushLog(s, fmt.Sprintf("%s 的任务【朝措】成功（%s）：体力上限 −1，摸两张牌，获得【慨歌】。", name, why), "system")
	}
	return e.pushLog(s, fmt.Sprintf("%s 的任务【朝措】失败（%s）：体力回复至 1 点，失去【归路】。", name, why), "system")
}
func (e *Engine) maybeKaige(prev, s *State) *State {
	pd := s.Pending
	if pd == nil || s.Phase != "resolving" || s.Seq == prev.Seq {
		return s
	}
	kind := ""
	switch pd.Type {
	case "sha":
		kind = "sha"
	case "ansha":
		kind = "ansha"
	case "duel":
		kind = "juedou"
	case "take":
		kind = pd.Mode
	}
	if kind == "" {
		return s
	}
	wid := -1
	for _, p := range s.Players {
		if p.Alive && e.has(s, p.ID, "kaige") && p.WJW != nil && !p.WJW.KaigeUsed && p.ID != pd.Source {
			wid = p.ID
			break
		}
	}
	if wid < 0 || pd.Target == wid || pd.Target < 0 || pd.Target >= len(s.Players) || !s.Players[pd.Target].Alive || e.kaigeCard(s, wid, kind) == nil {
		return s
	}
	if (kind == "chai" || kind == "shun") && cardCount(s.Players[pd.Target]) == 0 {
		return s
	}
	if s.Players[wid].IsHuman {
		s.Phase = "skill"
		s.SkillPrompt = &SkillPrompt{Type: "kaige", Source: wid, User: pd.Source, Target: intp(pd.Target), Kind: kind}
		return s
	}
	for _, foe := range e.aiEnemies(s, s.Players[wid]) {
		if foe.ID == pd.Target {
			return e.doKaige(s, wid, pd.Source, pd.Target, kind)
		}
	}
	return s
}
func (e *Engine) kaigeCard(s *State, wid int, kind string) *Card {
	return find(realHand(s.Players[wid]), func(c *Card) bool { return c.Kind == kind && !e.inkHidden(s, wid, c) })
}
func (e *Engine) doKaige(s *State, wid, user, target int, kind string) *State {
	c := e.kaigeCard(s, wid, kind)
	if c == nil {
		return s
	}
	p := s.Players[wid]
	p.Hand = filter(p.Hand, func(x *Card) bool { return x.ID != c.ID })
	p.WJW.KaigeUsed = true
	s.Table = append(s.Table, TableCard{Card: c, From: wid, Seq: s.Seq, Note: "慨歌 → " + e.nameOf(s, target)})
	s.Seq++
	pd := &Pending{Source: wid, Target: target}
	switch kind {
	case "sha":
		pd.Type = "sha"
		pd.Dmg = 1
		pd.Black = !isRed(c.Suit)
	case "ansha":
		pd.Type = "ansha"
	case "juedou":
		pd.Type = "duel"
		pd.Cur = target
	default:
		pd.Type = "take"
		pd.Mode = kind
	}
	if s.Pending != nil {
		s.EffectQueue = append([]*Pending{s.Pending}, s.EffectQueue...)
	}
	s.Pending = pd
	s.Phase = "resolving"
	s.Aim = &Aim{Source: wid, Target: target, Key: s.Seq}
	s.Seq++
	e.pushLog(s, fmt.Sprintf("%s 发动【慨歌】：跟随 %s，也对 %s 使用%s（插入结算）。", e.nameOf(s, wid), e.nameOf(s, user), e.nameOf(s, target), cardLabel(c)), "system")
	return e.draw(s, wid, 1)
}

func (e *Engine) shinjiAlive(s *State) bool {
	for _, p := range s.Players {
		if p.Alive && e.has(s, p.ID, "dafen") {
			return true
		}
	}
	return false
}
func (e *Engine) inkHidden(s *State, pid int, c *Card) bool {
	return c.Ink && e.declaredSkill(s, pid, "moshui") == nil
}
func (e *Engine) knownHand(s *State, pid int) []*Card {
	return filter(realHand(s.Players[pid]), func(c *Card) bool { return !e.inkHidden(s, pid, c) })
}
func (e *Engine) revealInk(s *State, pid int) *State {
	p := s.Players[pid]
	n := 0
	for i, c := range p.Hand {
		if c.Ink {
			copy := *c
			copy.Ink = false
			copy.mark("ink")
			p.Hand[i] = &copy
			n++
		}
	}
	if n == 0 {
		return s
	}
	return e.pushLog(s, fmt.Sprintf("%s 受到伤害，揭示了手牌中的 %d 张墨水牌。", e.nameOf(s, pid), n), "system")
}
func (e *Engine) aiInkGamble(s *State, pid int, need string) (*State, *Card) {
	ink := find(s.Players[pid].Hand, func(c *Card) bool { return e.inkHidden(s, pid, c) })
	if ink == nil {
		return s, nil
	}
	shown := *ink
	shown.Ink = false
	shown.mark("ink")
	for i, c := range s.Players[pid].Hand {
		if c.ID == ink.ID {
			s.Players[pid].Hand[i] = &shown
		}
	}
	if shown.Kind == need {
		e.pushLog(s, fmt.Sprintf("%s 打出墨水牌，明示为%s。", e.nameOf(s, pid), cardLabel(&shown)))
		return s, &shown
	}
	s.Players[pid].Hand = filter(s.Players[pid].Hand, func(c *Card) bool { return c.ID != ink.ID })
	s.Discard = append(s.Discard, &shown)
	e.pushLog(s, fmt.Sprintf("%s 打出墨水牌，明示为%s，不是需要的牌，无效。", e.nameOf(s, pid), cardLabel(&shown)))
	return s, nil
}
func (e *Engine) inkUse(s *State, pid int, c *Card) *State {
	shown := *c
	shown.Ink = false
	shown.mark("ink")
	for i, x := range s.Players[pid].Hand {
		if x.ID == c.ID {
			s.Players[pid].Hand[i] = &shown
		}
	}
	u := e.cardUsability(s, pid, &shown)
	needT := cardDefs[shown.Kind].NeedsTarget
	legal := []int{}
	if needT {
		legal = e.legalTargets(s, pid, &shown)
	}
	if !u.OK || shown.Kind == "shan" || (needT && len(legal) == 0) {
		s.Players[pid].Hand = filter(s.Players[pid].Hand, func(x *Card) bool { return x.ID != c.ID })
		s.Discard = append(s.Discard, &shown)
		s.SelectedCardID = ""
		s.SelectedTargets = []int{}
		return e.pushLog(s, fmt.Sprintf("%s 使用墨水牌，明示为%s，此时不能使用，无效。", e.nameOf(s, pid), cardLabel(&shown)))
	}
	e.pushLog(s, fmt.Sprintf("%s 使用墨水牌，明示为%s。", e.nameOf(s, pid), cardLabel(&shown)))
	if !needT {
		e.humanOrAiPlay(s, pid, c.ID, nil, false, "")
		s.InkCommit = ""
		s.mark("inkCommit")
		return s
	}
	if s.Players[pid].IsHuman {
		s.SelectedCardID = c.ID
		s.SelectedTargets = []int{}
		s.InkCommit = c.ID
		return s
	}
	t := e.firstEnemyTarget(s, pid, legal)
	return e.humanOrAiPlay(s, pid, c.ID, []int{t}, false, "")
}
func (e *Engine) firstEnemyTarget(s *State, pid int, legal []int) int {
	for _, id := range legal {
		for _, foe := range e.aiEnemies(s, s.Players[pid]) {
			if foe.ID == id {
				return id
			}
		}
	}
	if len(legal) > 0 {
		return legal[0]
	}
	return -1
}
func (e *Engine) huomoUsability(s *State, pid int) Usability {
	p := s.Players[pid]
	if !e.has(s, pid, "huomo") {
		return Usability{Reason: "没有此技能"}
	}
	if s.Turn != pid || s.Phase != "play" {
		return Usability{Reason: "只能在出牌阶段发动"}
	}
	if p.HuomoPlay {
		return Usability{Reason: "本回合出牌阶段已发动过【活墨】"}
	}
	if p.HP <= 0 {
		return Usability{Reason: "体力为 0，无法观看牌"}
	}
	return Usability{OK: true}
}
func (e *Engine) reorderTop(s *State, order []string) *State {
	if len(order) == 0 {
		return s
	}
	top := []*Card{}
	for _, id := range order {
		c := find(s.Deck, func(c *Card) bool { return c.ID == id })
		if c != nil {
			top = append(top, c)
		}
	}
	if len(top) != len(order) {
		return s
	}
	s.Deck = append(top, filter(s.Deck, func(c *Card) bool { return !includes(order, c.ID) })...)
	return s
}
func (e *Engine) huomoTakeable(s *State, source, target int) []*Card {
	out := []*Card{}
	for _, c := range realHand(s.Players[target]) {
		if !c.Ink {
			continue
		}
		probe := cloneState(s)
		probe.Phase = "play"
		probe.SkillPrompt = nil
		probe.HuomoFree = c.ID
		probe.Players[source].Hand = append(probe.Players[source].Hand, c)
		if !e.cardUsability(probe, source, c).OK || c.Kind == "shan" {
			continue
		}
		if !cardDefs[c.Kind].NeedsTarget || len(e.legalTargets(probe, source, c)) > 0 {
			out = append(out, c)
		}
	}
	return out
}
func (e *Engine) huomoUse(s *State, pid, target int, cardID string) *State {
	c := find(e.huomoTakeable(s, pid, target), func(c *Card) bool { return c.ID == cardID })
	if c == nil {
		return s
	}
	s.Players[target].Hand = filter(s.Players[target].Hand, func(x *Card) bool { return x.ID != c.ID })
	s.Players[pid].Hand = append(s.Players[pid].Hand, c)
	s.HuomoFree = c.ID
	e.pushLog(s, fmt.Sprintf("%s 发动【活墨】，查看 %s 的手牌，使用其中的墨水牌%s。", e.nameOf(s, pid), e.nameOf(s, target), cardLabel(c)), "system")
	if !cardDefs[c.Kind].NeedsTarget {
		e.humanOrAiPlay(s, pid, c.ID, nil, false, "")
		s.HuomoFree = ""
		s.mark("huomoFree")
		return s
	}
	if s.Players[pid].IsHuman {
		s.SelectedCardID = c.ID
		s.SelectedTargets = []int{}
		s.InkCommit = c.ID
		return s
	}
	t := e.firstEnemyTarget(s, pid, e.legalTargets(s, pid, c))
	e.humanOrAiPlay(s, pid, c.ID, []int{t}, false, "")
	s.HuomoFree = ""
	s.mark("huomoFree")
	return s
}
func (e *Engine) aiHuomoPlay(s *State, pid int) *State {
	rank := map[string]int{"ansha": 0, "sha": 1, "juedou": 2, "chai": 3, "shun": 4, "tao": 5, "wuzhong": 6}
	score := func(c *Card) int {
		if n, ok := rank[c.Kind]; ok {
			return n
		}
		return 9
	}
	var best *Card
	target := -1
	for _, p := range s.Players {
		if !p.Alive || p.ID == pid {
			continue
		}
		for _, c := range e.huomoTakeable(s, pid, p.ID) {
			if c.Kind == "tao" && s.Players[pid].HP >= s.Players[pid].MaxHP {
				continue
			}
			if best == nil || score(c) < score(best) {
				best = c
				target = p.ID
			}
		}
	}
	if best != nil {
		return e.huomoUse(s, pid, target, best.ID)
	}
	return s
}
func (e *Engine) huomoPool(s *State, source, target int) []*Card {
	x := max(0, s.Players[source].HP)
	return append(append([]*Card{}, realHand(s.Players[target])...), s.Deck[:min(x, len(s.Deck))]...)
}
func (e *Engine) pollute(s *State, source, target int, ids []string) *State {
	x := max(0, s.Players[source].HP)
	pool := map[string]bool{}
	for _, c := range e.huomoPool(s, source, target) {
		pool[c.ID] = true
	}
	pick := map[string]bool{}
	for _, id := range ids {
		if pool[id] && len(pick) < x {
			pick[id] = true
		}
	}
	inHand := 0
	for i, c := range s.Players[target].Hand {
		if pick[c.ID] {
			copy := *c
			copy.Ink = true
			s.Players[target].Hand[i] = &copy
			inHand++
		}
	}
	for i, c := range s.Deck {
		if i < x && pick[c.ID] {
			copy := *c
			copy.Ink = true
			s.Deck[i] = &copy
		}
	}
	onDeck := len(pick) - inHand
	s.Aim = &Aim{Source: source, Target: target, Key: s.Seq}
	s.Seq++
	text := ""
	if inHand > 0 {
		text += fmt.Sprintf(" %s 的 %d 张手牌", e.nameOf(s, target), inHand)
	}
	if inHand > 0 && onDeck > 0 {
		text += "和"
	}
	if onDeck > 0 {
		text += fmt.Sprintf(" 牌堆顶的 %d 张牌", onDeck)
	}
	if len(pick) == 0 {
		text += " 0 张牌"
	}
	return e.pushLog(s, fmt.Sprintf("%s 发动【活墨】，观看 %s 的手牌与牌堆顶 %d 张牌，污染了%s。", e.nameOf(s, source), e.nameOf(s, target), x, text), "system")
}
func (e *Engine) aiHuomo(s *State, pid int) *State {
	me := s.Players[pid]
	x := max(0, me.HP)
	foes := filter(e.aiEnemies(s, me), func(p *Player) bool { return find(realHand(p), func(c *Card) bool { return !c.Ink }) != nil })
	sort.SliceStable(foes, func(i, j int) bool { return len(realHand(foes[i])) > len(realHand(foes[j])) })
	if len(foes) == 0 || x == 0 {
		return s
	}
	foe := foes[0]
	rank := map[string]int{"tao": 0, "shan": 1, "sha": 2, "jiu": 3, "wuzhong": 4}
	score := func(c *Card) int {
		if n, ok := rank[c.Kind]; ok {
			return n
		}
		return 5
	}
	cards := filter(realHand(foe), func(c *Card) bool { return !c.Ink })
	sort.SliceStable(cards, func(i, j int) bool { return score(cards[i]) < score(cards[j]) })
	ids := []string{}
	for _, c := range cards[:min(x, len(cards))] {
		ids = append(ids, c.ID)
	}
	return e.pollute(s, pid, foe.ID, ids)
}
func (e *Engine) dafen(prev, s *State) *State {
	inky := false
	for _, c := range s.Discard {
		inky = inky || c.Ink
	}
	for _, t := range s.Table {
		inky = inky || t.Card.Ink
	}
	if !inky {
		return s
	}
	if e.shinjiAlive(s) {
		before := map[string]bool{}
		for _, c := range prev.Discard {
			before[c.ID] = true
		}
		for _, p := range prev.Players {
			if e.has(prev, p.ID, "dafen") || !s.Players[p.ID].Alive {
				continue
			}
			ink := map[string]bool{}
			for _, c := range p.Hand {
				if c.Ink {
					ink[c.ID] = true
				}
			}
			n := 0
			for _, c := range s.Discard {
				if c.Ink && ink[c.ID] && !before[c.ID] {
					n++
				}
			}
			if n == 0 {
				continue
			}
			now := s.Players[p.ID]
			now.HP -= n
			e.pushLog(s, fmt.Sprintf("伊格伸治的【达奋】：%s 弃置了 %d 张墨水牌，失去 %d 点体力（%d/%d）。", e.nameOf(s, p.ID), n, n, max(0, now.HP), now.MaxHP), "hurt")
			s.Hurt = &FxHurt{PlayerID: p.ID, Key: s.Seq, Amount: n}
			s.Seq++
			if now.HP <= 0 && s.Phase != "over" {
				shinji := find(s.Players, func(x *Player) bool { return e.has(s, x.ID, "dafen") })
				if s.Mode == "demo6" {
					e.kill(s, p.ID, shinji.ID)
				} else {
					q := []int{}
					for i := 0; i < len(s.Players); i++ {
						id := (s.Turn + i) % len(s.Players)
						if s.Players[id].Alive {
							q = append(q, id)
						}
					}
					s.Dying = &Dying{Victim: p.ID, Source: shinji.ID, Queue: q}
					s.Phase = "dying"
					e.processDying(s)
				}
			}
		}
	}
	for i, c := range s.Discard {
		if c.Ink {
			copy := *c
			copy.Ink = false
			copy.mark("ink")
			s.Discard[i] = &copy
		}
	}
	for i, t := range s.Table {
		if t.Card.Ink {
			copy := *t.Card
			copy.Ink = false
			copy.mark("ink")
			s.Table[i].Card = &copy
		}
	}
	return s
}

func (e *Engine) hengmei(s *State, pid int, c *Card) bool {
	return c.Virtual && e.has(s, pid, "hengmei") || s.HuomoFree != "" && s.HuomoFree == c.ID
}
func (e *Engine) huobi(s *State, pid int, c *Card) *State {
	if !e.has(s, pid, "huobi") || c.Virtual || !s.Players[pid].Alive {
		return s
	}
	copy := *c
	copy.ID = fmt.Sprintf("%sv%d", c.ID, s.Seq)
	copy.Virtual = true
	s.Seq++
	s.Players[pid].Hand = append(s.Players[pid].Hand, &copy)
	return e.pushLog(s, fmt.Sprintf("%s 的【活笔】：获得一张虚拟%s。", e.nameOf(s, pid), cardLabel(c)), "system")
}
func (e *Engine) fudiBlocked(s *State, user, zhang int, kind string) bool {
	if zhang < 0 || zhang >= len(s.Players) {
		return false
	}
	for _, f := range s.Players[zhang].Fudi {
		if f.PID == user && f.Type == cardDefs[kind].Type {
			return true
		}
	}
	return false
}
func (e *Engine) respondAgainst(s *State) *int {
	pd := s.Pending
	if pd == nil {
		return nil
	}
	if pd.Type == "duel" {
		if pd.Cur == pd.Source {
			return intp(pd.Target)
		}
	}
	return intp(pd.Source)
}
func (e *Engine) bangzhuUsability(s *State, pid int) Usability {
	p := s.Players[pid]
	if !e.has(s, pid, "bangzhu") {
		return Usability{Reason: "没有此技能"}
	}
	if s.Turn != pid || s.Phase != "play" {
		return Usability{Reason: "只能在出牌阶段发动"}
	}
	if p.BangzhuUsed {
		return Usability{Reason: "本回合已发动过【帮主】"}
	}
	return Usability{OK: true}
}
func (e *Engine) doBangzhu(s *State, pid int) *State {
	p := s.Players[pid]
	p.HP--
	p.BangzhuUsed = true
	q := []int{}
	for i := 1; i < len(s.Players); i++ {
		id := (pid + i) % len(s.Players)
		if s.Players[id].Alive && !e.has(s, id, "xigu") {
			q = append(q, id)
		}
	}
	e.pushLog(s, fmt.Sprintf("%s 发动【帮主】，失去 1 点体力（%d/%d），视为使用【帮派火并】。", e.nameOf(s, pid), p.HP, p.MaxHP))
	if len(q) > 0 {
		s.Aim = &Aim{Source: pid, Target: q[0], Targets: q, Key: s.Seq}
	}
	pd := &Pending{Type: "aoe", Kind: "nanman", Source: pid, Queue: q}
	s.Hurt = &FxHurt{PlayerID: pid, Key: s.Seq + 1, Amount: 1}
	s.Seq += 2
	s.SelectedCardID = ""
	s.SelectedTargets = []int{}
	s.Pending = pd
	if p.HP > 0 {
		s.Phase = "resolving"
		return s
	}
	if s.Mode == "demo6" {
		e.kill(s, pid, pid)
		if s.Phase == "over" {
			return s
		}
		s.Pending = pd
		return e.resume(s)
	}
	dq := []int{}
	for i := 0; i < len(s.Players); i++ {
		id := (s.Turn + i) % len(s.Players)
		if s.Players[id].Alive {
			dq = append(dq, id)
		}
	}
	s.Dying = &Dying{Victim: pid, Source: pid, Queue: dq}
	s.Phase = "dying"
	e.pushLog(s, fmt.Sprintf("%s 进入濒死状态，需要 %d 个【桃】。", e.nameOf(s, pid), 1-p.HP), "hurt")
	return e.processDying(s)
}
func (e *Engine) fudiTargets(s *State, pid int) []int {
	out := []int{}
	for _, p := range s.Players {
		if p.Alive && p.ID != pid && p.HP > s.Players[pid].HP {
			out = append(out, p.ID)
		}
	}
	return out
}
func (e *Engine) fudiTrigger(s *State, pid int) *State {
	p := s.Players[pid]
	if !e.has(s, pid, "fudi") || !p.Alive || cardCount(p) == 0 {
		return s
	}
	ts := e.fudiTargets(s, pid)
	if len(ts) == 0 {
		return s
	}
	if p.IsHuman {
		s.Phase = "skill"
		s.SkillPrompt = &SkillPrompt{Type: "fudi", Source: pid}
		s.SelectedCardID = ""
		s.SelectedTargets = []int{}
		return s
	}
	foeIDs := map[int]bool{}
	for _, foe := range e.aiEnemies(s, p) {
		foeIDs[foe.ID] = true
	}
	ts = filter(ts, func(id int) bool { return foeIDs[id] })
	sort.SliceStable(ts, func(i, j int) bool { return s.Players[ts[i]].HP > s.Players[ts[j]].HP })
	if len(ts) == 0 || len(realHand(p)) == 0 {
		return s
	}
	cards := append([]*Card{}, realHand(p)...)
	sort.SliceStable(cards, func(i, j int) bool {
		a, b := cards[i], cards[j]
		aa, bb := choose(cardDefs[a.Kind].Type == "基本牌", 0, 1), choose(cardDefs[b.Kind].Type == "基本牌", 0, 1)
		if aa != bb {
			return aa < bb
		}
		return e.cheapness(p, a) > e.cheapness(p, b)
	})
	c := find(cards, func(c *Card) bool { return c.Kind != "tao" })
	if c == nil {
		c = realHand(p)[0]
	}
	return e.doFudi(s, pid, c.ID, ts[0])
}
func (e *Engine) doFudi(s *State, pid int, cardID string, target int) *State {
	p := s.Players[pid]
	c := ownedCard(p, cardID)
	if c == nil || !includes(e.fudiTargets(s, pid), target) {
		return s
	}
	slot := ""
	for _, k := range []string{"weapon", "armor", "plus", "minus"} {
		if x := p.Equips.Get(k); x != nil && x.ID == cardID {
			slot = k
			break
		}
	}
	p.Hand = filter(p.Hand, func(c *Card) bool { return c.ID != cardID })
	if slot != "" {
		p.Equips.Set(slot, nil)
	}
	s.Players[target].Hand = append(s.Players[target].Hand, c)
	typ := cardDefs[c.Kind].Type
	p.Fudi = append(filter(p.Fudi, func(f FudiEffect) bool { return !(f.PID == target && f.Type == typ) }), FudiEffect{PID: target, Type: typ})
	p.mark("fudi")
	label := "一张手牌"
	if slot != "" {
		label = cardLabel(c)
	}
	return e.pushLog(s, fmt.Sprintf("%s 发动【附敌】，将%s交给 %s：直至其下个结束阶段，%s 不能对其使用%s，也不能用%s响应他。", e.nameOf(s, pid), label, e.nameOf(s, target), e.nameOf(s, target), typ, typ), "system")
}

func (e *Engine) anshaHit(s *State, source, target, dmg int) *State {
	extra := ""
	if dmg > 1 {
		extra = fmt.Sprintf("，伤害 %d", dmg)
	}
	e.pushLog(s, fmt.Sprintf("%s 的【暗杀】命中 %s%s。", e.nameOf(s, source), e.nameOf(s, target), extra))
	return e.damage(s, target, dmg, source)
}
func (e *Engine) removeJian(s *State, pid, by int) *State {
	p := s.Players[pid]
	if len(p.Jian) == 0 {
		return s
	}
	s.Discard = append(s.Discard, p.Jian[0])
	p.Jian = p.Jian[1:]
	p.mark("jian")
	return e.pushLog(s, fmt.Sprintf("%s 移去 %s 的 1 张“奸”，此【暗杀】伤害 +1。", e.nameOf(s, by), e.nameOf(s, pid)), "system")
}
func (e *Engine) zhijianUsability(s *State, pid int) Usability {
	p := s.Players[pid]
	if !e.has(s, pid, "chujian") {
		return Usability{Reason: "没有此技能"}
	}
	if s.Turn != pid || s.Phase != "play" {
		return Usability{Reason: "只能在出牌阶段发动"}
	}
	if len(realHand(p)) == 0 {
		return Usability{Reason: "没有手牌"}
	}
	if len(e.zhijianTargets(s, pid)) == 0 {
		return Usability{Reason: "本回合已对每名角色置过“奸”"}
	}
	return Usability{OK: true}
}
func (e *Engine) zhijianTargets(s *State, pid int) []int {
	out := []int{}
	for _, p := range s.Players {
		if p.Alive && p.ID != pid && !includes(s.Players[pid].ZhijianDone, p.ID) {
			out = append(out, p.ID)
		}
	}
	return out
}
func (e *Engine) chujianFroms(s *State) []int {
	out := []int{}
	for _, p := range s.Players {
		if p.Alive && len(p.Jian) >= 2 {
			out = append(out, p.ID)
		}
	}
	return out
}
func (e *Engine) chujianTargets(s *State, pid, from int) []int {
	out := []int{}
	for _, p := range s.Players {
		if p.Alive && p.ID != pid && len(p.Jian)-choose(p.ID == from, 2, 0) >= 1 {
			out = append(out, p.ID)
		}
	}
	return out
}
func (e *Engine) chujianUsability(s *State, pid int) Usability {
	p := s.Players[pid]
	if !e.has(s, pid, "chujian") {
		return Usability{Reason: "没有此技能"}
	}
	if s.Turn != pid || s.Phase != "play" {
		return Usability{Reason: "只能在出牌阶段发动"}
	}
	if p.ChujianUsed {
		return Usability{Reason: "本回合已移去过“奸”发动暗杀"}
	}
	froms := e.chujianFroms(s)
	if len(froms) == 0 {
		return Usability{Reason: "没有角色拥有两张“奸”"}
	}
	for _, f := range froms {
		if len(e.chujianTargets(s, pid, f)) > 0 {
			return Usability{OK: true}
		}
	}
	return Usability{Reason: "移去两张后没有仍有“奸”的角色"}
}
func (e *Engine) doZhijian(s *State, pid int, cardIDs []string, target int) *State {
	if !includes(e.zhijianTargets(s, pid), target) {
		return s
	}
	cards := filter(realHand(s.Players[pid]), func(c *Card) bool { return includes(cardIDs, c.ID) })
	cards = cards[:min(2, len(cards))]
	if len(cards) == 0 {
		return s
	}
	ids := map[string]bool{}
	for _, c := range cards {
		ids[c.ID] = true
	}
	p := s.Players[pid]
	p.Hand = filter(p.Hand, func(c *Card) bool { return !ids[c.ID] })
	p.ZhijianDone = append(p.ZhijianDone, target)
	s.Players[target].Jian = append(s.Players[target].Jian, cards...)
	s.Players[target].mark("jian")
	s.Aim = &Aim{Source: pid, Target: target, Key: s.Seq}
	s.Seq++
	return e.pushLog(s, fmt.Sprintf("%s 发动【除奸】，将 %d 张手牌扣置于 %s 的角色牌上，作为“奸”。", e.nameOf(s, pid), len(cards), e.nameOf(s, target)), "system")
}
func (e *Engine) doChujian(s *State, pid, from, target int) *State {
	if !e.chujianUsability(s, pid).OK || !includes(e.chujianFroms(s), from) || !includes(e.chujianTargets(s, pid, from), target) {
		return s
	}
	s.Discard = append(s.Discard, s.Players[from].Jian[:2]...)
	s.Players[from].Jian = s.Players[from].Jian[2:]
	s.Players[from].mark("jian")
	s.Players[pid].ChujianUsed = true
	e.pushLog(s, fmt.Sprintf("%s 发动【除奸】，移去 %s 的两张“奸”，视为对 %s 使用【暗杀】。", e.nameOf(s, pid), e.nameOf(s, from), e.nameOf(s, target)))
	s.Wyq = nil
	s.mark("wyq")
	s.SelectedCardID = ""
	s.SelectedTargets = []int{}
	s.Phase = "resolving"
	s.Pending = &Pending{Type: "ansha", Source: pid, Target: target, Chujian: true}
	s.Aim = &Aim{Source: pid, Target: target, Key: s.Seq}
	s.Seq++
	return s
}
func (e *Engine) aiWangyq(s *State, me *Player) *Action {
	foes := e.aiEnemies(s, me)
	foeIDs := map[int]bool{}
	for _, p := range foes {
		foeIDs[p.ID] = true
	}
	if e.chujianUsability(s, me.ID).OK {
		from, target, dmg, hp := -1, -1, 0, 0
		for _, f := range e.chujianFroms(s) {
			for _, t := range e.chujianTargets(s, me.ID, f) {
				if !foeIDs[t] {
					continue
				}
				d := 1
				if len(s.Players[t].Jian)-choose(t == f, 2, 0) > 0 {
					d++
				}
				h := s.Players[t].HP
				if from < 0 || d > dmg || (d == dmg && h < hp) {
					from, target, dmg, hp = f, t, d, h
				}
			}
		}
		if from >= 0 {
			return &Action{Type: "AI_CHUJIAN", PlayerID: me.ID, From: from, Target: intp(target)}
		}
	}
	if !e.zhijianUsability(s, me.ID).OK || len(foes) == 0 {
		return nil
	}
	okT := e.zhijianTargets(s, me.ID)
	targets := filter(foes, func(p *Player) bool { return includes(okT, p.ID) })
	sort.SliceStable(targets, func(i, j int) bool {
		if targets[i].HP != targets[j].HP {
			return targets[i].HP < targets[j].HP
		}
		return len(targets[i].Jian) > len(targets[j].Jian)
	})
	if len(targets) == 0 {
		return nil
	}
	t := targets[0]
	spare := filter(me.Hand, func(c *Card) bool { return c.Kind != "tao" && c.Kind != "ansha" && e.cheapness(me, c) >= 4 })
	sort.SliceStable(spare, func(i, j int) bool { return e.cheapness(me, spare[i]) > e.cheapness(me, spare[j]) })
	want := min(2, choose(me.ChujianUsed, max(0, len(realHand(me))-e.handLimit(s, me.ID)), max(0, 3-len(t.Jian))))
	cards := spare[:min(want, len(spare))]
	if len(cards) == 0 {
		return nil
	}
	ids := []string{}
	for _, c := range cards {
		ids = append(ids, c.ID)
	}
	return &Action{Type: "AI_ZHIJIAN", PlayerID: me.ID, CardIDs: ids, Target: intp(t.ID)}
}
func (e *Engine) equipCard(s *State, pid int, c *Card) *State {
	def := cardDefs[c.Kind]
	if def.Equip == nil {
		return s
	}
	slot := def.Equip.Slot
	p := s.Players[pid]
	old := p.Equips.Get(slot)
	p.Hand = filter(p.Hand, func(x *Card) bool { return x.ID != c.ID })
	p.Equips.Set(slot, c)
	if old != nil {
		s.Discard = append(s.Discard, old)
	}
	s.SelectedCardID = ""
	s.SelectedTargets = []int{}
	extra := ""
	if old != nil {
		extra = "，替换" + cardLabel(old)
	}
	return e.pushLog(s, fmt.Sprintf("%s 装备%s%s。", e.nameOf(s, pid), cardLabel(c), extra))
}
func (e *Engine) judge(s *State, pid int, why string) (*State, *Card) {
	if len(s.Deck) == 0 {
		s.Deck, s.RNG = shuffle(s.Discard, s.RNG)
		s.Discard = []*Card{}
	}
	if len(s.Deck) == 0 {
		e.pushLog(s, why+"判定时牌堆已空，判定失败。")
		return s, nil
	}
	card := s.Deck[0]
	s.Deck = s.Deck[1:]
	s.Table = append(s.Table, TableCard{Card: card, From: pid, Seq: s.Seq, Note: why + "判定"})
	s.Seq++
	return s, card
}
