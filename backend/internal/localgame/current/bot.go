package current

import "sort"

/** 装备一张牌：同栏旧装备进入弃牌堆 */
func equipCard(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vc V = argument(args, 2)
	var slot V = field(cardEffect(vs, field(vc, "kind")), "slot")
	if truth(!truth(slot)) {
		return vs
	}
	var old V = field(field(field(field(vs, "players"), pid), "equips"), slot)
	var equipped V = choose(or(field(vc, "ink"), func() V { return field(vc, "wasInk") }), func() V { return object(spread{vc}, pair{"ink", false}, pair{"wasInk", undef}) }, func() V { return vc })
	var area V = cardSource(vs, pid, field(vc, "id"))
	if truth(!truth(area)) {
		return vs
	}
	vs = countCommittedUse(vs, pid)
	var vnext V = bump(updatePlayer(removePlayable(vs, pid, field(vc, "id")), pid, fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"equips", object(spread{field(vp, "equips")}, pair{slot, equipped})})
	})), "cards", pid)
	vnext = huobi(vnext, pid, vc)
	vnext = xuewangDraw(vnext, pid, vc)
	if truth(and(old, func() V { return !truth(field(old, "virtual")) })) {
		vnext = object(spread{vnext}, pair{"discard", array(spread{field(vnext, "discard")}, old)})
		vnext = recordMove(vnext, object(pair{"reason", "discard"}, pair{"from", object(pair{"pid", pid}, pair{"area", slot})}, pair{"to", object(pair{"area", "discard"})}, pair{"card", old}))
	}
	if truth(!truth(field(vc, "virtual"))) {
		vnext = recordMove(vnext, object(pair{"reason", "equip"}, pair{"from", object(pair{"pid", pid}, pair{"area", area})}, pair{"to", object(pair{"pid", pid}, pair{"area", slot})}, pair{"card", equipped}))
	}
	vnext = object(spread{vnext}, pair{"selectedCardId", nil}, pair{"selectedTargets", array()})
	return pushLog(vnext, concat("", nameOf(vnext, pid), " 装备", cardLabel(vc, vs), "", choose(old, func() V { return concat("，替换", cardLabel(old, vs), "") }, func() V { return "" }), "。"))
}
func equipList(args ...V) V {
	var vp V = argument(args, 0)
	return method(array(field(field(vp, "equips"), "weapon"), field(field(vp, "equips"), "armor"), field(field(vp, "equips"), "plus"), field(field(vp, "equips"), "minus")), "filter", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return and(!truth(!truth(vc)), func() V { return !truth(field(vc, "virtual")) })
	}))
}

// Combat decisions are restricted to offered cards and public player data.
func botCombatChoice(s, frame, prompt V) V {
	owner := field(frame, "owner")
	p := field(field(s, "players"), owner)
	options := items(field(prompt, "options"))
	var choices []V
	if field(frame, "kind") == prepareMarkPrey || field(frame, "kind") == allianceRetaliation {
		choices = botWangChoices(s, frame, p, options)
	} else if field(frame, "kind") == damageRetaliationVolley && field(frame, "stage") == "offer" {
		if botWantsVolley(s, owner, p) {
			choices = append(choices, "launch")
		}
	} else if truth(field(prompt, "distinctCategory")) {
		choices = botCombatCardChoices(s, frame, p, options, idx(field(prompt, "max")))
	} else if len(options) > 0 {
		best := field(options[0], "id")
		score := botCombatOption(s, frame, p, best)
		for _, option := range options[1:] {
			id := field(option, "id")
			value := botCombatOption(s, frame, p, id)
			if value > score {
				best, score = id, value
			}
		}
		if !truth(field(prompt, "optional")) || score > 0 {
			choices = append(choices, best)
		}
	}
	return object(pair{"type", "PACKAGE_CHOOSE"}, pair{"windowId", field(prompt, "windowId")}, pair{"choices", array(choices...)})
}

