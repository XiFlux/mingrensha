package localgame

import (
	"fmt"
	"sort"
	"strings"
)

func ownedCard(p *Player, id string) *Card {
	if c := find(realHand(p), func(c *Card) bool { return c.ID == id }); c != nil {
		return c
	}
	return find(equipList(p), func(c *Card) bool { return c.ID == id })
}

type DeckTransfer struct {
	PlayerID int    `json:"playerId"`
	CardID   string `json:"cardId"`
}

func (e *Engine) wanzunUsability(s *State, pid int) Usability {
	p := s.Players[pid]
	if !p.Alive || !e.has(s, pid, "wanzun") {
		return Usability{Reason: "没有【挽尊】"}
	}
	if s.Phase != "play" || s.Turn != pid {
		return Usability{Reason: "只能在你的出牌阶段发动"}
	}
	if p.WanzunUsed {
		return Usability{Reason: "本回合已发动【挽尊】"}
	}
	if find(s.Players, func(x *Player) bool { return x.Alive && x.HP > p.HP && cardCount(x) > 0 }) == nil {
		return Usability{Reason: "没有体力高于你且有牌的角色"}
	}
	return Usability{OK: true}
}
func (e *Engine) putCardsIntoDeck(s *State, entries []DeckTransfer, end string) *State {
	if len(entries) == 0 {
		return s
	}
	seen := map[string]bool{}
	for _, x := range entries {
		if seen[x.CardID] || x.PlayerID < 0 || x.PlayerID >= len(s.Players) || !s.Players[x.PlayerID].Alive || ownedCard(s.Players[x.PlayerID], x.CardID) == nil {
			return s
		}
		seen[x.CardID] = true
	}
	return e.triggerCiyou(e.moveToDeck(s, entries, end), len(entries))
}
func (e *Engine) moveToDeck(s *State, entries []DeckTransfer, end string) *State {
	cards := []*Card{}
	for _, x := range entries {
		p := s.Players[x.PlayerID]
		c := ownedCard(p, x.CardID)
		cards = append(cards, c)
		p.Hand = filter(p.Hand, func(c *Card) bool { return c.ID != x.CardID })
		for _, slot := range []string{"weapon", "armor", "plus", "minus"} {
			if c := p.Equips.Get(slot); c != nil && c.ID == x.CardID {
				p.Equips.Set(slot, nil)
			}
		}
		e.pushLog(s, fmt.Sprintf("%s 将一张牌背面朝上置于牌堆%s。", e.nameOf(s, x.PlayerID), choose(end == "top", "顶", "底")), "system")
	}
	if end == "top" {
		s.Deck = append(cards, s.Deck...)
	} else {
		s.Deck = append(s.Deck, cards...)
	}
	s.Seq++
	return s
}
func (e *Engine) processWanzun(s *State) *State {
	for s.SkillPrompt != nil && s.SkillPrompt.Type == "wanzun" {
		pr := s.SkillPrompt
		if len(pr.Queue) == 0 {
			s.Phase = "play"
			s.SkillPrompt = nil
			return e.triggerCiyou(s, pr.Count)
		}
		pid := pr.Queue[0]
		p := s.Players[pid]
		if !p.Alive || cardCount(p) == 0 {
			pr.Queue = pr.Queue[1:]
			pr.SelectedID = ""
			e.pushLog(s, fmt.Sprintf("%s 无牌可置入，跳过【挽尊】。", e.nameOf(s, pid)))
			continue
		}
		if p.IsHuman {
			return s
		}
		cards := append(append([]*Card{}, realHand(p)...), equipList(p)...)
		sort.SliceStable(cards, func(i, j int) bool { return e.cheapness(p, cards[i]) > e.cheapness(p, cards[j]) })
		e.moveToDeck(s, []DeckTransfer{{pid, cards[0].ID}}, "bottom")
		pr.Queue = pr.Queue[1:]
		pr.Count++
		pr.SelectedID = ""
	}
	return s
}
func (e *Engine) seatSequence(s *State, source int) []int {
	out := []int{}
	for i := 1; i < len(s.Players); i++ {
		id := (source + i) % len(s.Players)
		if s.Players[id].Alive {
			out = append(out, id)
		}
	}
	return out
}
func (e *Engine) ciyouRecipients(s *State, source int) []int {
	return append([]int{source}, filter(e.seatSequence(s, source), func(id int) bool { return s.Players[id].HP <= s.Players[source].HP })...)
}
func (e *Engine) triggerCiyou(s *State, count int) *State {
	owner := find(s.Players, func(p *Player) bool { return p.Alive && e.has(s, p.ID, "ciyou") })
	if owner == nil || count == 0 || len(s.Deck) == 0 {
		return s
	}
	resume := &ResumePrompt{Phase: s.Phase, SkillPrompt: s.SkillPrompt}
	s.Phase = "skill"
	s.SkillPrompt = &SkillPrompt{Type: "ciyou", Source: owner.ID, Count: count, Stage: "choose", Cards: []*Card{}, Recipients: e.ciyouRecipients(s, owner.ID), Resume: resume}
	e.pushLog(s, fmt.Sprintf("%s 可发动【慈幼】：此次共 %d 张牌置入牌堆。", e.nameOf(s, owner.ID), count), "system")
	if owner.IsHuman {
		return s
	}
	e.chooseCiyou(s, "bottom")
	pr := s.SkillPrompt
	if pr == nil || pr.Type != "ciyou" {
		return s
	}
	sort.SliceStable(pr.Cards, func(i, j int) bool { return e.cheapness(owner, pr.Cards[i]) < e.cheapness(owner, pr.Cards[j]) })
	return e.finishCiyou(s)
}
func (e *Engine) chooseCiyou(s *State, end string) *State {
	pr := s.SkillPrompt
	if pr == nil || pr.Type != "ciyou" || pr.Stage != "choose" {
		return s
	}
	if end == "" {
		s.Phase = pr.Resume.Phase
		s.SkillPrompt = pr.Resume.SkillPrompt
		return e.pushLog(s, fmt.Sprintf("%s 不发动【慈幼】。", e.nameOf(s, pr.Source)), "system")
	}
	n := min(pr.Count, len(s.Deck))
	cards := append([]*Card{}, s.Deck[:n]...)
	if end == "bottom" {
		cards = append([]*Card{}, s.Deck[len(s.Deck)-n:]...)
		for i, j := 0, len(cards)-1; i < j; i, j = i+1, j-1 {
			cards[i], cards[j] = cards[j], cards[i]
		}
		s.Deck = s.Deck[:len(s.Deck)-n]
	} else {
		s.Deck = s.Deck[n:]
	}
	pr.Stage = "order"
	pr.End = end
	pr.Cards = cards
	labels := []string{}
	for _, c := range cards {
		labels = append(labels, cardLabel(c))
	}
	return e.pushLog(s, fmt.Sprintf("%s 发动【慈幼】，展示牌堆%s的 %d 张牌：%s。", e.nameOf(s, pr.Source), choose(end == "top", "顶", "底"), n, strings.Join(labels, "")), "system")
}
func (e *Engine) finishCiyou(s *State) *State {
	pr := s.SkillPrompt
	if pr == nil || pr.Type != "ciyou" || pr.Stage != "order" {
		return s
	}
	recipients := filter(pr.Recipients, func(id int) bool { return s.Players[id].Alive })
	if len(recipients) == 0 {
		s.Deck = append(pr.Cards, s.Deck...)
		s.Phase = pr.Resume.Phase
		s.SkillPrompt = pr.Resume.SkillPrompt
		return s
	}
	for i, c := range pr.Cards {
		pid := recipients[i%len(recipients)]
		s.Players[pid].Hand = append(s.Players[pid].Hand, c)
		e.pushLog(s, fmt.Sprintf("%s 因【慈幼】获得%s。", e.nameOf(s, pid), cardLabel(c)), "system")
	}
	s.Phase = pr.Resume.Phase
	s.SkillPrompt = pr.Resume.SkillPrompt
	s.Seq++
	return s
}

