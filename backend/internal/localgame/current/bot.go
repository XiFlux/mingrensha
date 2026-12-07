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
	if field(frame, "kind") == damageRetaliationVolley && field(frame, "stage") == "offer" {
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
		if option == "card" {
			for _, c := range contributionCards(p) {
				if number(field(p, "hp")) <= 1 || number(cheapness(p, c, s)) >= 5 {
					return 1
				}
			}
		}
	case "contribute":
		return number(cheapness(p, findContribution(p, option), s))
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

/** 对目标有效的一张【杀】：目标穿防弹衣且自己没有勃朗宁时只能用红杀 */
func shaFor(args ...V) V {
	var vs V = argument(args, 0)
	var me V = argument(args, 1)
	var target V = argument(args, 2)
	var shas V = method(knownHand(vs, field(me, "id")), "filter", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return and(and(binary("===", field(vc, "kind"), "sha"), func() V { return field(cardUsability(vs, field(me, "id"), vc), "ok") }), func() V {
			return method(legalTargets(vs, field(me, "id"), vc), "includes", field(target, "id"))
		})
	}))
	var vest V = and(binary("===", field(field(field(target, "equips"), "armor"), "kind"), "vest"), func() V { return !truth(hasWeapon(vs, field(me, "id"), "browning")) })
	return choose(vest, func() V {
		return method(shas, "find", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return isRed(field(vc, "suit"))
		}))
	}, func() V {
		return coalesce(method(shas, "find", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return !truth(isRed(field(vc, "suit")))
		})), func() V { return field(shas, float64(0)) })
	})
}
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
	if truth(ownsMechanic(me, "mark-prey")) {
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
	var usable V = fn(func(args ...V) V {
		var vk V = argument(args, 0)
		return method(knownHand(vs, field(me, "id")), "find", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return and(binary("===", field(vc, "kind"), vk), func() V { return field(cardUsability(vs, field(me, "id"), vc), "ok") })
		}))
	})
	if truth((ownsMechanic(me, "virtual-use-limit") || packModifier(me, "virtualNoDistance") > 0)) {
		var opener V = method(knownHand(vs, field(me, "id")), "find", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return and(and(and(field(vc, "virtual"), func() V {
				return binary("===", field(field(cardDefinitions(vs), field(vc, "kind")), "type"), "基本牌")
			}), func() V { return !truth(hengmeiUnlimited(vs, field(me, "id"), vc)) }), func() V { return field(cardUsability(vs, field(me, "id"), vc), "ok") })
		}))
		if truth(opener) {
			var ts V = legalTargets(vs, field(me, "id"), opener)
			var foe V = method(aiEnemies(vs, me), "find", fn(func(args ...V) V {
				var vp V = argument(args, 0)
				return method(ts, "includes", field(vp, "id"))
			}))
			if truth(or(!truth(field(field(cardDefinitions(vs), field(opener, "kind")), "needsTarget")), func() V { return foe })) {
				return object(pair{"type", "AI_PLAY"}, pair{"playerId", field(me, "id")}, pair{"cardId", field(opener, "id")}, pair{"target", field(foe, "id")})
			}
		}
	}
	for _, tmp92 := range items(knownHand(vs, field(me, "id"))) {
		var vc V = tmp92
		var veq V = field(field(cardDefinitions(vs), field(vc, "kind")), "equip")
		if truth(!truth(veq)) {
			continue
		}
		var cur V = field(field(me, "equips"), field(veq, "slot"))
		var better V = or(!truth(cur), func() V {
			return and(binary("===", field(veq, "slot"), "weapon"), func() V {
				return binary(">", coalesce(field(veq, "range"), func() V { return float64(1) }), attackRange(vs, field(me, "id")))
			})
		})
		if truth(better) {
			return object(pair{"type", "AI_PLAY"}, pair{"playerId", field(me, "id")}, pair{"cardId", field(vc, "id")})
		}
	}
	var tao V = call(usable, "tao")
	if truth(and(tao, func() V { return binary("<", field(me, "hp"), field(me, "maxHp")) })) {
		return object(pair{"type", "AI_PLAY"}, pair{"playerId", field(me, "id")}, pair{"cardId", field(tao, "id")})
	}
	for _, card := range items(knownHand(vs, field(me, "id"))) {
		if field(cardEffect(vs, field(card, "kind")), "use") == "draw" && truth(field(cardUsability(vs, field(me, "id"), card), "ok")) {
			return object(pair{"type", "AI_PLAY"}, pair{"playerId", field(me, "id")}, pair{"cardId", field(card, "id")})
		}
	}
	var foes V = aiEnemies(vs, me)
	var foeIds V = call(vSet, method(foes, "map", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return field(vp, "id")
	})))
	for _, tmp93 := range items(array("shun", "chai")) {
		var vk V = tmp93
		var vc V = call(usable, vk)
		if truth(!truth(vc)) {
			continue
		}
		var vt V = field(method(method(method(legalTargets(vs, field(me, "id"), vc), "map", fn(func(args ...V) V {
			var vid V = argument(args, 0)
			return field(field(vs, "players"), vid)
		})), "filter", fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return method(foeIds, "has", field(vp, "id"))
		})), "sort", fn(func(args ...V) V {
			var va V = argument(args, 0)
			var vb V = argument(args, 1)
			return or(binary("-", choose(field(field(vb, "equips"), "armor"), func() V { return float64(1) }, func() V { return float64(0) }), choose(field(field(va, "equips"), "armor"), func() V { return float64(1) }, func() V { return float64(0) })), func() V { return aiCompareTargets(vs, field(me, "id"), va, vb) })
		})), float64(0))
		if truth(vt) {
			return object(pair{"type", "AI_PLAY"}, pair{"playerId", field(me, "id")}, pair{"cardId", field(vc, "id")}, pair{"target", field(vt, "id")})
		}
	}
	{
		var real V = call(usable, "ansha")
		var vmax V = maxTargets(vs, field(me, "id"), vANSHA_PROBE)
		var pickTargets V = fn(func(args ...V) V {
			var vc V = argument(args, 0)
			var legal V = call(vSet, legalTargets(vs, field(me, "id"), vc))
			return method(method(method(method(foes, "filter", fn(func(args ...V) V {
				var vp V = argument(args, 0)
				return method(legal, "has", field(vp, "id"))
			})), "sort", fn(func(args ...V) V {
				var va V = argument(args, 0)
				var vb V = argument(args, 1)
				return or(binary("-", call(vNumber, hasAnshaEquipment(va)), call(vNumber, hasAnshaEquipment(vb))), func() V { return binary("-", field(va, "hp"), field(vb, "hp")) })
			})), "slice", float64(0), vmax), "map", fn(func(args ...V) V {
				var vp V = argument(args, 0)
				return field(vp, "id")
			}))
		})
		if truth(real) {
			var ts V = call(pickTargets, real)
			if truth(field(ts, "length")) {
				return object(pair{"type", "AI_PLAY"}, pair{"playerId", field(me, "id")}, pair{"cardId", field(real, "id")}, pair{"targets", ts})
			}
		}
		if truth(field(juntongUsability(vs, field(me, "id")), "ok")) {
			var ts V = call(pickTargets, vANSHA_PROBE)
			var fodder V = field(method(array(spread{realHand(me)}), "sort", fn(func(args ...V) V {
				var va V = argument(args, 0)
				var vb V = argument(args, 1)
				return or(choose(call(shinjiAlive, vs), func() V {
					return binary("-", call(vNumber, !truth(!truth(field(va, "ink")))), call(vNumber, !truth(!truth(field(vb, "ink")))))
				}, func() V { return float64(0) }), func() V { return binary("-", cheapness(me, vb, vs), cheapness(me, va, vs)) })
			})), float64(0))
			if truth(and(and(field(ts, "length"), func() V { return fodder }), func() V {
				return or(binary("!==", field(fodder, "kind"), "tao"), func() V { return inkHidden(vs, field(me, "id"), fodder) })
			})) {
				return object(pair{"type", "AI_PLAY"}, pair{"playerId", field(me, "id")}, pair{"cardId", field(fodder, "id")}, pair{"targets", ts}, pair{"juntong", true})
			}
		}
	}
	var duel V = call(usable, "juedou")
	if truth(and(duel, func() V { return field(foes, "length") })) {
		var mySha V = field(method(knownHand(vs, field(me, "id")), "filter", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return binary("===", field(vc, "kind"), "sha")
		})), "length")
		var okT V = call(vSet, legalTargets(vs, field(me, "id"), duel))
		var vt V = field(method(method(array(spread{foes}), "filter", fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return method(okT, "has", field(vp, "id"))
		})), "sort", fn(func(args ...V) V {
			var va V = argument(args, 0)
			var vb V = argument(args, 1)
			return or(binary("-", field(field(va, "hand"), "length"), field(field(vb, "hand"), "length")), func() V { return binary("-", field(va, "hp"), field(vb, "hp")) })
		})), float64(0))
		if truth(and(vt, func() V {
			return or(binary(">=", mySha, float64(1)), func() V { return binary("<=", field(field(vt, "hand"), "length"), float64(1)) })
		})) {
			return object(pair{"type", "AI_PLAY"}, pair{"playerId", field(me, "id")}, pair{"cardId", field(duel, "id")}, pair{"target", field(vt, "id")})
		}
	}
	for _, tmp94 := range items(array("nanman", "wanjian")) {
		var vk V = tmp94
		var vc V = call(usable, vk)
		if truth(!truth(vc)) {
			continue
		}
		var others V = field(method(field(vs, "players"), "filter", fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return and(field(vp, "alive"), func() V { return binary("!==", field(vp, "id"), field(me, "id")) })
		})), "length")
		if truth(or(binary("===", field(vs, "mode"), "demo6"), func() V { return binary(">=", binary("*", field(foes, "length"), float64(2)), others) })) {
			return object(pair{"type", "AI_PLAY"}, pair{"playerId", field(me, "id")}, pair{"cardId", field(vc, "id")})
		}
	}
	var sha V = call(usable, "sha")
	if truth(sha) {
		var inRange V = call(vSet, legalTargets(vs, field(me, "id"), sha))
		var enemies V = method(aiEnemies(vs, me), "filter", fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return method(inRange, "has", field(vp, "id"))
		}))
		if truth(field(enemies, "length")) {
			var pick V = undef
			if truth(binary("===", field(vs, "mode"), "demo6")) {
				var minHp V = method(vMath, "min", spread{method(enemies, "map", fn(func(args ...V) V {
					var vt V = argument(args, 0)
					return field(vt, "hp")
				}))})
				var bias V = binary("<", field(nextRng(binary("+", binary("+", field(vs, "rng"), binary("*", field(me, "id"), float64(131))), binary("*", field(vs, "round"), float64(7)))), "value"), float64(0.5))
				var pool V = choose(bias, func() V {
					return method(enemies, "filter", fn(func(args ...V) V {
						var vt V = argument(args, 0)
						return binary("===", field(vt, "hp"), minHp)
					}))
				}, func() V { return enemies })
				pick = field(pool, method(vMath, "floor", binary("*", field(nextRng(binary("+", binary("+", field(vs, "rng"), binary("*", field(me, "id"), float64(977))), binary("*", field(vs, "round"), float64(31)))), "value"), field(pool, "length"))))
			} else {
				var viable V = method(enemies, "filter", fn(func(args ...V) V {
					var vp V = argument(args, 0)
					return shaFor(vs, me, vp)
				}))
				if truth(!truth(field(viable, "length"))) {
					return object(pair{"type", "END_TURN"})
				}
				pick = field(method(array(spread{viable}), "sort", fn(func(args ...V) V {
					var va V = argument(args, 0)
					var vb V = argument(args, 1)
					return aiCompareTargets(vs, field(me, "id"), va, vb)
				})), float64(0))
			}
			var card V = coalesce(shaFor(vs, me, pick), func() V { return sha })
			var jiu V = call(usable, "jiu")
			if truth(and(jiu, func() V { return !truth(field(me, "drunk")) })) {
				return object(pair{"type", "AI_PLAY"}, pair{"playerId", field(me, "id")}, pair{"cardId", field(jiu, "id")})
			}
			return object(pair{"type", "AI_PLAY"}, pair{"playerId", field(me, "id")}, pair{"cardId", field(card, "id")}, pair{"target", field(pick, "id")})
		}
	}
	return object(pair{"type", "END_TURN"})
}

