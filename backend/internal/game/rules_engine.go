package game

import (
	"mingrensha/backend/internal/content"
	"slices"
	"time"
)

func (r *Room) startRules(now time.Time) error {
	r.Status = "playing"
	r.Deck = append([]Card(nil), r.Template...)
	r.Discard = []Card{}
	r.Prompt = nil
	r.Rules = &RulesState{Phase: "prepare", Queue: []Step{}, Table: []TablePlay{}, Events: []VisualEvent{}}
	for i := range r.Deck {
		r.Deck[i].ID = RandomID()
	}
	shuffle(r.Deck)
	for i, p := range r.Members {
		p.Hand = []Card{}
		p.Equips = map[string]Card{}
		p.Alive = true
		p.Skills = SkillState{Used: map[string]bool{}, Flags: map[string]bool{}, Jian: []Card{}}
		for _, ch := range r.Characters {
			if ch.ID == p.CharID {
				p.HP, p.MaxHP = ch.HP, ch.MaxHP
			}
		}
		if p.Role == "commander" {
			p.HP++
			p.MaxHP++
			r.Turn = i
		}
		if r.has(i, "chaocuo") {
			p.Skills.Mission = "pending"
		}
		r.drawRules(i, 4)
		if r.has(i, "lizhi") {
			r.drawRules(i, 2)
			r.emit("skill", i, nil, 0, nil, "lizhi")
		}
		for _, skill := range r.characterSkills(i) {
			if r.Engine == PackagesEngine && !skill.Derived && content.SkillKey(skill) == "start_draw" {
				r.drawRules(i, content.SkillParam(skill, "amount"))
				r.emit("skill", i, nil, 0, nil, skill.ID)
			}
		}
	}
	r.Round, r.Turns = 1, 1
	r.prepend(Step{Kind: "begin", Source: r.Turn})
	r.runRules(now)
	r.note("五人身份局开始 · 人物技能规则")
	return nil
}
func (r *Room) applyRules(actor int, c Command, now time.Time) error {
	s := r.Rules
	if s == nil {
		return invalid("房间技能状态缺失")
	}
	if s.Decision != nil {
		if s.Decision.Step.Target != actor || c.PromptID != s.Decision.ID {
			return invalid("决策已过期或尚未轮到你")
		}
		if c.Kind != "decide" && c.Kind != "pass" && c.Kind != "respond" {
			return invalid("请先完成当前响应或技能选择")
		}
		if err := r.decideRules(c, now); err != nil {
			return err
		}
		r.runRules(now)
		return nil
	}
	if r.Turn != actor || s.Phase != "play" {
		return invalid("尚未轮到你的出牌阶段")
	}
	p := r.Members[actor]
	switch c.Kind {
	case "play":
		if r.Discarding {
			return invalid("弃牌阶段不能继续出牌")
		}
		if err := r.playRules(actor, c, now); err != nil {
			return err
		}
	case "skill":
		if r.Discarding {
			return invalid("弃牌阶段不能发动出牌技能")
		}
		if err := r.activeSkill(actor, c, now); err != nil {
			return err
		}
	case "discard":
		if r.handSize(actor) <= r.handLimit(actor) || r.has(actor, "luanquan") {
			return invalid("当前无需弃牌")
		}
		i := r.cardIndex(actor, c.CardID)
		if i < 0 || p.Hand[i].Virtual || (p.Hand[i].Ink && r.has(actor, "dafen")) {
			return invalid("该牌不计入手牌上限")
		}
		card := r.take(actor, i)
		r.dropRules(actor, []Card{card}, false)
		r.Discarding = true
	case "end":
		if !r.has(actor, "luanquan") && r.handSize(actor) > r.handLimit(actor) {
			return invalid("请先弃牌至手牌上限")
		}
		r.prepend(Step{Kind: "end", Source: actor})
	default:
		return invalid("不支持的对局操作")
	}
	r.runRules(now)
	return nil
}
func (r *Room) runRules(now time.Time) {
	s := r.Rules
	for guard := 0; guard < 256 && s.Decision == nil && r.Status == "playing" && len(s.Queue) > 0; guard++ {
		x := s.Queue[0]
		s.Queue = s.Queue[1:]
		r.stepRules(x, now)
	}
	if r.Status != "playing" {
		if d := s.Decision; d != nil && d.Step.Kind == "ciyou-order" {
			r.dropRules(d.Step.Target, d.Step.Cards, true)
		}
		s.Queue = nil
		s.Decision = nil
		r.Deadline = 0
		return
	}
	if s.Decision == nil && len(s.Queue) == 0 {
		if !r.living(r.Turn) {
			r.nextRules(now)
			r.runRules(now)
			return
		}
		s.Phase = "play"
		if r.Deadline == 0 {
			r.Deadline = now.Add(TurnTime).UnixMilli()
		}
	}
}
func (r *Room) stepRules(x Step, now time.Time) {
	switch x.Kind {
	case "begin":
		if !r.living(x.Source) {
			r.nextRules(now)
			return
		}
		p := r.Members[x.Source]
		p.Skills.Turns++
		p.Skills.Used = map[string]bool{}
		p.Skills.Placed = nil
		p.Skills.ShaCount = 0
		p.Skills.Drunk = 0
		p.Skills.Flags["weianLost"] = false
		p.Skills.Lost, p.Skills.Converted, p.Skills.Dealt = 0, 0, 0
		p.Skills.HitThisTurn = false
		r.Rules.Phase = "prepare"
		r.Deadline = 0
		r.prepend(Step{Kind: "prepare-guilu", Source: x.Source}, Step{Kind: "prepare-qibi", Source: x.Source}, Step{Kind: "prepare-flood", Source: x.Source}, Step{Kind: "draw-phase", Source: x.Source, Count: 2})
		if r.fenggongReady(x.Source) && !r.fenggongAtPlay(x.Source) {
			r.ask(Step{Kind: "fenggong", Source: x.Source, Target: x.Source, Options: []string{"1", "2", "3"}, Count: 2}, now)
		}
	case "play-fenggong":
		if r.fenggongReady(x.Source) && r.fenggongAtPlay(x.Source) {
			r.ask(Step{Kind: "fenggong", Mode: "play", Source: x.Source, Target: x.Source, Options: []string{"1", "2", "3"}, Count: 2}, now)
		}
	case "prepare-guilu":
		if r.living(x.Source) && r.has(x.Source, "guilu") {
			r.ask(Step{Kind: "guilu", Source: x.Source, Target: x.Source, Count: r.Members[x.Source].HP}, now)
		}
	case "prepare-qibi":
		if r.living(x.Source) && r.has(x.Source, "qibi") {
			r.ask(Step{Kind: "qibi", Source: x.Source, Target: x.Source, Targets: r.sequence(x.Source, true), Count: r.Members[x.Source].HP}, now)
		}
	case "prepare-flood":
		if !r.living(x.Source) {
			return
		}
		p := r.Members[x.Source]
		if p.Skills.Flags["chongyan"] && r.ownedCount(x.Source) > 0 {
			if p.Skills.Flags["meng"] {
				r.ask(Step{Kind: "chongyan", Source: x.Source, Target: x.Source}, now)
			} else {
				r.floodDrop(x.Source, nil)
			}
		}
	case "draw-phase":
		if !r.living(x.Source) {
			return
		}
		if r.has(x.Source, "lianmou") {
			for _, p := range r.Members {
				p.Skills.Flags["meng"] = false
			}
			r.prepend(Step{Kind: "offers", Source: x.Source, Targets: r.sequence(x.Source, false), Count: x.Count})
		} else {
			r.drawPhase(x.Source, x.Count)
		}
	case "offers":
		if len(x.Targets) == 0 {
			r.drawPhase(x.Source, x.Count)
			return
		}
		actor := x.Targets[0]
		rest := x
		x.Target = actor
		rest.Targets = rest.Targets[1:]
		if !r.living(actor) {
			r.prepend(rest)
			return
		}
		r.ask(x, now)
	case "targets":
		r.editTargetsStep(x, now)
	case "kaige-check":
		if r.living(x.Target) && r.has(x.Target, "kaige") && !r.Members[x.Target].Skills.Used["kaige"] && r.namedCard(x.Target, x.Card.Kind) != "" {
			r.ask(x, now)
		}
	case "effects":
		for i := len(x.Targets) - 1; i >= 0; i-- {
			r.prepend(Step{Kind: "effect", Source: x.Source, Target: x.Targets[i], Card: x.Card, Amount: x.Amount, Free: x.Free})
		}
	case "effect":
		r.effectRules(x, now)
	case "damage":
		r.damageRules(x, now)
	case "apply-damage":
		r.applyDamageRules(x, now)
	case "rescue":
		r.rescueRules(x, now)
	case "after-damage":
		if r.living(x.Target) && r.has(x.Target, "fudi") && r.ownedCount(x.Target) > 0 {
			targets := []int{}
			for _, t := range r.sequence(x.Target, false) {
				if r.Members[t].HP > r.Members[x.Target].HP {
					targets = append(targets, t)
				}
			}
			if len(targets) > 0 {
				r.ask(Step{Kind: "fudi", Source: x.Target, Target: x.Target, Targets: targets}, now)
			}
		}
	case "judgment-final":
		r.prepend(Step{Kind: "apply-damage", Source: x.Source, Target: x.Target, Amount: max(0, x.Amount+map[bool]int{true: -1, false: 1}[red(x.Card)]), BySha: x.BySha})
	case "judge-swap":
		r.judgeSwapStep(x, now)
	case "wanzun":
		r.wanzunStep(x, now)
	case "ciyou":
		r.ciyouStep(x, now)
	case "end":
		r.endRules(x.Source, now)
	case "next":
		r.nextRules(now)
	case "draw":
		if r.living(x.Target) {
			r.drawRules(x.Target, x.Count)
		}
	case "lose":
		r.loseRules(x.Target, x.Amount, x.Source)
	}
}
func (r *Room) drawRules(seat, n int) {
	count := 0
	for range n {
		if len(r.Deck) == 0 {
			r.Deck = r.Discard
			r.Discard = []Card{}
			shuffle(r.Deck)
		}
		if len(r.Deck) == 0 {
			break
		}
		c := r.Deck[len(r.Deck)-1]
		r.Deck = r.Deck[:len(r.Deck)-1]
		r.Members[seat].Hand = append(r.Members[seat].Hand, c)
		count++
	}
	if count > 0 {
		r.emit("draw", seat, nil, count, nil, "")
	}
}
func (r *Room) drawPhase(seat, n int) {
	p := r.Members[seat]
	if r.has(seat, "luanquan") {
		n += 2
	}
	if p.Skills.Flags["yuhuo"] {
		n = (n + 1) / 2
	}
	r.drawRules(seat, n)
	r.Rules.Phase = "play"
	if r.fenggongReady(seat) && r.fenggongAtPlay(seat) {
		r.prepend(Step{Kind: "play-fenggong", Source: seat})
	}
}
func (r *Room) handLimit(seat int) int {
	p := r.Members[seat]
	n := max(0, p.HP)
	if r.has(seat, "lizhi") {
		n += 2
	}
	if p.Equips["armor"].Kind == "shinjibag" {
		n += 2
	}
	if p.Skills.Flags["yuhuo"] {
		n--
	}
	for _, skill := range r.characterSkills(seat) {
		if r.Engine == PackagesEngine && !skill.Derived && content.SkillKey(skill) == "hand_limit" {
			n += content.SkillParam(skill, "amount")
		}
	}
	return max(0, n)
}
func (r *Room) handSize(seat int) int {
	n := 0
	for _, c := range r.Members[seat].Hand {
		if !c.Virtual && !(c.Ink && r.has(seat, "dafen")) {
			n++
		}
	}
	return n
}
func (r *Room) ownedCount(seat int) int { return r.realCount(seat) + len(r.Members[seat].Equips) }
func (r *Room) owned(seat int, id string) (Card, bool) {
	for _, c := range r.Members[seat].Hand {
		if c.ID == id && !c.Virtual {
			return c, true
		}
	}
	for _, c := range r.Members[seat].Equips {
		if c.ID == id {
			return c, true
		}
	}
	return Card{}, false
}
func (r *Room) takeOwned(seat int, id string) (Card, bool) {
	p := r.Members[seat]
	for i, c := range p.Hand {
		if c.ID == id && !c.Virtual {
			return r.take(seat, i), true
		}
	}
	for slot, c := range p.Equips {
		if c.ID == id {
			delete(p.Equips, slot)
			return c, true
		}
	}
	return Card{}, false
}
func (r *Room) dropRules(seat int, cards []Card, used bool) {
	penalty := 0
	for _, c := range cards {
		if c.Virtual {
			continue
		}
		if !used && c.Ink && !r.has(seat, "dafen") {
			for i := range r.Members {
				if r.living(i) && r.has(i, "dafen") {
					penalty++
					break
				}
			}
		}
		c.Ink = false
		c.Hidden = false
		r.Discard = append(r.Discard, c)
		r.emit("discard", seat, nil, 1, &c, "")
	}
	if penalty > 0 {
		r.prepend(Step{Kind: "lose", Source: -1, Target: seat, Amount: penalty})
		r.emit("skill", seat, nil, penalty, nil, "dafen")
	}
}
func (r *Room) consume(seat int, id string, note string) (Card, bool) {
	i := r.cardIndex(seat, id)
	if i < 0 {
		return Card{}, false
	}
	c := r.take(seat, i)
	if !c.Virtual {
		clean := c
		clean.Ink = false
		r.Rules.Pending = append(r.Rules.Pending, clean)
	}
	r.publicCard(seat, c, note)
	if !c.Virtual && note != "响应" && r.has(seat, "huobi") {
		v := c
		v.ID = RandomID()
		v.Virtual = true
		v.Ink = false
		r.Members[seat].Hand = append(r.Members[seat].Hand, v)
		r.emit("skill", seat, nil, 1, nil, "huobi")
	}
	return c, true
}
func (r *Room) endRules(seat int, now time.Time) {
	p := r.Members[seat]
	if p.Skills.Mission == "pending" {
		if !p.Skills.HitThisTurn {
			p.Skills.HitStreak = 0
		}
		if p.Skills.Dealt == 0 {
			p.Skills.MissStreak++
		} else {
			p.Skills.MissStreak = 0
		}
		if p.Skills.MissStreak >= 2 {
			r.mission(seat, "fail")
		}
	}
	p.Skills.Fudi = nil
	if p.Skills.Flags["meng"] {
		p.Skills.Flags["yuhuo"] = false
	}
	for _, m := range r.Members {
		m.Hand = slices.DeleteFunc(m.Hand, func(c Card) bool { return c.Virtual })
		for slot, card := range m.Equips {
			if card.Virtual {
				delete(m.Equips, slot)
			}
		}
		m.Skills.Drunk = 0
		m.Skills.Used["kaige"] = false
	}
	r.Rules.Table = []TablePlay{}
	r.Discard = append(r.Discard, r.Rules.Pending...)
	r.Rules.Pending = nil
	r.prepend(Step{Kind: "next"})
}
func (r *Room) nextRules(now time.Time) {
	old := r.Turn
	r.Turn = r.nextAlive(old)
	r.Turns++
	r.Discarding = false
	r.ShaUsed = false
	r.Deadline = 0
	if r.Members[r.Turn].Role == "commander" {
		r.Round++
	}
	if r.Turns >= 500 {
		r.finish("draw")
		return
	}
	for _, f := range r.Rules.Floods {
		for i, p := range r.Members {
			if !p.Alive {
				continue
			}
			if r.Round == f.FloodRound && i != f.Source {
				p.Skills.Flags["chongyan"] = true
			}
			if r.Round == f.AfterRound {
				p.Skills.Flags["chongyan"] = false
				p.Skills.Flags["yuhuo"] = true
			}
		}
	}
	r.prepend(Step{Kind: "begin", Source: r.Turn})
}
func (r *Room) tickRules(now time.Time) bool {
	for i, p := range r.Members {
		if !p.Departed && p.OfflineAt != 0 && now.UnixMilli() >= p.OfflineAt+Grace.Milliseconds() {
			p.Departed = true
			if p.Alive {
				r.dieRules(i, -1)
			}
			r.runRules(now)
			return true
		}
	}
	if d := r.Rules.Decision; d != nil {
		if !r.living(d.Step.Target) {
			_ = r.decideRules(Command{Kind: "pass", PromptID: d.ID}, now)
			r.runRules(now)
			return true
		}
		if now.UnixMilli() >= d.Deadline {
			_ = r.decideRules(Command{Kind: "pass", PromptID: d.ID}, now)
			r.runRules(now)
			return true
		}
		return false
	}
	if len(r.Rules.Queue) > 0 {
		r.runRules(now)
		return true
	}
	if r.Deadline != 0 && now.UnixMilli() >= r.Deadline {
		if !r.has(r.Turn, "luanquan") {
			for r.handSize(r.Turn) > r.handLimit(r.Turn) {
				p := r.Members[r.Turn]
				for i, c := range p.Hand {
					if !c.Virtual && !(c.Ink && r.has(r.Turn, "dafen")) {
						r.dropRules(r.Turn, []Card{r.take(r.Turn, i)}, false)
						break
					}
				}
			}
		}
		r.prepend(Step{Kind: "end", Source: r.Turn})
		r.runRules(now)
		return true
	}
	return false
}
func (r *Room) dieRules(victim, source int) {
	p := r.Members[victim]
	drop := []Card{}
	for _, c := range p.Equips {
		drop = append(drop, c)
	}
	drop = append(drop, p.Skills.Jian...)
	drop = append(drop, p.Hand...)
	p.Equips = map[string]Card{}
	p.Skills.Jian = nil
	p.Hand = []Card{}
	r.dropRules(victim, drop, true)
	r.die(victim, source)
	r.emit("death", victim, nil, 0, nil, "")
}
func red(c Card) bool { return c.Suit == "heart" || c.Suit == "diamond" }
func cardType(kind string) string {
	switch kind {
	case "sha", "shan", "tao", "jiu":
		return "基本牌"
	case "tommy", "browning", "mauser", "sniper", "vest", "mirror", "car", "moto", "shinjibag":
		return "装备牌"
	}
	return "锦囊牌"
}
func equipSlot(kind string) string {
	switch kind {
	case "tommy", "browning", "mauser", "sniper":
		return "weapon"
	case "vest", "mirror", "shinjibag":
		return "armor"
	case "car":
		return "plus"
	case "moto":
		return "minus"
	}
	return ""
}
func (r *Room) free(seat int, c Card) bool { return c.Virtual && r.has(seat, "hengmei") }
func (r *Room) distanceRules(a, b int) int {
	d := r.distance(a, b)
	if r.Members[b].Equips["plus"].ID != "" {
		d++
	}
	if r.Members[a].Equips["minus"].ID != "" {
		d--
	}
	return max(1, d)
}
func (r *Room) blocked(user, target int, kind string) bool {
	for _, lock := range r.Members[target].Skills.Fudi {
		if lock.Actor == user && lock.Type == cardType(kind) {
			return true
		}
	}
	return false
}
