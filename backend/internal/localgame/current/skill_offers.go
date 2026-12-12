package current

/** 可发动的危安等级；0 表示不能发动 */
func weianLevel(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var source V = argument(args, 2)
	var lp V = field(field(field(vs, "players"), pid), "lp")
	p := field(field(vs, "players"), pid)
	if !missing(field(p, "packSheet")) {
		_, r := packDefense(p, "sha")
		switch field(r, "cost") {
		case "all-hand":
			if len(items(realHand(p))) > 0 {
				return 1.
			}
		case "source-card":
			other := field(field(vs, "players"), source)
			if source != pid && truth(field(other, "alive")) && number(cardCount(other)) > 0 {
				return 2.
			}
		}
		return 0.
	}
	if truth(or(!truth(lp), func() V { return field(lp, "weianLost") })) {
		return float64(0)
	}
	if truth(binary("===", field(lp, "weian"), float64(1))) {
		return choose(binary(">", field(realHand(field(field(vs, "players"), pid)), "length"), float64(0)), func() V { return float64(1) }, func() V { return float64(0) })
	}
	return choose(and(and(binary("!==", source, pid), func() V { return field(field(field(vs, "players"), source), "alive") }), func() V { return binary(">", cardCount(field(field(vs, "players"), source)), float64(0)) }), func() V { return float64(2) }, func() V { return float64(0) })
}
func aiWantsWeian(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var pd V = argument(args, 2)
	var me V = field(field(vs, "players"), pid)
	var hasShan V = method(knownHand(vs, pid), "some", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return binary("===", field(vc, "kind"), "shan")
	}))
	var lethal V = binary("<=", binary("-", field(me, "hp"), field(pd, "dmg")), float64(0))
	if truth(binary("===", field(field(me, "lp"), "weian"), float64(2))) {
		return or(!truth(hasShan), func() V { return lethal })
	}
	return or(and(!truth(hasShan), func() V { return binary("<=", field(field(me, "hand"), "length"), float64(2)) }), func() V { return and(lethal, func() V { return !truth(hasShan) }) })
}

/** 发动危安：此杀无效。2 级时由来源处弃一张牌（本人可选装备） */
func useWeian(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var source V = argument(args, 2)
	var lv V = weianLevel(vs, pid, source)
	if truth(!truth(lv)) {
		return vs
	}
	var who V = nameOf(vs, pid)
	var vnext V = object(spread{vs}, pair{"ask", nil}, pair{"selectedCardId", nil})
	if truth(binary("===", lv, float64(1))) {
		vnext = responseCue(vnext, pid, 1)
		var vp V = field(field(vnext, "players"), pid)
		var all V = realHand(vp)
		vnext = updatePlayer(vnext, pid, fn(func(args ...V) V {
			var pl V = argument(args, 0)
			return object(spread{pl}, pair{"hand", method(field(pl, "hand"), "filter", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return field(vc, "virtual")
			}))})
		}))
		vnext = object(spread{vnext}, pair{"discard", array(spread{field(vnext, "discard")}, spread{all})}, pair{"discardFx", object(pair{"pid", pid}, pair{"cards", all}, pair{"key", field(vnext, "seq")})}, pair{"seq", binary("+", field(vnext, "seq"), float64(1))})
		vnext = pushLog(vnext, concat("", who, " 发动【危安】，弃置所有 ", field(all, "length"), " 张手牌，", nameOf(vnext, source), " 的【杀】对其无效。"), "system")
		return object(spread{vnext}, pair{"pending", nil}, pair{"phase", "play"})
	}
	vnext = responseCue(vnext, pid, 2)
	vnext = updatePlayer(vnext, pid, fn(func(args ...V) V {
		var pl V = argument(args, 0)
		if !missing(field(pl, "packSheet")) {
			sk, r := packDefense(pl, "sha")
			if field(r, "suspend") != "next-turn" {
				return pl
			}
			return object(spread{pl}, pair{"packSuspended", object(spread{field(pl, "packSuspended")}, pair{field(sk, "id"), true})})
		}
		return object(spread{pl}, pair{"lp", object(spread{field(pl, "lp")}, pair{"weianLost", true})})
	}))
	vnext = pushLog(vnext, concat("", who, " 发动【危安】，", nameOf(vnext, source), " 的【杀】对其无效；", who, " 失去【危安】直至其下个回合开始。"), "system")
	var take V = object(pair{"type", "take"}, pair{"mode", "chai"}, pair{"source", pid}, pair{"target", source}, pair{"context", "weian"})
	return stepTake(object(spread{vnext}, pair{"pending", take}), take)
}

