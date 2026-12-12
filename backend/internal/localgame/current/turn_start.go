package current

/* ---------- 蒋介石：回合时点与衍生技能 ---------- */
func seatSequence(args ...V) V {
	var vs V = argument(args, 0)
	var source V = argument(args, 1)
	return method(method(vArray, "from", object(pair{"length", binary("-", field(field(vs, "players"), "length"), float64(1))}), fn(func(args ...V) V {
		var v_ V = argument(args, 0)
		_ = v_
		var vi V = argument(args, 1)
		return binary("%", binary("+", binary("+", source, vi), float64(1)), field(field(vs, "players"), "length"))
	})), "filter", fn(func(args ...V) V {
		var vid V = argument(args, 0)
		return field(field(field(vs, "players"), vid), "alive")
	}))
}

/** 有盟即失去余祸；必须在清盟、扣弃牌和摸牌数计算之前处理。 */
func clearAlliedYuhuo(args ...V) V {
	var vs V = argument(args, 0)
	var vnext V = vs
	for _, tmp67 := range items(field(vs, "players")) {
		var vp V = tmp67
		if truth(or(or(!truth(field(vp, "alive")), func() V { return !truth(field(vp, "yuhuo")) }), func() V { return !truth(field(vp, "meng")) })) {
			continue
		}
		vnext = updatePlayer(vnext, field(vp, "id"), fn(func(args ...V) V {
			var pl V = argument(args, 0)
			return object(spread{pl}, pair{"yuhuo", false})
		}))
		vnext = pushLog(vnext, concat("", nameOf(vnext, field(vp, "id")), " 因拥有“盟”立即失去【余祸】。"), "system")
	}
	return vnext
}
func roundSkills(args ...V) V {
	var vs V = argument(args, 0)
	var h V = field(vs, "huidi")
	if truth(!truth(h)) {
		return vs
	}
	if truth(binary("===", field(vs, "round"), field(h, "floodRound"))) {
		var vnext V = object(spread{vs}, pair{"players", method(field(vs, "players"), "map", fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return choose(and(field(vp, "alive"), func() V { return binary("!==", field(vp, "id"), field(h, "source")) }), func() V { return object(spread{vp}, pair{"chongyan", true}) }, func() V { return vp })
		}))})
		return pushLog(skillVoiceCue(vnext, field(h, "source"), "jiang/chongyan"), concat("第 ", field(vs, "round"), " 轮开始：【毁堤】生效，除 ", nameOf(vs, field(h, "source")), " 外的存活角色获得【冲淹】。"), "system")
	}
	if truth(binary("===", field(vs, "round"), field(h, "aftermathRound"))) {
		var vnext V = object(spread{vs}, pair{"players", method(field(vs, "players"), "map", fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return choose(field(vp, "alive"), func() V { return object(spread{vp}, pair{"chongyan", false}, pair{"yuhuo", true}) }, func() V { return vp })
		}))})
		return aftermathVoice(clearAlliedYuhuo(pushLog(vnext, concat("第 ", field(vs, "round"), " 轮开始：所有存活角色失去【冲淹】，获得【余祸】。"), "system")), field(h, "source"))
	}
	if number(field(vs, "round")) > number(field(h, "aftermathRound")) {
		return aftermathVoice(vs, field(h, "source"))
	}
	return vs
}
func beginTurn(args ...V) V {
	var vs V = argument(args, 0)
	vs = object(spread{vs}, pair{"turnSerial", binary("+", coalesce(field(vs, "turnSerial"), func() V { return float64(0) }), float64(1))})
	if !missing(field(vs, "punishmentUseBonus")) {
		vs = object(spread{vs}, pair{"punishmentUseBonus", undef})
	}
	vs = beginPunishmentTurn(vs)
	if !missing(field(vs, "reclaimLosses")) || !missing(field(vs, "familiarPlayOwner")) {
		vs = object(spread{vs}, pair{"reclaimLosses", undef}, pair{"familiarPlayOwner", undef}, pair{"familiarPlayUses", undef})
	}
	vs = expirePackageMarks(vs)
	vs = queuePackage(vs, "turn.start", field(vs, "turn"))
	var vnext V = pushLog(vs, concat("第 ", field(vs, "round"), " 轮 · ", nameOf(vs, field(vs, "turn")), " 的回合开始。"), "system")
	vnext = updatePlayer(vnext, field(vnext, "turn"), fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"modePrepareDone", false}, pair{"buildingPrepareDone", false}, pair{"buildingPlayDone", false}, pair{"buildingEndDone", false}, pair{"choujianUsed", false}, pair{"choujianParticipants", array()})
	}))
	prepared := queuePackage(vnext, "phase.prepare", field(vnext, "turn"))
	if prepared != vnext {
		return settlePackages(object(spread{prepared}, pair{"packAfter", "prepare"}))
	}
	return beginModePrepare(vnext)
}
func beginModePrepare(vnext V) V {
	if next := offerBianjian(vnext); next != vnext {
		return next
	}
	return afterBianjian(vnext)
}

