package current

func resolve(args ...V) V {
	var vs V = argument(args, 0)
	if truth(field(vs, "xuEndReturn")) {
		return resumeBuildingEnd(vs)
	}
	if truth(field(vs, "turnEnd")) {
		return checkBuildingEnd(vs)
	}
	if next := cancelInterruptedDuel(vs); next != vs {
		return next
	}
	if truth(field(vs, "wuxie")) {
		return stepWuxie(vs)
	}
	var pd V = field(vs, "pending")
	if truth(!truth(pd)) {
		return vs
	}
	if field(pd, "type") == "ansha" && missing(field(pd, "bianjianBonus")) && !truth(field(pd, "wx")) {
		vs = offerBianjianBonus(vs, 0, 1)
		if field(vs, "phase") == "skill" {
			return vs
		}
		pd = field(vs, "pending")
	}
	if truth(and(and(binary("!==", field(pd, "type"), "aoe"), func() V { return trickOf(pd) }), func() V { return !truth(and(binary("in", "wx", pd), func() V { return field(pd, "wx") })) })) {
		var w V = startWuxie(vs, pd, choose(and(binary("in", "target", pd), func() V { return binary("!==", field(pd, "target"), undef) }), func() V { return field(pd, "target") }, func() V { return field(pd, "source") }))
		if truth(w) {
			return w
		}
	}
	var vnext V = object(spread{vs}, pair{"pending", nil}, pair{"phase", "play"})
	switch field(pd, "type") {
	case "duYanli":
		return offerDuYanli(vnext, pd)
	case "duEndPlay":
		return choose(field(field(field(vnext, "players"), field(pd, "source")), "alive"), func() V { return offerDuJiuhu(vnext, field(pd, "remaining")) }, func() V { return endTurn(vnext) })
	case "katsuragi":
		return resolveKatsuragi(vnext, pd)
	case "turnStep":
		if truth(or(binary("===", field(pd, "step"), "end"), func() V { return !truth(field(field(field(vnext, "players"), field(pd, "source")), "alive")) })) {
			return completeEndTurn(vnext)
		}
		if truth(binary("===", field(pd, "step"), "afterModeDraw")) {
			return finishBeginTurn(vnext)
		}
		if truth(binary("===", field(pd, "step"), "prepare")) {
			return finishPrepare(vnext)
		}
		if truth(binary("===", field(pd, "step"), "draw")) {
			return beginDraw(vnext)
		}
		return beginPlay(vnext)
	case "buildingRewards":
		return processBuildingRewards(object(spread{vnext}, pair{"phase", "skill"}, pair{"skillPrompt", object(pair{"type", "buildingreward"}, pair{"source", field(pd, "source")}, pair{"queue", field(pd, "queue")}, pair{"selected", array()})}))
	case "bangzhu":
		return choose(field(field(field(vnext, "players"), field(pd, "source")), "alive"), func() V { return finishBangzhu(vnext, field(pd, "source")) }, func() V { return resume(vnext) })
	case "juntong":
		return finishJuntong(vnext, field(pd, "source"), field(pd, "targets"))
	case "kaige":
		return offerKaige(vnext, pd)
	case "tao":
		{
			var target V = coalesce(field(pd, "target"), func() V { return field(pd, "source") })
			vnext = updatePlayer(vnext, target, fn(func(args ...V) V {
				var vp V = argument(args, 0)
				return object(spread{vp}, pair{"hp", method(vMath, "min", field(vp, "maxHp"), binary("+", field(vp, "hp"), field(pendingEffect(vnext, pd), "amount")))})
			}))
			var vp V = field(field(vnext, "players"), target)
			label := cardLabel(object(pair{"kind", packField(pd, "cardKind", "tao")}), vnext)
			return pushLog(vnext, concat("", nameOf(vnext, target), " 因 ", nameOf(vnext, field(pd, "source")), " 的", label, "回复 ", field(pendingEffect(vnext, pd), "amount"), " 点体力，体力 ", field(vp, "hp"), "/", field(vp, "maxHp"), "。"), "heal")
		}
	case "jiu":
		{
			var target V = coalesce(field(pd, "target"), func() V { return field(pd, "source") })
			vnext = updatePlayer(vnext, target, fn(func(args ...V) V {
				var vp V = argument(args, 0)
				return object(spread{vp}, pair{"drunk", binary("+", or(field(vp, "drunk"), func() V { return float64(0) }), field(pendingEffect(vnext, pd), "amount"))})
			}))
			var nd V = field(field(field(vnext, "players"), target), "drunk")
			return pushLog(vnext, concat("", nameOf(vnext, target), " 饮下 ", nameOf(vnext, field(pd, "source")), " 的【酒】，下一张【杀】伤害 +", nd, "", choose(binary(">", nd, float64(1)), func() V { return "（已叠加）" }, func() V { return "" }), "。"))
		}
	case "wuzhong":
		{
			var target V = coalesce(field(pd, "target"), func() V { return field(pd, "source") })
			vnext = draw(vnext, target, field(pendingEffect(vnext, pd), "amount"))
			cardName := field(field(cardDefinitions(vnext), trickOf(pd)), "name")
			return pushLog(vnext, concat("", nameOf(vnext, target), " 因 ", nameOf(vnext, field(pd, "source")), " 的【", cardName, "】摸", field(pendingEffect(vnext, pd), "amount"), "张牌。"))
		}
	case "ansha":
		{
			var target V = field(field(vnext, "players"), field(pd, "target"))
			if truth(!truth(field(target, "alive"))) {
				return vnext
			}
			if wangIgnoresArmor(vnext, field(pd, "source")) {
				pd = object(spread{pd}, pair{"ignoreArmor", true})
			}
			if truth(hasAnshaEquipment(target, field(pd, "ignoreArmor"))) {
				return stepTake(vnext, object(pair{"type", "take"}, pair{"mode", "chai"}, pair{"context", "ansha"}, pair{"source", field(pd, "source")}, pair{"target", field(pd, "target")}, pair{"ignoreArmor", field(pd, "ignoreArmor")}))
			}
			if bonus := field(pd, "bianjianBonus"); !missing(bonus) {
				return anshaHit(vnext, pd, number(bonus))
			}
			var jn V = coalesce(field(field(target, "jian"), "length"), func() V { return float64(0) })
			if truth(and(binary(">", jn, float64(0)), func() V { return field(field(field(vnext, "players"), field(pd, "source")), "alive") })) {
				if truth(field(field(field(vnext, "players"), field(pd, "source")), "isHuman")) {
					return object(spread{vnext}, pair{"phase", "skill"}, pair{"skillPrompt", object(pair{"type", "jianbonus"}, pair{"source", field(pd, "source")}, pair{"target", field(pd, "target")}, pair{"cardPending", pd})})
				}
				return anshaHit(removeJian(vnext, field(pd, "target"), field(pd, "source")), pd, 1.)
			}
			return anshaHit(vnext, pd, 0.)
		}
	case "rescue":
		{
			if truth(!truth(field(field(field(vnext, "players"), field(pd, "target")), "alive"))) {
				return vnext
			}
			vnext = updatePlayer(vnext, field(pd, "target"), fn(func(args ...V) V {
				var vp V = argument(args, 0)
				return object(spread{vp}, pair{"hp", method(vMath, "min", field(vp, "maxHp"), binary("+", field(vp, "hp"), float64(1)))})
			}))
			return pushLog(vnext, concat("", nameOf(vnext, field(pd, "target")), " 因 ", nameOf(vnext, field(pd, "source")), " 的救援回复 1 点体力。"), "heal")
		}
	case "shan":
		return dodgeSha(vnext, field(pd, "target"), field(pd, "source"), concat("", nameOf(vnext, field(pd, "target")), " 打出【闪】，抵消了 ", nameOf(vnext, field(pd, "source")), " 的【杀】。"))
	case "sha":
		{
			var target V = field(field(vnext, "players"), field(pd, "target"))
			if truth(!truth(field(target, "alive"))) {
				return vnext
			}
			var armor V = choose(hasWeapon(vnext, field(pd, "source"), "browning"), func() V { return undef }, func() V { return field(field(target, "equips"), "armor") })
			if truth(and(binary("===", field(armor, "kind"), "vest"), func() V { return field(pd, "black") })) {
				return pushLog(vnext, concat("", nameOf(vnext, field(pd, "target")), " 的【防弹衣】令黑色【杀】无效。"))
			}
			if owner := wangweiBlocker(vnext, field(pd, "target"), field(pd, "source"), field(pd, "target")); owner != nil {
				vnext = skillActivationCue(vnext, owner, "wangwei")
				vnext = pushLog(vnext, concat("【妄为】生效：", nameOf(vnext, field(pd, "target")), " 不能响应 ", nameOf(vnext, field(pd, "source")), " 的【杀】。"), "system")
				return cardDamage(vnext, pd, field(pd, "target"), field(pd, "dmg"), field(pd, "source"))
			}
			var wa V = weianLevel(vnext, field(pd, "target"), field(pd, "source"))
			if truth(field(target, "isHuman")) {
				var ask V = askHuman(vnext, pd, "shan", concat("", nameOf(vnext, field(pd, "source")), " 对你使用【杀】", choose(binary(">", field(pd, "dmg"), float64(1)), func() V { return concat("（酒，伤害 ", field(pd, "dmg"), "）") }, func() V { return "" }), "：", choose(wa, func() V {
					return concat("可发动【危安】（", choose(binary("===", wa, float64(1)), func() V { return "弃置你所有手牌" }, func() V { return "弃置来源一张牌" }), "）令此杀无效，或")
				}, func() V { return "" }), "", choose(binary("===", field(armor, "kind"), "mirror"), func() V { return "可发动【护心镜】判定，或" }, func() V { return "" }), "选择一张【闪】响应，或放弃"))
				return object(spread{ask}, pair{"ask", object(spread{field(ask, "ask")}, pair{"mirror", or(binary("===", field(armor, "kind"), "mirror"), func() V { return undef })}, pair{"weian", or(wa, func() V { return undef })})})
			}
			if truth(and(wa, func() V { return aiWantsWeian(vnext, field(pd, "target"), pd) })) {
				return useWeian(vnext, field(pd, "target"), field(pd, "source"))
			}
			if truth(binary("===", field(armor, "kind"), "mirror")) {
				var vj V = judge(vnext, field(pd, "target"), "护心镜")
				vnext = field(vj, "state")
				if truth(and(field(vj, "card"), func() V { return isRed(field(field(vj, "card"), "suit")) })) {
					return dodgeSha(recordCardCall(vnext, field(pd, "target"), "shan"), field(pd, "target"), field(pd, "source"), concat("【护心镜】判定为红色，视为 ", nameOf(vnext, field(pd, "target")), " 打出了【闪】。"))
				}
				vnext = pushLog(vnext, "【护心镜】判定为黑色，未能生效。")
			}
			var shan V = choose(fudiBlocked(vnext, field(pd, "target"), field(pd, "source"), "shan"), func() V { return undef }, func() V {
				return method(botResponseHand(vnext, field(pd, "target")), "find", fn(func(args ...V) V {
					var vc V = argument(args, 0)
					return binary("===", field(vc, "kind"), "shan")
				}))
			})
			if truth(and(!truth(shan), func() V { return !truth(fudiBlocked(vnext, field(pd, "target"), field(pd, "source"), "shan")) })) {
				var g V = aiInkGamble(vnext, field(pd, "target"), "shan")
				vnext = field(g, "state")
				shan = field(g, "card")
			}
			if truth(shan) {
				return playCard(vnext, field(pd, "target"), field(shan, "id"), object(pair{"type", "shan"}, pair{"source", field(pd, "source")}, pair{"target", field(pd, "target")}), "响应")
			}
			vnext = pushLog(vnext, concat("", nameOf(vnext, field(pd, "target")), " 没有打出【闪】。"))
			return cardDamage(vnext, pd, field(pd, "target"), field(pd, "dmg"), field(pd, "source"))
		}
	case "aoe":
		return stepAoe(vnext, pd)
	case "duel":
		return stepDuel(vnext, pd)
	case "take":
		return stepTake(vnext, pd)
	}
	return undef
}