/** 牌的“可舍弃程度”：越大越适合拿去转化 */
/** 电脑雪王转化只按公开用途选择具体牌名，与普通猜类分开。 */
func aiInkPlan(args ...V) V {
	var vs V = argument(args, 0)
	var me V = argument(args, 1)
	var ink V = argument(args, 2)
	var foes V = aiEnemies(vs, me)
	var pickT V = fn(func(args ...V) V {
		var vk V = argument(args, 0)
		var legal V = call(vSet, legalTargets(vs, field(me, "id"), object(spread{ink}, pair{"kind", vk}, pair{"ink", false})))
		var vt V = field(method(method(foes, "filter", fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return method(legal, "has", field(vp, "id"))
		})), "sort", fn(func(args ...V) V {
			var va V = argument(args, 0)
			var vb V = argument(args, 1)
			return binary("-", field(va, "hp"), field(vb, "hp"))
		})), float64(0))
		return choose(vt, func() V { return array(field(vt, "id")) }, func() V { return nil })
	})
	var opts V = call(vMap, method(inkDeclareOptions(vs, field(me, "id"), ink), "map", fn(func(args ...V) V {
		var vo V = argument(args, 0)
		return array(field(vo, "kind"), field(vo, "xuewang"))
	})))
	if truth(ownsMechanic(me, "ink-conversion")) {
		var vorder V = array(spread{choose(binary("<", field(me, "hp"), field(me, "maxHp")), func() V { return array("tao") }, func() V { return array() })}, "wuzhong", "ansha", "sha", "juedou", "shun", "chai", spread{choose(binary(">=", field(foes, "length"), float64(2)), func() V { return array("nanman", "wanjian") }, func() V { return array() })})
		for _, tmp95 := range items(vorder) {
			var vk V = tmp95
			if truth(!truth(method(opts, "get", vk))) {
				continue
			}
			if truth(!truth(field(field(cardDefinitions(vs), vk), "needsTarget"))) {
				return object(pair{"kind", vk})
			}
			var vt V = call(pickT, vk)
			if truth(vt) {
				return object(pair{"kind", vk}, pair{"targets", vt})
			}
		}
		return nil
	}
	return nil
}
func cheapness(args ...V) V {
	var me V = argument(args, 0)
	var vc V = argument(args, 1)
	if truth(and(field(vc, "ink"), func() V { return !truth(canReadInk(me)) })) {
		return float64(6)
	}
	var veq V = field(field(cardDefinitions(argument(args, 2)), field(vc, "kind")), "equip")
	if truth(veq) {
		return choose(field(field(me, "equips"), field(veq, "slot")), func() V { return float64(9) }, func() V { return float64(4) })
	}
	var same V = field(method(field(me, "hand"), "filter", fn(func(args ...V) V {
		var vx V = argument(args, 0)
		return and(or(!truth(field(vx, "ink")), func() V { return canReadInk(me) }), func() V { return binary("===", field(vx, "kind"), field(vc, "kind")) })
	})), "length")
	switch field(vc, "kind") {
	case "tao":
		return float64(0)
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
