package current

import "sort"

const (
	prepareMarkPrey     = "prepare-mark-prey"
	markedAssassination = "marked-assassination"
	allianceRetaliation = "alliance-retaliation"
)

func offerBianjian(s V) V {
	owner := field(s, "turn")
	p := field(field(s, "players"), owner)
	skill := combatSkill(p, prepareMarkPrey)
	if missing(skill) || !truth(field(p, "alive")) || len(items(seatSequence(s, owner))) == 0 {
		return s
	}
	options := combatHandOptions(s, p)
	if len(options.values) == 0 {
		return s
	}
	frame := object(pair{"kind", prepareMarkPrey}, pair{"stage", "cards"}, pair{"owner", owner}, pair{"skill", skill})
	return openCombatPrompt(pushCombatFrame(s, frame), frame, object(
		pair{"kind", "cards"}, pair{"title", "辨奸 · 选择至多两张手牌作为“奸”"},
		pair{"options", options}, pair{"max", float64(min(2, len(options.values)))}, pair{"optional", true}))
}

func wangTargetOptions(s, targets V) V {
	options := array()
	for _, id := range items(targets) {
		options.values = append(options.values, object(pair{"id", str(id)}, pair{"label", nameOf(s, id)}))
	}
	return options
}

// Keep the cards in hand until all recipients are chosen. A cancelled or timed
// out allocation never exposes the private cards or leaves half a move behind.
func answerBianjian(s, frame, choices V) V {
	owner := field(frame, "owner")
	if len(items(choices)) > 0 {
		if field(frame, "stage") == "cards" {
			frame = object(spread{frame}, pair{"stage", "allocate"}, pair{"ids", choices}, pair{"targets", array()})
		} else {
			frame = object(spread{frame}, pair{"targets", array(spread{field(frame, "targets")}, seatValue(field(choices, 0)))})
		}
		ids, targets := items(field(frame, "ids")), items(field(frame, "targets"))
		if len(targets) < len(ids) {
			card := findPack(field(field(field(s, "players"), owner), "hand"), ids[len(targets)])
			var label V = "墨水牌"
			if !truth(inkHidden(s, owner, card)) {
				label = reclaimCardLabel(s, card)
			}
			title := concat("辨奸 · 第 ", len(targets)+1, " 张 ", label, "，可重复选择目标，放弃将取消本次分配")
			return openCombatChoice(updateCombatFrame(s, frame), frame, "target", title,
				wangTargetOptions(s, seatSequence(s, owner)), true)
		}
		s = placeBianjian(s, frame, ids, targets)
	}
	return afterBianjian(object(spread{popCombatFrame(s)}, pair{"phase", "play"}))
}

func placeBianjian(s, frame V, ids, targets []V) V {
	owner := field(frame, "owner")
	p := field(field(s, "players"), owner)
	hand := realHand(p)
	// One hand loss even when the two cards go to different seats.
	groups := map[V]*list{}
	var order []V
	for i, target := range targets {
		card := findPack(hand, ids[i])
		if missing(card) || target == owner || !truth(field(field(field(s, "players"), target), "alive")) {
			return s
		}
		if groups[target] == nil {
			order = append(order, target)
			groups[target] = array()
		}
		groups[target].values = append(groups[target].values, card)
	}
	remaining := array()
	for _, card := range items(field(p, "hand")) {
		if !truth(method(field(frame, "ids"), "includes", field(card, "id"))) {
			remaining.values = append(remaining.values, card)
		}
	}
	s = packagePlayer(s, owner, "hand", remaining)
	s = queuePackage(s, "cards.lost", owner, object(pair{"count", float64(len(ids))}, pair{"area", "hand"}))
	s = skillActivationCue(s, owner, str(field(frame, "skill")))
	for _, target := range order {
		cards := groups[target]
		old := field(field(field(s, "players"), target), "jian")
		s = packagePlayer(s, target, "jian", array(spread{old}, spread{cards}))
		s = observeAiIntent(s, owner, array(target), 0.5)
		s = boardCue(s, object(pair{"kind", "place-jian"}, pair{"source", owner},
			pair{"pid", target}, pair{"amount", float64(len(cards.values))}))
		s = pushLog(s, concat(nameOf(s, owner), " 发动【辨奸】，将 ", len(cards.values), " 张手牌扣置于 ", nameOf(s, target), "，作为“奸”。"), "system")
	}
	return s
}

// A death can interrupt a multi-target card or another alliance attack. Save
// only its native continuation. The lethal hit still completes its own ledger.
func offerAlliance(s, dead V) V {
	skill := combatSkill(dead, allianceRetaliation)
	if missing(skill) {
		return s
	}
	owner := field(dead, "id")
	members := array()
	canAttack := false
	for _, seat := range items(seatSequence(s, owner)) {
		p := field(field(s, "players"), seat)
		if field(field(p, "packSheet"), "faction") == "同盟会" {
			members.values = append(members.values, seat)
			canAttack = canAttack || len(items(legalTargets(s, seat, vANSHA_PROBE))) > 0
		}
	}
	if !canAttack {
		return s
	}
	s, back := suspendCombatEffect(s)
	for _, key := range []string{"dyingStack", "packHolds"} {
		setField(back, key, field(s, key))
		delField(s, key)
	}
	frame := object(pair{"kind", allianceRetaliation}, pair{"stage", "offer"},
		pair{"owner", owner}, pair{"skill", skill}, pair{"members", members}, pair{"return", back})
	return pushCombatFrame(s, frame)
}

