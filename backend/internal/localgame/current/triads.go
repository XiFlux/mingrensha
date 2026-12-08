package current

func bangzhuUsability(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vp V = field(field(vs, "players"), pid)
	if truth(or(or(!truth(field(vp, "alive")), func() V { return field(vp, "skillsDisabled") }), func() V { return !ownsMechanic(vp, "health-cost-volley") })) {
		return object(pair{"ok", false}, pair{"reason", "没有此技能"})
	}
	if truth(or(binary("!==", field(vs, "turn"), pid), func() V { return binary("!==", field(vs, "phase"), "play") })) {
		return object(pair{"ok", false}, pair{"reason", "只能在出牌阶段发动"})
	}
	if activePunishmentMechanic(vs, pid, punishmentTargeting) && len(items(bangzhuTargets(vs, pid))) == 0 {
		return object(pair{"ok", false}, pair{"reason", "没有带罚的合法群攻目标"})
	}
	if truth(field(vp, "bangzhuUsed")) {
		return object(pair{"ok", false}, pair{"reason", "本出牌阶段已发动过【帮主】"})
	}
	if truth(binary("<=", field(vp, "hp"), float64(0))) {
		return object(pair{"ok", false}, pair{"reason", "濒死期间不能发动"})
	}
	return object(pair{"ok", true})
}

/** 帮主自动覆盖通常群攻的全部合法目标。 */
func bangzhuTargets(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	return aoeTargets(vs, pid, "nanman")
}

/** 电脑避免主动濒死，并计算全场群攻的友伤。 */
func aiBangzhu(args ...V) V {
	var vs V = argument(args, 0)
	var me V = argument(args, 1)
	if truth(binary("<=", field(me, "hp"), float64(1))) {
		return nil
	}
	var queue V = bangzhuTargets(vs, field(me, "id"))
	var foes V = call(vSet, method(aiEnemies(vs, me), "map", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return field(vp, "id")
	})))
	if truth(or(!truth(method(queue, "some", fn(func(args ...V) V {
		var vid V = argument(args, 0)
		return method(foes, "has", vid)
	}))), func() V {
		return method(queue, "some", fn(func(args ...V) V {
			var vid V = argument(args, 0)
			return and(!truth(method(foes, "has", vid)), func() V { return binary("<=", field(field(field(vs, "players"), vid), "hp"), float64(2)) })
		}))
	})) {
		return nil
	}
	if truth(binary("<", field(method(queue, "filter", fn(func(args ...V) V {
		var vid V = argument(args, 0)
		return method(foes, "has", vid)
	})), "length"), field(method(queue, "filter", fn(func(args ...V) V {
		var vid V = argument(args, 0)
		return !truth(method(foes, "has", vid))
	})), "length"))) {
		return nil
	}
	return object(pair{"type", "BANGZHU"}, pair{"playerId", field(me, "id")})
}

