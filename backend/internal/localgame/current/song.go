package current

/* ---------- 宋美龄：置底批次、公开展示与分牌 ---------- */
func wanzunUsability(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vp V = field(field(vs, "players"), pid)
	if truth(or(!truth(field(vp, "alive")), func() V { return !ownsMechanic(vp, "deposit-bottom") })) {
		return object(pair{"ok", false}, pair{"reason", "没有【挽尊】"})
	}
	if truth(or(binary("!==", field(vs, "phase"), "play"), func() V { return binary("!==", field(vs, "turn"), pid) })) {
		return object(pair{"ok", false}, pair{"reason", "只能在你的出牌阶段发动"})
	}
	if truth(field(vp, "wanzunUsed")) {
		return object(pair{"ok", false}, pair{"reason", "本回合已发动【挽尊】"})
	}
	if truth(!truth(field(wanzunCandidates(vs, pid), "length"))) {
		return object(pair{"ok", false}, pair{"reason", "没有体力高于你且有牌的角色"})
	}
	return object(pair{"ok", true})
}

/** 挽尊可选的角色：体力值大于宋美龄且有牌，按座次 */
func wanzunCandidates(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	return method(seatSequence(vs, pid), "filter", fn(func(args ...V) V {
		var vid V = argument(args, 0)
		return and(binary(">", field(field(field(vs, "players"), vid), "hp"), field(field(field(vs, "players"), pid), "hp")), func() V { return binary(">", cardCount(field(field(vs, "players"), vid)), float64(0)) })
	}))
}

/** 电脑挽尊：优先选敌人，不够两名再补其他人 */
func aiWanzunTargets(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var cand V = method(wanzunCandidates(vs, pid), "sort", fn(func(args ...V) V {
		var va V = argument(args, 0)
		var vb V = argument(args, 1)
		return aiTieBreak(vs, pid, va, vb)
	}))
	var foes V = call(vSet, method(aiEnemies(vs, field(field(vs, "players"), pid)), "map", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return field(vp, "id")
	})))
	return method(array(spread{method(cand, "filter", fn(func(args ...V) V {
		var vid V = argument(args, 0)
		return method(foes, "has", vid)
	}))}, spread{method(cand, "filter", fn(func(args ...V) V {
		var vid V = argument(args, 0)
		return !truth(method(foes, "has", vid))
	}))}), "slice", float64(0), float64(2))
}
func startWanzun(args ...V) V {
	var vs V = argument(args, 0)
	var source V = argument(args, 1)
	var vpicks V = argument(args, 2)
	var chosen V = call(vSet, method(method(vpicks, "filter", fn(func(args ...V) V {
		var vid V = argument(args, 0)
		return method(wanzunCandidates(vs, source), "includes", vid)
	})), "slice", float64(0), float64(2)))
	var vnext V = updatePlayer(observeAiIntent(vs, source, array(spread{chosen}), float64(0.5)), source, fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"wanzunUsed", true})
	}))
	var queue V = method(seatSequence(vnext, source), "filter", fn(func(args ...V) V {
		var vid V = argument(args, 0)
		return method(chosen, "has", vid)
	}))
	vnext = skillActivationCue(vnext, source, "wanzun")
	return processWanzun(pushLog(object(spread{vnext}, pair{"phase", "skill"}, pair{"skillPrompt", object(pair{"type", "wanzun"}, pair{"source", source}, pair{"queue", queue}, pair{"count", float64(0)}, pair{"selectedId", nil})}, pair{"selectedCardId", nil}, pair{"selectedTargets", array()}), concat("", nameOf(vs, source), " 发动【挽尊】，令 ", method(method(queue, "map", fn(func(args ...V) V {
		var vid V = argument(args, 0)
		return nameOf(vs, vid)
	})), "join", "、"), " 各将一张牌置于牌堆底。"), "system"))
}
func ownedCard(args ...V) V {
	var vp V = argument(args, 0)
	var vid V = argument(args, 1)
	return coalesce(method(realHand(vp), "find", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return binary("===", field(vc, "id"), vid)
	})), func() V {
		return method(equipList(vp), "find", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return binary("===", field(vc, "id"), vid)
		}))
	})
}

/** 统一的显式置入入口；洗牌仍由 draw / judge 处理，不触发慈幼。 */
func putCardsIntoDeck(args ...V) V {
	var vs V = argument(args, 0)
	var entries V = argument(args, 1)
	var end V = argument(args, 2)
	if missing(end) {
		end = "bottom"
	}
	if truth(or(or(!truth(field(entries, "length")), func() V {
		return binary("!==", field(call(vSet, method(entries, "map", fn(func(args ...V) V {
			var vx V = argument(args, 0)
			return field(vx, "cardId")
		}))), "size"), field(entries, "length"))
	}), func() V {
		return method(entries, "some", fn(func(args ...V) V {
			var vx V = argument(args, 0)
			return or(!truth(field(field(field(vs, "players"), field(vx, "playerId")), "alive")), func() V {
				return !truth(ownedCard(field(field(vs, "players"), field(vx, "playerId")), field(vx, "cardId")))
			})
		}))
	})) {
		return vs
	}
	return triggerCiyou(moveToDeck(vs, entries, end), field(entries, "length"))
}