func (e *Engine) roundSkills(s *State) *State {
	h := s.Huidi
	if h == nil {
		return s
	}
	if s.Round == h.FloodRound {
		for _, p := range s.Players {
			if p.Alive && p.ID != h.Source {
				p.Chongyan = true
			}
		}
		return e.pushLog(s, fmt.Sprintf("第 %d 轮开始：【毁堤】生效，除 %s 外的存活角色获得【冲淹】。", s.Round, e.nameOf(s, h.Source)), "system")
	}
	if s.Round == h.AftermathRound {
		for _, p := range s.Players {
			if p.Alive {
				p.Chongyan = false
				p.Yuhuo = true
			}
		}
		return e.pushLog(s, fmt.Sprintf("第 %d 轮开始：所有存活角色失去【冲淹】，获得【余祸】。", s.Round), "system")
	}
	return s
}
func (e *Engine) beginTurn(s *State) *State {
	e.pushLog(s, fmt.Sprintf("第 %d 轮 · %s 的回合开始。", s.Round, e.nameOf(s, s.Turn)), "system")
	p := s.Players[s.Turn]
	p.ModePrepareDone = false
	p.mark("modePrepareDone")
	if s.Mode == "landlord3" && p.Team == "landlord" && !p.ModePrepareDone {
		p.ModePrepareDone = true
		e.draw(s, s.Turn, 1)
		p = s.Players[s.Turn]
		e.pushLog(s, fmt.Sprintf("%s 发动模式技能【跋扈】，准备阶段摸一张牌。", e.nameOf(s, s.Turn)), "system")
	}
	p.Turns++
	if w := p.WJW; w != nil {
		w.Lost = 0
		w.Converted = 0
		w.Dealt = 0
		w.PrepDone = false
		w.HitThisTurn = false
		w.mark("hitThisTurn")
	}
	if p.LP != nil && p.LP.WeianLost {
		p.LP.WeianLost = false
		e.pushLog(s, fmt.Sprintf("%s 重新获得【危安】。", e.nameOf(s, s.Turn)), "system")
	}
	if !e.fenggongAtPlay(s, p.ID) {
		e.checkFenggong(s)
		if s.Phase == "skill" {
			return s
		}
	}
	return e.finishPrepare(s)
}
func (e *Engine) finishPrepare(s *State) *State {
	p := s.Players[s.Turn]
	if p.WJW != nil && p.Alive && !p.WJW.PrepDone {
		p.WJW.PrepDone = true
		n := max(0, p.HP)
		if p.WJW.Mission != "fail" && n > 0 {
			if p.IsHuman {
				s.Phase = "skill"
				s.SkillPrompt = &SkillPrompt{Type: "guilu", Source: p.ID, Max: n}
				return s
			}
			e.guiluLose(s, p.ID, e.aiGuiluX(s, p.ID))
			if s.Phase == "dying" || s.Phase == "over" {
				return s
			}
		}
	}
	if e.has(s, p.ID, "qibi") && p.Alive && !p.HuomoPrep {
		p.HuomoPrep = true
		if p.IsHuman {
			s.Phase = "skill"
			s.SkillPrompt = &SkillPrompt{Type: "huomo", Source: p.ID, When: "prepare", Selected: []string{}}
			return s
		}
		e.aiHuomo(s, p.ID)
	}
	if p.Chongyan && cardCount(p) > 0 {
		if p.Meng && p.IsHuman {
			s.Phase = "skill"
			s.SkillPrompt = &SkillPrompt{Type: "chongyan", PlayerID: p.ID}
			return s
		}
		kh, ke := "", ""
		if p.Meng {
			c := find(p.Hand, func(c *Card) bool { return c.Kind == "tao" })
			if c == nil {
				c = find(p.Hand, func(c *Card) bool { return c.Kind == "shan" })
			}
			if c == nil && len(p.Hand) > 0 {
				c = p.Hand[0]
			}
			if c != nil {
				kh = c.ID
			}
			for _, slot := range []string{"armor", "weapon", "plus", "minus"} {
				if c := p.Equips.Get(slot); c != nil {
					ke = c.ID
					break
				}
			}
		}
		e.floodDiscard(s, p.ID, kh, ke)
	}
	return e.beginDraw(s)
}
func (e *Engine) floodDiscard(s *State, pid int, keepHand, keepEquip string) *State {
	p := s.Players[pid]
	all := append(append([]*Card{}, p.Hand...), equipList(p)...)
	p.Hand = filter(p.Hand, func(c *Card) bool { return p.Meng && c.ID == keepHand })
	for _, slot := range []string{"weapon", "armor", "plus", "minus"} {
		c := p.Equips.Get(slot)
		if c != nil && !(p.Meng && c.ID == keepEquip) {
			p.Equips.Set(slot, nil)
		}
	}
	kept := map[string]bool{}
	for _, c := range append(append([]*Card{}, p.Hand...), equipList(p)...) {
		kept[c.ID] = true
	}
	dropped := filter(all, func(c *Card) bool { return !kept[c.ID] })
	s.Discard = append(s.Discard, dropped...)
	s.SkillPrompt = nil
	s.Phase = "play"
	extra := ""
	if p.Meng {
		extra = fmt.Sprintf("，保留手牌 %d 张、装备 %d 张", len(p.Hand), len(equipList(p)))
	}
	return e.pushLog(s, fmt.Sprintf("%s 的【冲淹】生效，弃置 %d 张牌%s。", e.nameOf(s, pid), len(dropped), extra), "system")
}
func (e *Engine) beginDraw(s *State) *State {
	p := s.Players[s.Turn]
	if !e.has(s, p.ID, "lianmou") {
		return e.finishDraw(s, DRAW_PER_TURN)
	}
	for _, pl := range s.Players {
		pl.Meng = false
	}
	e.pushLog(s, fmt.Sprintf("%s 的摸牌阶段开始，清除所有“盟”标记，发动【联谋】。", e.nameOf(s, p.ID)), "system")
	s.Phase = "skill"
	s.SkillPrompt = &SkillPrompt{Type: "lianmou", Source: p.ID, Queue: e.seatSequence(s, p.ID)}
	return e.processOffers(s)
}
func (e *Engine) finishDraw(s *State, count0 int) *State {
	p := s.Players[s.Turn]
	penalty := 0
	if s.Mode == "team4" && p.LogicalSeat == 1 && p.NormalDraws == 0 {
		penalty = 1
	}
	bonus := 0
	if p.LP != nil && p.LP.Luanquan {
		bonus = 2
	}
	count := max(0, count0+bonus-penalty)
	n := count
	if p.Yuhuo {
		n = (count + 1) / 2
	}
	before := len(p.Hand)
	s.SkillPrompt = nil
	s.Phase = "play"
	e.draw(s, p.ID, n)
	p = s.Players[s.Turn]
	p.NormalDraws++
	extra := ""
	if penalty > 0 {
		extra += "（一号首次正常摸牌少一张）"
	}
	if bonus > 0 {
		extra += "（【乱权】额外 2 张）"
	}
	if p.Yuhuo {
		extra += fmt.Sprintf("（【余祸】：%d 减半，向上取整）", count)
	}
	e.pushLog(s, fmt.Sprintf("%s 摸牌阶段摸 %d 张牌%s。", e.nameOf(s, p.ID), len(p.Hand)-before, extra), "system")
	if e.fenggongAtPlay(s, p.ID) {
		return e.checkFenggong(s)
	}
	return s
}
func (e *Engine) weianLevel(s *State, pid, source int) int {
	p := s.Players[pid]
	lp := p.LP
	if lp == nil || lp.WeianLost || !e.has(s, pid, "weian") {
		return 0
	}
	if lp.Weian == 1 {
		if len(realHand(p)) > 0 {
			return 1
		}
		return 0
	}
	if source != pid && s.Players[source].Alive && cardCount(s.Players[source]) > 0 {
		return 2
	}
	return 0
}
func (e *Engine) aiWantsWeian(s *State, pid int, pd *Pending) bool {
	me := s.Players[pid]
	shan := find(me.Hand, func(c *Card) bool { return c.Kind == "shan" }) != nil
	lethal := me.HP-pd.Dmg <= 0
	if me.LP.Weian == 2 {
		return !shan || lethal
	}
	return (!shan && len(me.Hand) <= 2) || (lethal && !shan)
}
func (e *Engine) useWeian(s *State, pid, source int) *State {
	lv := e.weianLevel(s, pid, source)
	if lv == 0 {
		return s
	}
	who := e.nameOf(s, pid)
	s.Ask = nil
	s.SelectedCardID = ""
	p := s.Players[pid]
	if lv == 1 {
		all := realHand(p)
		p.Hand = filter(p.Hand, func(c *Card) bool { return c.Virtual })
		s.Discard = append(s.Discard, all...)
		s.DiscardFx = &DiscardEvent{PID: pid, Cards: all, Key: s.Seq}
		s.Seq++
		e.pushLog(s, fmt.Sprintf("%s 发动【危安】，弃置所有 %d 张手牌，%s 的【杀】对其无效。", who, len(all), e.nameOf(s, source)), "system")
		s.Pending = nil
		s.Phase = "play"
		return s
	}
	p.LP.WeianLost = true
	e.pushLog(s, fmt.Sprintf("%s 发动【危安】，%s 的【杀】对其无效；%s 失去【危安】直至其下个回合开始。", who, e.nameOf(s, source), who), "system")
	take := &Pending{Type: "take", Mode: "chai", Source: pid, Target: source, Context: "weian"}
	s.Pending = take
	return e.stepTake(s, take)
}
func (e *Engine) fenggongAtPlay(s *State, pid int) bool {
	skill := e.declaredSkill(s, pid, "fenggong")
	return skill != nil && skill.Implementation != nil && skill.Implementation.Handler == "builtin/fenggong@2"
}