/* ---------- 锦囊结算 ---------- */
func askHuman(args ...V) V {
	var vs V = argument(args, 0)
	var pd V = argument(args, 1)
	var need V = argument(args, 2)
	var text V = argument(args, 3)
	var playerId V = argument(args, 4)
	if missing(playerId) {
		playerId = choose(binary("===", field(pd, "type"), "sha"), func() V { return field(pd, "target") }, func() V {
			return choose(binary("===", field(pd, "type"), "duel"), func() V { return field(pd, "cur") }, func() V { return call(humanId, vs) })
		})
	}
	return object(spread{vs}, pair{"phase", "respond"}, pair{"pending", pd}, pair{"ask", object(pair{"playerId", playerId}, pair{"need", need}, pair{"text", text})}, pair{"selectedCardId", nil}, pair{"selectedTargets", array()})
}

/** 打出一张响应牌：放到公共区展示后进入弃牌堆 */
func respondCard(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var cardId V = argument(args, 2)
	var note V = argument(args, 3)
	var asKind V = argument(args, 4)
	var card V = playableCard(vs, pid, cardId)
	var vnext V = bump(removePlayable(vs, pid, cardId), "cards", pid)
	vnext = xuewangDraw(vnext, pid, card)
	vnext = recordBuildingUse(vnext, pid, card, cardSource(vs, pid, cardId))
	vnext = object(spread{vnext}, pair{"table", array(spread{field(vnext, "table")}, object(pair{"card", card}, pair{"from", pid}, pair{"fromZone", cardSource(vs, pid, cardId)}, pair{"seq", field(vnext, "seq")}, pair{"note", note}))}, pair{"seq", binary("+", field(vnext, "seq"), float64(1))})
	vnext = queuePackage(vnext, "card.responded", pid, object(pair{"kind", packField(card, "kind", nil)}))
	vnext = recordCardCall(vnext, pid, coalesce(asKind, func() V { return field(card, "kind") }))
	return pushLog(vnext, concat("", nameOf(vnext, pid), " 打出", cardLabel(card, vs), "（", note, "）。"))
}