// The third personal play phase starts after that turn's normal draw.
func checkFenggong(args ...V) V {
	state := argument(args, 0)
	pid := field(state, "turn")
	player := field(field(state, "players"), pid)
	lp := field(player, "lp")
	if !missing(field(player, "packSheet")) && !truth(field(state, "legacyFenggongDraft")) {
		return state
	}
	if !truth(lp) || truth(field(lp, "awakened")) || truth(field(player, "skillsDisabled")) || !truth(field(player, "alive")) || number(field(player, "turns")) < 3 {
		return state
	}
	draft := field(state, "legacyFenggongDraft")
	if missing(draft) {
		state = pushLog(state, concat(nameOf(state, pid), " 已存活 2 回合，出牌阶段开始，发动【逢共】。"), "system")
		state = lanpingVoice(state, pid, "fenggong", "fenggong-1", "fenggong-2")
		draft = array()
	} else {
		state = object(spread{state}, pair{"legacyFenggongDraft", undef})
	}
	if truth(field(player, "isHuman")) {
		return object(spread{state}, pair{"phase", "skill"}, pair{"skillPrompt", object(pair{"type", "fenggong"}, pair{"when", "play"}, pair{"source", pid}, pair{"picks", draft})})
	}
	return applyFenggong(state, pid, array(float64(1), float64(3)))
}

// Old rooms could be saved while choosing before the normal draw. Preserve
// those unconfirmed picks and resume the interrupted preparation exactly once.
func resumeLegacyFenggong(state V) V {
	pr := field(state, "skillPrompt")
	if field(state, "phase") != "skill" || field(pr, "type") != "fenggong" || field(pr, "when") == "play" {
		return state
	}
	state = object(spread{state}, pair{"legacyFenggongDraft", field(pr, "picks")}, pair{"phase", "play"}, pair{"skillPrompt", nil})
	return continueTurnPrepare(state)
}