/** 挽尊先逐人移牌，整批结束才触发一次慈幼；日志不泄露背面牌。 */
func moveToDeck(args ...V) V {
	var vs V = argument(args, 0)
	var entries V = argument(args, 1)
	var end V = argument(args, 2)
	var vnext V = vs
	var cards V = array()
	for _, tmp62 := range items(entries) {
		var tmp63 V = tmp62
		var playerId V = field(tmp63, "playerId")
		var cardId V = field(tmp63, "cardId")

		var vp V = field(field(vnext, "players"), playerId)
		var vc V = ownedCard(vp, cardId)
		_ = method(cards, "push", vc)
		if truth(binary("===", field(field(vs, "skillPrompt"), "type"), "wanzun")) {
			vnext = boardCue(vnext, object(pair{"kind", "seal"}, pair{"pid", playerId}, pair{"source", field(field(vs, "skillPrompt"), "source")}))
		}
		vnext = updatePlayer(vnext, playerId, fn(func(args ...V) V {
			var pl V = argument(args, 0)
			return object(spread{pl}, pair{"hand", method(field(pl, "hand"), "filter", fn(func(args ...V) V {
				var vx V = argument(args, 0)
				return binary("!==", field(vx, "id"), cardId)
			}))}, pair{"equips", method(vObject, "fromEntries", method(method(vObject, "entries", field(pl, "equips")), "filter", fn(func(args ...V) V {
				var tmp64 V = argument(args, 0)
				var vx V = field(tmp64, 1)

				return binary("!==", field(vx, "id"), cardId)
			})))})
		}))
		vnext = pushLog(vnext, concat("", nameOf(vnext, playerId), " 将一张牌背面朝上置于牌堆", choose(binary("===", end, "top"), func() V { return "顶" }, func() V { return "底" }), "。"), "system")
	}
	return object(spread{vnext}, pair{"deck", choose(binary("===", end, "top"), func() V { return array(spread{cards}, spread{field(vnext, "deck")}) }, func() V { return array(spread{field(vnext, "deck")}, spread{cards}) })}, pair{"seq", binary("+", field(vnext, "seq"), float64(1))})
}
func processWanzun(args ...V) V {
	var vs V = argument(args, 0)
	var vnext V = vs
	for truth(binary("===", field(field(vnext, "skillPrompt"), "type"), "wanzun")) {
		var pr V = field(vnext, "skillPrompt")
		var pid V = field(field(pr, "queue"), float64(0))
		if truth(binary("===", pid, undef)) {
			return triggerCiyou(object(spread{vnext}, pair{"phase", "play"}, pair{"skillPrompt", nil}), field(pr, "count"))
		}
		var vp V = field(field(vnext, "players"), pid)
		if truth(or(!truth(field(vp, "alive")), func() V { return !truth(cardCount(vp)) })) {
			vnext = pushLog(object(spread{vnext}, pair{"skillPrompt", object(spread{pr}, pair{"queue", method(field(pr, "queue"), "slice", float64(1))}, pair{"selectedId", nil})}), concat("", nameOf(vnext, pid), " 无牌可置入，跳过【挽尊】。"))
			continue
		}
		if truth(field(vp, "isHuman")) {
			return vnext
		}
		var vc V = field(method(array(spread{realHand(vp)}, spread{equipList(vp)}), "sort", fn(func(args ...V) V {
			var va V = argument(args, 0)
			var vb V = argument(args, 1)
			return binary("-", cheapness(vp, vb, vs), cheapness(vp, va, vs))
		})), float64(0))
		vnext = moveToDeck(vnext, array(object(pair{"playerId", pid}, pair{"cardId", field(vc, "id")})), "bottom")
		vnext = object(spread{vnext}, pair{"skillPrompt", object(spread{pr}, pair{"queue", method(field(pr, "queue"), "slice", float64(1))}, pair{"count", binary("+", field(pr, "count"), float64(1))}, pair{"selectedId", nil})})
	}
	return vnext
}
func ciyouRecipients(args ...V) V {
	var vs V = argument(args, 0)
	var source V = argument(args, 1)
	return array(source, spread{method(seatSequence(vs, source), "filter", fn(func(args ...V) V {
		var vid V = argument(args, 0)
		return binary("<=", field(field(field(vs, "players"), vid), "hp"), field(field(field(vs, "players"), source), "hp"))
	}))})
}
func triggerCiyou(args ...V) V {
	var vs V = argument(args, 0)
	var count V = argument(args, 1)
	var vowner V = method(field(vs, "players"), "find", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return and(field(vp, "alive"), func() V { return ownsMechanic(vp, "redistribute-deck-entries") })
	}))
	if truth(or(or(!truth(vowner), func() V { return !truth(count) }), func() V { return !truth(field(field(vs, "deck"), "length")) })) {
		return vs
	}
	var pr V = object(pair{"type", "ciyou"}, pair{"source", field(vowner, "id")}, pair{"count", count}, pair{"stage", "choose"}, pair{"end", nil}, pair{"cards", array()}, pair{"recipients", ciyouRecipients(vs, field(vowner, "id"))}, pair{"resume", object(pair{"phase", field(vs, "phase")}, pair{"skillPrompt", field(vs, "skillPrompt")})})
	var vnext V = pushLog(object(spread{vs}, pair{"phase", "skill"}, pair{"skillPrompt", pr}), concat("", nameOf(vs, field(vowner, "id")), " 可发动【慈幼】：此次共 ", count, " 张牌置入牌堆。"), "system")
	if truth(field(vowner, "isHuman")) {
		return vnext
	}
	vnext = chooseCiyou(vnext, "bottom")
	var vorder V = field(vnext, "skillPrompt")
	if truth(binary("!==", field(vorder, "type"), "ciyou")) {
		return vnext
	}
	vnext = object(spread{vnext}, pair{"skillPrompt", object(spread{vorder}, pair{"cards", method(array(spread{field(vorder, "cards")}), "sort", fn(func(args ...V) V {
		var va V = argument(args, 0)
		var vb V = argument(args, 1)
		return binary("-", cheapness(vowner, va, vs), cheapness(vowner, vb, vs))
	}))})})
	return finishCiyou(vnext)
}
func chooseCiyou(args ...V) V {
	var vs V = argument(args, 0)
	var end V = argument(args, 1)
	var pr V = field(vs, "skillPrompt")
	if truth(or(binary("!==", field(pr, "type"), "ciyou"), func() V { return binary("!==", field(pr, "stage"), "choose") })) {
		return vs
	}
	if truth(!truth(end)) {
		return pushLog(object(spread{vs}, pair{"phase", field(field(pr, "resume"), "phase")}, pair{"skillPrompt", field(field(pr, "resume"), "skillPrompt")}), concat("", nameOf(vs, field(pr, "source")), " 不发动【慈幼】。"), "system")
	}
	var vn V = method(vMath, "min", field(pr, "count"), field(field(vs, "deck"), "length"))
	var cards V = choose(binary("===", end, "top"), func() V { return method(field(vs, "deck"), "slice", float64(0), vn) }, func() V { return method(method(field(vs, "deck"), "slice", -number(vn)), "reverse") })
	var deck V = choose(binary("===", end, "top"), func() V { return method(field(vs, "deck"), "slice", vn) }, func() V { return method(field(vs, "deck"), "slice", float64(0), -number(vn)) })
	vs = skillActivationCue(vs, field(pr, "source"), "ciyou")
	return pushLog(object(spread{vs}, pair{"deck", deck}, pair{"skillPrompt", object(spread{pr}, pair{"stage", "order"}, pair{"end", end}, pair{"cards", cards})}), concat("", nameOf(vs, field(pr, "source")), " 发动【慈幼】，展示牌堆", choose(binary("===", end, "top"), func() V { return "顶" }, func() V { return "底" }), "的 ", vn, " 张牌：", method(method(cards, "map", fn(func(args ...V) V { return cardLabel(argument(args, 0), vs) })), "join", ""), "。"), "system")
}
func finishCiyou(args ...V) V {
	var vs V = argument(args, 0)
	var pr V = field(vs, "skillPrompt")
	if truth(or(binary("!==", field(pr, "type"), "ciyou"), func() V { return binary("!==", field(pr, "stage"), "order") })) {
		return vs
	}
	var vnext V = vs
	var recipients V = method(field(pr, "recipients"), "filter", fn(func(args ...V) V {
		var vid V = argument(args, 0)
		return field(field(field(vs, "players"), vid), "alive")
	}))
	if truth(!truth(field(recipients, "length"))) {
		return object(spread{vs}, pair{"deck", array(spread{field(pr, "cards")}, spread{field(vs, "deck")})}, pair{"phase", field(field(pr, "resume"), "phase")}, pair{"skillPrompt", field(field(pr, "resume"), "skillPrompt")})
	}
	for _, tmp65 := range items(method(recipients, "entries")) {
		var tmp66 V = tmp65
		var index V = field(tmp66, 0)
		var pid V = field(tmp66, 1)

		vnext = receiveCards(vnext, pid, method(field(pr, "cards"), "filter", fn(func(args ...V) V {
			var v_ V = argument(args, 0)
			_ = v_
			var vi V = argument(args, 1)
			return binary("===", binary("%", vi, field(recipients, "length")), index)
		})))
	}
	_ = method(field(pr, "cards"), "forEach", fn(func(args ...V) V {
		var card V = argument(args, 0)
		var vi V = argument(args, 1)
		var pid V = field(recipients, binary("%", vi, field(recipients, "length")))
		vnext = pushLog(vnext, concat("", nameOf(vnext, pid), " 因【慈幼】获得", cardLabel(card, vs), "。"), "system")
		return undef
	}))
	return object(spread{vnext}, pair{"phase", field(field(pr, "resume"), "phase")}, pair{"skillPrompt", field(field(pr, "resume"), "skillPrompt")}, pair{"seq", binary("+", field(vnext, "seq"), float64(1))})
}