/** 濒死结束后继续未完成的群体锦囊 */
func resume(args ...V) V {
	var vs V = argument(args, 0)
	if truth(field(vs, "xuEndReturn")) {
		return resumeBuildingEnd(vs)
	}
	if truth(field(vs, "turnEnd")) {
		return checkBuildingEnd(vs)
	}
	if truth(field(vs, "damageContext")) {
		return continueDamage(object(spread{vs}, pair{"phase", "play"}), true)
	}
	if truth(field(vs, "shuluReturn")) {
		return finishShulu(vs)
	}
	if truth(field(vs, "prepareAfterDying")) {
		var vt V = object(spread{vs}, pair{"prepareAfterDying", false}, pair{"pending", nil})
		return choose(field(field(field(vt, "players"), field(vt, "turn")), "alive"), func() V { return finishPrepare(object(spread{vt}, pair{"phase", "play"})) }, func() V { return vt })
	}
	if truth(field(vs, "wuxie")) {
		if pd := field(vs, "pending"); field(pd, "type") == "duel" && !duelCanContinue(vs, pd) {
			return finishDuel(vs)
		}
		return object(spread{vs}, pair{"phase", "resolving"}, pair{"skillPrompt", nil}, pair{"selectedCardId", nil})
	}
	if truth(or(or(or(or(binary("===", field(field(vs, "pending"), "type"), "juntong"), func() V { return binary("===", field(field(vs, "pending"), "type"), "bangzhu") }), func() V { return binary("===", field(field(vs, "pending"), "type"), "katsuragi") }), func() V { return binary("===", field(field(vs, "pending"), "type"), "turnStep") }), func() V { return binary("===", field(field(vs, "pending"), "type"), "buildingRewards") })) {
		return object(spread{vs}, pair{"phase", "resolving"}, pair{"skillPrompt", nil}, pair{"selectedCardId", nil})
	}
	if truth(binary("===", field(field(vs, "pending"), "type"), "duEndPlay")) {
		return object(spread{vs}, pair{"phase", "resolving"}, pair{"skillPrompt", nil})
	}
	if truth(binary("===", field(field(vs, "pending"), "type"), "aoe")) {
		return stepAoe(vs, field(vs, "pending"))
	}
	if pd := field(vs, "pending"); field(pd, "type") == "duel" {
		if !duelCanContinue(vs, pd) {
			return finishDuel(vs)
		}
		return object(spread{vs}, pair{"phase", "resolving"})
	}
	return object(spread{vs}, pair{"pending", nil})
}