func applyFenggong(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vpicks V = argument(args, 2)
	var vnext V = updatePlayer(vs, pid, fn(func(args ...V) V {
		var pl V = argument(args, 0)
		var lp V = object(spread{field(pl, "lp")}, pair{"awakened", true}, pair{"xigu", false})
		var tmp70 V = pl
		var hp V = field(tmp70, "hp")
		var maxHp V = field(tmp70, "maxHp")

		if truth(method(vpicks, "includes", float64(1))) {
			setField(lp, "weian", float64(2))
		}
		if truth(method(vpicks, "includes", float64(2))) {
			setField(lp, "luanquan", true)
		}
		if truth(method(vpicks, "includes", float64(3))) {
			_ = func() V { var tmp71 V = binary("+", maxHp, float64(1)); maxHp = tmp71; return tmp71 }()
			hp = method(vMath, "min", maxHp, binary("+", hp, float64(1)))
		}
		return object(spread{pl}, pair{"lp", lp}, pair{"hp", hp}, pair{"maxHp", maxHp})
	}))
	var names V = object(pair{"1", "失去【戏骨】，强化【危安】"}, pair{"2", "失去【戏骨】，获得【乱权】"}, pair{"3", "体力上限 +1 并回复 1 点体力"})
	vnext = pushLog(vnext, concat("江青选择：", method(method(vpicks, "map", fn(func(args ...V) V {
		var vk V = argument(args, 0)
		return field(names, vk)
	})), "join", "；"), "。"), "system")
	return object(spread{vnext}, pair{"phase", "play"}, pair{"skillPrompt", nil})
}
func processOffers(args ...V) V {
	var vs V = argument(args, 0)
	var vnext V = vs
	for truth(binary("===", field(field(vnext, "skillPrompt"), "type"), "lianmou")) {
		var prompt V = field(vnext, "skillPrompt")
		var actor V = field(field(prompt, "queue"), float64(0))
		if truth(binary("===", actor, undef)) {
			return finishDraw(vnext, binary("+", vDRAW_PER_TURN, field(prompt, "bonus")))
		}
		var vp V = field(field(vnext, "players"), actor)
		if truth(and(field(vp, "isHuman"), func() V { return field(vp, "alive") })) {
			return vnext
		}
		var accept V = and(field(vp, "alive"), func() V {
			return choose(binary("===", field(vnext, "mode"), "demo6"), func() V { return binary("===", binary("%", actor, float64(2)), float64(1)) }, func() V { return aiAllied(vnext, actor, field(prompt, "source")) })
		})
		vnext = offer(vnext, accept)
	}
	return vnext
}
func offer(args ...V) V {
	var vs V = argument(args, 0)
	var accept V = argument(args, 1)
	var prompt V = field(vs, "skillPrompt")
	if truth(or(binary("!==", field(prompt, "type"), "lianmou"), func() V { return !truth(field(field(prompt, "queue"), "length")) })) {
		return vs
	}
	var actor V = field(field(prompt, "queue"), float64(0))
	var vnext V = choose(accept, func() V {
		return updatePlayer(vs, actor, fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return object(spread{vp}, pair{"meng", true})
		}))
	}, func() V { return vs })
	if truth(accept) {
		vnext = observeAiIntent(vnext, actor, array(field(prompt, "source")), -number(float64(0.35)))
	}
	vnext = pushLog(vnext, concat("", nameOf(vnext, actor), " ", choose(accept, func() V {
		return concat("令 ", nameOf(vnext, field(prompt, "source")), " 多摸一张牌，获得“盟”")
	}, func() V { return "不参与【联谋】" }), "。"), "system")
	vnext = clearAlliedYuhuo(vnext)
	return object(spread{vnext}, pair{"skillPrompt", object(spread{prompt}, pair{"queue", method(field(prompt, "queue"), "slice", float64(1))}, pair{"bonus", binary("+", field(prompt, "bonus"), choose(accept, func() V { return float64(1) }, func() V { return float64(0) }))})})
}
func huidiUsability(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vp V = field(field(vs, "players"), pid)
	if truth(or(!ownsMechanic(vp, "delayed-flood"), func() V { return !truth(field(vp, "alive")) })) {
		return object(pair{"ok", false}, pair{"reason", "只有蒋介石可以发动【毁堤】"})
	}
	if truth(field(vp, "huidiUsed")) {
		return object(pair{"ok", false}, pair{"reason", "本局已发动限定技【毁堤】"})
	}
	if truth(or(binary("!==", field(vs, "phase"), "play"), func() V { return binary("!==", field(vs, "turn"), pid) })) {
		return object(pair{"ok", false}, pair{"reason", "只能在你的出牌阶段发动"})
	}
	return object(pair{"ok", true})
}