func botCombatCardChoices(s, frame, p V, options []V, limit int) []V {
	type rankedOption struct {
		id, category V
		score        float64
	}
	ranked := make([]rankedOption, 0, len(options))
	for _, option := range options {
		id := field(option, "id")
		ranked = append(ranked, rankedOption{id, field(option, "category"), botCombatOption(s, frame, p, id)})
	}
	sort.SliceStable(ranked, func(i, j int) bool { return ranked[i].score > ranked[j].score })
	var choices []V
	used := map[V]bool{}
	for _, option := range ranked {
		if len(choices) == limit || (len(choices) > 0 && option.score <= 0) {
			break
		}
		if !used[option.category] {
			choices = append(choices, option.id)
			used[option.category] = true
		}
	}
	return choices
}

func botCombatOption(s, frame, p, option V) float64 {
	owner := field(p, "id")
	if field(frame, "kind") == damageRetaliationVolley {
		return botVolleyTargetScore(s, owner, seatValue(option), number(field(frame, "damage")))
	}
	switch field(frame, "stage") {
	case "pick":
		card := publicPhysicalCard(s, option)
		if field(frame, "level") == 3. && cardDealsDamage(s, field(card, "kind")) {
			return -2
		}
		if !missing(field(frame, "selectedCards")) {
			return 10 - number(cheapness(p, card, s))
		}
		value := 6 - number(cheapness(p, card, s))
		if len(items(field(frame, "categories"))) == 0 && len(contributionCards(p)) == 0 {
			value -= 3
		}
		return value
	case "cost":
		if option == "card" && botReclaimPrefersCard(s, p) {
			return 1
		}
	case "contribute":
		return botReclaimContributionValue(s, p, findContribution(p, option))
	}
	return 0
}

func botVolleyTargetScore(s, owner, target V, amount float64) float64 {
	if owner == target {
		return -2 * amount
	}
	p := field(field(s, "players"), target)
	throughArmor := max(0.25, amount-number(packField(p, "armorPoints", 0.)))
	if _, _, guard := damageGuard(p); guard > 0 {
		throughArmor = 0.25
	}
	return (0.25 - number(aiAttitude(s, owner, target))) * throughArmor
}

func botWantsVolley(s, owner, p V) bool {
	x := volleyMissingHP(p)
	targets := volleyTargets(s, undef)
	if number(field(p, "hp")) < x {
		total := 0.
		for _, target := range targets {
			total += botVolleyTargetScore(s, owner, target, x)
		}
		return total > 0
	}
	for _, target := range targets {
		if botVolleyTargetScore(s, owner, target, x) > 0 {
			return true
		}
	}
	return false
}

/** 判定：翻开牌堆顶一张牌，置入弃牌堆并在公共区展示 */
func judge(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var why V = argument(args, 2)
	var vnext V = vs
	if truth(binary("===", field(field(vnext, "deck"), "length"), float64(0))) {
		var vr V = shuffle(field(vnext, "discard"), field(vnext, "rng"))
		vnext = object(spread{vnext}, pair{"deck", field(vr, "out")}, pair{"discard", array()}, pair{"rng", field(vr, "seed")})
	}
	var card V = field(field(vnext, "deck"), float64(0))
	if truth(!truth(card)) {
		return object(pair{"state", pushLog(vnext, concat("", why, "判定时牌堆已空，判定失败。"))}, pair{"card", nil})
	}
	vnext = object(spread{vnext}, pair{"deck", method(field(vnext, "deck"), "slice", float64(1))}, pair{"table", array(spread{field(vnext, "table")}, object(pair{"card", card}, pair{"from", pid}, pair{"seq", field(vnext, "seq")}, pair{"note", concat("", why, "判定")}))}, pair{"seq", binary("+", field(vnext, "seq"), float64(1))})
	return object(pair{"state", vnext}, pair{"card", card})
}

/* ---------- 电脑策略：公开行为判断敌友，同条件目标使用种子打散 ---------- */

