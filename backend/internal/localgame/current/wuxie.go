package current

/** 结算对应的锦囊牌；非锦囊（或危安弃牌）返回 null */
func trickOf(args ...V) V {
	var pd V = argument(args, 0)
	switch field(pd, "type") {
	case "wuzhong":
		return coalesce(field(pd, "cardKind"), func() V { return "wuzhong" })
	case "ansha":
		return packField(pd, "cardKind", "ansha")
	case "duel":
		return packField(pd, "cardKind", "juedou")
	case "take":
		return choose(field(pd, "context"), func() V { return nil }, func() V { return field(pd, "mode") })
	case "aoe":
		return field(pd, "kind")
	default:
		return nil
	}
}

/** pid 此刻能用的一张无懈（附敌限制锦囊时不能对张啸林的锦囊或以其为目标的锦囊使用） */
func wuxieCard(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var w V = argument(args, 2)
	var vp V = field(field(vs, "players"), pid)
	if truth(!truth(field(vp, "alive"))) {
		return undef
	}
	if truth(wangweiBlocked(vs, pid, field(w, "source"), field(w, "target"))) {
		return undef
	}
	if truth(or(fudiBlocked(vs, pid, field(w, "source"), "wuxie"), func() V { return fudiBlocked(vs, pid, field(w, "target"), "wuxie") })) {
		return undef
	}
	return coalesce(method(playableCards(vs, pid), "find", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return and(binary("===", field(vc, "kind"), "wuxie"), func() V { return !truth(inkHidden(vs, pid, vc)) })
	})), func() V {
		return method(playableCards(vs, pid), "find", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return inkHidden(vs, pid, vc)
		}))
	})
}

/** 锦囊对当前目标生效前，从使用者起按座次询问所有存活角色。
 *  使用者也可抵消自己的锦囊对该目标的效果；群体牌每个目标各建窗口。 */
func startWuxie(args ...V) V {
	var vs V = argument(args, 0)
	var pd V = argument(args, 1)
	var target V = argument(args, 2)
	var vkind V = trickOf(pd)
	if truth(!truth(vkind)) {
		return nil
	}
	var last V = field(field(vs, "table"), binary("-", field(field(vs, "table"), "length"), float64(1)))
	var w V = object(pair{"pd", pd}, pair{"kind", vkind}, pair{"source", field(pd, "source")}, pair{"target", target}, pair{"chain", float64(0)}, pair{"queue", array(field(pd, "source"), spread{seatSequence(vs, field(pd, "source"))})}, pair{"tableSeq", choose(and(and(field(pd, "type") != "aoe" && !truth(field(pd, "multiTarget")), func() V { return last }), func() V { return binary("===", field(last, "from"), field(pd, "source")) }), func() V { return field(last, "seq") }, func() V { return nil })})
	if truth(!truth(method(field(vs, "players"), "some", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return wuxieCard(vs, field(vp, "id"), w)
	})))) {
		return nil
	}
	return stepWuxie(object(spread{vs}, pair{"wuxie", w}, pair{"pending", pd}, pair{"phase", "resolving"}))
}