/** 帮主的体力成本不是伤害，不抵扣护甲，也不触发惧强、附敌。 */
func doBangzhu(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	if truth(!truth(field(bangzhuUsability(vs, pid), "ok"))) {
		return vs
	}
	var vnext V = updatePlayer(vs, pid, fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"bangzhuUsed", true}, pair{"hp", binary("-", field(vp, "hp"), float64(1))})
	}), "帮主")
	vnext = healthLossFx(vnext, pid, float64(1), "cost", undef)
	vnext = skillActivationCue(vnext, pid, "bangzhu")
	vnext = pushLog(object(spread{vnext}, pair{"phase", "resolving"}, pair{"pending", object(pair{"type", "bangzhu"}, pair{"source", pid})}, pair{"selectedCardId", nil}, pair{"selectedTargets", array()}, pair{"skillPrompt", nil}, pair{"aim", nil}), concat("", nameOf(vs, pid), " 发动【帮主】，失去1点体力。"), "hurt")
	if truth(binary(">", field(field(field(vnext, "players"), pid), "hp"), float64(0))) {
		return vnext
	}
	if truth(binary("===", field(vnext, "mode"), "demo6")) {
		return kill(vnext, pid, pid)
	}
	var queue V = method(array(field(vnext, "turn"), spread{seatSequence(vnext, field(vnext, "turn"))}), "filter", fn(func(args ...V) V {
		var vid V = argument(args, 0)
		return field(field(field(vnext, "players"), vid), "alive")
	}))
	return processDying(object(spread{vnext}, pair{"phase", "dying"}, pair{"dying", object(pair{"victim", pid}, pair{"source", pid}, pair{"hpLossOnly", true}, pair{"queue", queue})}))
}
func finishBangzhu(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var queue V = bangzhuTargets(vs, pid)
	if activePunishmentMechanic(vs, pid, punishmentTargeting) && len(items(queue)) == 0 {
		// Paying HP can remove the last eligible mark before the virtual use.
		return resume(vs)
	}
	var card V = object(pair{"id", concat("bangzhu-", pid, "-", field(vs, "seq"), "")}, pair{"kind", "nanman"}, pair{"suit", "spade"}, pair{"rank", float64(1)}, pair{"virtual", true})
	var vnext V = pushLog(vs, concat("", nameOf(vs, pid), " 的【帮主】：视为使用【帮派火并】，目标为", or(method(method(queue, "map", fn(func(args ...V) V {
		var vid V = argument(args, 0)
		return nameOf(vs, vid)
	})), "join", "、"), func() V { return "无" }), "。"), "system")
	vnext = object(spread{vnext}, pair{"table", array(spread{field(vnext, "table")}, object(pair{"card", card}, pair{"from", pid}, pair{"seq", field(vnext, "seq")}, pair{"note", "帮主"}))}, pair{"seq", binary("+", field(vnext, "seq"), float64(1))}, pair{"aim", choose(field(queue, "length"), func() V {
		return object(pair{"source", pid}, pair{"target", field(queue, float64(0))}, pair{"targets", queue}, pair{"key", field(vnext, "seq")})
	}, func() V { return nil })}, pair{"pending", object(pair{"type", "aoe"}, pair{"kind", "nanman"}, pair{"source", pid}, pair{"queue", queue})}, pair{"phase", "resolving"})
	return recordCardUse(vnext, pid, card, queue)
}

/* ---------- 黄金荣：双手牌帮主、妄为、司令技赎路 ---------- */
func huangBangzhuUsability(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vp V = field(field(vs, "players"), pid)
	if truth(or(or(!truth(field(vp, "alive")), func() V { return field(vp, "skillsDisabled") }), func() V { return !ownsMechanic(vp, "matching-pair-volley") })) {
		return object(pair{"ok", false}, pair{"reason", "没有此技能"})
	}
	if truth(or(binary("!==", field(vs, "phase"), "play"), func() V { return binary("!==", field(vs, "turn"), pid) })) {
		return object(pair{"ok", false}, pair{"reason", "只能在自己的出牌阶段发动"})
	}
	if activePunishmentMechanic(vs, pid, punishmentTargeting) && len(items(bangzhuTargets(vs, pid))) == 0 {
		return object(pair{"ok", false}, pair{"reason", "没有带罚的合法群攻目标"})
	}
	if truth(field(vp, "huangBangzhuUsed")) {
		return object(pair{"ok", false}, pair{"reason", "本出牌阶段已发动【帮主】"})
	}
	var hand V = realHand(vp)
	if truth(binary("<", field(hand, "length"), float64(2))) {
		return object(pair{"ok", false}, pair{"reason", "需要两张同名实体手牌"})
	}
	if truth(method(hand, "some", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return inkHidden(vs, pid, vc)
	}))) {
		return object(pair{"ok", true})
	}
	if truth(!truth(method(hand, "some", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		var vi V = argument(args, 1)
		return method(method(hand, "slice", binary("+", vi, float64(1))), "some", fn(func(args ...V) V {
			var other V = argument(args, 0)
			return binary("===", field(other, "kind"), field(vc, "kind"))
		}))
	})))) {
		return object(pair{"ok", false}, pair{"reason", "没有两张同名手牌"})
	}
	return object(pair{"ok", true})
}