func finishAlliance(s, frame V) V {
	back := field(frame, "return")
	s = restoreCombatEffect(s, frame)
	if len(items(field(back, "dyingStack"))) > 0 || len(items(field(back, "packHolds"))) > 0 {
		s = resumeDyingParent(object(spread{s}, pair{"dyingStack", field(back, "dyingStack")}, pair{"packHolds", field(back, "packHolds")}))
	}
	return reduceAllAfter(s)
}

func stepAlliance(s, frame V) V {
	if field(frame, "stage") == "offer" {
		return openCombatChoice(s, frame, "option", "受袭 · 是否令同盟会成员依次使用【暗杀】",
			array(object(pair{"id", "launch"}, pair{"label", "发动受袭"})), true)
	}
	members := items(field(frame, "members"))
	for i, member := range members {
		p := field(field(s, "players"), member)
		if !truth(field(p, "alive")) {
			continue
		}
		targets := legalTargets(s, member, vANSHA_PROBE)
		if len(items(targets)) == 0 {
			continue
		}
		frame = object(spread{frame}, pair{"owner", member}, pair{"members", array(members[i+1:]...)})
		return openCombatChoice(updateCombatFrame(s, frame), frame, "target", "受袭 · 选择一名角色视为对其使用【暗杀】",
			wangTargetOptions(s, targets), true)
	}
	return finishAlliance(s, frame)
}

func answerAlliance(s, frame, choice V) V {
	owner := field(frame, "owner")
	if field(frame, "stage") == "offer" {
		if missing(choice) {
			return finishAlliance(s, frame)
		}
		s = skillActivationCue(s, owner, str(field(frame, "skill")))
		s = pushLog(s, concat(nameOf(s, owner), " 发动【受袭】，同盟会成员依次决定是否使用【暗杀】。"), "system")
		return updateCombatFrame(s, object(spread{frame}, pair{"stage", "choose"}))
	}
	if missing(choice) {
		return s
	}
	target := seatValue(choice)
	if !truth(field(field(field(s, "players"), owner), "alive")) || !truth(method(legalTargets(s, owner, vANSHA_PROBE), "includes", target)) {
		return s
	}
	s = pushLog(s, concat(nameOf(s, owner), " 响应【受袭】，视为对 ", nameOf(s, target), " 使用【暗杀】。"))
	return useWangAssassination(s, owner, target, "shouxi")
}

func useWangAssassination(s, owner, target V, skill string) V {
	seq := field(s, "seq")
	pending := object(pair{"type", "ansha"}, pair{"source", owner}, pair{"target", target}, pair{skill, true})
	s = object(spread{s}, pair{"wyq", nil}, pair{"selectedCardId", nil}, pair{"selectedTargets", array()},
		pair{"phase", "resolving"}, pair{"pending", pending}, pair{"seq", number(seq) + 1},
		pair{"aim", object(pair{"source", owner}, pair{"target", target}, pair{"key", seq})})
	card := object(pair{"id", concat(skill, "-", owner, "-", seq)}, pair{"kind", "ansha"}, pair{"virtual", true})
	return recordCardUse(s, owner, card, array(target))
}

func botWangChoices(s, frame, p V, options []V) []V {
	owner := field(p, "id")
	if field(frame, "stage") == "offer" {
		for _, member := range items(field(frame, "members")) {
			if number(aiAttitude(s, owner, member)) >= 0 && len(items(legalTargets(s, member, vANSHA_PROBE))) > 0 {
				return []V{"launch"}
			}
		}
		return nil
	}
	foes := items(aiEnemies(s, p))
	if len(foes) == 0 {
		return nil
	}
	if field(frame, "stage") == "cards" {
		spare := []V{}
		for _, opt := range options {
			c := findPack(field(p, "hand"), field(opt, "id"))
			if (truth(field(opt, "hidden")) || field(c, "kind") != "ansha") && number(cheapness(p, c, s)) >= 4 {
				spare = append(spare, c)
			}
		}
		sort.SliceStable(spare, func(i, j int) bool {
			return number(cheapness(p, spare[i], s)) > number(cheapness(p, spare[j], s))
		})
		var choices []V
		for _, card := range spare[:min(2, len(spare))] {
			choices = append(choices, field(card, "id"))
		}
		return choices
	}
	for _, foe := range foes {
		for _, opt := range options {
			if field(opt, "id") == str(field(foe, "id")) {
				return []V{field(opt, "id")}
			}
		}
	}
	return nil
}