/** 按座次询问：电脑立即决定，本人弹出询问；一轮无人使用则结束 */
func stepWuxie(args ...V) V {
	var vs V = argument(args, 0)
	var w V = field(vs, "wuxie")
	var queue V = field(w, "queue")
	for truth(field(queue, "length")) {
		var pid V = field(queue, float64(0))
		queue = method(queue, "slice", float64(1))
		var card V = wuxieCard(vs, pid, w)
		if truth(!truth(card)) {
			continue
		}
		if truth(field(field(field(vs, "players"), pid), "isHuman")) {
			return object(spread{vs}, pair{"wuxie", object(spread{w}, pair{"queue", queue})}, pair{"phase", "skill"}, pair{"skillPrompt", object(pair{"type", "wuxie"}, pair{"source", pid})})
		}
		if truth(aiWantsWuxie(vs, pid, w)) {
			var ask V = object(spread{vs}, pair{"wuxie", object(spread{w}, pair{"queue", queue})}, pair{"phase", "skill"}, pair{"skillPrompt", object(pair{"type", "wuxie"}, pair{"source", pid})})
			return choose(and(inkHidden(vs, pid, card), func() V { return !truth(xuewangReady(vs, pid, "wuxie")) }), func() V { return inkTypeReveal(ask, pid, field(card, "id"), "锦囊牌") }, func() V { return playWuxie(ask, pid, field(card, "id")) })
		}
	}
	return finishWuxie(object(spread{vs}, pair{"wuxie", object(spread{w}, pair{"queue", queue})}))
}
func playWuxie(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var cardId V = argument(args, 2)
	var w V = field(vs, "wuxie")
	var card V = playableCard(vs, pid, cardId)
	if truth(!truth(card)) {
		return stepWuxie(vs)
	}
	var snow V = and(inkHidden(vs, pid, card), func() V { return xuewangReady(vs, pid, "wuxie") })
	if truth(and(!truth(snow), func() V {
		return or(inkHidden(vs, pid, card), func() V { return binary("!==", field(card, "kind"), "wuxie") })
	})) {
		return vs
	}
	vs = countCommittedUse(vs, pid)
	var vname V = field(field(cardDefinitions(vs), field(w, "kind")), "name")
	var vnext V = bump(removePlayable(vs, pid, cardId), "cards", pid)
	var helpful V = field(cardEffect(vs, field(w, "kind")), "use") == "draw"
	vnext = observeAiIntent(vnext, pid, array(field(w, "target")), binary("*", choose(helpful, func() V { return float64(0.5) }, func() V { return -number(float64(0.5)) }), choose(binary("%", field(w, "chain"), float64(2)), func() V { return -number(float64(1)) }, func() V { return float64(1) })))
	if truth(snow) {
		vnext = markXuewang(vnext, pid, "wuxie", "使用")
	}
	vnext = huobi(vnext, pid, object(spread{card}, pair{"kind", "wuxie"}))
	vnext = xuewangDraw(vnext, pid, card)
	vnext = recordBuildingUse(vnext, pid, card, cardSource(vs, pid, cardId))
	vnext = object(spread{vnext}, pair{"table", array(spread{field(vnext, "table")}, object(pair{"card", card}, pair{"from", pid}, pair{"fromZone", cardSource(vs, pid, cardId)}, pair{"seq", field(vnext, "seq")}, pair{"note", concat("无懈 → ", choose(binary("%", field(w, "chain"), float64(2)), func() V { return "无懈可击" }, func() V { return vname }), "")}))}, pair{"seq", binary("+", field(vnext, "seq"), float64(1))})
	vnext = recordCardCall(vnext, pid, "wuxie")
	vnext = pushLog(vnext, choose(binary("%", field(w, "chain"), float64(2)), func() V {
		return concat("", nameOf(vnext, pid), " 使用【无懈可击】，抵消了上一张【无懈可击】。")
	}, func() V {
		return concat("", nameOf(vnext, pid), " 使用【无懈可击】，抵消 ", nameOf(vnext, field(w, "source")), " 的【", vname, "】对 ", nameOf(vnext, field(w, "target")), " 的效果。")
	}))
	return object(spread{vnext}, pair{"wuxie", object(spread{w}, pair{"chain", binary("+", field(w, "chain"), float64(1))}, pair{"queue", array(field(w, "source"), spread{seatSequence(vnext, field(w, "source"))})})}, pair{"phase", "resolving"}, pair{"skillPrompt", nil}, pair{"selectedCardId", nil})
}
func finishWuxie(args ...V) V {
	var vs V = argument(args, 0)
	var w V = field(vs, "wuxie")
	var vnext V = object(spread{vs}, pair{"wuxie", nil}, pair{"skillPrompt", nil}, pair{"pending", field(w, "pd")}, pair{"phase", "resolving"})
	if truth(binary("===", binary("%", field(w, "chain"), float64(2)), float64(0))) {
		if truth(binary("===", field(field(w, "pd"), "type"), "aoe")) {
			return stepAoe(object(spread{vnext}, pair{"phase", "play"}), object(spread{field(w, "pd")}, pair{"wx", field(w, "target")}))
		}
		return resolve(object(spread{vnext}, pair{"pending", object(spread{field(w, "pd")}, pair{"wx", true})}))
	}
	if truth(binary("!==", field(w, "tableSeq"), nil)) {
		vnext = object(spread{vnext}, pair{"table", method(field(vnext, "table"), "map", fn(func(args ...V) V {
			var vt V = argument(args, 0)
			return choose(binary("===", field(vt, "seq"), field(w, "tableSeq")), func() V { return object(spread{vt}, pair{"cancelled", true}) }, func() V { return vt })
		}))})
	}
	vnext = pushLog(vnext, concat("", nameOf(vnext, field(w, "source")), " 的【", field(field(cardDefinitions(vs), field(w, "kind")), "name"), "】对 ", nameOf(vnext, field(w, "target")), " 的效果被【无懈可击】抵消。"))
	vnext = addMoment(vnext, float64(1), concat("", who(vnext, field(w, "source")), " 的【", field(field(cardDefinitions(vs), field(w, "kind")), "name"), "】被无懈抵消（目标 ", who(vnext, field(w, "target")), "）"))
	if truth(binary("===", field(field(w, "pd"), "type"), "aoe")) {
		return stepAoe(object(spread{vnext}, pair{"phase", "play"}), object(spread{field(w, "pd")}, pair{"queue", method(field(field(w, "pd"), "queue"), "slice", float64(1))}))
	}
	return object(spread{vnext}, pair{"pending", nil}, pair{"phase", "play"})
}