/** 仅用已知信息检查双选素材，隐藏牌需先声明，真实同名校验留到提交后。 */
func huangPairSelectable(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vids V = argument(args, 2)
	var declared V = argument(args, 3)
	if truth(or(binary("!==", field(vids, "length"), float64(2)), func() V { return binary("!==", field(call(vSet, vids), "size"), float64(2)) })) {
		return false
	}
	var cards V = method(vids, "map", fn(func(args ...V) V {
		var vid V = argument(args, 0)
		return method(realHand(field(field(vs, "players"), pid)), "find", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return binary("===", field(vc, "id"), vid)
		}))
	}))
	if truth(method(cards, "some", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return !truth(vc)
	}))) {
		return false
	}
	var vpair V = cards
	var hidden V = method(vpair, "some", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return inkHidden(vs, pid, vc)
	}))
	if truth(hidden) {
		return and(and(!truth(!truth(declared)), func() V { return !truth(!truth(field(cardDefinitions(vs), declared))) }), func() V {
			return method(vpair, "every", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return or(inkHidden(vs, pid, vc), func() V { return binary("===", field(vc, "kind"), declared) })
			}))
		})
	}
	return and(binary("===", field(field(vpair, float64(0)), "kind"), field(field(vpair, float64(1)), "kind")), func() V {
		return or(!truth(declared), func() V { return binary("===", declared, field(field(vpair, float64(0)), "kind")) })
	})
}
func doHuangBangzhu(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vids V = argument(args, 2)
	var declared V = argument(args, 3)
	if truth(or(!truth(field(huangBangzhuUsability(vs, pid), "ok")), func() V { return !truth(huangPairSelectable(vs, pid, vids, declared)) })) {
		return vs
	}
	var cards V = method(vids, "map", fn(func(args ...V) V {
		var vid V = argument(args, 0)
		return method(field(field(field(vs, "players"), pid), "hand"), "find", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return binary("===", field(vc, "id"), vid)
		}))
	}))
	var hidden V = method(cards, "some", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return inkHidden(vs, pid, vc)
	}))
	var correct V = or(!truth(hidden), func() V {
		return method(cards, "every", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return binary("===", field(vc, "kind"), declared)
		}))
	})
	var vnext V = updatePlayer(vs, pid, fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"huangBangzhuUsed", true}, pair{"hand", method(field(vp, "hand"), "filter", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return !truth(method(vids, "includes", field(vc, "id")))
		}))})
	}))
	vnext = skillActivationCue(vnext, pid, "huang_bangzhu")
	if truth(!truth(correct)) {
		vnext = object(spread{vnext}, pair{"discard", array(spread{field(vnext, "discard")}, spread{cards})}, pair{"selectedCardId", nil}, pair{"selectedTargets", array()})
		return pushLog(vnext, concat("", nameOf(vs, pid), " 发动【帮主】，声明两张墨水素材同为【", field(field(cardDefinitions(vs), declared), "name"), "】，明示为", method(method(cards, "map", fn(func(args ...V) V { return cardLabel(argument(args, 0), vs) })), "join", "、"), "，不符，两张均弃置，本阶段次数已消耗。"), "system")
	}
	var clean V = method(cards, "map", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return object(spread{vc}, pair{"ink", false}, pair{"wasInk", undef})
	}))
	var effect V = object(pair{"id", concat("huang-nanman-", field(vs, "seq"), "-", pid, "")}, pair{"kind", "nanman"}, pair{"suit", field(field(cards, float64(0)), "suit")}, pair{"rank", field(field(cards, float64(0)), "rank")}, pair{"virtual", true}, pair{"materials", cards}, pair{"wasInk", method(cards, "some", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return or(field(vc, "ink"), func() V { return field(vc, "wasInk") })
	}))})
	vnext = bump(object(spread{vnext}, pair{"discard", array(spread{field(vnext, "discard")}, spread{clean})}), "cards", pid)
	vnext = xuewangDraw(vnext, pid, effect)
	var queue V = aoeTargets(vnext, pid, "nanman")
	vnext = pushLog(vnext, concat("", nameOf(vs, pid), " 发动【帮主】，将两张", cardLabel(field(cards, float64(0))), "当作【", field(field(cardDefinitions(vs), "nanman"), "name"), "】使用，目标：", or(method(method(queue, "map", fn(func(args ...V) V {
		var vid V = argument(args, 0)
		return nameOf(vnext, vid)
	})), "join", "、"), func() V { return "无" }), "。"), "system")
	return recordCardUse(object(spread{vnext}, pair{"table", array(spread{field(vnext, "table")}, object(pair{"card", effect}, pair{"from", pid}, pair{"seq", field(vnext, "seq")}, pair{"note", concat("帮主 · 两张", field(field(cardDefinitions(vs), field(field(cards, float64(0)), "kind")), "name"), "组成")}))}, pair{"seq", binary("+", field(vnext, "seq"), float64(1))}, pair{"aim", choose(field(queue, "length"), func() V {
		return object(pair{"source", pid}, pair{"target", field(queue, float64(0))}, pair{"targets", queue}, pair{"key", field(vnext, "seq")})
	}, func() V { return nil })}, pair{"pending", object(pair{"type", "aoe"}, pair{"kind", "nanman"}, pair{"source", pid}, pair{"queue", queue})}, pair{"phase", "resolving"}, pair{"selectedCardId", nil}, pair{"selectedTargets", array()}), pid, effect, queue)
}
func shuluTargets(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vp V = field(field(vs, "players"), pid)
	if truth(or(or(or(or(!truth(isIdentityMode(field(vs, "mode"))), func() V { return binary("!==", field(vs, "phase"), "play") }), func() V { return binary("!==", field(vs, "turn"), pid) }), func() V { return !truth(field(vp, "alive")) }), func() V { return field(vp, "shuluUsed") })) {
		return array()
	}
	return method(method(field(vs, "players"), "filter", fn(func(args ...V) V {
		var q V = argument(args, 0)
		return and(and(and(and(and(field(q, "alive"), func() V { return binary("!==", field(q, "id"), pid) }), func() V { return ownsMechanic(q, "lord-assist") }), func() V { return !truth(field(q, "skillsDisabled")) }), func() V { return binary("===", field(q, "role"), "commander") }), func() V { return binary("<", field(vp, "hp"), field(q, "hp")) })
	})), "map", fn(func(args ...V) V {
		var q V = argument(args, 0)
		return field(q, "id")
	}))
}
func finishShulu(args ...V) V {
	var vs V = argument(args, 0)
	var target V = field(field(vs, "shuluReturn"), "target")
	var vnext V = object(spread{vs}, pair{"shuluReturn", nil}, pair{"phase", "play"})
	if truth(or(or(binary("===", target, undef), func() V { return !truth(field(field(field(vnext, "players"), target), "alive")) }), func() V { return binary("<=", field(field(field(vnext, "players"), target), "hp"), float64(0)) })) {
		return vnext
	}
	vnext = gainArmor(vnext, target, target, float64(1))
	vnext = draw(vnext, target, float64(1))
	return pushLog(vnext, concat("", nameOf(vnext, target), " 的【赎路】后段：获得1点护甲并摸一张牌。"), "system")
}
func doShulu(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var target V = argument(args, 2)
	if truth(!truth(method(shuluTargets(vs, pid), "includes", target))) {
		return vs
	}
	var vnext V = updatePlayer(vs, pid, fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"shuluUsed", true})
	}))
	vnext = updatePlayer(vnext, target, fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"hp", binary("-", field(vp, "hp"), float64(1))})
	}), "赎路")
	vnext = healthLossFx(vnext, target, float64(1), "cost", undef)
	vnext = skillActivationCue(vnext, pid, "shulu")
	vnext = pushLog(object(spread{vnext}, pair{"shuluReturn", object(pair{"target", target})}), concat("", nameOf(vs, pid), " 发动司令技【赎路】，令 ", nameOf(vs, target), " 失去1点体力（不抵扣护甲）。"), "hurt")
	if truth(binary(">", field(field(field(vnext, "players"), target), "hp"), float64(0))) {
		return finishShulu(vnext)
	}
	var queue V = method(array(field(vnext, "turn"), spread{seatSequence(vnext, field(vnext, "turn"))}), "filter", fn(func(args ...V) V {
		var vid V = argument(args, 0)
		return field(field(field(vnext, "players"), vid), "alive")
	}))
	return processDying(object(spread{vnext}, pair{"phase", "dying"}, pair{"dying", object(pair{"victim", target}, pair{"source", pid}, pair{"hpLossOnly", true}, pair{"queue", queue})}))
}
func aiHuangBangzhu(args ...V) V {
	var vs V = argument(args, 0)
	var me V = argument(args, 1)
	var queue V = aoeTargets(vs, field(me, "id"), "nanman")
	var foes V = call(vSet, method(aiEnemies(vs, me), "map", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return field(vp, "id")
	})))
	if truth(or(!truth(method(queue, "some", fn(func(args ...V) V {
		var vid V = argument(args, 0)
		return method(foes, "has", vid)
	}))), func() V {
		return method(queue, "some", fn(func(args ...V) V {
			var vid V = argument(args, 0)
			return and(!truth(method(foes, "has", vid)), func() V { return binary("<=", field(field(field(vs, "players"), vid), "hp"), float64(2)) })
		}))
	})) {
		return nil
	}
	if truth(binary("<", field(method(queue, "filter", fn(func(args ...V) V {
		var vid V = argument(args, 0)
		return method(foes, "has", vid)
	})), "length"), field(method(queue, "filter", fn(func(args ...V) V {
		var vid V = argument(args, 0)
		return !truth(method(foes, "has", vid))
	})), "length"))) {
		return nil
	}
	var hand V = realHand(me)
	var known V = method(hand, "filter", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return !truth(inkHidden(vs, field(me, "id"), vc))
	}))
	for _, tmp87 := range items(method(array(spread{known}), "sort", fn(func(args ...V) V {
		var va V = argument(args, 0)
		var vb V = argument(args, 1)
		return binary("-", cheapness(me, vb, vs), cheapness(me, va, vs))
	}))) {
		var vc V = tmp87
		var other V = method(known, "find", fn(func(args ...V) V {
			var q V = argument(args, 0)
			return and(binary("!==", field(q, "id"), field(vc, "id")), func() V { return binary("===", field(q, "kind"), field(vc, "kind")) })
		}))
		if truth(and(other, func() V { return binary("!==", field(vc, "kind"), "tao") })) {
			return object(pair{"type", "HUANG_BANGZHU"}, pair{"playerId", field(me, "id")}, pair{"cardIds", array(field(vc, "id"), field(other, "id"))})
		}
	}
	var hidden V = method(hand, "filter", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return inkHidden(vs, field(me, "id"), vc)
	}))
	var knownMaterial V = method(known, "find", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return binary("!==", field(vc, "kind"), "tao")
	}))
	if truth(and(field(hidden, "length"), func() V { return knownMaterial })) {
		return object(pair{"type", "HUANG_BANGZHU"}, pair{"playerId", field(me, "id")}, pair{"cardIds", array(field(knownMaterial, "id"), field(field(hidden, float64(0)), "id"))}, pair{"declared", field(knownMaterial, "kind")})
	}
	if truth(binary(">=", field(hidden, "length"), float64(2))) {
		return object(pair{"type", "HUANG_BANGZHU"}, pair{"playerId", field(me, "id")}, pair{"cardIds", method(method(hidden, "slice", float64(0), float64(2)), "map", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return field(vc, "id")
		}))}, pair{"declared", "sha"})
	}
	return nil
}
func fudiTargets(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var me V = field(field(vs, "players"), pid)
	return method(method(field(vs, "players"), "filter", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return and(and(field(vp, "alive"), func() V { return binary("!==", field(vp, "id"), pid) }), func() V { return binary(">", field(vp, "hp"), field(me, "hp")) })
	})), "map", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return field(vp, "id")
	}))
}