// Damage, dying and rescue may already have resumed (or replaced) the AOE.
// Keep walking this loop only if it still owns the exact remaining queue.
func damageAoeTarget(s, pd, rest, target V) (next V, keepGoing bool) {
	next = cardDamage(object(spread{s}, pair{"pending", rest}), pd, target, effectAmount(s, pd, field(pd, "kind")), field(pd, "source"))
	return next, field(next, "phase") == "play" && field(next, "pending") == rest
}

func stepAoe(args ...V) V {
	var vs V = argument(args, 0)
	var pd V = argument(args, 1)
	var vnext V = object(spread{vs}, pair{"phase", "play"})
	var queue V = field(pd, "queue")
	var need V = field(cardEffect(vs, field(pd, "kind")), "response")
	var cardName V = field(field(cardDefinitions(vs), field(pd, "kind")), "name")
	for truth(field(queue, "length")) {
		// Settle a lethal response before asking the next seat, while preserving
		// the remaining targets of the already committed group effect.
		if len(items(field(vnext, "handCapDeaths"))) != 0 || len(items(field(vnext, "packQueue"))) != 0 {
			return object(spread{vnext}, pair{"pending", object(spread{pd}, pair{"queue", queue})}, pair{"phase", "resolving"})
		}
		var vt V = field(queue, float64(0))
		queue = method(queue, "slice", float64(1))
		var rest V = object(spread{pd}, pair{"queue", queue})
		var tp V = field(field(vnext, "players"), vt)
		// A saved queue can predate an exclusion or a change to the target's skills.
		if !truth(field(tp, "alive")) || excludesCard(tp, field(pd, "kind")) {
			continue
		}
		if truth(binary("!==", field(pd, "wx"), vt)) {
			var w V = startWuxie(vnext, object(spread{pd}, pair{"queue", array(vt, spread{queue})}, pair{"wx", undef}), vt)
			if truth(w) {
				return w
			}
		}
		if owner := wangweiBlocker(vnext, vt, field(pd, "source"), vt); owner != nil {
			vnext = skillActivationCue(vnext, owner, "wangwei")
			vnext = pushLog(vnext, concat("【妄为】生效：", nameOf(vnext, vt), " 不能响应 ", nameOf(vnext, field(pd, "source")), " 的【", cardName, "】。"), "system")
			var keepGoing bool
			vnext, keepGoing = damageAoeTarget(vnext, pd, rest, vt)
			if !keepGoing {
				return vnext
			}
			continue
		}
		if truth(field(tp, "isHuman")) {
			var mirror V = and(binary("===", need, "shan"), func() V { return binary("===", field(field(field(tp, "equips"), "armor"), "kind"), "mirror") })
			var ask V = askHuman(vnext, rest, need, concat("", nameOf(vnext, field(pd, "source")), " 使用【", cardName, "】：", choose(mirror, func() V { return "可发动【护心镜】判定，或" }, func() V { return "" }), "打出一张【", field(field(cardDefinitions(vs), need), "name"), "】，否则结算伤害（基础 ", effectAmount(vnext, pd, field(pd, "kind")), " 点）"), vt)
			return choose(mirror, func() V {
				return object(spread{ask}, pair{"ask", object(spread{field(ask, "ask")}, pair{"mirror", true})})
			}, func() V { return ask })
		}
		if truth(and(binary("===", need, "shan"), func() V { return binary("===", field(field(field(tp, "equips"), "armor"), "kind"), "mirror") })) {
			var vj V = judge(vnext, vt, "护心镜")
			vnext = field(vj, "state")
			if truth(and(field(vj, "card"), func() V { return isRed(field(field(vj, "card"), "suit")) })) {
				vnext = pushLog(recordCardCall(vnext, vt, "shan"), concat("【护心镜】判定为红色，视为 ", nameOf(vnext, vt), " 打出了【闪】。"))
				continue
			}
		}
		var card V = choose(fudiBlocked(vnext, vt, field(pd, "source"), need), func() V { return undef }, func() V {
			return method(botResponseHand(vnext, vt), "find", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return binary("===", field(vc, "kind"), need)
			}))
		})
		if truth(and(!truth(card), func() V { return !truth(fudiBlocked(vnext, vt, field(pd, "source"), need)) })) {
			var g V = aiInkGamble(vnext, vt, need)
			vnext = field(g, "state")
			card = field(g, "card")
		}
		if truth(card) {
			vnext = respondCard(vnext, vt, field(card, "id"), cardName)
			continue
		}
		vnext = pushLog(vnext, concat("", nameOf(vnext, vt), " 没有打出【", field(field(cardDefinitions(vs), need), "name"), "】。"))
		var keepGoing bool
		vnext, keepGoing = damageAoeTarget(vnext, pd, rest, vt)
		if !keepGoing {
			return vnext
		}
	}
	return object(spread{vnext}, pair{"pending", nil}, pair{"phase", "play"})
}
func duelOpponent(pd, cur V) V {
	if cur == field(pd, "source") {
		return field(pd, "target")
	}
	return field(pd, "source")
}