func botResponseHand(s, pid V) V {
	if botKeepsLastHand(s, pid) {
		return array()
	}
	return knownHand(s, pid)
}

func botKeepsLastHand(s, pid V) bool {
	p := field(field(s, "players"), pid)
	return ownsMechanic(p, "hand-health-cap") && handHealthLimit(p) == 1 && len(items(playableCards(s, pid))) == 1
}

func aiDecide(args ...V) V {
	var vs V = argument(args, 0)
	if truth(binary("!==", field(vs, "phase"), "play")) {
		return nil
	}
	var me V = field(field(vs, "players"), field(vs, "turn"))
	if truth(or(field(me, "isHuman"), func() V { return !truth(field(me, "alive")) })) {
		return nil
	}
	if act := nextBotPackageAction(vs, me); !missing(act) {
		return object(pair{"type", "PACKAGE_USE"}, pair{"playerId", field(me, "id")}, pair{"skillId", field(act, "id")})
	}
	if truth(bingjianReady(vs, field(me, "id"))) {
		return object(pair{"type", "BINGJIAN"}, pair{"playerId", field(me, "id")})
	}
	var huang V = method(field(vs, "players"), "find", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return and(and(and(field(vp, "alive"), func() V { return field(vp, "roleOpen") }), func() V { return ownsMechanic(vp, "lord-assist") }), func() V { return binary("===", field(vp, "role"), "commander") })
	}))
	var shulu V = choose(and(and(and(and(huang, func() V { return aiAllied(vs, field(me, "id"), field(huang, "id")) }), func() V { return binary(">=", field(huang, "hp"), float64(3)) }), func() V {
		return binary("<", method(vMath, "max", float64(0), coalesce(field(huang, "armorPoints"), func() V { return float64(0) })), float64(2))
	}), func() V { return method(shuluTargets(vs, field(me, "id")), "includes", field(huang, "id")) }), func() V { return field(huang, "id") }, func() V { return undef })
	if truth(binary("!==", shulu, undef)) {
		return object(pair{"type", "SHULU"}, pair{"playerId", field(me, "id")}, pair{"target", shulu})
	}
	if truth(field(huangBangzhuUsability(vs, field(me, "id")), "ok")) {
		var huang V = aiHuangBangzhu(vs, me)
		if truth(huang) {
			return huang
		}
	}
	if truth(field(wanzunUsability(vs, field(me, "id")), "ok")) {
		return object(pair{"type", "USE_WANZUN"}, pair{"playerId", field(me, "id")})
	}
	if truth(field(huidiUsability(vs, field(me, "id")), "ok")) {
		return object(pair{"type", "USE_HUIDI"}, pair{"playerId", field(me, "id")})
	}
	if ownsMechanic(me, "mark-prey") || !missing(combatSkill(me, markedAssassination)) {
		var w V = aiWangyq(vs, me)
		if truth(w) {
			return w
		}
	}
	if truth(guiluActive(vs, field(me, "id"))) {
		var fodder V = field(method(array(spread{realHand(me)}), "sort", fn(func(args ...V) V {
			var va V = argument(args, 0)
			var vb V = argument(args, 1)
			return binary("-", cheapness(me, vb, vs), cheapness(me, va, vs))
		})), float64(0))
		if truth(!truth(fodder)) {
			return object(pair{"type", "END_TURN"})
		}
		var foes V = aiEnemies(vs, me)
		for _, tmp90 := range items(array("juedou")) {
			var vkind V = tmp90
			var legal V = call(vSet, legalTargets(vs, field(me, "id"), object(spread{fodder}, pair{"kind", vkind}, pair{"converted", true})))
			var vt V = field(method(method(foes, "filter", fn(func(args ...V) V {
				var vp V = argument(args, 0)
				return method(legal, "has", field(vp, "id"))
			})), "sort", fn(func(args ...V) V {
				var va V = argument(args, 0)
				var vb V = argument(args, 1)
				return binary("-", field(va, "hp"), field(vb, "hp"))
			})), float64(0))
			if truth(vt) {
				return object(pair{"type", "AI_PLAY"}, pair{"playerId", field(me, "id")}, pair{"cardId", field(fodder, "id")}, pair{"target", field(vt, "id")}, pair{"as", vkind})
			}
		}
		return object(pair{"type", "END_TURN"})
	}
	if botKeepsLastHand(vs, field(me, "id")) {
		return object(pair{"type", "END_TURN"})
	}
	for _, tmp91 := range items(method(playableCards(vs, field(me, "id")), "filter", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return inkHidden(vs, field(me, "id"), vc)
	}))) {
		var ink V = tmp91
		var vplan V = aiInkPlan(vs, me, ink)
		if truth(vplan) {
			return object(pair{"type", "INK_REVEAL"}, pair{"playerId", field(me, "id")}, pair{"cardId", field(ink, "id")}, pair{"as", field(vplan, "kind")}, pair{"targets", field(vplan, "targets")})
		}
		if truth(and(ownsMechanic(me, "search-and-play"), func() V { return field(juntongUsability(vs, field(me, "id")), "ok") })) {
			continue
		}
		if truth(!truth(call(shinjiAlive, vs))) {
			return object(pair{"type", "INK_TYPE_REVEAL"}, pair{"playerId", field(me, "id")}, pair{"cardId", field(ink, "id")}, pair{"declaredType", "基本牌"})
		}
	}
	if truth(ownsMechanic(me, "ink-conversion")) {
		if truth(and(field(xiongboUsability(vs, field(me, "id")), "ok"), func() V {
			return binary(">=", field(method(field(vs, "deck"), "filter", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return field(vc, "ink")
			})), "length"), float64(2))
		})) {
			return object(pair{"type", "XIONGBO"}, pair{"playerId", field(me, "id")})
		}
		if truth(field(jinfuUsability(vs, field(me, "id")), "ok")) {
			var fodder V = method(method(method(realHand(me), "filter", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return and(!truth(inkHidden(vs, field(me, "id"), vc)), func() V { return binary("!==", field(vc, "kind"), "tao") })
			})), "sort", fn(func(args ...V) V {
				var va V = argument(args, 0)
				var vb V = argument(args, 1)
				return binary("-", cheapness(me, vb, vs), cheapness(me, va, vs))
			})), "slice", float64(0), float64(2))
			var vleft V = binary("-", float64(12), field(coalesce(field(me, "xuewang"), func() V { return array() }), "length"))
			if truth(field(fodder, "length")) {
				return object(pair{"type", "JINFU"}, pair{"playerId", field(me, "id")}, pair{"cardIds", method(fodder, "map", fn(func(args ...V) V {
					var vc V = argument(args, 0)
					return field(vc, "id")
				}))}, pair{"option", choose(binary(">=", vleft, float64(4)), func() V { return float64(1) }, func() V { return float64(2) })})
			}
		}
	}
	if truth(and(field(huomoUsability(vs, field(me, "id")), "ok"), func() V {
		return method(aiEnemies(vs, me), "some", fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return method(realHand(vp), "some", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return !truth(field(vc, "ink"))
			}))
		}))
	})) {
		return object(pair{"type", "HUOMO_START"}, pair{"playerId", field(me, "id")})
	}
	if truth(field(duBangzhuUsability(vs, field(me, "id")), "ok")) {
		var foes V = method(aiEnemies(vs, me), "map", fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return field(vp, "id")
		}))
		var targets V = bangzhuTargets(vs, field(me, "id"))
		if truth(and(method(targets, "some", fn(func(args ...V) V {
			var vt V = argument(args, 0)
			return method(foes, "includes", vt)
		})), func() V {
			return !truth(method(targets, "some", fn(func(args ...V) V {
				var vt V = argument(args, 0)
				return and(!truth(method(foes, "includes", vt)), func() V { return binary("<=", field(field(field(vs, "players"), vt), "hp"), float64(1)) })
			})))
		})) {
			return object(pair{"type", "DU_BANGZHU"}, pair{"playerId", field(me, "id")})
		}
	}
	if truth(field(bangzhuUsability(vs, field(me, "id")), "ok")) {
		var vb V = aiBangzhu(vs, me)
		if truth(vb) {
			return vb
		}
	}
	pick := chooseBotCard(vs, me, items(knownHand(vs, field(me, "id"))), true)
	if !truth(pick.card) {
		return object(pair{"type", "END_TURN"})
	}
	action := object(pair{"type", "AI_PLAY"}, pair{"playerId", field(me, "id")}, pair{"cardId", field(pick.card, "id")})
	if pick.juntong || len(pick.targets) > 1 {
		setField(action, "targets", array(pick.targets...))
	} else if len(pick.targets) == 1 {
		setField(action, "target", pick.targets[0])
	}
	if pick.juntong {
		setField(action, "juntong", true)
	}
	return action
}

