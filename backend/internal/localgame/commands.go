package localgame

import (
	"fmt"
	"reflect"
	"slices"
	"strings"
)

// reducer preserves the old presentation boundaries: RESOLVE advances one
// pending effect, and AI progression remains driven by the browser clock.
func (e *Engine) reducer(s *State, a Action) *State {
	prev := cloneState(s)
	next := e.dafen(prev, e.purgeVirtual(e.reduceAll(s, a)))
	if next.Phase == "play" && !next.Players[next.Turn].Alive {
		return e.endTurn(next)
	}
	return next
}
func (e *Engine) purgeVirtual(s *State) *State {
	s.Discard = filter(s.Discard, func(c *Card) bool { return !c.Virtual })
	s.Deck = filter(s.Deck, func(c *Card) bool { return !c.Virtual })
	for _, p := range s.Players {
		if p.Jian != nil {
			p.Jian = filter(p.Jian, func(c *Card) bool { return !c.Virtual })
		}
	}
	return s
}
func (e *Engine) reduceAll(s *State, a Action) *State {
	next := e.reduce(s, a)
	if next.Phase == "pick" && next.Pending != nil && next.Pending.Type == "take" {
		p := next.Pending
		if !next.Players[p.Target].Alive || !next.Players[p.Source].Alive || cardCount(next.Players[p.Target]) == 0 {
			next.Phase = "play"
			next.Pending = nil
			next.TakeRequest = nil
			next = e.pushLog(next, "当前目标已无可处理的牌，继续结算。")
		}
	}
	if next.Phase == "play" && len(next.EffectQueue) == 0 && next.RescueReturn != nil {
		back := next.RescueReturn
		next.Pending = back.Pending
		next.EffectQueue = back.EffectQueue
		next.RescueReturn = nil
		next.Phase = "dying"
		next = e.processDying(next)
	}
	if next.Phase == "over" {
		next.EffectQueue = []*Pending{}
		next.SkillPrompt = nil
		next.RescueReturn = nil
		return next
	}
	if next.Phase == "play" && next.Pending == nil && len(next.EffectQueue) > 0 {
		pd := next.EffectQueue[0]
		next.Pending = pd
		next.EffectQueue = next.EffectQueue[1:]
		next.Phase = "resolving"
		next.Aim = nil
		if pd.Type == "aoe" && len(pd.Queue) > 0 {
			next.Aim = &Aim{Source: pd.Source, Target: pd.Queue[0], Targets: slices.Clone(pd.Queue), Key: next.Seq}
		} else if pendingHasTarget(pd) {
			next.Aim = &Aim{Source: pd.Source, Target: pd.Target, Key: next.Seq}
		}
		next.Seq++
		return next
	}
	if next.Phase == "play" && !next.Players[next.Turn].Alive {
		return e.endTurn(next)
	}
	return next
}
func pendingHasTarget(p *Pending) bool {
	return p != nil && (p.Present["target"] || includes([]string{"sha", "shan", "duel", "take", "rescue", "ansha"}, p.Type))
}
func sameInt(p *int, v int) bool   { return p != nil && *p == v }
func firstIs(xs []int, n int) bool { return len(xs) > 0 && xs[0] == n }
func reorderStrings(xs []string, from, to int) []string {
	v := xs[from]
	xs = append(xs[:from], xs[from+1:]...)
	xs = append(xs, "")
	copy(xs[to+1:], xs[to:])
	xs[to] = v
	return xs
}
func reorderCards(xs []*Card, from, to int) []*Card {
	v := xs[from]
	xs = append(xs[:from], xs[from+1:]...)
	xs = append(xs, nil)
	copy(xs[to+1:], xs[to:])
	xs[to] = v
	return xs
}

