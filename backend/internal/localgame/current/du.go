package current

func duBangzhuUsability(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vp V = field(field(vs, "players"), pid)
	if truth(or(or(!ownsMechanic(vp, "global-draw-assault"), func() V { return !truth(field(vp, "alive")) }), func() V { return field(vp, "skillsDisabled") })) {
		return object(pair{"ok", false}, pair{"reason", "没有此技能"})
	}
	if truth(or(or(binary("!==", field(vs, "turn"), pid), func() V { return binary("!==", field(vs, "phase"), "play") }), func() V { return field(vs, "inkCommit") })) {
		return object(pair{"ok", false}, pair{"reason", "只能在出牌阶段发动"})
	}
	return choose(field(vp, "bangzhuUsed"), func() V { return object(pair{"ok", false}, pair{"reason", "本阶段已发动帮主"}) }, func() V { return object(pair{"ok", true}) })
}
func doDuBangzhu(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	if truth(!truth(field(duBangzhuUsability(vs, pid), "ok"))) {
		return vs
	}
	var vnext V = updatePlayer(vs, pid, fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"bangzhuUsed", true}, pair{"duBangzhuTurn", coalesce(field(vs, "turnSerial"), func() V { return float64(0) })})
	}))
	recipients := seatSequence(vnext, pid)
	message := "杜月笙 发动【帮主】，其他存活角色各摸一张牌。"
	if !ownsMechanic(field(field(vs, "players"), pid), "assault-draw-others-only") {
		// Older frozen packages also draw for the skill owner.
		recipients = array(pid, spread{recipients})
		message = "杜月笙 发动【帮主】，所有存活角色各摸一张牌。"
	}
	for _, vid := range items(recipients) {
		vnext = draw(vnext, vid, 1.)
	}
	vnext = skillActivationCue(vnext, pid, "du_bangzhu")
	vnext = pushLog(vnext, message, "system")
	return scheduleKatsuragi(object(spread{vnext}, pair{"phase", "resolving"}, pair{"pending", object(pair{"type", "bangzhu"}, pair{"source", pid})}, pair{"selectedTargets", array()}, pair{"selectedCardId", nil}, pair{"aim", nil}))
}
func decideDuZetu(args ...V) V {
	var vs V = argument(args, 0)
	var choice V = argument(args, 1)
	var du V = field(field(vs, "players"), field(vs, "turn"))
	if truth(or(or(or(!truth(field(du, "duJiuhuLost")), func() V { return !truth(field(du, "duYanliLost")) }), func() V { return field(du, "duDouble") }), func() V { return !truth(method(array("restore", "jiuhu", "yanli"), "includes", choice)) })) {
		return vs
	}
	var restore V = binary("===", choice, "restore")
	var maxHp V = binary("-", field(du, "maxHp"), call(vNumber, restore))
	var vnext V = updatePlayer(object(spread{vs}, pair{"phase", "play"}, pair{"skillPrompt", nil}), field(du, "id"), fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"maxHp", maxHp}, pair{"hp", method(vMath, "min", field(vp, "hp"), maxHp)}, pair{"duJiuhuLost", binary("===", choice, "yanli")}, pair{"duYanliLost", binary("===", choice, "jiuhu")}, pair{"duDouble", choose(restore, func() V { return undef }, func() V { return choice })})
	}), "择途")
	vnext = skillActivationCue(vnext, field(du, "id"), "zetu")
	vnext = pushLog(vnext, choose(restore, func() V { return "杜月笙减1点体力上限，重获【救护】与【烟利】。" }, func() V {
		return concat("杜月笙失去【择途】，重获并强化【", choose(binary("===", choice, "jiuhu"), func() V { return "救护" }, func() V { return "烟利" }), "】。")
	}), "system")
	if truth(binary("<=", maxHp, float64(0))) {
		return kill(vnext, field(du, "id"), nil)
	}
	return finishPrepare(vnext)
}

// Once Zetu disappears its specialization must remain visible in the skill
// list. Keep the frozen skill text intact for unmodified saves and previews.
func duSpecializedSkill(player, skill V) V {
	caps := field(field(player, "packSheet"), "capabilities")
	if missing(field(caps, "loot-once-per-play")) {
		return skill
	}
	id := field(skill, "id")
	var benefit string
	switch {
	case field(player, "duDouble") == "yanli" && field(caps, "loot-unharmed") == id:
		benefit = " 专精后，同一次火并结算时可再取一张牌。"
	case field(player, "duDouble") == "jiuhu" && field(caps, "red-heal") == id:
		benefit = " 专精后，可连续发动两次。"
	default:
		return skill
	}
	return object(spread{skill}, pair{"name", str(field(skill, "name")) + "·二"}, pair{"text", str(field(skill, "text")) + benefit})
}