type botCardChoice struct {
	card    V
	targets []V
	juntong bool
}

// Published effects determine how the card is used. Printed kinds still matter
// for response requirements, equipment passives and skills that name a card.
func chooseBotCard(s, me V, hand []V, allowJuntong bool) botCardChoice {
	pid := field(me, "id")
	foes := items(aiEnemies(s, me))
	usable := make(map[V][]V)
	for _, card := range hand {
		if truth(field(cardUsability(s, pid, card), "ok")) {
			use := field(cardEffect(s, field(card, "kind")), "use")
			usable[use] = append(usable[use], card)
		}
	}
	if ownsMechanic(me, "virtual-use-limit") || packModifier(me, "virtualNoDistance") > 0 {
		for _, card := range hand {
			kind := field(card, "kind")
			if !truth(field(card, "virtual")) || field(field(cardDefinitions(s), kind), "type") != "基本牌" ||
				truth(hengmeiUnlimited(s, pid, card)) || !truth(field(cardUsability(s, pid, card), "ok")) {
				continue
			}
			if targets, ok := botCardTargets(s, me, card, foes); ok {
				return botCardChoice{card: card, targets: targets}
			}
		}
	}
	for _, use := range []string{"equip", "heal", "draw", "steal", "discardTarget", "assassination", "duel", "areaResponse"} {
		for _, card := range usable[use] {
			if targets, ok := botCardTargets(s, me, card, foes); ok {
				return botCardChoice{card: card, targets: targets}
			}
		}
		if use == "assassination" && allowJuntong && truth(field(juntongUsability(s, pid), "ok")) {
			if targets, ok := botCardTargets(s, me, vANSHA_PROBE, foes); ok {
				fodder := append([]V(nil), items(realHand(me))...)
				preferInk := truth(call(shinjiAlive, s))
				sort.SliceStable(fodder, func(i, j int) bool {
					if ai, aj := truth(field(fodder[i], "ink")), truth(field(fodder[j], "ink")); preferInk && ai != aj {
						return ai
					}
					return number(cheapness(me, fodder[i], s)) > number(cheapness(me, fodder[j], s))
				})
				if len(fodder) > 0 && (field(fodder[0], "kind") != "tao" || truth(inkHidden(s, pid, fodder[0]))) {
					return botCardChoice{card: fodder[0], targets: targets, juntong: true}
				}
			}
		}
	}
	card, target := chooseBotAttack(s, pid, usable["attack"], foes)
	if !truth(card) {
		return botCardChoice{}
	}
	if drinks := usable["drink"]; len(drinks) > 0 && !truth(field(me, "drunk")) {
		return botCardChoice{card: drinks[0]}
	}
	return botCardChoice{card: card, targets: []V{target}}
}