func (e *Engine) checkFenggong(s *State) *State {
	p := s.Players[s.Turn]
	if p.LP == nil || p.LP.Awakened || p.Turns < 3 || !p.Alive || !e.has(s, p.ID, "fenggong") {
		return s
	}
	atPlay := e.fenggongAtPlay(s, p.ID)
	when, message := "", "%s 已存活 2 回合，觉醒技【逢共】触发：更名为“江青”。"
	if atPlay {
		when, message = "play", "%s 已存活 2 回合，出牌阶段开始，发动【逢共】。"
	}
	e.pushLog(s, fmt.Sprintf(message, e.nameOf(s, p.ID)), "system")
	if p.IsHuman {
		s.Phase = "skill"
		s.SkillPrompt = &SkillPrompt{Type: "fenggong", Source: p.ID, When: when, Picks: []int{}}
		return s
	}
	e.applyFenggong(s, p.ID, []int{1, 3})
	if atPlay {
		return s
	}
	return e.finishPrepare(s)
}
func (e *Engine) applyFenggong(s *State, pid int, picks []int) *State {
	p := s.Players[pid]
	p.LP.Awakened = true
	atPlay := e.fenggongAtPlay(s, pid)
	if includes(picks, 1) {
		p.LP.Weian = 2
		if atPlay {
			p.LP.Xigu = false
		}
	}
	if includes(picks, 2) {
		p.LP.Xigu = false
		p.LP.Luanquan = true
	}
	if includes(picks, 3) {
		p.MaxHP++
		p.HP = min(p.MaxHP, p.HP+1)
	}
	names := map[int]string{1: "失去【戏骨】，强化【危安】", 2: "失去【戏骨】，获得【乱权】", 3: "体力上限 +1 并回复 1 点体力"}
	if !atPlay {
		names[1], names[2] = "强化【危安】", "失去【戏骨】获得【乱权】"
	}
	parts := []string{}
	for _, k := range picks {
		parts = append(parts, names[k])
	}
	e.pushLog(s, "江青选择："+strings.Join(parts, "；")+"。", "system")
	s.Phase = "play"
	s.SkillPrompt = nil
	return s
}
func (e *Engine) processOffers(s *State) *State {
	for s.SkillPrompt != nil && s.SkillPrompt.Type == "lianmou" {
		pr := s.SkillPrompt
		if len(pr.Queue) == 0 {
			return e.finishDraw(s, DRAW_PER_TURN+pr.Bonus)
		}
		actor := pr.Queue[0]
		p := s.Players[actor]
		if p.IsHuman && p.Alive {
			return s
		}
		accept := p.Alive && choose(s.Mode == "demo6", actor%2 == 1, allied(s, actor, pr.Source))
		e.offer(s, accept)
	}
	return s
}
func (e *Engine) offer(s *State, accept bool) *State {
	pr := s.SkillPrompt
	if pr == nil || pr.Type != "lianmou" || len(pr.Queue) == 0 {
		return s
	}
	actor := pr.Queue[0]
	text := "不参与【联谋】"
	if accept {
		s.Players[actor].Meng = true
		pr.Bonus++
		text = fmt.Sprintf("令 %s 多摸一张牌，获得“盟”", e.nameOf(s, pr.Source))
	}
	e.pushLog(s, fmt.Sprintf("%s %s。", e.nameOf(s, actor), text), "system")
	pr.Queue = pr.Queue[1:]
	return s
}
func (e *Engine) huidiUsability(s *State, pid int) Usability {
	p := s.Players[pid]
	if !e.has(s, pid, "huidi") || !p.Alive {
		return Usability{Reason: "只有蒋介石可以发动【毁堤】"}
	}
	if p.HuidiUsed {
		return Usability{Reason: "本局已发动限定技【毁堤】"}
	}
	if s.Phase != "play" || s.Turn != pid {
		return Usability{Reason: "只能在你的出牌阶段发动"}
	}
	return Usability{OK: true}
}
func (e *Engine) skillTargetOptions(s *State) []int {
	pr := s.SkillPrompt
	if pr == nil || pr.Type != "target" {
		return []int{}
	}
	if pr.Operation == "remove" {
		return filter(pr.Targets, func(id int) bool { return s.Players[id].Alive })
	}
	out := []int{}
	for _, p := range s.Players {
		if !p.Alive || includes(pr.Targets, p.ID) {
			continue
		}
		k := pr.Card.Kind
		ok := true
		if k == "tao" || pr.Original.Type == "rescue" {
			ok = p.HP < p.MaxHP
		} else if (k == "nanman" || k == "wanjian") && p.LP != nil && p.LP.Xigu {
			ok = false
		} else if k == "wuzhong" || k == "jiu" {
			ok = true
		} else if p.ID == pr.Source {
			ok = false
		} else if k == "ansha" {
			ok = e.has(s, pr.Source, "anliu") || e.has(s, pr.Source, "chujian") || p.HP >= s.Players[pr.Source].HP
		} else if k == "shun" || k == "chai" {
			ok = cardCount(p) > 0
		}
		if ok {
			out = append(out, p.ID)
		}
	}
	return out
}
func (e *Engine) startAllyTargets(s *State, source int, card *Card, targets []int, original *Pending) *State {
	queue := filter(e.seatSequence(s, source), func(id int) bool { return s.Players[id].Meng })
	if len(queue) == 0 {
		return s
	}
	s.Phase = "skill"
	s.Pending = nil
	s.Aim = nil
	s.SkillPrompt = &SkillPrompt{Type: "target", Source: source, Queue: queue, Card: card, Targets: append([]int{}, targets...), Original: original, Operation: "add"}
	return e.processTargetEdits(s)
}
func (e *Engine) modifiedTargets(s *State, pr *SkillPrompt, target *int) *State {
	actor := pr.Queue[0]
	if target != nil {
		if pr.Operation == "add" {
			pr.Targets = append(pr.Targets, *target)
		} else {
			pr.Targets = filter(pr.Targets, func(id int) bool { return id != *target })
		}
		e.pushLog(s, fmt.Sprintf("%s 的“盟”令%s%s目标 %s。", e.nameOf(s, actor), cardLabel(pr.Card), choose(pr.Operation == "add", "增加", "移除"), e.nameOf(s, *target)), "system")
	} else {
		e.pushLog(s, fmt.Sprintf("%s 保持%s的目标不变。", e.nameOf(s, actor), cardLabel(pr.Card)), "system")
	}
	pr.Queue = pr.Queue[1:]
	pr.Operation = "add"
	pr.Candidate = nil
	s.SkillPrompt = pr
	return s
}
func (e *Engine) processTargetEdits(s *State) *State {
	for s.SkillPrompt != nil && s.SkillPrompt.Type == "target" {
		pr := s.SkillPrompt
		if len(pr.Queue) == 0 {
			return e.finishTargetEdits(s, pr)
		}
		actor := pr.Queue[0]
		if !s.Players[actor].Alive {
			e.modifiedTargets(s, pr, nil)
			continue
		}
		if s.Players[actor].IsHuman {
			if len(e.skillTargetOptions(s)) == 0 && pr.Operation == "add" && len(pr.Targets) > 0 {
				pr.Operation = "remove"
			}
			return s
		}
		helpful := includes([]string{"tao", "jiu", "wuzhong"}, pr.Card.Kind)
		ops := []string{"remove", "add"}
		if helpful {
			ops = []string{"add", "remove"}
		}
		changed := false
		for _, op := range ops {
			pr.Operation = op
			for _, pid := range e.skillTargetOptions(s) {
				friendly := pid == actor || (s.Mode != "demo6" && allied(s, actor, pid))
				if (helpful == (op == "add")) == friendly {
					e.modifiedTargets(s, pr, intp(pid))
					changed = true
					break
				}
			}
			if changed {
				break
			}
		}
		if !changed {
			e.modifiedTargets(s, pr, nil)
		}
	}
	return s
}
func (e *Engine) finishTargetEdits(s *State, pr *SkillPrompt) *State {
	pd := pr.Original
	targets := filter(pr.Targets, func(id int) bool { return s.Players[id].Alive })
	effects := []*Pending{}
	if pd.Type == "aoe" {
		if len(targets) > 0 {
			copy := *pd
			copy.Queue = append([]int{}, targets...)
			effects = append(effects, &copy)
		}
	} else {
		for _, target := range targets {
			copy := *pd
			copy.Target = target
			copy.mark("target")
			if pd.Type == "duel" {
				copy.Cur = target
			}
			effects = append(effects, &copy)
		}
	}
	s.SkillPrompt = nil
	s.Phase = "play"
	s.Pending = nil
	s.Aim = nil
	if len(effects) > 0 {
		s.Phase = "resolving"
		s.Pending = effects[0]
		s.EffectQueue = append(effects[1:], s.EffectQueue...)
		s.Aim = &Aim{Source: pr.Source, Target: targets[0], Key: s.Seq}
	}
	s.Seq++
	names := []string{}
	for _, id := range targets {
		names = append(names, e.nameOf(s, id))
	}
	note := "无目标"
	if len(targets) > 0 {
		note = "→ " + strings.Join(names, "、")
	}
	for i := range s.Table {
		if s.Table[i].Card.ID == pr.Card.ID {
			s.Table[i].Note = note
		}
	}
	text := cardLabel(pr.Card) + "的目标已全部移除，此牌不产生效果。"
	if len(targets) > 0 {
		text = cardLabel(pr.Card) + "最终目标：" + strings.Join(names, "、") + "。"
	}
	return e.pushLog(s, text, "system")
}
