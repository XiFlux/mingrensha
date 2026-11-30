package game

import (
	"slices"
	"time"
)

func (r *Room) canRespondCard(actor int, x Step, card Card) bool {
	match := card.Kind == x.Mode || (x.Kind == "save" && actor == x.Index && card.Kind == "jiu")
	if !match && !(card.Ink && !r.has(actor, "dafen")) {
		return false
	}
	against := x.Source
	if x.Kind == "save" {
		against = x.Index
	}
	return !r.living(against) || !r.blocked(actor, against, x.Mode)
}

func (r *Room) activeSkill(actor int, c Command, now time.Time) error {
	p := r.Members[actor]
	c.Skill = r.commandSkillKey(actor, c.Skill)
	if !r.has(actor, c.Skill) {
		return invalid("当前没有此技能")
	}
	switch c.Skill {
	case "anliu":
		return r.playCardRules(actor, actor, c, false, now)
	case "huidi":
		if p.Skills.Flags["huidiUsed"] {
			return invalid("毁堤已发动")
		}
		p.Skills.Flags["huidiUsed"] = true
		r.Rules.Floods = append(r.Rules.Floods, Flood{actor, r.Round + 1, r.Round + 2})
		r.emit("skill", actor, r.sequence(actor, false), 0, nil, "huidi")
	case "bangzhu":
		if p.Skills.Used["bangzhu"] {
			return invalid("帮主本回合已发动")
		}
		p.Skills.Used["bangzhu"] = true
		card := Card{ID: RandomID(), Kind: "nanman", Virtual: true}
		r.publicCard(actor, card, "帮主")
		targets := r.legalTargets(actor, card, true)
		r.emit("aim", actor, targets, 0, nil, "bangzhu")
		r.prepend(Step{Kind: "effects", Source: actor, Card: card, Targets: targets, Amount: 1})
		r.loseRules(actor, 1, actor)
		r.emit("skill", actor, targets, 0, nil, "bangzhu")
	case "wanzun":
		if p.Skills.Used["wanzun"] {
			return invalid("挽尊本回合已发动")
		}
		p.Skills.Used["wanzun"] = true
		targets := []int{}
		for _, t := range r.sequence(actor, false) {
			if r.Members[t].HP > p.HP {
				targets = append(targets, t)
			}
		}
		r.prepend(Step{Kind: "wanzun", Source: actor, Targets: targets})
		r.emit("skill", actor, targets, 0, nil, "wanzun")
	case "huomo":
		if p.Skills.Used["huomo"] {
			return invalid("活墨本回合已发动")
		}
		p.Skills.Used["huomo"] = true
		r.ask(Step{Kind: "huomo", Source: actor, Target: actor, Targets: r.sequence(actor, false)}, now)
	case "chujian":
		if c.Choice == "place" {
			if !r.living(c.Target) || c.Target == actor || slices.Contains(p.Skills.Placed, c.Target) || len(c.CardIDs) < 1 || len(c.CardIDs) > 2 {
				return invalid("除奸置牌目标或数量无效")
			}
			seen := map[string]bool{}
			for _, id := range c.CardIDs {
				i := r.cardIndex(actor, id)
				if seen[id] || i < 0 || p.Hand[i].Virtual {
					return invalid("需要一至两张不同的实体手牌")
				}
				seen[id] = true
			}
			for _, id := range c.CardIDs {
				card := r.take(actor, r.cardIndex(actor, id))
				r.Members[c.Target].Skills.Jian = append(r.Members[c.Target].Skills.Jian, card)
			}
			p.Skills.Placed = append(p.Skills.Placed, c.Target)
			r.emit("transfer", actor, []int{c.Target}, len(c.CardIDs), nil, "chujian")
		} else if c.Choice == "assassinate" {
			if p.Skills.Used["chujian"] || !r.living(c.Target) || len(r.Members[c.Target].Skills.Jian) < 2 || len(c.Targets) != 1 {
				return invalid("除奸需要移去一名角色的两张奸")
			}
			target := c.Targets[0]
			remaining := 0
			if r.living(target) {
				remaining = len(r.Members[target].Skills.Jian)
				if target == c.Target {
					remaining -= 2
				}
			}
			if !r.living(target) || target == actor || remaining < 1 || r.blocked(actor, target, "ansha") {
				return invalid("暗杀目标必须有奸")
			}
			p.Skills.Used["chujian"] = true
			r.removeJian(c.Target, 2)
			card := Card{ID: RandomID(), Kind: "ansha", Virtual: true}
			r.publicCard(actor, card, "除奸")
			r.emit("aim", actor, []int{target}, 0, nil, "chujian")
			r.queueCard(actor, card, []int{target}, 1, true, true, now)
		} else {
			return invalid("请选择置奸或移奸暗杀")
		}
	default:
		return invalid("此技能需要在触发时响应")
	}
	return nil
}
func (r *Room) floodDrop(seat int, keep []string) {
	p := r.Members[seat]
	drop := []Card{}
	hand := []Card{}
	for _, c := range p.Hand {
		if c.Virtual || slices.Contains(keep, c.ID) {
			hand = append(hand, c)
		} else {
			drop = append(drop, c)
		}
	}
	p.Hand = hand
	for slot, c := range p.Equips {
		if !slices.Contains(keep, c.ID) {
			drop = append(drop, c)
			delete(p.Equips, slot)
		}
	}
	r.dropRules(seat, drop, false)
	r.emit("skill", seat, nil, len(drop), nil, "chongyan")
}
func (r *Room) removeJian(seat, n int) {
	p := r.Members[seat]
	for range min(n, len(p.Skills.Jian)) {
		c := p.Skills.Jian[0]
		p.Skills.Jian = p.Skills.Jian[1:]
		r.dropRules(seat, []Card{c}, true)
	}
}
func (r *Room) editTargetsStep(x Step, now time.Time) {
	for len(x.Actors) > 0 && !r.living(x.Actors[0]) {
		x.Actors = x.Actors[1:]
	}
	if len(x.Actors) == 0 {
		x.Kind = "effects"
		r.prepend(x)
		return
	}
	x.Target = x.Actors[0]
	x.Actors = x.Actors[1:]
	x.Options = []string{"add", "remove", "pass"}
	r.ask(x, now)
}
func (r *Room) wanzunStep(x Step, now time.Time) {
	for len(x.Targets) > 0 && (!r.living(x.Targets[0]) || r.ownedCount(x.Targets[0]) == 0) {
		x.Targets = x.Targets[1:]
	}
	if len(x.Targets) == 0 {
		if x.Count > 0 {
			owners := []int{}
			for _, t := range r.sequence(x.Source, true) {
				if r.has(t, "ciyou") {
					owners = append(owners, t)
				}
			}
			r.prepend(Step{Kind: "ciyou", Source: x.Source, Targets: owners, Count: x.Count})
		}
		return
	}
	x.Target = x.Targets[0]
	x.Targets = x.Targets[1:]
	r.ask(x, now)
}
func (r *Room) ciyouStep(x Step, now time.Time) {
	for len(x.Targets) > 0 && !r.living(x.Targets[0]) {
		x.Targets = x.Targets[1:]
	}
	if len(x.Targets) == 0 || len(r.Deck) == 0 {
		return
	}
	x.Target = x.Targets[0]
	x.Targets = x.Targets[1:]
	x.Options = []string{"top", "bottom", "pass"}
	r.ask(x, now)
}
func (r *Room) judgeSwapStep(x Step, now time.Time) {
	for len(x.Targets) > 0 && (!r.living(x.Targets[0]) || len(r.Members[x.Targets[0]].Skills.Jian) == 0) {
		x.Targets = x.Targets[1:]
	}
	if len(x.Targets) == 0 {
		x.Kind = "judgment-final"
		r.prepend(x)
		return
	}
	responder := x.Targets[0]
	x.Targets = x.Targets[1:]
	x.Index = x.Target
	x.Target = responder
	x.Kind = "jianswap"
	r.ask(x, now)
}
func (r *Room) judgeRules(seat int, name string) (Card, bool) {
	if len(r.Deck) == 0 {
		r.Deck = r.Discard
		r.Discard = []Card{}
		shuffle(r.Deck)
	}
	if len(r.Deck) == 0 {
		return Card{}, false
	}
	c := r.Deck[len(r.Deck)-1]
	r.Deck = r.Deck[:len(r.Deck)-1]
	c.Ink = false
	r.Discard = append(r.Discard, c)
	r.publicCard(seat, c, name)
	return c, true
}