// The chosen targets must be both legal for this card and worth targeting.
func botCardTargets(s, me, card V, foes []V) ([]V, bool) {
	pid, kind := field(me, "id"), field(card, "kind")
	effect := cardEffect(s, kind)
	use := field(effect, "use")
	switch use {
	case "equip":
		slot := field(effect, "slot")
		current := field(field(me, "equips"), slot)
		return nil, !truth(current) || slot == "weapon" && number(field(effect, "range")) > number(attackRange(s, pid))
	case "heal", "draw", "drink":
		return nil, true
	case "areaResponse":
		targets := aoeTargets(s, pid, kind)
		enemies := 0
		for _, p := range foes {
			if truth(method(targets, "includes", field(p, "id"))) {
				enemies++
			}
		}
		return nil, len(items(targets)) > 0 && (field(s, "mode") == "demo6" || enemies*2 >= len(items(targets)))
	case "attack":
		if _, target := chooseBotAttack(s, pid, []V{card}, foes); target != nil {
			return []V{target}, true
		}
		return nil, false
	case "steal", "discardTarget", "assassination", "duel":
	default:
		return nil, false
	}
	legal := legalTargets(s, pid, card)
	targets := make([]V, 0, len(foes))
	for _, p := range foes {
		if truth(method(legal, "includes", field(p, "id"))) {
			targets = append(targets, p)
		}
	}
	if len(targets) == 0 {
		return nil, false
	}
	switch use {
	case "steal", "discardTarget":
		sort.SliceStable(targets, func(i, j int) bool {
			return truth(field(field(targets[i], "equips"), "armor")) && !truth(field(field(targets[j], "equips"), "armor"))
		})
	case "assassination":
		ignore := !missing(combatSkill(me, markedAssassination))
		sort.SliceStable(targets, func(i, j int) bool {
			a, b := targets[i], targets[j]
			if ae, be := truth(hasAnshaEquipment(a, ignore)), truth(hasAnshaEquipment(b, ignore)); ae != be {
				return !ae
			}
			return number(field(a, "hp")) < number(field(b, "hp"))
		})
		ids := make([]V, 0, len(targets))
		for _, target := range targets[:min(len(targets), idx(maxTargets(s, pid, card)))] {
			ids = append(ids, field(target, "id"))
		}
		return ids, len(ids) > 0
	case "duel":
		sort.SliceStable(targets, func(i, j int) bool {
			a, b := targets[i], targets[j]
			if ah, bh := len(items(field(a, "hand"))), len(items(field(b, "hand"))); ah != bh {
				return ah < bh
			}
			return number(field(a, "hp")) < number(field(b, "hp"))
		})
		if len(items(field(targets[0], "hand"))) > 1 {
			canAnswer := false
			for _, response := range items(botResponseHand(s, pid)) {
				if field(response, "id") != field(card, "id") && field(response, "kind") == "sha" {
					canAnswer = true
					break
				}
			}
			if !canAnswer {
				return nil, false
			}
		}
	}
	return []V{field(targets[0], "id")}, true
}