func duelCanContinue(s, pd V) bool {
	players := field(s, "players")
	for _, pid := range []V{field(pd, "source"), field(pd, "target")} {
		if !truth(field(field(players, pid), "alive")) || handCapDeathPending(s, pid) {
			return false
		}
	}
	return true
}

func finishDuel(s V) V {
	if field(field(s, "skillPrompt"), "type") == "wuxie" {
		s = object(spread{s}, pair{"skillPrompt", nil})
	}
	return object(spread{s}, pair{"phase", "play"}, pair{"pending", nil}, pair{"ask", nil}, pair{"wuxie", nil},
		pair{"selectedCardId", nil}, pair{"selectedTargets", array()})
}

// Old saves may still have a duel response or counter window for a dead seat.
func cancelInterruptedDuel(s V) V {
	pd := field(s, "pending")
	if field(pd, "type") != "duel" {
		return s
	}
	switch field(s, "phase") {
	case "skill":
		if field(field(s, "skillPrompt"), "type") != "wuxie" {
			return s
		}
	case "respond", "resolving":
	default:
		return s
	}
	if !duelCanContinue(s, pd) {
		return finishDuel(s)
	}
	return s
}

// A response has already consumed its seat from pending.queue. Drop a stale
// question without spending a card, recording a pass or skipping the next seat.
func cancelExcludedAreaResponse(s V) V {
	pd := field(s, "pending")
	if field(s, "phase") != "respond" || field(pd, "type") != "aoe" {
		return s
	}
	seat := field(field(s, "ask"), "playerId")
	if missing(seat) || !excludesCard(field(field(s, "players"), seat), field(pd, "kind")) {
		return s
	}
	return object(spread{s}, pair{"phase", "resolving"}, pair{"ask", nil},
		pair{"selectedCardId", nil}, pair{"selectedTargets", array()})
}

// Keep the existing save/restore export for both online and local snapshots.
func restoreDuelState(args ...V) V {
	s := cancelExcludedAreaResponse(argument(args, 0))
	if next := cancelInterruptedDuel(s); next != s {
		return settlePackages(reduceAllAfter(next))
	}
	return s
}

func damageDuelTarget(s, pd, target V) V {
	if !duelCanContinue(s, pd) {
		return finishDuel(s)
	}
	return cardDamage(object(spread{s}, pair{"pending", nil}), pd, target, effectAmount(s, pd, "juedou"), duelOpponent(pd, target))
}

