package game

import (
	"slices"
	"time"
)

func (r *Room) legalTargets(actor int, card Card, free bool) []int {
	p := r.Members[actor]
	out := []int{}
	for t, q := range r.Members {
		if !q.Alive || r.blocked(actor, t, card.Kind) {
			continue
		}
		ok := false
		switch card.Kind {
		case "tao":
			ok = q.HP < q.MaxHP
		case "wuzhong", "jiu":
			ok = true
		case "sha":
			reach := 1
			switch p.Equips["weapon"].Kind {
			case "browning":
				reach = 2
			case "mauser":
				reach = 3
			case "sniper":
				reach = 5
			}
			ok = t != actor && (free || r.distanceRules(actor, t) <= reach)
		case "ansha":
			ok = t != actor && (free || r.has(actor, "anliu") || r.distanceRules(actor, t) <= 1) && (card.Converted || r.has(actor, "anliu") || r.has(actor, "chujian") || q.HP >= p.HP)
		case "juedou":
			ok = t != actor
		case "nanman", "wanjian":
			ok = t != actor && !r.has(t, "xigu")
		case "chai", "shun":
			ok = t != actor && r.ownedCount(t) > 0 && (card.Kind == "chai" || free || r.distanceRules(actor, t) <= 1)
		}
		if ok {
			out = append(out, t)
		}
	}
	return out
}
func (r *Room) playRules(actor int, c Command, now time.Time) error {
	return r.playCardRules(actor, actor, c, false, now)
}
func (r *Room) playCardRules(actor, owner int, c Command, forcedFree bool, now time.Time) error {
	p := r.Members[actor]
	i := r.cardIndex(owner, c.CardID)
	if i < 0 {
		return invalid("手牌不存在")
	}
	real := r.Members[owner].Hand[i]
	card := real
	free := forcedFree || r.free(actor, card)
	converted := r.has(actor, "guilu") && p.Skills.Converted < p.Skills.Lost
	anliu := c.Skill == "anliu"
	if anliu {
		if !r.has(actor, "anliu") || p.Skills.Used["anliu"] {
			return invalid("暗流本回合不可用")
		}
		card.Kind = "ansha"
		free = true
	} else if converted {
		if c.Choice != "ansha" && c.Choice != "juedou" {
			return invalid("归路期间请选择暗杀或决斗")
		}
		card.Kind = c.Choice
		card.Converted = true
		free = true
	} else if real.Ink && !r.has(actor, "dafen") {
		if !validKind(c.Choice) {
			return invalid("请选择墨水牌尝试使用的牌名")
		}
		card.Kind = c.Choice
	}
	if card.Kind == "shan" {
		return invalid("闪只能用于响应")
	}
	if card.Kind == "sha" && !free && p.Equips["weapon"].Kind != "tommy" {
		limit := 1
		if r.has(actor, "luanquan") {
			limit++
		}
		if p.Skills.ShaCount >= limit {
			return invalid("本回合杀次数已用完")
		}
	}
	if card.Kind == "jiu" && !free && p.Skills.Used["jiu"] {
		return invalid("本回合已使用酒")
	}
	targets := append([]int(nil), c.Targets...)
	if len(targets) == 0 && (card.Kind == "sha" || card.Kind == "ansha" || card.Kind == "juedou" || card.Kind == "chai" || card.Kind == "shun") {
		targets = []int{c.Target}
	}
	if card.Kind == "nanman" || card.Kind == "wanjian" {
		targets = r.legalTargets(actor, card, true)
	}
	if card.Kind == "tao" || card.Kind == "wuzhong" || card.Kind == "jiu" {
		targets = []int{actor}
	}
	if slot := equipSlot(card.Kind); slot == "" {
		legal := r.legalTargets(actor, card, free)
		maxTargets := 1
		if card.Kind == "ansha" && r.has(actor, "anliu") {
			maxTargets = 2
		}
		if card.Kind == "nanman" || card.Kind == "wanjian" {
			maxTargets = 5
		}
		if len(targets) > maxTargets || ((card.Kind != "nanman" && card.Kind != "wanjian") && len(targets) == 0) {
			return invalid("目标数量错误")
		}
		seen := map[int]bool{}
		for _, t := range targets {
			if !slices.Contains(legal, t) || seen[t] {
				return invalid("目标不合法或距离不足")
			}
			seen[t] = true
		}
	}
	// Validate the declaration before revealing an unknown ink card. A wrong gamble
	// consumes the card and fizzles, rather than leaking its kind through validation.
	if owner != actor {
		r.Members[owner].Hand = append(r.Members[owner].Hand[:i], r.Members[owner].Hand[i+1:]...)
		p.Hand = append(p.Hand, real)
		r.emit("transfer", owner, []int{actor}, 1, nil, "huomo")
	}
	original, _ := r.consume(actor, c.CardID, "出牌")
	if real.Ink && !r.has(actor, "dafen") && !anliu && !converted && real.Kind != card.Kind {
		r.note("墨水牌展示后与声明不符，本次使用无效")
		return nil
	}
	if anliu {
		p.Skills.Used["anliu"] = true
		r.emit("skill", actor, targets, 0, nil, "anliu")
	}
	if converted {
		p.Skills.Converted++
		r.emit("skill", actor, targets, 0, nil, "guilu")
	}
	if card.Kind == "sha" && !free {
		p.Skills.ShaCount++
		r.ShaUsed = true
	}
	if card.Kind == "jiu" && !free {
		p.Skills.Used["jiu"] = true
	}
	if slot := equipSlot(card.Kind); slot != "" {
		// Empty equipment maps are omitted from persisted JSON snapshots.
		if p.Equips == nil {
			p.Equips = make(map[string]Card)
		}
		// Equipment is kept in its own zone; a virtual equipment card becomes a
		// temporary equipment instance and disappears when replaced/end of turn.
		if !original.Virtual {
			for j := len(r.Rules.Pending) - 1; j >= 0; j-- {
				if r.Rules.Pending[j].ID == original.ID {
					r.Rules.Pending = append(r.Rules.Pending[:j], r.Rules.Pending[j+1:]...)
					break
				}
			}
		}
		if old, ok := p.Equips[slot]; ok {
			r.dropRules(actor, []Card{old}, false)
		}
		original.Kind = card.Kind
		original.Ink = false
		p.Equips[slot] = original
		r.emit("equip", actor, nil, 1, &original, "")
		return nil
	}
	amount := 1
	if card.Kind == "sha" {
		amount += p.Skills.Drunk
		p.Skills.Drunk = 0
	}
	r.emit("aim", actor, targets, 0, nil, card.Kind)
	r.queueCard(actor, card, targets, amount, free, true, now)
	return nil
}
func validKind(k string) bool {
	switch k {
	case "sha", "shan", "tao", "jiu", "wuzhong", "juedou", "nanman", "wanjian", "ansha", "chai", "shun", "tommy", "browning", "mauser", "sniper", "vest", "mirror", "car", "moto", "shinjibag":
		return true
	}
	return false
}
func (r *Room) queueCard(actor int, card Card, targets []int, amount int, free, follow bool, now time.Time) {
	x := Step{Kind: "effects", Source: actor, Card: card, Targets: targets, Amount: amount, Free: free}
	// Allies edit the target list before effects; the original constraints other
	// than distance/count still apply. Every ally gets one seat-ordered decision.
	if r.has(actor, "lianmou") && len(targets) > 0 {
		allies := []int{}
		for _, t := range r.sequence(actor, false) {
			if r.Members[t].Skills.Flags["meng"] {
				allies = append(allies, t)
			}
		}
		if len(allies) > 0 {
			x.Kind = "targets"
			x.Actors = allies
			x.Index = 0
		}
	}
	r.prepend(x)
	if follow && len(targets) == 1 && (card.Kind == "sha" || card.Kind == "ansha" || card.Kind == "juedou" || card.Kind == "chai" || card.Kind == "shun") {
		for _, w := range r.sequence(actor, false) {
			if w != targets[0] && r.has(w, "kaige") && !r.Members[w].Skills.Used["kaige"] && r.namedCard(w, card.Kind) != "" {
				r.prepend(Step{Kind: "kaige-check", Source: actor, Target: w, Targets: targets, Card: card})
				break
			}
		}
	}
}
func (r *Room) effectRules(x Step, now time.Time) {
	if !r.living(x.Target) {
		return
	}
	p := r.Members[x.Target]
	switch x.Card.Kind {
	case "tao":
		p.HP = min(p.MaxHP, p.HP+1)
		r.emit("heal", x.Source, []int{x.Target}, 1, nil, "")
	case "jiu":
		p.Skills.Drunk++
	case "wuzhong":
		r.drawRules(x.Target, 2)
	case "ansha":
		if len(p.Skills.Jian) > 0 {
			r.ask(Step{Kind: "jianbonus", Source: x.Source, Target: x.Source, Targets: []int{x.Target}, Amount: x.Amount}, now)
		} else {
			r.prepend(Step{Kind: "damage", Source: x.Source, Target: x.Target, Amount: x.Amount})
		}
	case "sha":
		if p.Equips["armor"].Kind == "vest" && !red(x.Card) && r.Members[x.Source].Equips["weapon"].Kind != "browning" {
			r.emit("skill", x.Target, nil, 0, nil, "vest")
			return
		}
		r.ask(Step{Kind: "response", Source: x.Source, Target: x.Target, Mode: "shan", Card: x.Card, Amount: x.Amount, BySha: true}, now)
	case "juedou":
		r.ask(Step{Kind: "response", Source: x.Source, Target: x.Target, Mode: "sha", Card: x.Card, Amount: 1}, now)
	case "nanman", "wanjian":
		if r.has(x.Target, "xigu") {
			return
		}
		need := "sha"
		if x.Card.Kind == "wanjian" {
			need = "shan"
		}
		r.ask(Step{Kind: "response", Source: x.Source, Target: x.Target, Mode: need, Card: x.Card, Amount: 1}, now)
	case "chai", "shun":
		if r.ownedCount(x.Target) > 0 {
			r.ask(Step{Kind: "take", Source: x.Target, Target: x.Source, Mode: x.Card.Kind}, now)
		}
	}
}
func (r *Room) damageRules(x Step, now time.Time) {
	if !r.living(x.Target) {
		return
	}
	p := r.Members[x.Target]
	if x.BySha && r.living(x.Source) && r.Members[x.Source].Equips["weapon"].Kind == "mauser" && r.realCount(x.Target) == 0 {
		x.Amount++
	}
	if r.has(x.Target, "luanquan") && p.Skills.Flags["weianLost"] {
		x.Amount++
	}
	if r.has(x.Target, "juqiang") && r.living(x.Source) && x.Source != x.Target {
		a := r.Members[x.Source]
		if a.HP > p.HP && r.realCount(x.Source) > r.realCount(x.Target) {
			x.Amount++
		}
	}
	if r.has(x.Target, "shouxi") {
		x.Kind = "shouxi"
		r.ask(x, now)
		return
	}
	x.Kind = "apply-damage"
	r.prepend(x)
}
func (r *Room) applyDamageRules(x Step, now time.Time) {
	if !r.living(x.Target) || x.Amount <= 0 {
		return
	}
	p := r.Members[x.Target]
	p.HP -= x.Amount
	r.emit("hurt", x.Source, []int{x.Target}, x.Amount, nil, "")
	for i := range p.Hand {
		p.Hand[i].Ink = false
	}
	if r.living(x.Source) && x.Source != x.Target {
		source := r.Members[x.Source]
		source.Skills.Dealt += x.Amount
		if source.Skills.Mission == "pending" && r.Turn == x.Source && !source.Skills.HitThisTurn && source.Skills.Dealt >= source.Skills.Lost {
			source.Skills.HitThisTurn = true
			source.Skills.HitStreak++
			source.Skills.MissStreak = 0
			if source.Skills.HitStreak >= 2 {
				r.mission(x.Source, "success")
			}
		}
		if p.Equips["armor"].Kind == "shinjibag" && !(x.BySha && source.Equips["weapon"].Kind == "browning") {
			ids := []int{}
			for i, c := range source.Hand {
				if !c.Virtual && !c.Ink {
					ids = append(ids, i)
				}
			}
			if len(ids) > 0 {
				source.Hand[ids[random(len(ids))]].Ink = true
				r.emit("skill", x.Target, []int{x.Source}, 1, nil, "shinjibag")
			}
		}
	}
	if x.BySha && r.living(x.Source) && r.Members[x.Source].Equips["weapon"].Kind == "sniper" {
		for _, slot := range []string{"plus", "minus"} {
			if c, ok := p.Equips[slot]; ok {
				delete(p.Equips, slot)
				r.dropRules(x.Target, []Card{c}, false)
				break
			}
		}
	}
	r.prepend(Step{Kind: "after-damage", Source: x.Source, Target: x.Target})
	if p.HP <= 0 {
		if p.Skills.Mission == "pending" {
			r.mission(x.Target, "fail")
		}
		if p.HP <= 0 {
			r.prepend(Step{Kind: "rescue", Source: x.Source, Target: x.Target, Targets: r.sequence(x.Target, true)})
		}
	}
}
func (r *Room) loseRules(seat, amount, source int) {
	if !r.living(seat) || amount <= 0 {
		return
	}
	p := r.Members[seat]
	p.HP -= amount
	r.emit("hurt", source, []int{seat}, amount, nil, "")
	if p.HP <= 0 {
		if p.Skills.Mission == "pending" {
			r.mission(seat, "fail")
		}
		if p.HP <= 0 {
			r.prepend(Step{Kind: "rescue", Source: source, Target: seat, Targets: r.sequence(seat, true)})
		}
	}
}
func (r *Room) rescueRules(x Step, now time.Time) {
	if !r.living(x.Target) || r.Members[x.Target].HP > 0 {
		return
	}
	for len(x.Targets) > 0 && !r.living(x.Targets[0]) {
		x.Targets = x.Targets[1:]
	}
	if len(x.Targets) == 0 {
		r.dieRules(x.Target, x.Source)
		return
	}
	responder := x.Targets[0]
	x.Targets = x.Targets[1:]
	x.Index = x.Target
	x.Target = responder
	x.Kind = "save"
	x.Mode = "tao"
	r.ask(x, now)
}
func (r *Room) namedCard(seat int, kind string) string {
	for _, c := range r.Members[seat].Hand {
		if !c.Virtual && !c.Ink && c.Kind == kind {
			return c.ID
		}
	}
	return ""
}
func (r *Room) mission(seat int, result string) {
	p := r.Members[seat]
	p.Skills.Mission = result
	if result == "success" {
		p.MaxHP = max(1, p.MaxHP-1)
		p.HP = min(p.HP, p.MaxHP)
		r.drawRules(seat, 2)
	} else {
		p.HP = max(1, p.HP)
	}
	r.emit("skill", seat, nil, 0, nil, "chaocuo-"+result)
}