func afterBianjian(vnext V) V {
	if truth(and(and(binary("===", field(vnext, "mode"), "landlord3"), func() V {
		return binary("===", field(field(field(vnext, "players"), field(vnext, "turn")), "team"), "landlord")
	}), func() V {
		return !truth(field(field(field(vnext, "players"), field(vnext, "turn")), "modePrepareDone"))
	})) {
		vnext = updatePlayer(vnext, field(vnext, "turn"), fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return object(spread{vp}, pair{"modePrepareDone", true})
		}))
		vnext = draw(vnext, field(vnext, "turn"), field(modeSetting(vnext, "balance"), "prepareDraw"))
		vnext = skillActivationCue(vnext, field(vnext, "turn"), "bahu")
		vnext = pushLog(vnext, concat("", nameOf(vnext, field(vnext, "turn")), " 发动模式技能【跋扈】，准备阶段摸一张牌。"), "system")
	}
	if len(items(field(vnext, "packQueue"))) > 0 {
		return settlePackages(object(spread{vnext}, pair{"packAfter", "modeDraw"}))
	}
	if truth(field(field(vnext, "caiGains"), "length")) {
		return object(spread{vnext}, pair{"phase", "resolving"}, pair{"pending", object(pair{"type", "turnStep"}, pair{"source", field(vnext, "turn")}, pair{"step", "afterModeDraw"})})
	}
	return finishBeginTurn(vnext)
}
func finishBeginTurn(args ...V) V {
	var vs V = argument(args, 0)
	var vnext V = updatePlayer(vs, field(vs, "turn"), fn(func(args ...V) V {
		var pl V = argument(args, 0)
		return object(spread{pl}, pair{"turns", binary("+", coalesce(field(pl, "turns"), func() V { return float64(0) }), float64(1))}, pair{"wjw", choose(field(pl, "wjw"), func() V {
			return object(spread{field(pl, "wjw")}, pair{"lost", method(vMath, "max", float64(0), binary("-", field(pl, "maxHp"), field(pl, "hp")))}, pair{"converted", float64(0)}, pair{"dealt", float64(0)}, pair{"prepDone", true}, pair{"hitThisTurn", false})
		}, func() V { return field(pl, "wjw") })})
	}))
	pid := field(vnext, "turn")
	if x := field(field(field(vnext, "players"), pid), "packSuspended"); truth(x) {
		vnext = packagePlayer(vnext, pid, "packSuspended", undef)
	}
	if truth(field(field(field(field(vnext, "players"), field(vnext, "turn")), "lp"), "weianLost")) {
		vnext = updatePlayer(vnext, field(vnext, "turn"), fn(func(args ...V) V {
			var pl V = argument(args, 0)
			return object(spread{pl}, pair{"lp", object(spread{field(pl, "lp")}, pair{"weianLost", false})})
		}))
		vnext = pushLog(vnext, concat("", nameOf(vnext, field(vnext, "turn")), " 重新获得【危安】。"), "system")
	}
	return continueTurnPrepare(vnext)
}

func continueTurnPrepare(state V) V {
	paused := pauseTurnForKatsuragi(state, "prepare")
	if paused != state {
		return paused
	}
	return finishPrepare(state)
}