/** 张啸林受到伤害后（仍存活）：本人弹出附敌选择；电脑把一张牌交给体力更高的敌人 */
func fudiTrigger(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vp V = field(field(vs, "players"), pid)
	if truth(or(or(or(!ownsMechanic(vp, "gift-type-truce"), func() V { return field(vp, "skillsDisabled") }), func() V { return !truth(field(vp, "alive")) }), func() V { return binary("===", cardCount(vp), float64(0)) })) {
		return vs
	}
	var ts V = fudiTargets(vs, pid)
	if truth(!truth(field(ts, "length"))) {
		return vs
	}
	if truth(field(vp, "isHuman")) {
		return object(spread{vs}, pair{"phase", "skill"}, pair{"skillPrompt", object(pair{"type", "fudi"}, pair{"source", pid}, pair{"cardId", nil}, pair{"target", nil})}, pair{"selectedCardId", nil}, pair{"selectedTargets", array()})
	}
	var foes V = call(vSet, method(aiEnemies(vs, vp), "map", fn(func(args ...V) V {
		var vx V = argument(args, 0)
		return field(vx, "id")
	})))
	var target V = field(method(method(ts, "filter", fn(func(args ...V) V {
		var vid V = argument(args, 0)
		return method(foes, "has", vid)
	})), "sort", fn(func(args ...V) V {
		var va V = argument(args, 0)
		var vb V = argument(args, 1)
		return or(binary("-", field(field(field(vs, "players"), vb), "hp"), field(field(field(vs, "players"), va), "hp")), func() V { return aiTieBreak(vs, pid, va, vb) })
	})), float64(0))
	if truth(or(binary("===", target, undef), func() V { return !truth(field(realHand(vp), "length")) })) {
		return vs
	}
	var publicTypeRank V = fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return choose(and(!truth(inkHidden(vs, pid, vc)), func() V { return binary("===", field(field(cardDefinitions(vs), field(vc, "kind")), "type"), "基本牌") }), func() V { return float64(0) }, func() V { return float64(1) })
	})
	var card V = coalesce(method(method(array(spread{realHand(vp)}), "sort", fn(func(args ...V) V {
		var va V = argument(args, 0)
		var vb V = argument(args, 1)
		return or(binary("-", call(publicTypeRank, va), call(publicTypeRank, vb)), func() V { return binary("-", cheapness(vp, vb, vs), cheapness(vp, va, vs)) })
	})), "find", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return or(inkHidden(vs, pid, vc), func() V { return binary("!==", field(vc, "kind"), "tao") })
	})), func() V { return field(realHand(vp), float64(0)) })
	return doFudi(vs, pid, field(card, "id"), target)
}
func doFudi(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var cardId V = argument(args, 2)
	var target V = argument(args, 3)
	var vp V = field(field(vs, "players"), pid)
	var card V = ownedCard(vp, cardId)
	if truth(or(!truth(card), func() V { return !truth(method(fudiTargets(vs, pid), "includes", target)) })) {
		return vs
	}
	var slot V = method(method(vObject, "keys", field(vp, "equips")), "find", fn(func(args ...V) V {
		var vk V = argument(args, 0)
		return binary("===", field(field(field(vp, "equips"), vk), "id"), cardId)
	}))
	var vnext V = updatePlayer(vs, pid, fn(func(args ...V) V {
		var pl V = argument(args, 0)
		return object(spread{pl}, pair{"hand", method(field(pl, "hand"), "filter", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return binary("!==", field(vc, "id"), cardId)
		}))}, pair{"equips", choose(slot, func() V { return object(spread{field(pl, "equips")}, pair{slot, undef}) }, func() V { return field(pl, "equips") })})
	}))
	vnext = receiveCards(vnext, target, array(card))
	var vtype V = field(field(cardDefinitions(vs), field(card, "kind")), "type")
	vnext = updatePlayer(vnext, pid, fn(func(args ...V) V {
		var pl V = argument(args, 0)
		return object(spread{pl}, pair{"fudi", array(spread{method(coalesce(field(pl, "fudi"), func() V { return array() }), "filter", fn(func(args ...V) V {
			var ve V = argument(args, 0)
			return !truth(and(binary("===", field(ve, "pid"), target), func() V { return binary("===", field(ve, "type"), vtype) }))
		}))}, object(pair{"pid", target}, pair{"type", vtype}))})
	}))
	vnext = skillActivationCue(vnext, pid, "fudi")
	return pushLog(vnext, concat("", nameOf(vs, pid), " 发动【附敌】，将", choose(slot, func() V { return cardLabel(card, vs) }, func() V { return "一张手牌" }), "交给 ", nameOf(vs, target), "：直至 ", nameOf(vs, pid), " 的下个结束阶段，", nameOf(vs, target), " 不能对其使用或响应", vtype, "。"), "system")
}