func stepDuel(args ...V) V {
	var vs V = argument(args, 0)
	var pd V = argument(args, 1)
	var vnext V = object(spread{vs}, pair{"phase", "play"})
	var cur V = field(pd, "cur")
	{
		var vguard V = float64(0)
		for ; truth(binary("<", vguard, float64(60))); _ = func() V { var tmp41 V = vguard; vguard = number(tmp41) + 1; return tmp41 }() {
			var vp V = field(field(vnext, "players"), cur)
			if !duelCanContinue(vnext, pd) {
				return finishDuel(vnext)
			}
			if len(items(field(vnext, "packQueue"))) > 0 {
				// Process effects of the committed response before asking the other seat.
				pending := object(spread{pd}, pair{"cur", cur}, pair{"wx", true})
				return object(spread{vnext}, pair{"phase", "resolving"}, pair{"pending", pending}, pair{"ask", nil})
			}
			if owner := wangweiBlocker(vnext, cur, field(pd, "source"), field(pd, "target")); owner != nil {
				vnext = skillActivationCue(vnext, owner, "wangwei")
				vnext = pushLog(vnext, concat("【妄为】生效：", nameOf(vnext, cur), " 不能响应此【决斗】。"), "system")
				return damageDuelTarget(vnext, pd, cur)
			}
			if truth(field(vp, "isHuman")) {
				return askHuman(vnext, object(spread{pd}, pair{"cur", cur}), "sha", concat("", nameOf(vnext, duelOpponent(pd, cur)), " 与你【决斗】：打出一张【杀】，否则结算伤害（基础 ", effectAmount(vnext, pd, "juedou"), " 点）"))
			}
			var card V = choose(fudiBlocked(vnext, cur, duelOpponent(pd, cur), "sha"), func() V { return undef }, func() V {
				return method(botResponseHand(vnext, cur), "find", fn(func(args ...V) V {
					var vc V = argument(args, 0)
					return binary("===", field(vc, "kind"), "sha")
				}))
			})
			if truth(and(!truth(card), func() V { return !truth(fudiBlocked(vnext, cur, duelOpponent(pd, cur), "sha")) })) {
				var g V = aiInkGamble(vnext, cur, "sha")
				vnext = field(g, "state")
				card = field(g, "card")
			}
			if truth(card) {
				vnext = respondCard(vnext, cur, field(card, "id"), "决斗")
				cur = duelOpponent(pd, cur)
				continue
			}
			vnext = pushLog(vnext, concat("", nameOf(vnext, cur), " 没有打出【杀】，决斗落败。"))
			return damageDuelTarget(vnext, pd, cur)
		}
	}
	return finishDuel(vnext)
}

var vANSHA_EQUIP_AREAS V
var vEQUIP_AREAS V

func assassinationAreas(ignoreArmor V) V {
	if truth(ignoreArmor) {
		return array("plus", "minus")
	}
	return vANSHA_EQUIP_AREAS
}