/** 准备阶段的其余结算（冲淹），然后进入摸牌阶段 */
func finishPrepare(args ...V) V {
	var vs V = argument(args, 0)
	var du V = field(field(vs, "players"), field(vs, "turn"))
	if truth(and(and(and(and(and(ownsMechanic(du, "skill-path-choice"), func() V { return field(du, "alive") }), func() V { return !truth(field(du, "skillsDisabled")) }), func() V { return !truth(field(du, "duDouble")) }), func() V { return field(du, "duJiuhuLost") }), func() V { return field(du, "duYanliLost") })) {
		if truth(field(du, "isHuman")) {
			return object(spread{vs}, pair{"phase", "skill"}, pair{"skillPrompt", object(pair{"type", "duZetu"}, pair{"source", field(du, "id")})})
		}
		return decideDuZetu(vs, choose(binary(">=", field(du, "maxHp"), float64(4)), func() V { return "restore" }, func() V {
			return choose(binary("<=", field(du, "hp"), float64(2)), func() V { return "jiuhu" }, func() V { return "yanli" })
		}))
	}
	var vnext V = applyChoujianPrepare(vs)
	var vp V = field(field(vnext, "players"), field(vnext, "turn"))
	if truth(and(and(ownsMechanic(vp, "target-ink-arrange"), func() V { return field(vp, "alive") }), func() V { return !truth(field(vp, "huomoPrep")) })) {
		vnext = updatePlayer(vnext, field(vp, "id"), fn(func(args ...V) V {
			var pl V = argument(args, 0)
			return object(spread{pl}, pair{"huomoPrep", true})
		}))
		if truth(field(vp, "isHuman")) {
			return object(spread{vnext}, pair{"phase", "skill"}, pair{"skillPrompt", object(pair{"type", "huomo"}, pair{"source", field(vp, "id")}, pair{"when", "prepare"}, pair{"target", nil}, pair{"picks", array()})})
		}
		vnext = aiHuomo(vnext, field(vp, "id"))
	}
	if truth(and(field(vp, "chongyan"), func() V { return binary(">", cardCount(vp), float64(0)) })) {
		if truth(and(and(field(vp, "meng"), func() V { return field(vp, "isHuman") }), func() V { return binary(">=", field(field(vp, "hand"), "length"), float64(2)) })) {
			return object(spread{vnext}, pair{"phase", "skill"}, pair{"skillPrompt", object(pair{"type", "chongyan"}, pair{"playerId", field(vp, "id")}, pair{"keep", array()})})
		}
		vnext = floodDiscard(vnext, field(vp, "id"), nil)
	}
	return finishFlood(vnext)
}
func finishFlood(args ...V) V {
	var vs V = argument(args, 0)
	var paused V = pauseTurnForKatsuragi(vs, "draw")
	return choose(binary("===", paused, vs), func() V { return beginDraw(vs) }, func() V { return paused })
}

/** 冲淹要弃的手牌数：无盟弃一半（向上取整），有盟弃一半（向下取整） */
func floodDropCount(args ...V) V {
	var vp V = argument(args, 0)
	return choose(field(vp, "meng"), func() V { return method(vMath, "floor", binary("/", field(field(vp, "hand"), "length"), float64(2))) }, func() V { return method(vMath, "ceil", binary("/", field(field(vp, "hand"), "length"), float64(2))) })
}