func (e *Engine) reduce(s *State, a Action) *State {
	pr := s.SkillPrompt
	switch a.Type {
	case "USE_WANZUN":
		if !e.wanzunUsability(s, a.PlayerID).OK {
			return s
		}
		source := a.PlayerID
		s.Players[source].WanzunUsed = true
		queue := filter(e.seatSequence(s, source), func(id int) bool { return s.Players[id].HP > s.Players[source].HP })
		s.Phase = "skill"
		s.SkillPrompt = &SkillPrompt{Type: "wanzun", Source: source, Queue: queue}
		s.SelectedCardID = ""
		s.SelectedTargets = []int{}
		return e.processWanzun(e.pushLog(s, fmt.Sprintf("%s 发动【挽尊】。", e.nameOf(s, source)), "system"))
	case "WANZUN_SELECT":
		if s.Phase != "skill" || pr == nil || pr.Type != "wanzun" || !firstIs(pr.Queue, HUMAN) || ownedCard(s.Players[HUMAN], a.CardID) == nil {
			return s
		}
		pr.SelectedID = choose(pr.SelectedID == a.CardID, "", a.CardID)
		return s
	case "WANZUN_CONFIRM":
		if s.Phase != "skill" || pr == nil || pr.Type != "wanzun" || !firstIs(pr.Queue, HUMAN) || pr.SelectedID == "" || ownedCard(s.Players[HUMAN], pr.SelectedID) == nil {
			return s
		}
		s = e.moveToDeck(s, []DeckTransfer{{PlayerID: HUMAN, CardID: pr.SelectedID}}, "bottom")
		pr.Queue = pr.Queue[1:]
		pr.Count++
		pr.SelectedID = ""
		s.SkillPrompt = pr
		return e.processWanzun(s)
	case "CIYOU_CHOOSE":
		if s.Phase == "skill" && pr != nil && pr.Type == "ciyou" && pr.Source == HUMAN {
			return e.chooseCiyou(s, a.End)
		}
		return s
	case "CIYOU_MOVE":
		if s.Phase != "skill" || pr == nil || pr.Type != "ciyou" || pr.Source != HUMAN || pr.Stage != "order" || !includes([]int{-1, 1}, a.Direction) {
			return s
		}
		j := a.Index + a.Direction
		if a.Index < 0 || a.Index >= len(pr.Cards) || j < 0 || j >= len(pr.Cards) {
			return s
		}
		pr.Cards[a.Index], pr.Cards[j] = pr.Cards[j], pr.Cards[a.Index]
		return s
	case "CIYOU_REORDER":
		if s.Phase != "skill" || pr == nil || pr.Type != "ciyou" || pr.Source != HUMAN || pr.Stage != "order" {
			return s
		}
		from, to := -1, -1
		for i, c := range pr.Cards {
			if c.ID == a.CardID {
				from = i
			}
			if c.ID == a.TargetID {
				to = i
			}
		}
		if from < 0 || to < 0 || from == to {
			return s
		}
		pr.Cards = reorderCards(pr.Cards, from, to)
		return s
	case "CIYOU_CONFIRM":
		if s.Phase == "skill" && pr != nil && pr.Type == "ciyou" && pr.Source == HUMAN {
			return e.finishCiyou(s)
		}
		return s
	case "USE_HUIDI":
		if !e.huidiUsability(s, a.PlayerID).OK {
			return s
		}
		s.Players[a.PlayerID].HuidiUsed = true
		s.Huidi = &HuidiState{Source: a.PlayerID, FloodRound: s.Round + 1, AftermathRound: s.Round + 2}
		return e.pushLog(s, fmt.Sprintf("%s 发动限定技【毁堤】：第 %d 轮【冲淹】，第 %d 轮【余祸】。", e.nameOf(s, a.PlayerID), s.Round+1, s.Round+2), "system")
	case "LIANMOU_OFFER":
		if s.Phase == "skill" && pr != nil && pr.Type == "lianmou" && firstIs(pr.Queue, HUMAN) {
			return e.processOffers(e.offer(s, a.Accept))
		}
		return s
	case "SKILL_MODE":
		if s.Phase == "skill" && pr != nil && pr.Type == "target" && firstIs(pr.Queue, HUMAN) {
			pr.Operation = a.Operation
			pr.Candidate = nil
		}
		return s
	case "SKILL_SELECT":
		if s.Phase != "skill" || pr == nil || pr.Type != "target" || !firstIs(pr.Queue, HUMAN) || !includes(e.skillTargetOptions(s), a.PlayerID) {
			return s
		}
		pr.Candidate = choose(sameInt(pr.Candidate, a.PlayerID), (*int)(nil), intp(a.PlayerID))
		return s
	case "SKILL_CONFIRM":
		if s.Phase != "skill" || pr == nil || pr.Type != "target" || !firstIs(pr.Queue, HUMAN) || pr.Candidate == nil || !includes(e.skillTargetOptions(s), *pr.Candidate) {
			return s
		}
		return e.processTargetEdits(e.modifiedTargets(s, pr, pr.Candidate))
	case "SKILL_PASS":
		if s.Phase == "skill" && pr != nil && pr.Type == "target" && firstIs(pr.Queue, HUMAN) {
			return e.processTargetEdits(e.modifiedTargets(s, pr, nil))
		}
		return s
	case "FLOOD_KEEP":
		if s.Phase != "skill" || pr == nil || pr.Type != "chongyan" || pr.PlayerID != HUMAN || !s.Players[HUMAN].Meng {
			return s
		}
		cards := s.Players[HUMAN].Hand
		if a.Area != "hand" {
			cards = equipList(s.Players[HUMAN])
		}
		if find(cards, func(c *Card) bool { return c.ID == a.CardID }) == nil {
			return s
		}
		if a.Area == "hand" {
			pr.KeepHand = choose(pr.KeepHand == a.CardID, "", a.CardID)
		} else {
			pr.KeepEquip = choose(pr.KeepEquip == a.CardID, "", a.CardID)
		}
		return s
	case "FLOOD_CONFIRM":
		if s.Phase == "skill" && pr != nil && pr.Type == "chongyan" && pr.PlayerID == HUMAN {
			return e.beginDraw(e.floodDiscard(s, HUMAN, pr.KeepHand, pr.KeepEquip))
		}
		return s
	case "RESTART":
		if a.Config != nil {
			next, err := e.createGame(*a.Config)
			if err != nil {
				panic(err)
			}
			return next
		}
		return s
	case "SELECT_CARD":
		if s.Wyq != nil {
			w := s.Wyq
			if w.Mode != "zhijian" || s.Phase != "play" || s.Turn != HUMAN || find(realHand(s.Players[HUMAN]), func(c *Card) bool { return c.ID == a.CardID }) == nil {
				return s
			}
			on := includes(w.Cards, a.CardID)
			if !on && len(w.Cards) >= 2 {
				return s
			}
			if on {
				w.Cards = filter(w.Cards, func(id string) bool { return id != a.CardID })
			} else {
				w.Cards = append(w.Cards, a.CardID)
			}
			return s
		}
		if s.Phase == "respond" {
			s.SelectedCardID = choose(s.SelectedCardID == a.CardID, "", a.CardID)
			return s
		}
		if s.Phase != "play" || s.Turn != HUMAN || s.InkCommit != "" {
			return s
		}
		s.SelectedCardID = choose(s.SelectedCardID == a.CardID, "", a.CardID)
		s.SelectedTargets = []int{}
		return s
	case "TOGGLE_TARGET":
		if s.Wyq != nil {
			w := s.Wyq
			pid := a.PlayerID
			if s.Phase != "play" || s.Turn != HUMAN {
				return s
			}
			if sameInt(w.Target, pid) {
				w.Target = nil
				return s
			}
			if w.Mode == "zhijian" {
				if includes(e.zhijianTargets(s, HUMAN), pid) {
					w.Target = intp(pid)
				}
				return s
			}
			if w.From == nil {
				if includes(e.chujianFroms(s), pid) {
					w.From = intp(pid)
				}
				return s
			}
			if includes(e.chujianTargets(s, HUMAN, *w.From), pid) {
				w.Target = intp(pid)
				return s
			}
			if pid == *w.From {
				w.From = nil
				w.Target = nil
			}
			return s
		}
		c := e.selectedCard(s)
		if c == nil || s.Phase != "play" || e.inkHidden(s, HUMAN, c) || !e.cardUsability(s, HUMAN, c).OK || !includes(e.legalTargets(s, HUMAN, c), a.PlayerID) {
			return s
		}
		if includes(s.SelectedTargets, a.PlayerID) {
			s.SelectedTargets = filter(s.SelectedTargets, func(id int) bool { return id != a.PlayerID })
			return s
		}
		limit := e.maxTargets(s, HUMAN, c)
		if len(s.SelectedTargets) >= limit {
			s.SelectedTargets = s.SelectedTargets[:max(0, limit-1)]
		}
		s.SelectedTargets = append(s.SelectedTargets, a.PlayerID)
		return s
	case "WEIAN":
		if s.Phase != "respond" || s.Pending == nil || s.Pending.Type != "sha" || s.Ask == nil || s.Ask.Weian == 0 {
			return s
		}
		return e.useWeian(s, HUMAN, s.Pending.Source)
	case "FENGGONG_TOGGLE":
		if s.Phase != "skill" || pr == nil || pr.Type != "fenggong" || pr.Source != HUMAN || a.Pick < 1 || a.Pick > 3 {
			return s
		}
		on := includes(pr.Picks, a.Pick)
		if !on && len(pr.Picks) >= 2 {
			return s
		}
		if on {
			pr.Picks = filter(pr.Picks, func(x int) bool { return x != a.Pick })
		} else {
			pr.Picks = append(pr.Picks, a.Pick)
		}
		return s
	case "FENGGONG_CONFIRM":
		if s.Phase != "skill" || pr == nil || pr.Type != "fenggong" || pr.Source != HUMAN || len(pr.Picks) != 2 {
			return s
		}
		picks := slices.Clone(pr.Picks)
		slices.Sort(picks)
		e.applyFenggong(s, HUMAN, picks)
		if pr.When == "play" {
			return s
		}
		return e.finishPrepare(s)
	case "GUILU":
		if s.Phase != "skill" || pr == nil || pr.Type != "guilu" || pr.Source != HUMAN {
			return s
		}
		x := max(0, min(pr.Max, a.X))
		s.SkillPrompt = nil
		s.Phase = "play"
		lost := e.guiluLose(s, HUMAN, x)
		if lost.Phase == "dying" || lost.Phase == "over" || lost.PrepareAfterDying || !lost.Players[HUMAN].Alive {
			return lost
		}
		return e.finishPrepare(lost)
	case "GUILU_AS":
		s.GuiluAs = a.As
		s.SelectedTargets = []int{}
		return s
	case "KAIGE":
		if s.Phase != "skill" || pr == nil || pr.Type != "kaige" || pr.Source != HUMAN {
			return s
		}
		s.SkillPrompt = nil
		s.Phase = "resolving"
		if a.Use {
			return e.doKaige(s, pr.Source, pr.User, valueInt(pr.Target), pr.Kind)
		}
		return s
	case "HUOMO_START":
		if !e.huomoUsability(s, a.PlayerID).OK {
			return s
		}
		s.Players[a.PlayerID].HuomoPlay = true
		if !s.Players[a.PlayerID].IsHuman {
			return e.aiHuomoPlay(s, a.PlayerID)
		}
		s.Phase = "skill"
		s.SkillPrompt = &SkillPrompt{Type: "huomo", Source: a.PlayerID, When: "play", Selected: []string{}}
		s.SelectedCardID = ""
		s.SelectedTargets = []int{}
		return s
	case "HUOMO_TARGET":
		if s.Phase != "skill" || pr == nil || pr.Type != "huomo" || pr.Source != HUMAN || a.PlayerID < 0 || a.PlayerID >= len(s.Players) || !s.Players[a.PlayerID].Alive {
			return s
		}
		pr.Target = choose(sameInt(pr.Target, a.PlayerID), (*int)(nil), intp(a.PlayerID))
		pr.Selected = []string{}
		pr.Order = nil
		if pr.When == "prepare" {
			pr.Order = []string{}
			for _, c := range s.Deck[:min(len(s.Deck), max(0, s.Players[pr.Source].HP))] {
				pr.Order = append(pr.Order, c.ID)
			}
		}
		return s
	case "HUOMO_MOVE":
		if s.Phase != "skill" || pr == nil || pr.Type != "huomo" || pr.Source != HUMAN || pr.Order == nil {
			return s
		}
		i := indexOf(pr.Order, a.CardID)
		j := i + a.Dir
		if i < 0 || j < 0 || j >= len(pr.Order) {
			return s
		}
		pr.Order[i], pr.Order[j] = pr.Order[j], pr.Order[i]
		return s
	case "HUOMO_REORDER":
		if s.Phase != "skill" || pr == nil || pr.Type != "huomo" || pr.Source != HUMAN || pr.Order == nil {
			return s
		}
		from, to := indexOf(pr.Order, a.CardID), indexOf(pr.Order, a.TargetID)
		if from < 0 || to < 0 || from == to {
			return s
		}
		pr.Order = reorderStrings(pr.Order, from, to)
		return s
	case "HUOMO_PICK":
		if s.Phase != "skill" || pr == nil || pr.Type != "huomo" || pr.Source != HUMAN || pr.Target == nil {
			return s
		}
		if pr.When == "play" {
			if find(e.huomoTakeable(s, pr.Source, *pr.Target), func(c *Card) bool { return c.ID == a.CardID }) != nil {
				if len(pr.Selected) > 0 && pr.Selected[0] == a.CardID {
					pr.Selected = []string{}
				} else {
					pr.Selected = []string{a.CardID}
				}
			}
			return s
		}
		if find(e.huomoPool(s, pr.Source, *pr.Target), func(c *Card) bool { return c.ID == a.CardID }) == nil {
			return s
		}
		on := includes(pr.Selected, a.CardID)
		if !on && len(pr.Selected) >= max(0, s.Players[pr.Source].HP) {
			return s
		}
		if on {
			pr.Selected = filter(pr.Selected, func(id string) bool { return id != a.CardID })
		} else {
			pr.Selected = append(pr.Selected, a.CardID)
		}
		return s
	case "HUOMO_CONFIRM", "HUOMO_SKIP":
		if s.Phase != "skill" || pr == nil || pr.Type != "huomo" || pr.Source != HUMAN {
			return s
		}
		s.SkillPrompt = nil
		s.Phase = "play"
		if pr.When == "prepare" {
			if a.Type == "HUOMO_CONFIRM" && pr.Target != nil {
				s = e.pollute(e.reorderTop(s, pr.Order), pr.Source, *pr.Target, pr.Selected)
			}
			return e.finishPrepare(s)
		}
		if a.Type == "HUOMO_CONFIRM" && pr.Target != nil && len(pr.Selected) > 0 {
			return e.huomoUse(s, pr.Source, *pr.Target, pr.Selected[0])
		}
		if a.Type == "HUOMO_SKIP" && pr.Target == nil {
			s.Players[pr.Source].HuomoPlay = false
			s.Players[pr.Source].mark("huomoPlay")
		} else if pr.Target != nil {
			s = e.pushLog(s, fmt.Sprintf("%s 发动【活墨】，查看了 %s 的手牌。", e.nameOf(s, pr.Source), e.nameOf(s, *pr.Target)), "system")
		}
		return s
	case "INK_REVEAL":
		if s.Turn != a.PlayerID || s.Phase != "play" || s.InkCommit != "" {
			return s
		}
		c := find(s.Players[a.PlayerID].Hand, func(c *Card) bool { return c.ID == a.CardID })
		if c == nil || !e.inkHidden(s, a.PlayerID, c) {
			return s
		}
		return e.inkUse(s, a.PlayerID, c)
	case "INK_DYING":
		asker := e.dyingAsker(s)
		if asker == nil || *asker != HUMAN || s.Dying == nil {
			return s
		}
		c := find(s.Players[HUMAN].Hand, func(c *Card) bool { return c.ID == a.CardID })
		if c == nil || !e.inkHidden(s, HUMAN, c) {
			return s
		}
		shown := *c
		shown.Ink = false
		shown.mark("ink")
		for i, x := range s.Players[HUMAN].Hand {
			if x.ID == c.ID {
				s.Players[HUMAN].Hand[i] = &shown
			}
		}
		if shown.Kind == "tao" || (shown.Kind == "jiu" && s.Dying.Victim == HUMAN) {
			return e.processDying(e.useTaoOnDying(e.pushLog(s, fmt.Sprintf("%s 使用墨水牌，明示为%s。", e.nameOf(s, HUMAN), cardLabel(&shown))), HUMAN, c.ID))
		}
		s.Players[HUMAN].Hand = filter(s.Players[HUMAN].Hand, func(x *Card) bool { return x.ID != c.ID })
		s.Discard = append(s.Discard, &shown)
		return e.pushLog(s, fmt.Sprintf("%s 使用墨水牌，明示为%s，无效。", e.nameOf(s, HUMAN), cardLabel(&shown)))
	case "BANGZHU":
		if !e.bangzhuUsability(s, a.PlayerID).OK {
			return s
		}
		return e.doBangzhu(s, a.PlayerID)
	case "FUDI_CARD":
		if s.Phase != "skill" || pr == nil || pr.Type != "fudi" || pr.Source != HUMAN || ownedCard(s.Players[HUMAN], a.CardID) == nil {
			return s
		}
		pr.CardID = choose(pr.CardID == a.CardID, "", a.CardID)
		return s
	case "FUDI_TARGET":
		if s.Phase != "skill" || pr == nil || pr.Type != "fudi" || pr.Source != HUMAN || !includes(e.fudiTargets(s, HUMAN), a.PlayerID) {
			return s
		}
		pr.Target = choose(sameInt(pr.Target, a.PlayerID), (*int)(nil), intp(a.PlayerID))
		return s
	case "FUDI_CONFIRM":
		if s.Phase != "skill" || pr == nil || pr.Type != "fudi" || pr.Source != HUMAN || pr.CardID == "" || pr.Target == nil {
			return s
		}
		s.SkillPrompt = nil
		s.Phase = "play"
		return e.resume(e.doFudi(s, HUMAN, pr.CardID, *pr.Target))
	case "FUDI_PASS":
		if s.Phase != "skill" || pr == nil || pr.Type != "fudi" || pr.Source != HUMAN {
			return s
		}
		s.SkillPrompt = nil
		s.Phase = "play"
		return e.resume(s)
	case "WYQ_MODE":
		if a.Mode == "" || (s.Wyq != nil && s.Wyq.Mode == a.Mode) {
			s.Wyq = nil
			s.mark("wyq")
			s.SelectedCardID = ""
			s.SelectedTargets = []int{}
			return s
		}
		u := e.chujianUsability(s, HUMAN)
		if a.Mode == "zhijian" {
			u = e.zhijianUsability(s, HUMAN)
		}
		if !u.OK {
			return s
		}
		s.Wyq = &WyqState{Mode: a.Mode, Cards: []string{}}
		s.SelectedCardID = ""
		s.SelectedTargets = []int{}
		return s
	case "WYQ_CONFIRM":
		w := s.Wyq
		if w == nil || s.Phase != "play" || s.Turn != HUMAN || w.Target == nil {
			return s
		}
		if w.Mode == "zhijian" {
			if len(w.Cards) > 0 {
				s = e.doZhijian(s, HUMAN, w.Cards, *w.Target)
				s.Wyq = nil
			}
			return s
		}
		if w.From == nil {
			return s
		}
		return e.doChujian(s, HUMAN, *w.From, *w.Target)
	case "AI_ZHIJIAN":
		if s.Turn != a.PlayerID || s.Phase != "play" || !e.zhijianUsability(s, a.PlayerID).OK || a.Target == nil {
			return s
		}
		return e.doZhijian(s, a.PlayerID, a.CardIDs, *a.Target)
	case "AI_CHUJIAN":
		if s.Turn != a.PlayerID || s.Phase != "play" || a.Target == nil {
			return s
		}
		return e.doChujian(s, a.PlayerID, a.From, *a.Target)
	case "SHOUXI":
		if s.Phase != "skill" || pr == nil || pr.Type != "shouxi" || !sameInt(pr.Target, HUMAN) {
			return s
		}
		s.SkillPrompt = nil
		s.Phase = "play"
		if a.Judge {
			s = e.startShouxi(s, *pr.Target, pr.Source, pr.Amount, pr.BySha)
		} else {
			s = e.applyDamage(e.pushLog(s, fmt.Sprintf("%s 不发动【受袭】。", e.nameOf(s, HUMAN))), *pr.Target, pr.Amount, pr.Source, pr.BySha)
		}
		if s.Phase == "play" {
			return e.resume(s)
		}
		return s
	case "JIANSWAP":
		if s.Phase != "skill" || pr == nil || pr.Type != "jianswap" || !firstIs(pr.Queue, HUMAN) {
			return s
		}
		pr.Queue = pr.Queue[1:]
		if a.Use && len(s.Players[HUMAN].Jian) > 0 {
			s, pr = e.swapJudge(s, pr, HUMAN)
		}
		s.SkillPrompt = nil
		s.Phase = "play"
		s = e.stepSwap(s, pr)
		if s.Phase == "play" {
			return e.resume(s)
		}
		return s
	case "JIANBONUS":
		if s.Phase != "skill" || pr == nil || pr.Type != "jianbonus" || pr.Source != HUMAN || pr.Target == nil {
			return s
		}
		n := 0
		if a.Use {
			n = len(s.Players[*pr.Target].Jian)
		}
		s.SkillPrompt = nil
		s.Phase = "play"
		if n > 0 {
			s = e.removeJian(s, *pr.Target, pr.Source)
		}
		s = e.anshaHit(s, pr.Source, *pr.Target, 1+n)
		if s.Phase == "play" {
			return e.resume(s)
		}
		return s
	case "TOGGLE_ANLIU":
		if !s.AnliuMode && !e.anliuUsability(s, HUMAN).OK {
			return s
		}
		s.AnliuMode = !s.AnliuMode
		s.SelectedCardID = ""
		s.SelectedTargets = []int{}
		return s
	case "CANCEL_TARGET":
		s.SelectedTargets = []int{}
		return s
	case "CANCEL":
		s.SelectedTargets = []int{}
		if s.InkCommit != "" {
			return s
		}
		s.SelectedCardID = ""
		s.Wyq = nil
		s.mark("wyq")
		return s
	case "PLAY":
		if !e.playButtonState(s).OK {
			return s
		}
		c := e.selectedCard(s)
		s = e.humanOrAiPlay(s, HUMAN, c.ID, s.SelectedTargets, s.AnliuMode, "")
		s.AnliuMode = false
		s.InkCommit = ""
		s.HuomoFree = ""
		s.mark("inkCommit", "huomoFree")
		return s
	case "AI_PLAY":
		if s.Turn != a.PlayerID || s.Phase != "play" {
			return s
		}
		chosen := a.Targets
		if chosen == nil && a.Target != nil {
			chosen = []int{*a.Target}
		}
		return e.humanOrAiPlay(s, a.PlayerID, a.CardID, chosen, a.Anliu, a.As)
	case "RESOLVE":
		if s.Phase != "resolving" {
			return s
		}
		return e.resolve(s)
	case "RESPOND":
		pd := s.Pending
		if s.Phase != "respond" || pd == nil || s.Ask == nil {
			return s
		}
		c := find(s.Players[HUMAN].Hand, func(c *Card) bool { return c.ID == a.CardID })
		if c == nil {
			return s
		}
		if e.inkHidden(s, HUMAN, c) {
			shown := *c
			shown.Ink = false
			shown.mark("ink")
			for i, x := range s.Players[HUMAN].Hand {
				if x.ID == c.ID {
					s.Players[HUMAN].Hand[i] = &shown
				}
			}
			c = &shown
			against := e.respondAgainst(s)
			if c.Kind != s.Ask.Need || (against != nil && e.fudiBlocked(s, HUMAN, *against, c.Kind)) {
				s.Players[HUMAN].Hand = filter(s.Players[HUMAN].Hand, func(x *Card) bool { return x.ID != c.ID })
				s.Discard = append(s.Discard, c)
				s.SelectedCardID = ""
				return e.reduce(e.pushLog(s, fmt.Sprintf("%s 打出墨水牌，明示为%s，不是需要的牌，响应失败。", e.nameOf(s, HUMAN), cardLabel(c))), Action{Type: "GIVE_UP"})
			}
			s = e.pushLog(s, fmt.Sprintf("%s 打出墨水牌，明示为%s。", e.nameOf(s, HUMAN), cardLabel(c)))
		}
		if c.Kind != s.Ask.Need {
			return s
		}
		s.Ask = nil
		s.SelectedCardID = ""
		if pd.Type == "sha" {
			return e.playCard(s, HUMAN, c.ID, &Pending{Type: "shan", Source: pd.Source, Target: HUMAN}, "响应")
		}
		if pd.Type == "aoe" {
			return e.stepAoe(e.respondCard(s, HUMAN, c.ID, cardDefs[pd.Kind].Name), pd)
		}
		if pd.Type == "duel" {
			s = e.respondCard(s, HUMAN, c.ID, "决斗")
			pd.Cur = choose(pd.Cur == pd.Source, pd.Target, pd.Source)
			return e.stepDuel(s, pd)
		}
		return s
	case "GIVE_UP":
		pd := s.Pending
		if s.Phase != "respond" || pd == nil {
			return s
		}
		s.Phase = "play"
		s.Ask = nil
		s.SelectedCardID = ""
		s = e.pushLog(s, fmt.Sprintf("%s 放弃响应。", e.nameOf(s, HUMAN)))
		if pd.Type == "sha" {
			s.Pending = nil
			return e.damage(s, HUMAN, pd.Dmg, pd.Source, true)
		}
		if pd.Type == "aoe" {
			entersDying := s.Mode != "demo6" && s.Players[HUMAN].HP-1 <= 0
			s.Pending = pd
			s = e.damage(s, HUMAN, 1, pd.Source)
			if entersDying || s.Phase != "play" {
				return s
			}
			return e.stepAoe(s, pd)
		}
		if pd.Type == "duel" {
			s.Pending = nil
			return e.damage(s, HUMAN, 1, choose(pd.Cur == pd.Source, pd.Target, pd.Source))
		}
		return s
	case "MIRROR_JUDGE":
		pd := s.Pending
		if s.Phase != "respond" || pd == nil || s.Ask == nil || !s.Ask.Mirror {
			return s
		}
		ask := *s.Ask
		next, card := e.judge(s, HUMAN, "护心镜")
		if card == nil || !isRed(card.Suit) {
			if card != nil {
				next = e.pushLog(next, "【护心镜】判定为黑色，未能生效。")
			}
			ask.Mirror = false
			ask.mark("mirror")
			ask.Text = strings.Replace(ask.Text, "可发动【护心镜】判定，或", "", 1)
			next.Ask = &ask
			return next
		}
		next.Ask = nil
		next.SelectedCardID = ""
		next = e.pushLog(next, fmt.Sprintf("【护心镜】判定为红色，视为 %s 打出了【闪】。", e.nameOf(next, HUMAN)))
		if pd.Type == "aoe" {
			return e.stepAoe(next, pd)
		}
		next.Pending = nil
		next.Phase = "play"
		return next
	case "PICK_CARD":
		pd := s.Pending
		if s.Phase != "pick" || pd == nil || pd.Type != "take" || pd.Source != HUMAN || s.TakeRequest == nil || a.RequestID != s.TakeRequest.ID || a.Revision != s.TakeRequest.Revision {
			return s
		}
		return e.takeCard(s, pd, a.Area, a.Slot)
	case "DYING_SAVE", "DYING_JIU":
		asker := e.dyingAsker(s)
		if asker == nil || *asker != HUMAN {
			return s
		}
		kind := "tao"
		if a.Type == "DYING_JIU" {
			if s.Dying == nil || s.Dying.Victim != HUMAN {
				return s
			}
			kind = "jiu"
		}
		c := find(s.Players[HUMAN].Hand, func(c *Card) bool { return c.Kind == kind })
		if c == nil {
			return s
		}
		return e.processDying(e.useTaoOnDying(s, HUMAN, c.ID))
	case "DYING_PASS":
		asker := e.dyingAsker(s)
		if asker == nil || *asker != HUMAN || s.Dying == nil {
			return s
		}
		s.Dying.Queue = s.Dying.Queue[1:]
		return e.processDying(s)
	case "END_TURN":
		if s.Phase != "play" || s.InkCommit != "" {
			return s
		}
		if s.Wyq != nil {
			s.Wyq = nil
			s.mark("wyq")
		}
		need := e.discardNeed(s, s.Turn)
		if s.Players[s.Turn].IsHuman && need > 0 {
			p := s.Players[HUMAN]
			s.Phase = "discard"
			s.DiscardSel = []string{}
			s.SelectedCardID = ""
			s.SelectedTargets = []int{}
			return e.pushLog(s, fmt.Sprintf("%s 进入弃牌阶段：手牌 %d 张，体力 %d，需弃置 %d 张。", e.nameOf(s, HUMAN), len(realHand(p)), p.HP, need), "system")
		}
		return e.endTurn(s)
	case "TOGGLE_DISCARD":
		if s.Phase != "discard" {
			return s
		}
		c := find(realHand(s.Players[HUMAN]), func(c *Card) bool { return c.ID == a.CardID })
		if c == nil || (c.Ink && e.has(s, HUMAN, "dafen")) {
			return s
		}
		if includes(s.DiscardSel, a.CardID) {
			s.DiscardSel = filter(s.DiscardSel, func(id string) bool { return id != a.CardID })
			return s
		}
		if len(s.DiscardSel) >= e.discardNeed(s, HUMAN) {
			return s
		}
		s.DiscardSel = append(s.DiscardSel, a.CardID)
		return s
	case "CLEAR_DISCARD":
		if s.Phase == "discard" {
			s.DiscardSel = []string{}
		}
		return s
	case "CONFIRM_DISCARD":
		if s.Phase != "discard" || len(s.DiscardSel) != e.discardNeed(s, HUMAN) {
			return s
		}
		s.Phase = "play"
		return e.endTurn(e.discardCards(s, HUMAN, s.DiscardSel))
	}
	return s
}
func valueInt(p *int) int {
	if p == nil {
		return 0
	}
	return *p
}
func (e *Engine) humanOrAiPlay(s *State, pid int, cardID string, chosen []int, anliu bool, as string) *State {
	prev := cloneState(s)
	if e.guiluActive(s, pid) {
		if as == "" {
			as = s.GuiluAs
		}
		if as == "" {
			as = "ansha"
		}
		var target *int
		if len(chosen) > 0 {
			target = intp(chosen[0])
		}
		return e.maybeKaige(prev, e.playConverted(s, pid, cardID, as, target))
	}
	return e.maybeKaige(prev, e.humanOrAiPlayRaw(s, pid, cardID, chosen, anliu))
}
func (e *Engine) humanOrAiPlayRaw(s *State, pid int, cardID string, chosen []int, anliu bool) *State {
	real := find(s.Players[pid].Hand, func(c *Card) bool { return c.ID == cardID })
	before := cloneState(s)
	if anliu || (real != nil && real.Kind == "ansha") {
		played := e.playAnsha(s, pid, cardID, chosen, anliu)
		if reflect.DeepEqual(before, played) || real == nil || !e.has(s, pid, "lianmou") || played.Pending == nil || played.Pending.Type != "ansha" {
			return played
		}
		card := *real
		card.Kind = "ansha"
		return e.startAllyTargets(played, pid, &card, []int{played.Pending.Target}, played.Pending)
	}
	var target *int
	if len(chosen) > 0 {
		target = intp(chosen[0])
	}
	next := e.directPlay(s, pid, cardID, target)
	if reflect.DeepEqual(before, next) || real == nil || !e.has(s, pid, "lianmou") || next.Pending == nil || cardDefs[real.Kind].Equip != nil {
		return next
	}
	pd := next.Pending
	targets := []int{pid}
	if pd.Type == "aoe" {
		targets = slices.Clone(pd.Queue)
	} else if pendingHasTarget(pd) {
		targets = []int{pd.Target}
	}
	return e.startAllyTargets(next, pid, real, targets, pd)
}
func (e *Engine) directPlay(s *State, pid int, cardID string, target *int) *State {
	c := find(s.Players[pid].Hand, func(c *Card) bool { return c.ID == cardID })
	if c == nil || !e.cardUsability(s, pid, c).OK {
		return s
	}
	who := e.nameOf(s, pid)
	switch c.Kind {
	case "sha":
		if target == nil || !includes(e.legalTargets(s, pid, c), *target) {
			return s
		}
		dmg := 1 + s.Players[pid].Drunk
		alcohol := ""
		if dmg > 1 {
			alcohol = "（酒）"
		}
		s = e.pushLog(s, fmt.Sprintf("%s 对 %s 使用【杀】%s。", who, e.nameOf(s, *target), alcohol))
		s.Players[pid].Drunk = 0
		if !e.hengmei(s, pid, c) {
			s.ShaUsed = true
			s.ShaTimes++
			s.mark("shaTimes")
		}
		s.Aim = &Aim{Source: pid, Target: *target, Key: s.Seq}
		return e.playCard(s, pid, c.ID, &Pending{Type: "sha", Source: pid, Target: *target, Dmg: dmg, Black: !isRed(c.Suit)}, "→ "+e.nameOf(s, *target))
	case "jiu":
		if !e.hengmei(s, pid, c) {
			s.Players[pid].JiuUsed = true
		}
		return e.playCard(s, pid, c.ID, &Pending{Type: "jiu", Source: pid}, "")
	case "juedou", "chai", "shun":
		if target == nil || !includes(e.legalTargets(s, pid, c), *target) {
			return s
		}
		s = e.pushLog(s, fmt.Sprintf("%s 对 %s 使用%s。", who, e.nameOf(s, *target), cardLabel(c)))
		s.Aim = &Aim{Source: pid, Target: *target, Key: s.Seq}
		pd := &Pending{Type: "take", Mode: c.Kind, Source: pid, Target: *target}
		if c.Kind == "juedou" {
			pd = &Pending{Type: "duel", Source: pid, Target: *target, Cur: *target}
		}
		return e.playCard(s, pid, c.ID, pd, "→ "+e.nameOf(s, *target))
	case "nanman", "wanjian":
		queue := e.aoeTargets(s, pid, c.Kind)
		s = e.pushLog(s, fmt.Sprintf("%s 使用%s。", who, cardLabel(c)))
		if len(queue) > 0 {
			s.Aim = &Aim{Source: pid, Target: queue[0], Targets: slices.Clone(queue), Key: s.Seq}
		}
		return e.playCard(s, pid, c.ID, &Pending{Type: "aoe", Kind: c.Kind, Source: pid, Queue: queue}, "→ 所有其他角色")
	case "tao", "wuzhong":
		return e.playCard(s, pid, c.ID, &Pending{Type: c.Kind, Source: pid}, "")
	default:
		return e.equipCard(s, pid, c)
	}
}
func (e *Engine) playAnsha(s *State, pid int, cardID string, targets []int, anliu bool) *State {
	real := find(s.Players[pid].Hand, func(c *Card) bool { return c.ID == cardID })
	if real == nil {
		return s
	}
	if anliu && !e.anliuUsability(s, pid).OK {
		return s
	}
	virt := *real
	virt.Kind = "ansha"
	if !anliu && !e.cardUsability(s, pid, &virt).OK {
		return s
	}
	legal := e.legalTargets(s, pid, &virt)
	picked := []int{}
	for _, t := range targets {
		if includes(legal, t) && !includes(picked, t) && len(picked) < e.maxTargets(s, pid, &virt) {
			picked = append(picked, t)
		}
	}
	if len(picked) == 0 {
		return s
	}
	names := []string{}
	for _, t := range picked {
		names = append(names, e.nameOf(s, t))
	}
	joined := strings.Join(names, "、")
	if anliu {
		s.Players[pid].AnliuUsed = true
		s = e.pushLog(s, fmt.Sprintf("%s 发动【暗流】，将%s当作【暗杀】对 %s 使用。", e.nameOf(s, pid), cardLabel(real), joined))
	} else {
		s = e.pushLog(s, fmt.Sprintf("%s 对 %s 使用【暗杀】。", e.nameOf(s, pid), joined))
	}
	s.Aim = &Aim{Source: pid, Target: picked[0], Targets: slices.Clone(picked), Key: s.Seq}
	effects := []*Pending{}
	for _, target := range picked {
		effects = append(effects, &Pending{Type: "ansha", Source: pid, Target: target})
	}
	note := "→ " + joined
	if anliu {
		note = "暗流·暗杀 " + note
	}
	s = e.playCard(s, pid, real.ID, effects[0], note)
	s.EffectQueue = append(effects[1:], s.EffectQueue...)
	return s
}