/** 无视距离及人数限制，保留牌的作用条件。响应打出不经过此入口。 */
func skillTargetOptions(args ...V) V {
	var vs V = argument(args, 0)
	var pr V = field(vs, "skillPrompt")
	if truth(binary("!==", field(pr, "type"), "target")) {
		return array()
	}
	if truth(binary("===", field(pr, "operation"), "remove")) {
		return method(field(pr, "targets"), "filter", fn(func(args ...V) V {
			var vid V = argument(args, 0)
			return field(field(field(vs, "players"), vid), "alive")
		}))
	}
	return method(method(field(vs, "players"), "filter", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		if truth(or(!truth(field(vp, "alive")), func() V { return method(field(pr, "targets"), "includes", field(vp, "id")) })) {
			return false
		}
		var vk V = field(field(pr, "card"), "kind")
		if truth(or(binary("===", vk, "tao"), func() V { return binary("===", field(field(pr, "original"), "type"), "rescue") })) {
			return binary("<", field(vp, "hp"), field(vp, "maxHp"))
		}
		if excludesCard(vp, vk) || punishmentBlocks(vs, field(pr, "source"), field(vp, "id"), vk) || truth(fudiBlocked(vs, field(pr, "source"), field(vp, "id"), vk)) {
			return false
		}
		if field(cardEffect(vs, vk), "use") == "draw" || vk == "jiu" {
			return true
		}
		if truth(binary("===", field(vp, "id"), field(pr, "source"))) {
			return false
		}
		if truth(binary("===", vk, "ansha")) {
			return or((ownsMechanic(field(field(vs, "players"), field(pr, "source")), "assassination-stock") || ownsMechanic(field(field(vs, "players"), field(pr, "source")), "mark-prey")), func() V {
				return binary(">=", field(vp, "hp"), field(field(field(vs, "players"), field(pr, "source")), "hp"))
			})
		}
		return choose(or(binary("===", vk, "shun"), func() V { return binary("===", vk, "chai") }), func() V { return binary(">", cardCount(vp), float64(0)) }, func() V { return true })
	})), "map", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return field(vp, "id")
	}))
}
func startAllyTargets(args ...V) V {
	var vs V = argument(args, 0)
	var source V = argument(args, 1)
	var card V = argument(args, 2)
	var targets V = argument(args, 3)
	var original V = argument(args, 4)
	var queue V = array()
	user := field(field(vs, "players"), source)
	if !truth(field(user, "skillsDisabled")) && ownsMechanic(user, "alliance-mark") {
		queue = method(seatSequence(vs, source), "filter", fn(func(args ...V) V {
			return field(field(field(vs, "players"), argument(args, 0)), "meng")
		}))
	}
	if len(items(queue)) == 0 {
		var pd V
		vs, pd = designatePunishment(vs, original, field(card, "kind"), targets)
		if field(pd, "type") == "rescue" {
			return object(spread{vs}, pair{"phase", "resolving"}, pair{"pending", pd})
		}
		if field(pd, "type") != "aoe" && len(items(targets)) > 1 {
			extra := array()
			for _, target := range items(targets)[1:] {
				extra.values = append(extra.values, object(spread{pd}, pair{"target", target}))
			}
			vs = object(spread{vs}, pair{"effectQueue", array(spread{extra}, spread{field(vs, "effectQueue")})})
		}
		if pd != field(vs, "pending") {
			vs = object(spread{vs}, pair{"pending", pd})
		}
		return offerBianjianBonus(vs, 0, len(items(targets)))
	}
	return processTargetEdits(object(spread{vs}, pair{"phase", "skill"}, pair{"pending", nil}, pair{"aim", nil}, pair{"skillPrompt", object(pair{"type", "target"}, pair{"source", source}, pair{"queue", queue}, pair{"card", card}, pair{"targets", targets}, pair{"original", original}, pair{"operation", "add"}, pair{"candidate", nil})}))
}
func helpfulTargetCard(state, card V) bool {
	kind := field(card, "kind")
	return kind == "tao" || kind == "jiu" || field(cardEffect(state, kind), "use") == "draw"
}
func modifiedTargets(args ...V) V {
	var vs V = argument(args, 0)
	var pr V = argument(args, 1)
	var target V = argument(args, 2)
	var actor V = field(field(pr, "queue"), float64(0))
	var vnext V = vs
	var targets V = field(pr, "targets")
	if truth(binary("!==", target, nil)) {
		helpful := helpfulTargetCard(vs, field(pr, "card"))
		vnext = observeAiIntent(vnext, actor, array(target), choose(binary("===", helpful, binary("===", field(pr, "operation"), "add")), func() V { return -number(float64(0.75)) }, func() V { return float64(0.75) }))
		targets = choose(binary("===", field(pr, "operation"), "add"), func() V { return array(spread{targets}, target) }, func() V {
			return method(targets, "filter", fn(func(args ...V) V {
				var vid V = argument(args, 0)
				return binary("!==", vid, target)
			}))
		})
		vnext = skillActivationCue(vnext, actor, "lianmou")
		vnext = pushLog(vnext, concat("", nameOf(vnext, actor), " 的“盟”令", cardLabel(field(pr, "card"), vs), "", choose(binary("===", field(pr, "operation"), "add"), func() V { return "增加" }, func() V { return "移除" }), "目标 ", nameOf(vnext, target), "。"), "system")
		var tag V = concat(" · ", nameOf(vnext, actor), " 盟：", choose(binary("===", field(pr, "operation"), "add"), func() V { return "加入" }, func() V { return "移除" }), " ", nameOf(vnext, target), "")
		vnext = object(spread{vnext}, pair{"aim", object(pair{"source", actor}, pair{"target", target}, pair{"key", field(vnext, "seq")})}, pair{"seq", binary("+", field(vnext, "seq"), float64(1))}, pair{"table", method(field(vnext, "table"), "map", fn(func(args ...V) V {
			var vt V = argument(args, 0)
			return choose(binary("===", field(field(vt, "card"), "id"), field(field(pr, "card"), "id")), func() V { return object(spread{vt}, pair{"note", binary("+", field(vt, "note"), tag)}) }, func() V { return vt })
		}))})
		vnext = pushLog(updatePlayer(vnext, actor, fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return object(spread{vp}, pair{"meng", false})
		})), concat("", nameOf(vnext, actor), " 用掉了“盟”。"), "system")
	} else {
		vnext = pushLog(vnext, concat("", nameOf(vnext, actor), " 保持", cardLabel(field(pr, "card"), vs), "的目标不变。"), "system")
	}
	return object(spread{vnext}, pair{"skillPrompt", object(spread{pr}, pair{"queue", method(field(pr, "queue"), "slice", float64(1))}, pair{"targets", targets}, pair{"operation", "add"}, pair{"candidate", nil})})
}
func processTargetEdits(args ...V) V {
	var vs V = argument(args, 0)
	var vnext V = vs
	for truth(binary("===", field(field(vnext, "skillPrompt"), "type"), "target")) {
		var pr V = field(vnext, "skillPrompt")
		var actor V = field(field(pr, "queue"), float64(0))
		if truth(binary("===", actor, undef)) {
			return finishTargetEdits(vnext, pr)
		}
		if truth(!truth(field(field(field(vnext, "players"), actor), "alive"))) {
			vnext = modifiedTargets(vnext, pr, nil)
			continue
		}
		if truth(field(field(field(vnext, "players"), actor), "isHuman")) {
			if truth(and(and(!truth(field(skillTargetOptions(vnext), "length")), func() V { return binary("===", field(pr, "operation"), "add") }), func() V { return field(field(pr, "targets"), "length") })) {
				return object(spread{vnext}, pair{"skillPrompt", object(spread{pr}, pair{"operation", "remove"})})
			}
			return vnext
		}
		helpful := helpfulTargetCard(vs, field(pr, "card"))
		var friendly V = fn(func(args ...V) V {
			var pid V = argument(args, 0)
			return aiAllied(vnext, actor, pid)
		})
		var vchanged V = false
		for _, tmp72 := range items(choose(helpful, func() V { return array("add", "remove") }, func() V { return array("remove", "add") })) {
			var voperation V = tmp72
			var probe V = object(spread{pr}, pair{"operation", voperation})
			var options V = method(skillTargetOptions(object(spread{vnext}, pair{"skillPrompt", probe})), "sort", fn(func(args ...V) V {
				var va V = argument(args, 0)
				var vb V = argument(args, 1)
				return aiTieBreak(vnext, actor, va, vb)
			}))
			var target V = method(options, "find", fn(func(args ...V) V {
				var pid V = argument(args, 0)
				return choose(binary("===", helpful, binary("===", voperation, "add")), func() V { return call(friendly, pid) }, func() V { return !truth(call(friendly, pid)) })
			}))
			if truth(binary("!==", target, undef)) {
				vnext = modifiedTargets(vnext, probe, target)
				vchanged = true
				break
			}
		}
		if truth(!truth(vchanged)) {
			vnext = modifiedTargets(vnext, pr, nil)
		}
	}
	return vnext
}
func finishTargetEdits(args ...V) V {
	var vs V = argument(args, 0)
	var pr V = argument(args, 1)
	var pd V = field(pr, "original")
	var targets V = method(field(pr, "targets"), "filter", fn(func(args ...V) V {
		var vid V = argument(args, 0)
		return field(field(field(vs, "players"), vid), "alive")
	}))
	if field(pd, "type") == "aoe" {
		// An ally may remove a seat then add it again. Preserve table order,
		// not the editing order, for both designation and response windows.
		final := targets
		targets = method(seatSequence(vs, field(pd, "source")), "filter", fn(func(a ...V) V { return method(final, "includes", a[0]) }))
	}
	vs, pd = designatePunishment(vs, pd, field(field(pr, "card"), "kind"), targets)
	var effects V = choose(binary("===", field(pd, "type"), "aoe"), func() V {
		return choose(field(targets, "length"), func() V { return array(object(spread{pd}, pair{"queue", targets})) }, func() V { return array() })
	}, func() V {
		return method(targets, "map", fn(func(args ...V) V {
			var target V = argument(args, 0)
			if truth(binary("===", field(pd, "type"), "duel")) {
				return object(spread{pd}, pair{"target", target}, pair{"cur", target})
			}
			return object(spread{pd}, pair{"target", target})
		}))
	})
	var vnext V = object(spread{vs}, pair{"skillPrompt", nil}, pair{"phase", choose(field(effects, "length"), func() V { return "resolving" }, func() V { return "play" })}, pair{"pending", coalesce(field(effects, float64(0)), func() V { return nil })}, pair{"effectQueue", array(spread{method(effects, "slice", float64(1))}, spread{field(vs, "effectQueue")})}, pair{"aim", choose(field(targets, "length"), func() V {
		return object(pair{"source", field(pr, "source")}, pair{"target", field(targets, float64(0))}, pair{"key", field(vs, "seq")})
	}, func() V { return nil })}, pair{"seq", binary("+", field(vs, "seq"), float64(1))})
	vnext = object(spread{vnext}, pair{"cardUse", choose(field(vnext, "cardUse"), func() V { return object(spread{field(vnext, "cardUse")}, pair{"targets", targets}) }, func() V { return nil })})
	vnext = object(spread{vnext}, pair{"table", method(field(vnext, "table"), "map", fn(func(args ...V) V {
		var vt V = argument(args, 0)
		return choose(binary("===", field(field(vt, "card"), "id"), field(field(pr, "card"), "id")), func() V {
			return object(spread{vt}, pair{"note", choose(field(targets, "length"), func() V {
				return concat("→ ", method(method(targets, "map", fn(func(args ...V) V {
					var vid V = argument(args, 0)
					return nameOf(vnext, vid)
				})), "join", "、"), "")
			}, func() V { return "无目标" })})
		}, func() V { return vt })
	}))})
	vnext = pushLog(vnext, choose(field(targets, "length"), func() V {
		return concat("", cardLabel(field(pr, "card"), vs), "最终目标：", method(method(targets, "map", fn(func(args ...V) V {
			var vid V = argument(args, 0)
			return nameOf(vnext, vid)
		})), "join", "、"), "。")
	}, func() V {
		return concat("", cardLabel(field(pr, "card"), vs), "的目标已全部移除，此牌不产生效果。")
	}), "system")
	return offerBianjianBonus(vnext, 0, len(items(targets)))
}