/** 模拟与自动托管：按电脑规则决定本人的无懈询问 */
func aiWuxieChoice(args ...V) V {
	var vs V = argument(args, 0)
	var pr V = field(vs, "skillPrompt")
	return and(and(!truth(!truth(field(vs, "wuxie"))), func() V { return binary("===", field(pr, "type"), "wuxie") }), func() V { return aiWantsWuxie(vs, field(pr, "source"), field(vs, "wuxie")) })
}

/** 电脑：保护自己或同阵营免受暗杀、决斗、拆桥、顺手；体力 ≤ 2 时抵消对自己的群体锦囊；抵消敌方的无中生有。
 *  被对方反制时，只在这张锦囊会对本方造成伤害时继续反制。 */
func aiWantsWuxie(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	if botKeepsLastHand(vs, pid) {
		return false
	}
	var w V = argument(args, 2)
	if truth(binary("===", binary("%", field(w, "chain"), float64(2)), float64(1))) {
		return false
	}
	var me V = field(field(vs, "players"), pid)
	var friend V = fn(func(args ...V) V {
		var vx V = argument(args, 0)
		return and(!truth(!truth(field(field(field(vs, "players"), vx), "alive"))), func() V { return aiAllied(vs, pid, vx) })
	})
	var want V = false
	if truth(method(array("ansha", "juedou", "chai", "shun"), "includes", field(w, "kind"))) {
		want = and(call(friend, field(w, "target")), func() V { return !truth(call(friend, field(w, "source"))) })
	} else {
		if truth(or(binary("===", field(w, "kind"), "nanman"), func() V { return binary("===", field(w, "kind"), "wanjian") })) {
			want = and(binary("===", field(w, "target"), pid), func() V { return binary("<=", field(me, "hp"), float64(2)) })
		} else {
			if field(cardEffect(vs, field(w, "kind")), "use") == "draw" {
				want = binary("<", aiAttitude(vs, pid, field(w, "target")), -number(float64(0.2)))
			}
		}
	}
	if truth(!truth(want)) {
		return false
	}
	if truth(binary(">", field(w, "chain"), float64(0))) {
		return or(or(or(binary("===", field(w, "kind"), "ansha"), func() V { return binary("===", field(w, "kind"), "juedou") }), func() V { return binary("===", field(w, "kind"), "nanman") }), func() V { return binary("===", field(w, "kind"), "wanjian") })
	}
	return true
}

/* ---------- 鲁迅：活笔、横眉；张啸林：帮主、惧强、附敌 ---------- */