func hasAnshaEquipment(args ...V) V {
	var vp V = argument(args, 0)
	return method(assassinationAreas(argument(args, 1)), "some", fn(func(args ...V) V {
		var area V = argument(args, 0)
		return and(field(field(vp, "equips"), area), func() V { return !truth(field(field(field(vp, "equips"), area), "virtual")) })
	}))
}
func takeEquipment(args ...V) V {
	var vp V = argument(args, 0)
	var context V = argument(args, 1)
	var areas V = choose(binary("===", context, "ansha"), func() V { return assassinationAreas(argument(args, 2)) }, func() V { return vEQUIP_AREAS })
	var equipment V = object()
	for _, tmp42 := range items(areas) {
		var area V = tmp42
		var card V = field(field(vp, "equips"), area)
		if truth(and(card, func() V { return !truth(field(card, "virtual")) })) {
			setField(equipment, area, field(card, "id"))
		}
	}
	return equipment
}
func canTakeFrom(args ...V) V {
	var vs V = argument(args, 0)
	var pd V = argument(args, 1)
	var target V = field(field(vs, "players"), field(pd, "target"))
	if truth(!truth(field(target, "alive"))) {
		return false
	}
	if truth(binary("===", field(pd, "context"), "ansha")) {
		return hasAnshaEquipment(target, field(pd, "ignoreArmor"))
	}
	return and(!truth(!truth(field(field(field(vs, "players"), field(pd, "source")), "alive"))), func() V { return binary(">", cardCount(target), float64(0)) })
}
func stepTake(args ...V) V {
	var vs V = argument(args, 0)
	var pd V = argument(args, 1)
	if truth(!truth(canTakeFrom(vs, pd))) {
		return pushLog(object(spread{vs}, pair{"pending", nil}, pair{"phase", "play"}, pair{"takeRequest", nil}), "当前目标已无可处理的牌，继续结算。")
	}
	var tp V = field(field(vs, "players"), field(pd, "target"))
	var vids V = choose(binary("===", field(pd, "context"), "ansha"), func() V { return array() }, func() V {
		return method(realHand(tp), "map", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return field(vc, "id")
		}))
	})
	var shuffled V = choose(binary("===", field(pd, "source"), field(pd, "target")), func() V { return object(pair{"out", vids}, pair{"seed", field(vs, "rng")}) }, func() V { return shuffle(vids, field(vs, "rng")) })
	var vid V = binary("+", coalesce(field(vs, "takeSeq"), func() V { return float64(0) }), float64(1))
	var veq V = takeEquipment(tp, field(pd, "context"), field(pd, "ignoreArmor"))
	var request V = object(pair{"id", vid}, pair{"revision", float64(0)}, pair{"source", field(pd, "source")}, pair{"target", field(pd, "target")}, pair{"mode", field(pd, "mode")}, pair{"context", field(pd, "context")}, pair{"handIds", field(shuffled, "out")}, pair{"equipment", veq})
	vs = object(spread{vs}, pair{"rng", field(shuffled, "seed")}, pair{"takeSeq", vid}, pair{"takeRequest", request}, pair{"pending", pd})
	var source V = field(field(vs, "players"), field(pd, "source"))
	if truth(and(and(field(source, "isHuman"), func() V { return field(source, "alive") }), func() V {
		return or(binary("!==", field(pd, "context"), "ansha"), func() V { return binary(">", field(method(vObject, "keys", veq), "length"), float64(1)) })
	})) {
		return object(spread{vs}, pair{"phase", "pick"})
	}
	var area V = choose(field(veq, "armor"), func() V { return "armor" }, func() V {
		return choose(field(veq, "weapon"), func() V { return "weapon" }, func() V {
			return choose(field(vids, "length"), func() V { return "hand" }, func() V { return choose(field(veq, "minus"), func() V { return "minus" }, func() V { return "plus" }) })
		})
	})
	return takeCard(vs, pd, area, choose(binary("===", area, "hand"), func() V { return float64(0) }, func() V { return undef }))
}
func takeCard(args ...V) V {
	var vs V = argument(args, 0)
	var pd V = argument(args, 1)
	var area V = argument(args, 2)
	var slot V = argument(args, 3)
	var tp V = field(field(vs, "players"), field(pd, "target"))
	var req V = field(vs, "takeRequest")
	if truth(or(or(or(or(!truth(req), func() V { return binary("!==", field(req, "source"), field(pd, "source")) }), func() V { return binary("!==", field(req, "target"), field(pd, "target")) }), func() V { return binary("!==", field(req, "mode"), field(pd, "mode")) }), func() V { return binary("!==", field(req, "context"), field(pd, "context")) })) {
		return vs
	}
	if truth(!truth(method(array("hand", "weapon", "armor", "plus", "minus"), "includes", area))) {
		return vs
	}
	if truth(and(binary("!==", area, "hand"), func() V { return !truth(field(field(req, "equipment"), area)) })) {
		return vs
	}
	if truth(!truth(canTakeFrom(vs, pd))) {
		return pushLog(object(spread{vs}, pair{"takeRequest", nil}, pair{"pending", nil}, pair{"phase", "play"}), "当前目标已无可处理的牌，继续结算。")
	}
	var card V = undef
	var vnext V = vs
	if truth(binary("===", area, "hand")) {
		if truth(or(or(or(binary("===", slot, undef), func() V { return !truth(method(vNumber, "isInteger", slot)) }), func() V { return binary("<", slot, float64(0)) }), func() V { return binary(">=", slot, field(field(req, "handIds"), "length")) })) {
			return vs
		}
		card = method(realHand(tp), "find", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return binary("===", field(vc, "id"), field(field(req, "handIds"), slot))
		}))
	} else {
		if truth(method(array("weapon", "armor", "plus", "minus"), "includes", area)) {
			var vcurrent V = field(field(tp, "equips"), area)
			if truth(and(and(vcurrent, func() V { return !truth(field(vcurrent, "virtual")) }), func() V { return binary("===", field(vcurrent, "id"), field(field(req, "equipment"), area)) })) {
				card = vcurrent
			}
		}
	}
	if truth(!truth(card)) {
		var extra V = shuffle(choose(binary("===", field(pd, "context"), "ansha"), func() V { return array() }, func() V {
			return method(method(realHand(tp), "filter", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return !truth(method(field(req, "handIds"), "includes", field(vc, "id")))
			})), "map", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return field(vc, "id")
			}))
		}), field(vs, "rng"))
		return object(spread{vs}, pair{"rng", field(extra, "seed")}, pair{"takeRequest", object(spread{req}, pair{"revision", binary("+", field(req, "revision"), float64(1))}, pair{"handIds", array(spread{field(req, "handIds")}, spread{field(extra, "out")})}, pair{"equipment", takeEquipment(tp, field(pd, "context"), field(pd, "ignoreArmor"))})})
	}
	var vc V = card
	vnext = updatePlayer(vnext, field(pd, "target"), fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"hand", method(field(vp, "hand"), "filter", fn(func(args ...V) V {
			var vx V = argument(args, 0)
			return binary("!==", field(vx, "id"), field(vc, "id"))
		}))}, pair{"equips", choose(binary("===", area, "hand"), func() V { return field(vp, "equips") }, func() V { return object(spread{field(vp, "equips")}, pair{area, undef}) })})
	}))
	vnext = recordEightRemoved(vnext, field(pd, "target"))
	var what V = choose(binary("===", area, "hand"), func() V { return "一张手牌" }, func() V { return cardLabel(vc, vs) })
	if truth(binary("===", field(pd, "mode"), "chai")) {
		vnext = object(spread{vnext}, pair{"discard", array(spread{field(vnext, "discard")}, vc)})
		var cause V = choose(binary("===", field(pd, "context"), "ansha"), func() V { return "因【暗杀】" }, func() V { return "" })
		vnext = pushLog(vnext, concat("", nameOf(vnext, field(pd, "source")), " ", cause, "弃置了 ", nameOf(vnext, field(pd, "target")), " 的", what, "", choose(binary("===", area, "hand"), func() V { return cardLabel(vc, vs) }, func() V { return "" }), "。"))
	} else {
		vnext = receiveCards(vnext, field(pd, "source"), array(vc))
		vnext = pushLog(vnext, concat("", nameOf(vnext, field(pd, "source")), " 获得了 ", nameOf(vnext, field(pd, "target")), " 的", what, "。"))
	}
	if truth(!truth(field(pd, "context"))) {
		vnext = boardCue(vnext, object(pair{"kind", "trick"}, pair{"mode", field(pd, "mode")}, pair{"pid", field(pd, "target")}, pair{"requestId", field(req, "id")}))
	}
	vnext = recordMove(vnext, object(pair{"requestId", field(req, "id")}, pair{"reason", choose(binary("===", field(pd, "mode"), "chai"), func() V { return "discard" }, func() V { return "gain" })}, pair{"from", object(pair{"pid", field(pd, "target")}, pair{"area", area})}, pair{"to", choose(binary("===", field(pd, "mode"), "chai"), func() V { return object(pair{"area", "discard"}) }, func() V { return object(pair{"pid", field(pd, "source")}, pair{"area", "hand"}) })}, pair{"card", vc}))
	vnext = object(spread{vnext}, pair{"pending", nil}, pair{"phase", "play"}, pair{"takeRequest", nil})
	if truth(binary("!==", field(pd, "mode"), "chai")) {
		return vnext
	}
	if truth(or(binary("===", field(pd, "context"), "lianji"), func() V { return binary("===", field(pd, "context"), "baoxi") })) {
		vnext = setKatsuragiOption(vnext, field(pd, "source"), float64(3), true)
	}
	vnext = scheduleKatsuragi(vnext, choose(binary("===", field(pd, "context"), "lianji"), func() V { return array() }, func() V { return katsuragiEvent(vnext, field(pd, "source"), float64(3)) }))
	return choose(field(vc, "ink"), func() V { return dafen(vs, vnext) }, func() V { return vnext })
}