func finishPlayPhase(vs V) V {
	var vp V = field(field(vs, "players"), field(vs, "turn"))
	// A forced use during the end phase is outside the play window.
	if ownsMechanic(vp, "loot-once-per-play") {
		vs = closeDuYanli(vs, field(vp, "id"))
	}
	return choose(and(and(ownsMechanic(vp, "red-heal"), func() V { return !truth(field(vp, "skillsDisabled")) }), func() V { return !truth(field(vp, "duJiuhuLost")) }), func() V {
		return offerDuJiuhu(vs, choose(binary("===", field(vp, "duDouble"), "jiuhu"), func() V { return float64(2) }, func() V { return float64(1) }))
	}, func() V { return enterDiscard(vs) })
}

func enterDiscard(args ...V) V {
	var vs V = argument(args, 0)
	vs = queuePackage(vs, "phase.discard", field(vs, "turn"))
	var vp V = field(field(vs, "players"), field(vs, "turn"))
	var need V = discardNeed(vs)
	if truth(or(!truth(field(vp, "isHuman")), func() V { return binary("<=", need, float64(0)) })) {
		return endTurn(vs)
	}
	return pushLog(object(spread{vs}, pair{"phase", "discard"}, pair{"discardSel", array()}, pair{"selectedCardId", nil}, pair{"selectedTargets", array()}), concat("", nameOf(vs, field(vp, "id")), " 进入弃牌阶段：手牌 ", field(realHand(vp), "length"), " 张，体力 ", field(vp, "hp"), "，需弃置 ", need, " 张。"), "system")
}
func duJiuhuCard(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vc V = argument(args, 2)
	return and(and(!truth(field(vc, "virtual")), func() V { return !truth(inkHidden(vs, pid, vc)) }), func() V { return isRed(field(vc, "suit")) })
}
func offerDuJiuhu(args ...V) V {
	var vs V = argument(args, 0)
	var remaining V = argument(args, 1)
	var du V = field(field(vs, "players"), field(vs, "turn"))
	if truth(or(or(or(!truth(remaining), func() V { return !truth(field(du, "alive")) }), func() V { return field(du, "duJiuhuLost") }), func() V {
		return binary("===", field(du, "duDamageTurn"), coalesce(field(vs, "turnSerial"), func() V { return float64(0) }))
	})) {
		return enterDiscard(vs)
	}
	var cards V = method(realHand(du), "filter", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return duJiuhuCard(vs, field(du, "id"), vc)
	}))
	var targets V = method(method(field(vs, "players"), "filter", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return and(and(field(vp, "alive"), func() V { return binary("<", field(vp, "hp"), field(vp, "maxHp")) }), func() V { return binary("<=", field(vp, "hp"), field(du, "hp")) })
	})), "map", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return field(vp, "id")
	}))
	if truth(or(!truth(field(cards, "length")), func() V { return !truth(field(targets, "length")) })) {
		return enterDiscard(vs)
	}
	var pr V = object(pair{"type", "duJiuhu"}, pair{"source", field(du, "id")}, pair{"remaining", remaining}, pair{"targets", targets}, pair{"choosing", false})
	if truth(field(du, "isHuman")) {
		return object(spread{vs}, pair{"phase", "skill"}, pair{"skillPrompt", pr}, pair{"selectedCardId", nil}, pair{"selectedTargets", array()})
	}
	var ally V = field(method(method(targets, "filter", fn(func(args ...V) V {
		var vid V = argument(args, 0)
		return or(binary("===", vid, field(du, "id")), func() V { return aiAllied(vs, field(du, "id"), vid) })
	})), "sort", fn(func(args ...V) V {
		var va V = argument(args, 0)
		var vb V = argument(args, 1)
		return binary("-", field(field(field(vs, "players"), va), "hp"), field(field(field(vs, "players"), vb), "hp"))
	})), float64(0))
	if truth(binary("===", ally, undef)) {
		return enterDiscard(vs)
	}
	var card V = field(method(cards, "sort", fn(func(args ...V) V {
		var va V = argument(args, 0)
		var vb V = argument(args, 1)
		return binary("-", cheapness(du, vb, vs), cheapness(du, va, vs))
	})), float64(0))
	return finishDuJiuhu(vs, pr, ally, card)
}
func finishDuJiuhu(args ...V) V {
	var vs V = argument(args, 0)
	var pr V = argument(args, 1)
	var target V = argument(args, 2)
	var card V = argument(args, 3)
	var vnext V = object(spread{vs}, pair{"phase", "resolving"}, pair{"skillPrompt", nil}, pair{"pending", object(pair{"type", "duEndPlay"}, pair{"source", field(pr, "source")}, pair{"remaining", binary("-", field(pr, "remaining"), float64(1))})})
	if truth(or(binary("===", target, undef), func() V { return !truth(card) })) {
		return vnext
	}
	vnext = updatePlayer(vnext, field(pr, "source"), fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"hand", method(field(vp, "hand"), "filter", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return binary("!==", field(vc, "id"), field(card, "id"))
		}))})
	}))
	vnext = object(spread{vnext}, pair{"discard", array(spread{field(vnext, "discard")}, card)}, pair{"discardFx", object(pair{"pid", field(pr, "source")}, pair{"cards", array(card)}, pair{"key", field(vnext, "seq")})}, pair{"seq", binary("+", field(vnext, "seq"), float64(1))})
	vnext = recordMove(vnext, object(pair{"card", card}, pair{"reason", "discard"}, pair{"from", object(pair{"pid", field(pr, "source")}, pair{"area", "hand"})}, pair{"to", object(pair{"area", "discard"})}))
	vnext = updatePlayer(vnext, target, fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"hp", method(vMath, "min", binary("+", field(vp, "hp"), float64(1)), field(vp, "maxHp"))})
	}), "救护")
	vnext = skillActivationCue(vnext, field(pr, "source"), "jiuhu")
	vnext = pushLog(vnext, concat("杜月笙 发动【救护】，弃置", cardLabel(card, vs), "，", nameOf(vnext, target), "回复1点体力。"), "heal")
	return vnext
}