func chooseBotAttack(s, pid V, cards, foes []V) (card, target V) {
	if len(cards) == 0 {
		return nil, nil
	}
	type attack struct{ card, target V }
	var choices []attack
	demo := field(s, "mode") == "demo6"
	ignoresVest := truth(hasWeapon(s, pid, "browning"))
	legal := make([]V, len(cards))
	for i, c := range cards {
		legal[i] = legalTargets(s, pid, c)
	}
	for _, foe := range foes {
		target := field(foe, "id")
		vest := !ignoresVest && field(field(field(foe, "equips"), "armor"), "kind") == "vest"
		var best V
		for i, c := range cards {
			red := truth(isRed(field(c, "suit")))
			if !truth(method(legal[i], "includes", target)) || (vest && !red) {
				continue
			}
			if !truth(best) || !red {
				best = c
			}
			if !red {
				break
			}
		}
		if truth(best) {
			if !demo {
				return best, target
			}
			choices = append(choices, attack{best, target})
		}
	}
	if len(choices) == 0 {
		return nil, nil
	}
	// Keep the demonstration's seeded variation among equally attractive seats.
	seed, round := number(field(s, "rng")), number(field(s, "round"))
	if number(field(nextRng(seed+number(pid)*131+round*7), "value")) < 0.5 {
		health := func(a attack) float64 { return number(field(field(field(s, "players"), a.target), "hp")) }
		minHP := health(choices[0])
		for _, a := range choices[1:] {
			minHP = min(minHP, health(a))
		}
		filtered := choices[:0]
		for _, a := range choices {
			if health(a) == minHP {
				filtered = append(filtered, a)
			}
		}
		choices = filtered
	}
	roll := number(field(nextRng(seed+number(pid)*977+round*31), "value"))
	pick := choices[int(roll*float64(len(choices)))]
	return pick.card, pick.target
}