/** 对手手牌只提供匿名位置；选择自己的牌时可看牌面，遵循墨水规则。 */
func takeView(args ...V) V {
	var vs V = argument(args, 0)
	var pr V = field(vs, "takeRequest")
	var pd V = field(vs, "pending")
	if truth(or(or(or(binary("!==", field(vs, "phase"), "pick"), func() V { return binary("!==", field(pd, "type"), "take") }), func() V { return !truth(pr) }), func() V { return binary("!==", field(pr, "source"), call(humanId, vs)) })) {
		return nil
	}
	var target V = field(field(vs, "players"), field(pr, "target"))
	var hand V = call(vMap, method(realHand(target), "map", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return array(field(vc, "id"), vc)
	})))
	var slots V = method(field(pr, "handIds"), "flatMap", fn(func(args ...V) V {
		var vid V = argument(args, 0)
		var slot V = argument(args, 1)
		return choose(method(hand, "has", vid), func() V { return array(slot) }, func() V { return array() })
	}))
	var label V = choose(binary("===", field(pr, "context"), "yanli"), func() V { return "烟利" }, func() V {
		return choose(binary("===", field(pr, "context"), "lianji"), func() V { return "连击" }, func() V {
			return choose(binary("===", field(pr, "context"), "baoxi"), func() V { return "暴袭" }, func() V {
				return choose(binary("===", field(pr, "context"), "weian"), func() V { return "危安·二" }, func() V {
					return choose(binary("===", field(pr, "context"), "ansha"), func() V { return "暗杀" }, func() V {
						return choose(binary("===", field(pr, "mode"), "chai"), func() V { return "过河拆桥" }, func() V { return "顺手牵羊" })
					})
				})
			})
		})
	})
	var areas V = choose(binary("===", field(pr, "context"), "ansha"), func() V { return assassinationAreas(field(field(vs, "pending"), "ignoreArmor")) }, func() V { return vEQUIP_AREAS })
	return object(pair{"id", field(pr, "id")}, pair{"revision", field(pr, "revision")}, pair{"source", field(pr, "source")}, pair{"target", field(pr, "target")}, pair{"mode", field(pr, "mode")}, pair{"context", field(pr, "context")}, pair{"name", nameOf(vs, field(pr, "target"))}, pair{"charId", field(target, "charId")}, pair{"portrait", field(displayOf(field(target, "charId"), formOf(target)), "portrait")}, pair{"label", label}, pair{"slots", slots}, pair{"ownHand", choose(binary("===", field(pr, "source"), field(pr, "target")), func() V {
		return method(vObject, "fromEntries", method(slots, "map", fn(func(args ...V) V {
			var slot V = argument(args, 0)
			var card V = method(hand, "get", field(field(pr, "handIds"), slot))
			return array(slot, choose(inkHidden(vs, field(pr, "source"), card), func() V { return nil }, func() V { return card }))
		})))
	}, func() V { return nil })}, pair{"equipment", method(areas, "map", fn(func(args ...V) V {
		var area V = argument(args, 0)
		return object(pair{"area", area}, pair{"card", choose(field(field(field(target, "equips"), area), "virtual"), func() V { return nil }, func() V { return coalesce(field(field(target, "equips"), area), func() V { return nil }) })})
	}))})
}