// Phase serials survive suspension, saves and reconnects. A later play phase
// in the same turn receives its own allowance. Declining never consumes it.
func duYanliAvailable(s, du V) bool {
	if !ownsMechanic(du, "loot-unharmed") || truth(field(du, "skillsDisabled")) || truth(field(du, "duYanliLost")) {
		return false
	}
	return !ownsMechanic(du, "loot-once-per-play") ||
		(field(s, "turn") == field(du, "id") && !truth(field(s, "turnEnd")) &&
			field(du, "duYanliClosedPhase") != packField(s, "playPhaseSerial", 0.))
}

func closeDuYanli(s, pid V) V {
	return packagePlayer(s, pid, "duYanliClosedPhase", packField(s, "playPhaseSerial", 0.))
}

func offerDuYanli(args ...V) V {
	var vs V = argument(args, 0)
	var pd V = argument(args, 1)
	var du V = field(field(vs, "players"), field(pd, "source"))
	if !truth(field(pd, "continuation")) && !duYanliAvailable(vs, du) {
		return vs
	}
	var targets V = method(field(pd, "targets"), "filter", fn(func(args ...V) V {
		var vid V = argument(args, 0)
		return and(field(field(field(vs, "players"), vid), "alive"), func() V { return binary(">", cardCount(field(field(vs, "players"), vid)), float64(0)) })
	}))
	if truth(or(or(or(!truth(field(du, "alive")), func() V { return field(du, "duYanliLost") }), func() V { return !truth(field(pd, "remaining")) }), func() V { return !truth(field(targets, "length")) })) {
		return vs
	}
	var pr V = object(spread{pd}, pair{"targets", targets}, pair{"choosing", false})
	if truth(field(du, "isHuman")) {
		return object(spread{vs}, pair{"phase", "skill"}, pair{"skillPrompt", pr}, pair{"selectedTargets", array()}, pair{"selectedCardId", nil})
	}
	var target V = method(aiEnemies(vs, du), "find", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return method(targets, "includes", field(vp, "id"))
	}))
	return choose(target, func() V { return finishDuYanli(vs, pr, field(target, "id")) }, func() V { return vs })
}
func finishDuYanli(args ...V) V {
	var vs V = argument(args, 0)
	var pr V = argument(args, 1)
	var target V = argument(args, 2)
	pid := field(pr, "source")
	limited := ownsMechanic(field(field(vs, "players"), pid), "loot-once-per-play")
	vnext := object(spread{vs}, pair{"phase", "play"}, pair{"skillPrompt", nil})
	if target == undef && limited {
		return vnext
	}
	if number(field(pr, "remaining")) > 1 {
		// Specialization adds a second pick within this same activation.
		next := object(pair{"type", "duYanli"}, pair{"source", pid}, pair{"targets", field(pr, "targets")}, pair{"remaining", 1.})
		if limited {
			setField(next, "continuation", true)
		}
		setField(vnext, "effectQueue", array(next, spread{field(vs, "effectQueue")}))
	}
	if target == undef {
		return vnext
	}
	var activated V = vnext
	message := "杜月笙 发动【烟利】，向"
	if truth(field(pr, "continuation")) {
		message = "杜月笙 继续【烟利】，向"
	} else {
		if limited {
			activated = closeDuYanli(vnext, pid)
		}
		activated = skillActivationCue(activated, pid, "yanli")
	}
	activated = pushLog(activated, concat(message, nameOf(vs, target), "取牌。"), "system")
	return stepTake(activated, object(pair{"type", "take"}, pair{"mode", "shun"}, pair{"source", pid}, pair{"target", target}, pair{"context", "yanli"}))
}
func answerDu(args ...V) V {
	var vs V = argument(args, 0)
	var va V = argument(args, 1)
	var pr V = field(vs, "skillPrompt")
	if truth(or(or(binary("!==", field(vs, "phase"), "skill"), func() V {
		return and(binary("!==", field(pr, "type"), "duJiuhu"), func() V { return binary("!==", field(pr, "type"), "duYanli") })
	}), func() V { return binary("!==", field(pr, "source"), call(humanId, vs)) })) {
		return vs
	}
	var du V = field(field(vs, "players"), field(pr, "source"))
	var jiuhu V = binary("===", field(pr, "type"), "duJiuhu")
	if truth(binary("===", field(va, "type"), "DU_PASS")) {
		return choose(jiuhu, func() V { return finishDuJiuhu(vs, pr) }, func() V { return finishDuYanli(vs, pr) })
	}
	if truth(binary("===", field(va, "type"), "DU_ACTIVATE")) {
		return choose(field(pr, "choosing"), func() V { return vs }, func() V { return object(spread{vs}, pair{"skillPrompt", object(spread{pr}, pair{"choosing", true})}) })
	}
	if truth(!truth(field(pr, "choosing"))) {
		return vs
	}
	if truth(and(binary("===", field(va, "type"), "DU_CARD"), func() V { return jiuhu })) {
		var card V = method(realHand(du), "find", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return and(binary("===", field(vc, "id"), field(va, "cardId")), func() V { return duJiuhuCard(vs, field(du, "id"), vc) })
		}))
		return choose(card, func() V {
			return object(spread{vs}, pair{"skillPrompt", object(spread{pr}, pair{"cardId", choose(binary("===", field(pr, "cardId"), field(card, "id")), func() V { return undef }, func() V { return field(card, "id") })}, pair{"target", undef})})
		}, func() V { return vs })
	}
	if truth(and(and(binary("===", field(va, "type"), "DU_TARGET"), func() V { return or(!truth(jiuhu), func() V { return field(pr, "cardId") }) }), func() V { return method(field(pr, "targets"), "includes", field(va, "playerId")) })) {
		return object(spread{vs}, pair{"skillPrompt", object(spread{pr}, pair{"target", choose(binary("===", field(pr, "target"), field(va, "playerId")), func() V { return undef }, func() V { return field(va, "playerId") })})})
	}
	if truth(or(or(binary("!==", field(va, "type"), "DU_CONFIRM"), func() V { return binary("===", field(pr, "target"), undef) }), func() V { return !truth(method(field(pr, "targets"), "includes", field(pr, "target"))) })) {
		return vs
	}
	var target V = field(field(vs, "players"), field(pr, "target"))
	if truth(!truth(field(target, "alive"))) {
		return vs
	}
	if truth(!truth(jiuhu)) {
		return choose(binary(">", cardCount(target), float64(0)), func() V { return finishDuYanli(vs, pr, field(target, "id")) }, func() V { return vs })
	}
	var card V = method(realHand(du), "find", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return and(binary("===", field(vc, "id"), field(pr, "cardId")), func() V { return duJiuhuCard(vs, field(du, "id"), vc) })
	}))
	return choose(and(and(card, func() V { return binary("<", field(target, "hp"), field(target, "maxHp")) }), func() V { return binary("<=", field(target, "hp"), field(du, "hp")) }), func() V { return finishDuJiuhu(vs, pr, field(target, "id"), card) }, func() V { return vs })
}