// Snow King's candidates use the same policy as revealed cards. The physical
// card face stays hidden while evaluating the declared effects.
func aiInkPlan(args ...V) V {
	s, me, ink := argument(args, 0), argument(args, 1), argument(args, 2)
	if !ownsMechanic(me, "ink-conversion") {
		return nil
	}
	pid := field(me, "id")
	var cards []V
	for _, option := range items(inkDeclareOptions(s, pid, ink)) {
		cards = append(cards, object(spread{ink}, pair{"kind", field(option, "kind")}, pair{"ink", false}))
	}
	pick := chooseBotCard(s, me, cards, false)
	if !truth(pick.card) {
		return nil
	}
	return object(pair{"kind", field(pick.card, "kind")}, pair{"targets", array(pick.targets...)})
}

// Larger values indicate cards the bot can give up more readily.
func cheapness(args ...V) V {
	var me V = argument(args, 0)
	var vc V = argument(args, 1)
	if truth(and(field(vc, "ink"), func() V { return !truth(canReadInk(me)) })) {
		return float64(6)
	}
	kind := field(vc, "kind")
	effect := cardEffect(argument(args, 2), kind)
	if field(effect, "use") == "equip" {
		return choose(field(field(me, "equips"), field(effect, "slot")), func() V { return float64(9) }, func() V { return float64(4) })
	}
	if kind == "tao" || field(effect, "use") == "heal" {
		return float64(0)
	}
	var same V = field(method(field(me, "hand"), "filter", fn(func(args ...V) V {
		var vx V = argument(args, 0)
		return and(or(!truth(field(vx, "ink")), func() V { return canReadInk(me) }), func() V { return binary("===", field(vx, "kind"), field(vc, "kind")) })
	})), "length")
	switch field(vc, "kind") {
	case "shan":
		return choose(binary(">", same, float64(1)), func() V { return float64(6) }, func() V { return float64(2) })
	case "sha":
		return choose(binary(">", same, float64(1)), func() V { return float64(7) }, func() V { return float64(3) })
	default:
		return float64(5)
	}
}

/* ---------- 身份场开局：分配身份与选将 ---------- */
func rollIdentity(args ...V) V {
	var vseed V = argument(args, 0)
	var vmode V = argument(args, 1)
	if missing(vmode) {
		vmode = "identity5"
	}
	roles := field(modeProfile(standardBase, vmode), "roles")
	return shuffleIdentityRoles(roles, vseed)
}

func shuffleIdentityRoles(roles, seed V) V {
	vr := shuffle(roles, seed)
	return object(pair{"roles", field(vr, "out")}, pair{"rng", field(vr, "seed")})
}

/** 从角色池中随机取 k 个候选（排除已选） */
func candidates(args ...V) V {
	var pool V = argument(args, 0)
	var exclude V = argument(args, 1)
	var vk V = argument(args, 2)
	var vseed V = argument(args, 3)
	return method(field(shuffle(method(pool, "filter", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return !truth(method(exclude, "includes", vc))
	})), vseed), "out"), "slice", float64(0), vk)
}