func (r *Room) fenggongReady(seat int) bool {
	return r.living(seat) && r.has(seat, "fenggong") && !r.Members[seat].Skills.Flags["awakened"] && r.Members[seat].Skills.Turns >= 3
}
func (r *Room) fenggongAtPlay(seat int) bool {
	for _, skill := range r.characterSkills(seat) {
		if skill.Implementation != nil && skill.Implementation.Handler == "builtin/fenggong@2" {
			return true
		}
	}
	return false
}
func (r *Room) applyFenggong(actor int, picks []string) {
	p := r.Members[actor]
	p.Skills.Flags["awakened"] = true
	for _, pick := range picks {
		switch pick {
		case "1":
			p.Skills.Flags["weianUp"] = true
			if r.fenggongAtPlay(actor) {
				p.Skills.Flags["xiguLost"] = true
			}
		case "2":
			p.Skills.Flags["xiguLost"] = true
			p.Skills.Flags["luanquan"] = true
		case "3":
			p.MaxHP++
			p.HP = min(p.MaxHP, p.HP+1)
		}
	}
	r.emit("skill", actor, nil, 0, nil, "fenggong")
}

func (r *Room) decideRules(c Command, now time.Time) error {
	d := r.Rules.Decision
	if d == nil {
		return invalid("没有待处理的选择")
	}
	x := d.Step
	actor := x.Target
	p := r.Members[actor]
	pass := c.Kind == "pass" || c.Choice == "pass" || c.Choice == "no"
	clear := func() { r.Rules.Decision = nil; r.Deadline = now.Add(TurnTime).UnixMilli() }
	switch x.Kind {
	case "response", "save":
		if x.Kind == "response" && c.Choice == "weian" {
			if !x.BySha || !r.has(actor, "weian") {
				return invalid("当前不能发动危安")
			}
			if p.Skills.Flags["weianUp"] {
				if r.ownedCount(x.Source) == 0 {
					return invalid("来源没有可弃置的牌")
				}
				clear()
				p.Skills.Flags["weianLost"] = true
				r.ask(Step{Kind: "weian-take", Source: x.Source, Target: actor, Mode: "chai"}, now)
			} else {
				if r.realCount(actor) == 0 {
					return invalid("危安至少需要一张实体手牌")
				}
				clear()
				cards := r.realCards(actor)
				p.Hand = slices.DeleteFunc(p.Hand, func(c Card) bool { return !c.Virtual })
				r.dropRules(actor, cards, false)
			}
			r.emit("skill", actor, []int{x.Source}, 0, nil, "weian")
			return nil
		}
		if x.Kind == "response" && c.Choice == "mirror" {
			if x.Mode != "shan" || x.Free || p.Equips["armor"].Kind != "mirror" || (x.BySha && r.Members[x.Source].Equips["weapon"].Kind == "browning") || r.blocked(actor, x.Source, "shan") {
				return invalid("护心镜不可用")
			}
			clear()
			card, ok := r.judgeRules(actor, "护心镜")
			if !ok || !red(card) {
				x.Free = true
				r.ask(x, now)
			}
			return nil
		}
		success := false
		usedCard := Card{}
		if !pass {
			i := r.cardIndex(actor, c.CardID)
			if i < 0 {
				return invalid("响应手牌不存在")
			}
			card := p.Hand[i]
			hidden := card.Ink && !r.has(actor, "dafen")
			allowed := card.Kind == x.Mode || (x.Kind == "save" && actor == x.Index && card.Kind == "jiu")
			if !allowed && !hidden {
				return invalid("响应牌名不符合要求")
			}
			if !r.canRespondCard(actor, x, card) {
				return invalid("附敌禁止此类型的响应")
			}
			clear()
			note := "响应"
			if x.Kind == "save" {
				note = "救援"
			}
			usedCard, _ = r.consume(actor, c.CardID, note)
			success = allowed
		} else {
			clear()
		}
		if x.Kind == "save" {
			if success {
				if r.has(actor, "lianmou") {
					r.prepend(Step{Kind: "rescue", Source: x.Source, Target: x.Index, Targets: append([]int{actor}, x.Targets...)})
					usedCard.Kind = "tao"
					r.queueCard(actor, usedCard, []int{x.Index}, 1, true, false, now)
				} else {
					v := r.Members[x.Index]
					v.HP++
					r.emit("heal", actor, []int{x.Index}, 1, nil, "")
					if v.HP <= 0 {
						r.ask(x, now)
					}
				}
			} else {
				r.prepend(Step{Kind: "rescue", Source: x.Source, Target: x.Index, Targets: x.Targets})
			}
		} else if success {
			if x.Card.Kind == "juedou" {
				x.Source, x.Target = x.Target, x.Source
				x.Free = false
				r.ask(x, now)
			}
		} else {
			r.prepend(Step{Kind: "damage", Source: x.Source, Target: actor, Amount: x.Amount, BySha: x.BySha})
		}
	case "offers":
		clear()
		if !pass && c.Choice == "yes" {
			p.Skills.Flags["meng"] = true
			p.Skills.Flags["yuhuo"] = false
			x.Count++
			r.emit("skill", actor, []int{x.Source}, 0, nil, "lianmou")
		}
		x.Kind = "offers"
		x.Targets = x.Targets[1:]
		r.prepend(x)
	case "targets":
		if !pass {
			if len(c.Targets) != 1 {
				return invalid("请选择一个目标")
			}
			t := c.Targets[0]
			if c.Choice == "remove" {
				if !slices.Contains(x.Targets, t) {
					return invalid("目标不在原列表")
				}
				x.Targets = slices.DeleteFunc(x.Targets, func(i int) bool { return i == t })
			} else if c.Choice == "add" {
				legal := r.legalTargets(x.Source, x.Card, true)
				if !slices.Contains(legal, t) || slices.Contains(x.Targets, t) {
					return invalid("不能增加该目标")
				}
				x.Targets = append(x.Targets, t)
			} else {
				return invalid("请选择增加或移除目标")
			}
		}
		clear()
		r.prepend(x)
	case "guilu":
		n := c.Number
		if pass {
			n = 0
		}
		if n < 0 || n > p.HP {
			return invalid("归路失去体力数无效")
		}
		clear()
		p.Skills.Lost = n
		r.emit("skill", actor, nil, n, nil, "guilu")
		r.loseRules(actor, n, actor)
	case "fenggong":
		picks := c.Order
		if pass {
			picks = []string{"1", "3"}
		}
		if len(picks) != 2 || picks[0] == picks[1] {
			return invalid("觉醒必须从三项选择两项")
		}
		for _, pick := range picks {
			if pick != "1" && pick != "2" && pick != "3" {
				return invalid("觉醒选项无效")
			}
		}
		clear()
		r.applyFenggong(actor, picks)
	case "chongyan":
		keep := c.CardIDs
		if pass {
			keep = nil
		}
		if len(keep) > 2 {
			return invalid("每个区域至多保留一张")
		}
		hands, equips := 0, 0
		seen := map[string]bool{}
		for _, id := range keep {
			card, ok := r.owned(actor, id)
			if !ok || seen[id] {
				return invalid("保留牌无效")
			}
			seen[id] = true
			if r.cardIndex(actor, card.ID) >= 0 {
				hands++
			} else {
				equips++
			}
		}
		if hands > 1 || equips > 1 {
			return invalid("每个区域至多保留一张")
		}
		clear()
		r.floodDrop(actor, keep)
	case "qibi", "huomo":
		if pass {
			clear()
			return nil
		}
		if len(c.Targets) != 1 || !slices.Contains(x.Targets, c.Targets[0]) {
			return invalid("观看目标无效")
		}
		clear()
		kind := "qibi-pool"
		if x.Kind == "huomo" {
			kind = "huomo-pool"
		}
		r.ask(Step{Kind: kind, Source: c.Targets[0], Target: actor, Count: x.Count}, now)
	case "qibi-pool":
		if pass {
			clear()
			return nil
		}
		top := r.deckTop(x.Count)
		if len(c.Order) > 0 && !sameIDs(top, c.Order) {
			return invalid("牌堆顶顺序必须包含原有全部牌且不重复")
		}
		pool := append(r.realCards(x.Source), top...)
		if len(c.CardIDs) > x.Count || !subsetIDs(pool, c.CardIDs) {
			return invalid("污染牌数量或范围无效")
		}
		clear()
		for i := range r.Members[x.Source].Hand {
			if slices.Contains(c.CardIDs, r.Members[x.Source].Hand[i].ID) {
				r.Members[x.Source].Hand[i].Ink = true
			}
		}
		for i := len(r.Deck) - len(top); i < len(r.Deck); i++ {
			if slices.Contains(c.CardIDs, r.Deck[i].ID) {
				r.Deck[i].Ink = true
			}
		}
		if len(c.Order) > 0 {
			cards := r.deckTop(x.Count)
			for i, id := range c.Order {
				for _, card := range cards {
					if card.ID == id {
						r.Deck[len(r.Deck)-1-i] = card
					}
				}
			}
		}
		r.emit("skill", actor, []int{x.Source}, len(c.CardIDs), nil, "qibi")
	case "huomo-pool":
		if pass {
			clear()
			return nil
		}
		card, ok := r.owned(x.Source, c.CardID)
		if !ok || !card.Ink || r.cardIndex(x.Source, c.CardID) < 0 {
			return invalid("请选择目标手中的墨水牌")
		}
		play := c
		play.Kind = "play"
		play.Skill = ""
		play.Choice = ""
		if err := r.playCardRules(actor, x.Source, play, true, now); err != nil {
			return err
		}
		clear()
		r.emit("skill", actor, []int{x.Source}, 0, nil, "huomo")
	case "wanzun":
		id := c.CardID
		if pass {
			id = r.firstOwned(actor)
		}
		card, ok := r.owned(actor, id)
		if !ok {
			if pass {
				clear()
				r.prepend(x)
				return nil
			}
			return invalid("请选择一张可置入的牌")
		}
		clear()
		r.takeOwned(actor, id)
		// A temporary equipment instance cannot become a physical deck card.
		if !card.Virtual {
			r.Deck = append([]Card{card}, r.Deck...)
			x.Count++
			r.emit("put-deck", actor, nil, 1, nil, "wanzun")
		}
		r.prepend(x)
	case "ciyou":
		if pass {
			clear()
			r.prepend(x)
			return nil
		}
		if c.Choice != "top" && c.Choice != "bottom" {
			return invalid("请选择牌堆顶或底")
		}
		clear()
		n := min(x.Count, len(r.Deck))
		cards := []Card{}
		for range n {
			index := len(r.Deck) - 1
			if c.Choice == "bottom" {
				index = 0
			}
			cards = append(cards, r.Deck[index])
			r.Deck = append(r.Deck[:index], r.Deck[index+1:]...)
		}
		for _, card := range cards {
			r.emit("reveal", actor, nil, 1, &card, "ciyou")
		}
		x.Kind = "ciyou-order"
		x.Cards = cards
		r.ask(x, now)
	case "ciyou-order":
		order := c.Order
		if pass {
			order = idsOf(x.Cards)
		}
		if !sameIDs(x.Cards, order) {
			return invalid("分配顺序必须包含全部展示牌且不重复")
		}
		clear()
		recipients := []int{}
		if r.living(actor) {
			recipients = append(recipients, actor)
		}
		for _, t := range r.sequence(actor, false) {
			if r.Members[t].HP <= p.HP {
				recipients = append(recipients, t)
			}
		}
		if len(recipients) == 0 {
			r.Deck = append(r.Deck, x.Cards...)
			x.Kind = "ciyou"
			x.Cards = nil
			r.prepend(x)
			return nil
		}
		for i, id := range order {
			for _, card := range x.Cards {
				if card.ID == id {
					recipient := recipients[i%len(recipients)]
					r.Members[recipient].Hand = append(r.Members[recipient].Hand, card)
					r.emit("public-transfer", actor, []int{recipient}, 1, &card, "ciyou")
				}
			}
		}
		x.Kind = "ciyou"
		x.Cards = nil
		r.prepend(x)
	case "take", "weian-take":
		id := c.CardID
		if pass {
			id = r.firstOwned(x.Source)
		}
		card, ok := r.owned(x.Source, id)
		if !ok {
			if pass {
				clear()
				return nil
			}
			return invalid("目标区域内没有此牌")
		}
		clear()
		r.takeOwned(x.Source, id)
		if x.Mode == "shun" {
			p.Hand = append(p.Hand, card)
			r.emit("transfer", x.Source, []int{actor}, 1, nil, "")
		} else {
			r.dropRules(x.Source, []Card{card}, false)
		}
	case "shouxi":
		clear()
		if pass {
			x.Kind = "apply-damage"
			r.prepend(x)
			return nil
		}
		card, ok := r.judgeRules(actor, "受袭")
		if !ok {
			x.Kind = "apply-damage"
			r.prepend(x)
			return nil
		}
		x.Kind = "judge-swap"
		x.Card = card
		x.Targets = []int{}
		for _, t := range r.sequence(actor, false) {
			if len(r.Members[t].Skills.Jian) > 0 {
				x.Targets = append(x.Targets, t)
			}
		}
		r.prepend(x)
	case "jianswap":
		clear()
		victim := x.Index
		if !pass && len(p.Skills.Jian) > 0 {
			card := p.Skills.Jian[0]
			p.Skills.Jian = p.Skills.Jian[1:]
			card.Ink = false
			r.Discard = append(r.Discard, card)
			r.publicCard(actor, card, "替换判定")
			x.Card = card
		}
		x.Target = victim
		x.Kind = "judge-swap"
		r.prepend(x)
	case "jianbonus":
		clear()
		target := x.Targets[0]
		if !pass && len(r.Members[target].Skills.Jian) > 0 {
			r.removeJian(target, 1)
			x.Amount++
		}
		r.prepend(Step{Kind: "damage", Source: actor, Target: target, Amount: x.Amount})
	case "fudi":
		if pass {
			clear()
			return nil
		}
		if len(c.Targets) != 1 || !slices.Contains(x.Targets, c.Targets[0]) {
			return invalid("附敌目标体力必须大于自己")
		}
		card, ok := r.owned(actor, c.CardID)
		if !ok {
			return invalid("请选择一张自己的牌")
		}
		clear()
		r.takeOwned(actor, card.ID)
		t := c.Targets[0]
		r.Members[t].Hand = append(r.Members[t].Hand, card)
		p.Skills.Fudi = append(p.Skills.Fudi, FudiLock{t, cardType(card.Kind)})
		r.emit("transfer", actor, []int{t}, 1, nil, "fudi")
	case "kaige-check":
		if pass {
			clear()
			return nil
		}
		id := r.namedCard(actor, x.Card.Kind)
		if id == "" {
			return invalid("没有可用的同名实体牌")
		}
		clear()
		card, _ := r.consume(actor, id, "慨歌")
		p.Skills.Used["kaige"] = true
		r.emit("aim", actor, x.Targets, 0, nil, "kaige")
		r.queueCard(actor, card, x.Targets, 1, true, false, now)
		r.drawRules(actor, 1)
		r.emit("skill", actor, x.Targets, 0, nil, "kaige")
	default:
		return invalid("未知的决策阶段")
	}
	return nil
}
func (r *Room) firstOwned(seat int) string {
	for _, c := range r.Members[seat].Hand {
		if !c.Virtual {
			return c.ID
		}
	}
	for _, slot := range []string{"weapon", "armor", "plus", "minus"} {
		if c, ok := r.Members[seat].Equips[slot]; ok {
			return c.ID
		}
	}
	return ""
}
func idsOf(cards []Card) []string {
	xs := []string{}
	for _, c := range cards {
		xs = append(xs, c.ID)
	}
	return xs
}
func subsetIDs(cards []Card, ids []string) bool {
	seen := map[string]bool{}
	for _, id := range ids {
		if seen[id] || !slices.ContainsFunc(cards, func(c Card) bool { return c.ID == id }) {
			return false
		}
		seen[id] = true
	}
	return true
}
func sameIDs(cards []Card, ids []string) bool { return len(cards) == len(ids) && subsetIDs(cards, ids) }