/** 冲淹：无盟弃置全部装备与一半手牌（向上取整）；有盟保留装备，只弃一半手牌（向下取整）。keep 为本人选定保留的手牌，null 时按电脑规则挑 */
func floodDiscard(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var keep V = argument(args, 2)
	var vp V = field(field(vs, "players"), pid)
	var drop V = floodDropCount(vp)
	var keepN V = binary("-", field(field(vp, "hand"), "length"), drop)
	var auto V = call(vSet, aiDiscardPick(vp, drop, vs))
	var keptIds V = call(vSet, choose(keep, func() V {
		return method(method(keep, "filter", fn(func(args ...V) V {
			var vid V = argument(args, 0)
			return method(field(vp, "hand"), "some", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return binary("===", field(vc, "id"), vid)
			}))
		})), "slice", float64(0), keepN)
	}, func() V {
		return method(method(field(vp, "hand"), "filter", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return !truth(method(auto, "has", field(vc, "id")))
		})), "map", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return field(vc, "id")
		}))
	}))
	for _, tmp68 := range items(field(vp, "hand")) {
		var vc V = tmp68
		if truth(and(binary("<", field(keptIds, "size"), keepN), func() V { return !truth(method(keptIds, "has", field(vc, "id"))) })) {
			_ = method(keptIds, "add", field(vc, "id"))
		}
	}
	for truth(binary(">", field(keptIds, "size"), keepN)) {
		_ = method(keptIds, "delete", method(array(spread{keptIds}), "pop"))
	}
	var hand V = method(field(vp, "hand"), "filter", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return method(keptIds, "has", field(vc, "id"))
	}))
	var equips V = choose(field(vp, "meng"), func() V { return field(vp, "equips") }, func() V { return object() })
	var dropped V = array(spread{method(field(vp, "hand"), "filter", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return !truth(method(keptIds, "has", field(vc, "id")))
	}))}, spread{choose(field(vp, "meng"), func() V { return array() }, func() V { return equipList(vp) })})
	var vnext V = updatePlayer(vs, pid, fn(func(args ...V) V {
		var pl V = argument(args, 0)
		return object(spread{pl}, pair{"hand", hand}, pair{"equips", equips})
	}))
	vnext = object(spread{vnext}, pair{"discard", array(spread{field(vnext, "discard")}, spread{dropped})}, pair{"skillPrompt", nil}, pair{"phase", "play"})
	var washed V = method(dropped, "filter", fn(func(args ...V) V {
		var card V = argument(args, 0)
		return !truth(field(card, "virtual"))
	}))
	if truth(field(washed, "length")) {
		vnext = boardCue(vnext, object(pair{"kind", "flood"}, pair{"pid", pid}, pair{"amount", field(washed, "length")}))
		for _, tmp69 := range items(washed) {
			var card V = tmp69
			var area V = coalesce(method(method(vObject, "keys", field(vp, "equips")), "find", fn(func(args ...V) V {
				var slot V = argument(args, 0)
				return binary("===", field(field(field(vp, "equips"), slot), "id"), field(card, "id"))
			})), func() V { return "hand" })
			vnext = recordMove(vnext, object(pair{"reason", "flood"}, pair{"card", card}, pair{"from", object(pair{"pid", pid}, pair{"area", area})}, pair{"to", object(pair{"area", "discard"})}))
		}
	}
	vnext = skillActivationCue(vnext, pid, "chongyan")
	vnext = pushLog(vnext, concat("", nameOf(vnext, pid), " 的【冲淹】生效，弃置 ", field(dropped, "length"), " 张牌", choose(field(vp, "meng"), func() V { return concat("（有盟：保留装备，手牌留 ", field(hand, "length"), " 张）") }, func() V { return concat("（手牌留 ", field(hand, "length"), " 张）") }), "。"), "system")
	return choose(method(dropped, "some", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return !truth(field(vc, "virtual"))
	})), func() V { return queueKatsuragi(vnext, pid, float64(3)) }, func() V { return vnext })
}
func beginDraw(args ...V) V {
	var vs V = argument(args, 0)
	if hasPunishmentRecorder(vs) {
		vs = object(spread{vs}, pair{"drawPhaseOwner", field(vs, "turn")})
	}
	vs = queuePackage(vs, "phase.draw", field(vs, "turn"))
	var vp V = field(field(vs, "players"), field(vs, "turn"))
	if truth(!ownsMechanic(vp, "alliance-mark")) {
		return finishDraw(vs, vDRAW_PER_TURN)
	}
	var vnext V = object(spread{vs}, pair{"players", method(field(vs, "players"), "map", fn(func(args ...V) V {
		var pl V = argument(args, 0)
		return choose(field(pl, "meng"), func() V { return object(spread{pl}, pair{"meng", false}) }, func() V { return pl })
	}))})
	vnext = skillActivationCue(vnext, field(vp, "id"), "lianmou")
	vnext = pushLog(vnext, concat("", nameOf(vnext, field(vp, "id")), " 的摸牌阶段开始，清除所有“盟”标记，发动【联谋】。"), "system")
	vnext = skillVoiceCue(vnext, field(vp, "id"), jiangTake("lianmou", int(number(coalesce(field(vp, "turns"), func() V { return field(vs, "round") })))))
	return processOffers(object(spread{vnext}, pair{"phase", "skill"}, pair{"skillPrompt", object(pair{"type", "lianmou"}, pair{"source", field(vp, "id")}, pair{"queue", seatSequence(vnext, field(vp, "id"))}, pair{"bonus", float64(0)})}))
}
func finishDraw(args ...V) V {
	var vs V = argument(args, 0)
	var count0 V = argument(args, 1)
	var vp V = field(field(vs, "players"), field(vs, "turn"))
	var firstPenalty V = choose(and(and(binary("===", field(vs, "mode"), "team4"), func() V { return binary("===", field(vp, "logicalSeat"), float64(1)) }), func() V {
		return binary("===", coalesce(field(vp, "normalDraws"), func() V { return float64(0) }), float64(0))
	}), func() V { return field(modeSetting(vs, "balance"), "firstDrawPenalty") }, func() V { return float64(0) })
	var count V = method(vMath, "max", float64(0), binary("-", binary("+", count0, historyBonus(vp, "drawCount", 2)), firstPenalty))
	var vn V = choose(field(vp, "yuhuo"), func() V { return method(vMath, "ceil", binary("/", count, float64(2))) }, func() V { return count })
	var before V = field(field(vp, "hand"), "length")
	var vnext V = draw(object(spread{vs}, pair{"skillPrompt", nil}, pair{"phase", "play"}), field(vp, "id"), vn)
	if historyBonus(vp, "drawCount", 2) > 0 {
		if missing(field(vp, "packSheet")) {
			vnext = lanpingVoice(vnext, field(vp, "id"), "luanquan", "luanquan-1", "luanquan-2")
		} else {
			vnext = modifierCue(vnext, field(vp, "id"), nil, "drawCount", "luanquan")
		}
	}
	if truth(and(field(vp, "yuhuo"), func() V { return binary("!==", count, vn) })) {
		vnext = skillActivationCue(vnext, field(vp, "id"), "yuhuo")
		vnext = boardCue(vnext, object(pair{"kind", "aftermath"}, pair{"pid", field(vp, "id")}, pair{"normal", count}, pair{"actual", vn}))
	}
	vnext = updatePlayer(vnext, field(vp, "id"), fn(func(args ...V) V {
		var pl V = argument(args, 0)
		return object(spread{pl}, pair{"normalDraws", binary("+", coalesce(field(pl, "normalDraws"), func() V { return float64(0) }), float64(1))})
	}))
	vnext = pushLog(vnext, concat("", nameOf(vnext, field(vp, "id")), " 摸牌阶段摸 ", binary("-", field(field(field(field(vnext, "players"), field(vp, "id")), "hand"), "length"), before), " 张牌", choose(firstPenalty, func() V { return "（一号首次正常摸牌少一张）" }, func() V { return "" }), "", choose(field(field(vp, "lp"), "luanquan"), func() V { return "（【乱权】额外 2 张）" }, func() V { return "" }), "", choose(field(vp, "yuhuo"), func() V { return concat("（【余祸】：", count, " 减半，向上取整）") }, func() V { return "" }), "。"), "system")
	var paused V = pauseTurnForKatsuragi(vnext, "play")
	return choose(binary("===", paused, vnext), func() V { return beginPlay(vnext) }, func() V { return paused })
}
func beginPlay(args ...V) V {
	var vs V = argument(args, 0)
	if p := field(field(vs, "players"), field(vs, "turn")); truth(field(p, "chujianUsed")) && !missing(field(field(field(p, "packSheet"), "capabilities"), markedAssassination)) {
		vs = packagePlayer(vs, field(vs, "turn"), "chujianUsed", false)
	}
	vs = object(spread{vs}, pair{"drawPhaseOwner", undef})
	vs = beginFamiliarPlay(vs)
	var vnext V = updatePlayer(object(spread{vs}, pair{"playPhaseSerial", binary("+", coalesce(field(vs, "playPhaseSerial"), func() V { return float64(0) }), float64(1))}), field(vs, "turn"), fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"bingjianBan", choose(binary("===", field(vp, "bingjianBan"), "next"), func() V { return "active" }, func() V { return field(vp, "bingjianBan") })}, pair{"juntongUsed", false}, pair{"bangzhuUsed", false}, pair{"huangBangzhuUsed", false}, pair{"shuluUsed", false}, pair{"jinfuUsed", false})
	}))
	vnext = checkFenggong(vnext)
	if field(field(vnext, "skillPrompt"), "type") == "fenggong" {
		return vnext
	}
	entered := queuePackage(vnext, "phase.play", field(vs, "turn"))
	if len(items(field(entered, "packQueue"))) > 0 {
		return settlePackages(object(spread{entered}, pair{"packAfter", "play"}))
	}
	return startChoujian(vnext, field(vs, "turn"))
}

/* ---------- 蓝萍：危安、逢共 ---------- */
