package current

/** 此牌对该角色是否“看不清”：伸治能看清墨水牌 */
func inkHidden(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vc V = argument(args, 2)
	return and(and(!truth(!truth(field(vc, "ink"))), func() V { return !truth(canReadInk(field(field(vs, "players"), pid))) }), func() V { return !truth(inkRevealed(vs, pid, vc)) })
}
func inkRevealInfo(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var cardOrId V = argument(args, 2)
	var vid V = choose(binary("===", kind(cardOrId), "string"), func() V { return cardOrId }, func() V { return field(cardOrId, "id") })
	var zone V = cardSource(vs, pid, vid)
	if truth(!truth(zone)) {
		return undef
	}
	return method(coalesce(field(vs, "inkReveals"), func() V { return array() }), "find", fn(func(args ...V) V {
		var vr V = argument(args, 0)
		return and(and(binary("===", field(vr, "pid"), pid), func() V { return binary("===", field(vr, "cardId"), vid) }), func() V { return binary("===", coalesce(field(vr, "zone"), func() V { return "hand" }), zone) })
	}))
}
func inkRevealed(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var cardOrId V = argument(args, 2)
	return !truth(!truth(inkRevealInfo(vs, pid, cardOrId)))
}
func cleanInkReveals(args ...V) V {
	var vs V = argument(args, 0)
	var records V = coalesce(field(vs, "inkReveals"), func() V { return array() })
	var keep V = method(records, "filter", fn(func(args ...V) V {
		var vr V = argument(args, 0)
		return binary("===", cardSource(vs, field(vr, "pid"), field(vr, "cardId")), coalesce(field(vr, "zone"), func() V { return "hand" }))
	}))
	return choose(binary("===", field(keep, "length"), field(records, "length")), func() V { return vs }, func() V { return object(spread{vs}, pair{"inkReveals", keep}) })
}

/** 该角色自己看得清的手牌（电脑据此决策） */
func knownHand(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	return method(playableCards(vs, pid), "filter", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return !truth(inkHidden(vs, pid, vc))
	}))
}

/** 受到伤害时揭示手牌中的墨水牌 */
func revealInk(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vp V = field(field(vs, "players"), pid)
	var vn V = field(method(field(vp, "hand"), "filter", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return field(vc, "ink")
	})), "length")
	if truth(!truth(vn)) {
		return vs
	}
	var vnext V = updatePlayer(vs, pid, fn(func(args ...V) V {
		var pl V = argument(args, 0)
		return object(spread{pl}, pair{"hand", method(field(pl, "hand"), "map", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return choose(field(vc, "ink"), func() V { return object(spread{vc}, pair{"ink", false}) }, func() V { return vc })
		}))})
	}))
	return pushLog(vnext, concat("", nameOf(vs, pid), " 受到伤害，揭示了手牌中的 ", vn, " 张墨水牌。"), "system")
}

/** 当前公开窗口允许的普通类型声明，不按隐藏的真实牌名筛选。 */
func ordinaryInkOptions(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vc V = argument(args, 2)
	if truth(or(or(!truth(field(field(field(vs, "players"), pid), "alive")), func() V { return !truth(playableCard(vs, pid, field(vc, "id"))) }), func() V { return !truth(inkHidden(vs, pid, vc)) })) {
		return array()
	}
	if truth(and(and(binary("===", field(vs, "phase"), "play"), func() V { return binary("===", field(vs, "turn"), pid) }), func() V { return !truth(field(vs, "inkCommit")) })) {
		return array("基本牌", "锦囊牌", "装备牌")
	}
	if truth(and(and(binary("===", field(vs, "phase"), "respond"), func() V { return binary("===", pid, call(humanId, vs)) }), func() V { return field(vs, "ask") })) {
		return array("基本牌")
	}
	if truth(and(and(binary("===", field(vs, "phase"), "dying"), func() V { return binary("===", field(field(field(vs, "dying"), "queue"), float64(0)), pid) }), func() V {
		return !truth(method(coalesce(field(field(field(vs, "dying"), "inkTried"), pid), func() V { return array() }), "includes", field(vc, "id")))
	})) {
		return array("基本牌")
	}
	if truth(and(and(binary("===", field(vs, "phase"), "skill"), func() V { return binary("===", field(field(vs, "skillPrompt"), "type"), "wuxie") }), func() V { return binary("===", field(field(vs, "skillPrompt"), "source"), pid) })) {
		return array("锦囊牌")
	}
	return array()
}
func revealInkType(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vc V = argument(args, 2)
	var declaredType V = argument(args, 3)
	var context V = argument(args, 4)
	var zone V = cardSource(vs, pid, field(vc, "id"))
	var vrecord V = object(pair{"pid", pid}, pair{"cardId", field(vc, "id")}, pair{"card", object(spread{vc})}, pair{"zone", zone}, pair{"declaredType", declaredType}, pair{"context", context}, pair{"reason", ""})
	var vnext V = object(spread{vs}, pair{"inkReveals", array(spread{method(coalesce(field(vs, "inkReveals"), func() V { return array() }), "filter", fn(func(args ...V) V {
		var vr V = argument(args, 0)
		return binary("!==", field(vr, "cardId"), field(vc, "id"))
	}))}, vrecord)}, pair{"inkDeclare", nil})
	var matched V = binary("===", field(field(cardDefinitions(vs), field(vc, "kind")), "type"), declaredType)
	vnext = pushLog(vnext, concat("", nameOf(vs, pid), " 声明墨水牌为", declaredType, "，展示", cardLabel(vc, vs), "（", field(field(cardDefinitions(vs), field(vc, "kind")), "type"), "）", choose(matched, func() V { return "，类型相符。" }, func() V { return "，类型不符，视为弃置。" }), ""), "system")
	if truth(!truth(matched)) {
		vnext = removePlayable(vnext, pid, field(vc, "id"))
		vnext = recordMove(object(spread{vnext}, pair{"discard", array(spread{field(vnext, "discard")}, vc)}), object(pair{"reason", "discard"}, pair{"from", object(pair{"pid", pid}, pair{"area", zone})}, pair{"to", object(pair{"area", "discard"})}, pair{"card", vc}))
		if truth(!truth(field(vc, "virtual"))) {
			vnext = queueKatsuragi(vnext, pid, float64(3))
		}
	}
	return object(pair{"state", vnext}, pair{"matched", matched})
}
func revealReason(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vid V = argument(args, 2)
	var reason V = argument(args, 3)
	return object(spread{vs}, pair{"inkReveals", method(coalesce(field(vs, "inkReveals"), func() V { return array() }), "map", fn(func(args ...V) V {
		var vr V = argument(args, 0)
		return choose(and(binary("===", field(vr, "pid"), pid), func() V { return binary("===", field(vr, "cardId"), vid) }), func() V { return object(spread{vr}, pair{"reason", reason}) }, func() V { return vr })
	}))})
}

/** 正式普通猜类。主动只揭示；响应/救援/无懈仍必须匹配实际用途。 */
func inkTypeReveal(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vid V = argument(args, 2)
	var vtype V = argument(args, 3)
	var vc V = playableCard(vs, pid, vid)
	if truth(or(!truth(vc), func() V { return !truth(method(ordinaryInkOptions(vs, pid, vc), "includes", vtype)) })) {
		return vs
	}
	var stay V = choose(binary("===", cardSource(vs, pid, vid), "building"), func() V { return "楼区" }, func() V { return "手牌" })
	var context V = choose(binary("===", field(vs, "phase"), "play"), func() V { return "play" }, func() V {
		return choose(binary("===", field(vs, "phase"), "respond"), func() V { return "respond" }, func() V {
			return choose(binary("===", field(vs, "phase"), "dying"), func() V { return "dying" }, func() V { return "wuxie" })
		})
	})
	if truth(and(binary("===", context, "dying"), func() V { return field(vs, "dying") })) {
		vs = object(spread{vs}, pair{"dying", object(spread{field(vs, "dying")}, pair{"inkTried", object(spread{field(field(vs, "dying"), "inkTried")}, pair{pid, array(spread{coalesce(field(field(field(vs, "dying"), "inkTried"), pid), func() V { return array() })}, vid)})})})
	}
	var vr V = revealInkType(vs, pid, vc, vtype, context)
	var vnext V = field(vr, "state")
	if truth(binary("===", context, "play")) {
		if truth(!truth(field(vr, "matched"))) {
			return object(spread{vnext}, pair{"selectedCardId", nil}, pair{"selectedTargets", array()})
		}
		var u V = cardUsability(vnext, pid, vc)
		var reason V = choose(field(u, "ok"), func() V {
			return concat("已公开，可按【", field(field(cardDefinitions(vs), field(vc, "kind")), "name"), "】正常使用")
		}, func() V { return field(u, "reason") })
		vnext = revealReason(vnext, pid, vid, reason)
		if truth(!truth(field(u, "ok"))) {
			vnext = pushLog(vnext, concat("", nameOf(vs, pid), " 仅揭示", cardLabel(vc, vs), "并留在", stay, "：", reason, "。"), "system")
		}
		return object(spread{vnext}, pair{"selectedCardId", choose(binary("===", pid, call(humanId, vs)), func() V { return vid }, func() V { return field(vnext, "selectedCardId") })}, pair{"selectedTargets", array()})
	}
	if truth(binary("===", context, "respond")) {
		var against V = respondAgainst(vnext)
		var u V = cardUsability(vnext, pid, vc)
		if truth(and(and(and(field(vr, "matched"), func() V { return binary("===", field(vc, "kind"), field(field(vs, "ask"), "need")) }), func() V { return field(u, "ok") }), func() V {
			return or(binary("===", against, nil), func() V { return !truth(fudiBlocked(vnext, pid, against, field(vc, "kind"))) })
		})) {
			return reduce(vnext, object(pair{"type", "RESPOND"}, pair{"cardId", vid}))
		}
		if truth(field(vr, "matched")) {
			vnext = revealReason(vnext, pid, vid, concat("实际为【", field(field(cardDefinitions(vs), field(vc, "kind")), "name"), "】，不能响应本次【", field(field(cardDefinitions(vs), field(field(vs, "ask"), "need")), "name"), "】要求；留在", stay, ""))
		}
		return reduce(pushLog(vnext, concat("", nameOf(vs, pid), " 本次墨水响应未成功", choose(field(vr, "matched"), func() V { return concat("，已揭示牌留在", stay, "") }, func() V { return "" }), "。")), object(pair{"type", "GIVE_UP"}))
	}
	if truth(binary("===", context, "dying")) {
		if truth(and(field(vr, "matched"), func() V {
			return or(binary("===", field(vc, "kind"), "tao"), func() V {
				return and(binary("===", field(vc, "kind"), "jiu"), func() V { return binary("===", field(field(vs, "dying"), "victim"), pid) })
			})
		})) {
			return processDying(useTaoOnDying(vnext, pid, vid))
		}
		if truth(field(vr, "matched")) {
			vnext = revealReason(vnext, pid, vid, concat("实际为【", field(field(cardDefinitions(vs), field(vc, "kind")), "name"), "】，不能用于此次救援；留在", stay, "，可选择另一张牌"))
		}
		return vnext
	}
	var ready V = object(spread{vnext}, pair{"skillPrompt", nil}, pair{"selectedCardId", nil}, pair{"phase", "resolving"})
	if truth(and(and(and(and(field(vr, "matched"), func() V { return binary("===", field(vc, "kind"), "wuxie") }), func() V { return field(vs, "wuxie") }), func() V { return !truth(fudiBlocked(vnext, pid, field(field(vs, "wuxie"), "source"), "wuxie")) }), func() V { return !truth(fudiBlocked(vnext, pid, field(field(vs, "wuxie"), "target"), "wuxie")) })) {
		return playWuxie(ready, pid, vid)
	}
	if truth(field(vr, "matched")) {
		vnext = revealReason(ready, pid, vid, concat("实际为【", field(field(cardDefinitions(vs), field(vc, "kind")), "name"), "】，不能抵消锦囊；留在", stay, ""))
	} else {
		vnext = ready
	}
	return vnext
}

/** 电脑响应：雪王仍按具体牌名转化；普通只猜基本类，成功揭示但用途不符则留手。 */
func aiInkGamble(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	if botKeepsLastHand(vs, pid) {
		return object(pair{"state", vs})
	}
	var need V = argument(args, 2)
	var ink V = method(playableCards(vs, pid), "find", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return inkHidden(vs, pid, vc)
	}))
	if truth(!truth(ink)) {
		return object(pair{"state", vs})
	}
	var stay V = choose(binary("===", cardSource(vs, pid, field(ink, "id")), "building"), func() V { return "楼区" }, func() V { return "手牌" })
	if truth(xuewangReady(vs, pid, need)) {
		return object(pair{"state", markXuewang(vs, pid, need, "打出")}, pair{"card", object(spread{ink}, pair{"kind", need})})
	}
	var lethal V = binary(">=", choose(and(field(vs, "pending"), func() V { return binary("in", "dmg", field(vs, "pending")) }), func() V { return field(field(vs, "pending"), "dmg") }, func() V { return float64(1) }), field(field(field(vs, "players"), pid), "hp"))
	if truth(and(call(shinjiAlive, vs), func() V { return !truth(lethal) })) {
		return object(pair{"state", vs})
	}
	var vr V = revealInkType(vs, pid, ink, "基本牌", "respond")
	if truth(and(field(vr, "matched"), func() V { return binary("===", field(ink, "kind"), need) })) {
		return object(pair{"state", field(vr, "state")}, pair{"card", ink})
	}
	return object(pair{"state", choose(field(vr, "matched"), func() V {
		return revealReason(field(vr, "state"), pid, field(ink, "id"), concat("实际为【", field(field(cardDefinitions(vs), field(ink, "kind")), "name"), "】，不能响应本次要求；留在", stay, ""))
	}, func() V { return field(vr, "state") })})
}

/** 雪王专用：指定具体基本/锦囊牌名，普通三类声明不使用此列表。 */
func inkDeclareOptions(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vc V = argument(args, 2)
	return method(method(method(method(vObject, "keys", cardDefinitions(vs)), "filter", fn(func(args ...V) V {
		var vk V = argument(args, 0)
		return and(and(binary("!==", vk, "shan"), func() V { return binary("!==", vk, "wuxie") }), func() V { return xuewangReady(vs, pid, vk) })
	})), "filter", fn(func(args ...V) V {
		var vk V = argument(args, 0)
		var probe V = object(spread{vc}, pair{"kind", vk}, pair{"ink", false})
		return and(field(cardUsability(vs, pid, probe), "ok"), func() V {
			return or(!truth(field(field(cardDefinitions(vs), vk), "needsTarget")), func() V { return binary(">", field(legalTargets(vs, pid, probe), "length"), float64(0)) })
		})
	})), "map", fn(func(args ...V) V {
		var vkind V = argument(args, 0)
		return object(pair{"kind", vkind}, pair{"xuewang", true})
	}))
}
func inkDeclaredPlay(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var cardId V = argument(args, 2)
	var vkind V = argument(args, 3)
	var targets V = argument(args, 4)
	var vc V = method(field(field(field(vs, "players"), pid), "hand"), "find", fn(func(args ...V) V {
		var vx V = argument(args, 0)
		return binary("===", field(vx, "id"), cardId)
	}))
	if truth(or(or(!truth(vc), func() V { return !truth(inkHidden(vs, pid, vc)) }), func() V { return !truth(xuewangReady(vs, pid, vkind)) })) {
		return vs
	}
	var probe V = object(spread{vc}, pair{"kind", vkind}, pair{"ink", false})
	if truth(!truth(field(cardUsability(vs, pid, probe), "ok"))) {
		return vs
	}
	var needT V = field(field(cardDefinitions(vs), vkind), "needsTarget")
	var legal V = choose(needT, func() V { return legalTargets(vs, pid, probe) }, func() V { return array() })
	var ts V = method(method(coalesce(targets, func() V { return array() }), "filter", fn(func(args ...V) V {
		var vt V = argument(args, 0)
		return method(legal, "includes", vt)
	})), "slice", float64(0), maxTargets(vs, pid, probe))
	if truth(and(needT, func() V { return !truth(field(ts, "length")) })) {
		return vs
	}
	return playAs(markXuewang(vs, pid, vkind, "使用"), pid, vc, vkind, ts, concat("雪王·", field(field(cardDefinitions(vs), vkind), "name"), ""))
}

/** 暂时把一张手牌当作另一种牌名使用，结算后还原实体牌的牌名（雪王只改变这一次使用） */
func playAs(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vc V = argument(args, 2)
	var vkind V = argument(args, 3)
	var ts V = argument(args, 4)
	var tag V = argument(args, 5)
	var vnext V = updatePlayer(vs, pid, fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"hand", method(field(vp, "hand"), "map", fn(func(args ...V) V {
			var vx V = argument(args, 0)
			return choose(binary("===", field(vx, "id"), field(vc, "id")), func() V { return object(spread{vx}, pair{"kind", vkind}, pair{"ink", false}) }, func() V { return vx })
		}))})
	}))
	var vout V = humanOrAiPlay(vnext, pid, field(vc, "id"), choose(field(field(cardDefinitions(vs), vkind), "needsTarget"), func() V { return ts }, func() V { return undef }))
	var fix V = fn(func(args ...V) V {
		var vx V = argument(args, 0)
		return choose(binary("===", field(vx, "id"), field(vc, "id")), func() V { return object(spread{vx}, pair{"kind", field(vc, "kind")}) }, func() V { return vx })
	})
	return tagTable(object(spread{vout}, pair{"discard", method(field(vout, "discard"), "map", fix)}, pair{"deck", method(field(vout, "deck"), "map", fix)}, pair{"players", method(field(vout, "players"), "map", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"hand", method(field(vp, "hand"), "map", fix)}, pair{"equips", method(vObject, "fromEntries", method(method(vObject, "entries", field(vp, "equips")), "map", fn(func(args ...V) V {
			var tmp79 V = argument(args, 0)
			var vk V = field(tmp79, 0)
			var vv V = field(tmp79, 1)

			return array(vk, and(vv, func() V { return call(fix, vv) }))
		})))})
	}))}, pair{"table", method(field(vout, "table"), "map", fn(func(args ...V) V {
		var vt V = argument(args, 0)
		return choose(binary("===", field(field(vt, "card"), "id"), field(vc, "id")), func() V { return object(spread{vt}, pair{"card", call(fix, field(vt, "card"))}) }, func() V { return vt })
	}))}), field(vc, "id"), tag)
}

/** 在公共区这张牌的标签前加注（如“雪王·杀”） */
func tagTable(args ...V) V {
	var vs V = argument(args, 0)
	var cardId V = argument(args, 1)
	var tag V = argument(args, 2)
	return object(spread{vs}, pair{"table", method(field(vs, "table"), "map", fn(func(args ...V) V {
		var vt V = argument(args, 0)
		return choose(and(binary("===", field(field(vt, "card"), "id"), cardId), func() V { return !truth(method(field(vt, "note"), "startsWith", tag)) }), func() V {
			return object(spread{vt}, pair{"note", method(concat("", tag, " ", field(vt, "note"), ""), "trim")})
		}, func() V { return vt })
	}))})
}

/* ---------- 淳平：雪王、紧缚、雄㚖 ---------- */

/** 雪王：淳平手里有看不清的墨水牌，且本局还没把墨水牌当作过这个牌名（只限基本牌与锦囊牌） */
func xuewangReady(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vkind V = argument(args, 2)
	var vp V = field(field(vs, "players"), pid)
	if truth(or(or(!ownsMechanic(vp, "ink-conversion"), func() V { return !truth(field(vp, "alive")) }), func() V { return binary("===", field(field(cardDefinitions(vs), vkind), "type"), "装备牌") })) {
		return false
	}
	return and(!truth(method(coalesce(field(vp, "xuewang"), func() V { return array() }), "includes", vkind)), func() V {
		return method(field(vp, "hand"), "some", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return inkHidden(vs, pid, vc)
		}))
	})
}
func markXuewang(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vkind V = argument(args, 2)
	var verb V = argument(args, 3)
	var vnext V = updatePlayer(vs, pid, fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"xuewang", array(spread{coalesce(field(vp, "xuewang"), func() V { return array() })}, vkind)})
	}))
	vnext = skillActivationCue(vnext, pid, "xuewang")
	return pushLog(vnext, concat("", nameOf(vs, pid), " 发动【雪王】，将一张墨水牌当作【", field(field(cardDefinitions(vs), vkind), "name"), "】", verb, "（本局已用 ", field(coalesce(field(field(field(vnext, "players"), pid), "xuewang"), func() V { return array() }), "length"), "/12 种牌名）。"), "system")
}

/** 雪王后半句：其他角色使用或打出墨水牌（声明相符）时，淳平摸一张牌 */
func xuewangDraw(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var card V = argument(args, 2)
	if truth(and(!truth(field(card, "ink")), func() V { return !truth(field(card, "wasInk")) })) {
		return vs
	}
	var vnext V = queuePackage(vs, "ink.played", pid)
	for _, tmp80 := range items(field(vs, "players")) {
		var vp V = tmp80
		if truth(or(or((!ownsMechanic(vp, "ink-conversion") || len(items(field(field(findPack(field(field(vp, "packSheet"), "skills"), field(field(field(vp, "packSheet"), "capabilities"), "ink-conversion")), "program"), "triggers"))) > 0), func() V { return !truth(field(vp, "alive")) }), func() V { return binary("===", field(vp, "id"), pid) })) {
			continue
		}
		vnext = skillActivationCue(vnext, field(vp, "id"), "xuewang")
		vnext = pushLog(draw(vnext, field(vp, "id"), float64(1)), concat("", nameOf(vnext, field(vp, "id")), " 的【雪王】：", nameOf(vnext, pid), " 使用或打出了墨水牌，摸一张牌。"), "system")
	}
	return vnext
}
func jinfuUsability(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vp V = field(field(vs, "players"), pid)
	if truth(!ownsMechanic(vp, "exchange-ink")) {
		return object(pair{"ok", false}, pair{"reason", "没有此技能"})
	}
	if truth(or(binary("!==", field(vs, "turn"), pid), func() V { return binary("!==", field(vs, "phase"), "play") })) {
		return object(pair{"ok", false}, pair{"reason", "只能在出牌阶段发动"})
	}
	if truth(field(vp, "jinfuUsed")) {
		return object(pair{"ok", false}, pair{"reason", "本回合已发动过【紧缚】"})
	}
	if truth(!truth(field(realHand(vp), "length"))) {
		return object(pair{"ok", false}, pair{"reason", "没有手牌"})
	}
	return object(pair{"ok", true})
}

/** 紧缚：一至两张手牌变为墨水牌洗入牌堆，然后 1. 从牌堆获得两张墨水牌（不足则有几张拿几张）或 2. 摸两张牌 */
func doJinfu(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vids V = argument(args, 2)
	var option V = argument(args, 3)
	var cards V = method(method(realHand(field(field(vs, "players"), pid)), "filter", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return method(vids, "includes", field(vc, "id"))
	})), "slice", float64(0), float64(2))
	if truth(!truth(field(cards, "length"))) {
		return vs
	}
	var vnext V = updatePlayer(vs, pid, fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"jinfuUsed", true}, pair{"hand", method(field(vp, "hand"), "filter", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return !truth(method(cards, "some", fn(func(args ...V) V {
				var vx V = argument(args, 0)
				return binary("===", field(vx, "id"), field(vc, "id"))
			})))
		}))})
	}))
	var deck V = array(spread{field(vnext, "deck")})
	var rng V = field(vnext, "rng")
	for _, tmp81 := range items(cards) {
		var vc V = tmp81
		var vr V = nextRng(rng)
		rng = field(vr, "seed")
		_ = method(deck, "splice", method(vMath, "floor", binary("*", field(vr, "value"), binary("+", field(deck, "length"), float64(1)))), float64(0), object(spread{vc}, pair{"ink", true}, pair{"wasInk", undef}))
	}
	vnext = skillActivationCue(vnext, pid, "jinfu")
	vnext = pushLog(object(spread{vnext}, pair{"deck", deck}, pair{"rng", rng}, pair{"skillPrompt", nil}, pair{"phase", "play"}), concat("", nameOf(vs, pid), " 发动【紧缚】，将 ", field(cards, "length"), " 张手牌变为墨水牌洗入牌堆，", choose(binary("===", option, float64(1)), func() V { return "从牌堆中获得墨水牌" }, func() V { return "摸两张牌" }), "。"), "system")
	if truth(binary("===", option, float64(2))) {
		return draw(vnext, pid, float64(2))
	}
	var got V = method(method(field(vnext, "deck"), "filter", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return field(vc, "ink")
	})), "slice", float64(0), float64(2))
	vnext = object(spread{vnext}, pair{"deck", method(field(vnext, "deck"), "filter", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return !truth(method(got, "some", fn(func(args ...V) V {
			var g V = argument(args, 0)
			return binary("===", field(g, "id"), field(vc, "id"))
		})))
	}))})
	vnext = receiveCards(vnext, pid, got)
	for _, tmp82 := range items(got) {
		var g V = tmp82
		vnext = recordMove(vnext, object(pair{"card", g}, pair{"from", object(pair{"area", "deck"})}, pair{"to", object(pair{"area", "hand"}, pair{"pid", pid})}, pair{"reason", "draw"}))
	}
	return pushLog(vnext, concat("", nameOf(vs, pid), " 从牌堆中获得 ", field(got, "length"), " 张墨水牌。"))
}
func xiongboUsability(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vp V = field(field(vs, "players"), pid)
	if truth(!ownsMechanic(vp, "end-deck-poison")) {
		return object(pair{"ok", false}, pair{"reason", "没有此技能"})
	}
	if truth(field(vp, "xiongboUsed")) {
		return object(pair{"ok", false}, pair{"reason", "限定技，本局已发动"})
	}
	if truth(or(binary("!==", field(vs, "turn"), pid), func() V { return binary("!==", field(vs, "phase"), "play") })) {
		return object(pair{"ok", false}, pair{"reason", "只能在出牌阶段发动"})
	}
	return object(pair{"ok", true})
}

/** 雄㚖：每名角色回合结束时，牌堆中每张墨水牌各污染一张其他牌（随机，按张数翻倍） */
func xiongboSpread(args ...V) V {
	var vs V = argument(args, 0)
	vs = boardCue(vs, object(pair{"kind", "ink"}, pair{"pid", field(vs, "xiongbo")}))
	var vk V = field(method(field(vs, "deck"), "filter", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return field(vc, "ink")
	})), "length")
	var clean V = method(method(field(vs, "deck"), "filter", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return !truth(field(vc, "ink"))
	})), "map", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return field(vc, "id")
	}))
	var vn V = method(vMath, "min", vk, field(clean, "length"))
	if truth(!truth(vn)) {
		return vs
	}
	var sh V = shuffle(clean, field(vs, "rng"))
	var pick V = call(vSet, method(field(sh, "out"), "slice", float64(0), vn))
	var vnext V = object(spread{vs}, pair{"rng", field(sh, "seed")}, pair{"deck", method(field(vs, "deck"), "map", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return choose(method(pick, "has", field(vc, "id")), func() V { return object(spread{vc}, pair{"ink", true}) }, func() V { return vc })
	}))})
	vnext = skillActivationCue(vnext, field(vs, "xiongbo"), "xiongbo")
	return pushLog(vnext, concat("【雄㚖】牌堆中的 ", vk, " 张墨水牌各污染一张牌，牌堆里现有 ", binary("+", vk, vn), " 张墨水牌。"), "system")
}
func huomoUsability(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vp V = field(field(vs, "players"), pid)
	if truth(!ownsMechanic(vp, "use-other-ink")) {
		return object(pair{"ok", false}, pair{"reason", "没有此技能"})
	}
	if truth(or(binary("!==", field(vs, "turn"), pid), func() V { return binary("!==", field(vs, "phase"), "play") })) {
		return object(pair{"ok", false}, pair{"reason", "只能在出牌阶段发动"})
	}
	if truth(field(vp, "huomoPlay")) {
		return object(pair{"ok", false}, pair{"reason", "本回合出牌阶段已发动过【活墨】"})
	}
	if truth(binary("<=", field(vp, "hp"), float64(0))) {
		return object(pair{"ok", false}, pair{"reason", "体力为 0，无法观看牌"})
	}
	return object(pair{"ok", true})
}

/** 起笔：按玩家调换后的顺序重排牌堆顶 */
func reorderTop(args ...V) V {
	var vs V = argument(args, 0)
	var vorder V = argument(args, 1)
	if truth(!truth(field(vorder, "length"))) {
		return vs
	}
	var top V = method(method(vorder, "map", fn(func(args ...V) V {
		var vid V = argument(args, 0)
		return method(field(vs, "deck"), "find", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return binary("===", field(vc, "id"), vid)
		}))
	})), "filter", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return !truth(!truth(vc))
	}))
	if truth(binary("!==", field(top, "length"), field(vorder, "length"))) {
		return vs
	}
	var rest V = method(field(vs, "deck"), "filter", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return !truth(method(vorder, "includes", field(vc, "id")))
	}))
	return object(spread{vs}, pair{"deck", array(spread{top}, spread{rest})})
}

/** 活墨：目标手牌中伸治此刻能使用的墨水牌（不限距离与次数） */
func huomoTakeable(args ...V) V {
	var vs V = argument(args, 0)
	var source V = argument(args, 1)
	var target V = argument(args, 2)
	return method(realHand(field(field(vs, "players"), target)), "filter", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		if truth(!truth(field(vc, "ink"))) {
			return false
		}
		var probe V = object(spread{vs}, pair{"phase", "play"}, pair{"skillPrompt", nil}, pair{"huomoFree", field(vc, "id")}, pair{"players", method(field(vs, "players"), "map", fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return choose(binary("===", field(vp, "id"), source), func() V { return object(spread{vp}, pair{"hand", array(spread{field(vp, "hand")}, vc)}) }, func() V { return vp })
		}))})
		if truth(or(!truth(field(cardUsability(probe, source, vc), "ok")), func() V { return binary("===", field(vc, "kind"), "shan") })) {
			return false
		}
		return or(!truth(field(field(cardDefinitions(vs), field(vc, "kind")), "needsTarget")), func() V { return binary(">", field(legalTargets(probe, source, vc), "length"), float64(0)) })
	}))
}

/** 活墨：取来目标的一张墨水牌由伸治使用（不限距离与次数）；需要目标的，本人须当场选目标 */
func huomoUse(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var target V = argument(args, 2)
	var cardId V = argument(args, 3)
	var vc V = method(huomoTakeable(vs, pid, target), "find", fn(func(args ...V) V {
		var vx V = argument(args, 0)
		return binary("===", field(vx, "id"), cardId)
	}))
	if truth(!truth(vc)) {
		return vs
	}
	var vnext V = updatePlayer(observeAiIntent(vs, pid, array(target), float64(0.5)), target, fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"hand", method(field(vp, "hand"), "filter", fn(func(args ...V) V {
			var vx V = argument(args, 0)
			return binary("!==", field(vx, "id"), field(vc, "id"))
		}))})
	}))
	vnext = receiveCards(vnext, pid, array(vc))
	vnext = skillActivationCue(vnext, pid, "huomo")
	vnext = pushLog(object(spread{vnext}, pair{"huomoFree", field(vc, "id")}), concat("", nameOf(vs, pid), " 发动【活墨】，查看 ", nameOf(vs, target), " 的手牌，使用其中的墨水牌", cardLabel(vc, vs), "。"), "system")
	if truth(!truth(field(field(cardDefinitions(vs), field(vc, "kind")), "needsTarget"))) {
		return object(spread{humanOrAiPlay(vnext, pid, field(vc, "id"))}, pair{"huomoFree", nil})
	}
	if truth(field(field(field(vnext, "players"), pid), "isHuman")) {
		return object(spread{vnext}, pair{"selectedCardId", field(vc, "id")}, pair{"selectedTargets", array()}, pair{"inkCommit", field(vc, "id")})
	}
	var legal V = legalTargets(vnext, pid, vc)
	var foes V = call(vSet, method(aiEnemies(vnext, field(field(vnext, "players"), pid)), "map", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return field(vp, "id")
	})))
	var ordered V = method(array(spread{legal}), "sort", fn(func(args ...V) V {
		var va V = argument(args, 0)
		var vb V = argument(args, 1)
		return aiCompareTargets(vnext, pid, field(field(vnext, "players"), va), field(field(vnext, "players"), vb))
	}))
	var vt V = coalesce(method(ordered, "find", fn(func(args ...V) V {
		var vid V = argument(args, 0)
		return method(foes, "has", vid)
	})), func() V { return field(ordered, float64(0)) })
	return object(spread{humanOrAiPlay(vnext, pid, field(vc, "id"), array(vt))}, pair{"huomoFree", nil})
}

/** 电脑活墨：找敌人手里能拿来对付敌人的墨水牌 */
func aiHuomoPlay(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var me V = field(field(vs, "players"), pid)
	var rank V = object(pair{"ansha", float64(0)}, pair{"sha", float64(1)}, pair{"juedou", float64(2)}, pair{"chai", float64(3)}, pair{"shun", float64(4)}, pair{"tao", float64(5)}, pair{"wuzhong", float64(6)})
	var best V = nil
	for _, tmp83 := range items(aiEnemies(vs, me)) {
		var vp V = tmp83
		for _, tmp84 := range items(huomoTakeable(vs, pid, field(vp, "id"))) {
			var vc V = tmp84
			if truth(and(binary("===", field(vc, "kind"), "tao"), func() V { return binary(">=", field(me, "hp"), field(me, "maxHp")) })) {
				continue
			}
			if truth(or(!truth(best), func() V {
				return binary("<", coalesce(field(rank, field(vc, "kind")), func() V { return float64(9) }), coalesce(field(rank, field(field(best, "c"), "kind")), func() V { return float64(9) }))
			})) {
				best = object(pair{"t", field(vp, "id")}, pair{"c", vc})
			}
		}
	}
	return choose(best, func() V { return huomoUse(vs, pid, field(best, "t"), field(field(best, "c"), "id")) }, func() V { return vs })
}

/** 起笔可选的牌：目标的手牌 + 牌堆顶 x 张（x 为伸治的体力值） */
func huomoPool(args ...V) V {
	var vs V = argument(args, 0)
	var source V = argument(args, 1)
	var target V = argument(args, 2)
	var vx V = method(vMath, "max", float64(0), field(field(field(vs, "players"), source), "hp"))
	return array(spread{realHand(field(field(vs, "players"), target))}, spread{method(field(vs, "deck"), "slice", float64(0), vx)})
}
func pollute(args ...V) V {
	var vs V = argument(args, 0)
	var source V = argument(args, 1)
	var target V = argument(args, 2)
	var vids V = argument(args, 3)
	var vx V = method(vMath, "max", float64(0), field(field(field(vs, "players"), source), "hp"))
	var pool V = call(vSet, method(huomoPool(vs, source, target), "map", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return field(vc, "id")
	})))
	var pick V = call(vSet, method(method(vids, "filter", fn(func(args ...V) V {
		var vid V = argument(args, 0)
		return method(pool, "has", vid)
	})), "slice", float64(0), vx))
	var mark V = fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return choose(method(pick, "has", field(vc, "id")), func() V { return object(spread{vc}, pair{"ink", true}) }, func() V { return vc })
	})
	var targeted V = method(field(field(field(vs, "players"), target), "hand"), "some", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return method(pick, "has", field(vc, "id"))
	}))
	var vnext V = updatePlayer(choose(targeted, func() V { return observeAiIntent(vs, source, array(target), float64(0.75)) }, func() V { return vs }), target, fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"hand", method(field(vp, "hand"), "map", mark)})
	}))
	vnext = object(spread{vnext}, pair{"deck", method(field(vnext, "deck"), "map", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		var vi V = argument(args, 1)
		return choose(binary("<", vi, vx), func() V { return call(mark, vc) }, func() V { return vc })
	}))})
	var inHand V = field(method(field(field(field(vs, "players"), target), "hand"), "filter", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return method(pick, "has", field(vc, "id"))
	})), "length")
	var onDeck V = binary("-", field(pick, "size"), inHand)
	vnext = object(spread{vnext}, pair{"aim", object(pair{"source", source}, pair{"target", target}, pair{"key", field(vnext, "seq")})}, pair{"seq", binary("+", field(vnext, "seq"), float64(1))})
	vnext = skillActivationCue(vnext, source, "qibi")
	return pushLog(vnext, concat("", nameOf(vs, source), " 发动【起笔】，观看 ", nameOf(vs, target), " 的手牌与牌堆顶 ", vx, " 张牌，污染了", choose(inHand, func() V { return concat(" ", nameOf(vs, target), " 的 ", inHand, " 张手牌") }, func() V { return "" }), "", choose(and(inHand, func() V { return onDeck }), func() V { return "和" }, func() V { return "" }), "", choose(onDeck, func() V { return concat(" 牌堆顶的 ", onDeck, " 张牌") }, func() V { return "" }), "", choose(field(pick, "size"), func() V { return "" }, func() V { return " 0 张牌" }), "。"), "system")
}

/** 电脑活墨：挑手牌最多的敌人，优先污染其桃、闪、杀 */
func aiHuomo(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var me V = field(field(vs, "players"), pid)
	var vx V = method(vMath, "max", float64(0), field(me, "hp"))
	var foe V = field(method(method(aiEnemies(vs, me), "filter", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return method(realHand(vp), "some", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return !truth(field(vc, "ink"))
		}))
	})), "sort", fn(func(args ...V) V {
		var va V = argument(args, 0)
		var vb V = argument(args, 1)
		return binary("-", field(realHand(vb), "length"), field(realHand(va), "length"))
	})), float64(0))
	if truth(or(!truth(foe), func() V { return !truth(vx) })) {
		return vs
	}
	var rank V = object(pair{"tao", float64(0)}, pair{"shan", float64(1)}, pair{"sha", float64(2)}, pair{"jiu", float64(3)}, pair{"wuzhong", float64(4)})
	var vpicks V = method(method(method(method(realHand(foe), "filter", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return !truth(field(vc, "ink"))
	})), "sort", fn(func(args ...V) V {
		var va V = argument(args, 0)
		var vb V = argument(args, 1)
		return binary("-", coalesce(field(rank, field(va, "kind")), func() V { return float64(5) }), coalesce(field(rank, field(vb, "kind")), func() V { return float64(5) }))
	})), "slice", float64(0), vx), "map", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return field(vc, "id")
	}))
	return pollute(vs, pid, field(foe, "id"), vpicks)
}

/** 达奋：其他角色非因使用或打出而弃置墨水牌时失去 1 点体力；进入弃牌堆与公共区的牌都洗去墨水 */
func dafen(args ...V) V {
	var prev V = argument(args, 0)
	var vnext V = argument(args, 1)
	var inky V = fn(func(args ...V) V {
		var cs V = argument(args, 0)
		return method(cs, "some", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return or(field(vc, "ink"), func() V { return field(vc, "wasInk") })
		}))
	})
	if truth(and(!truth(call(inky, field(vnext, "discard"))), func() V {
		return !truth(method(field(vnext, "table"), "some", fn(func(args ...V) V {
			var vt V = argument(args, 0)
			return or(field(field(vt, "card"), "ink"), func() V { return field(field(vt, "card"), "wasInk") })
		})))
	})) {
		return vnext
	}
	var vout V = packageInkDiscards(prev, vnext)
	if truth(and(call(shinjiAlive, vnext), func() V { return binary("!==", field(vnext, "discard"), field(prev, "discard")) })) {
		var shinji V = field(method(field(vout, "players"), "find", fn(func(args ...V) V {
			var vx V = argument(args, 0)
			return ownsMechanic(vx, "ink-discard-loss")
		})), "id")
		announced := false
		var before V = call(vSet, method(field(prev, "discard"), "map", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return field(vc, "id")
		})))
		for _, tmp85 := range items(field(prev, "players")) {
			var vp V = tmp85
			if truth(or(ownsMechanic(vp, "ink-discard-loss"), func() V { return !truth(field(field(field(vnext, "players"), field(vp, "id")), "alive")) })) {
				continue
			}
			var ink V = call(vSet, method(method(array(spread{field(vp, "hand")}, spread{coalesce(field(vp, "buildings"), func() V { return array() })}), "filter", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return field(vc, "ink")
			})), "map", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return field(vc, "id")
			})))
			var vn V = field(method(field(vnext, "discard"), "filter", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return and(and(field(vc, "ink"), func() V { return method(ink, "has", field(vc, "id")) }), func() V { return !truth(method(before, "has", field(vc, "id"))) })
			})), "length")
			if truth(!truth(vn)) {
				continue
			}
			vout = object(spread{vout}, pair{"discard", method(field(vout, "discard"), "map", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return choose(or(field(vc, "ink"), func() V { return field(vc, "wasInk") }), func() V { return object(spread{vc}, pair{"ink", false}, pair{"wasInk", undef}) }, func() V { return vc })
			}))})
			vout = updatePlayer(vout, field(vp, "id"), fn(func(args ...V) V {
				var pl V = argument(args, 0)
				return object(spread{pl}, pair{"hp", binary("-", field(pl, "hp"), vn)})
			}), "达奋")
			if !announced {
				vout = skillActivationCue(vout, shinji, "dafen")
				announced = true
			}
			vout = pushLog(vout, concat("伸治的【达奋】：", nameOf(vout, field(vp, "id")), " 弃置了 ", vn, " 张墨水牌，失去 ", vn, " 点体力（", method(vMath, "max", float64(0), field(field(field(vout, "players"), field(vp, "id")), "hp")), "/", field(field(field(vout, "players"), field(vp, "id")), "maxHp"), "）。"), "hurt")
			vout = healthLossFx(vout, field(vp, "id"), vn, "cost", undef)
			if truth(and(binary("<=", field(field(field(vout, "players"), field(vp, "id")), "hp"), float64(0)), func() V { return binary("!==", field(vout, "phase"), "over") })) {
				if truth(binary("===", field(vout, "mode"), "demo6")) {
					vout = kill(vout, field(vp, "id"), shinji)
				} else {
					var n2 V = field(field(vout, "players"), "length")
					var queue V = method(method(vArray, "from", object(pair{"length", n2}), fn(func(args ...V) V {
						var v_ V = argument(args, 0)
						_ = v_
						var vi V = argument(args, 1)
						return binary("%", binary("+", field(vout, "turn"), vi), n2)
					})), "filter", fn(func(args ...V) V {
						var vi V = argument(args, 0)
						return field(field(field(vout, "players"), vi), "alive")
					}))
					var parent V = field(vout, "dying")
					var dying V = choose(binary("===", field(parent, "victim"), field(vp, "id")), func() V { return parent }, func() V {
						return object(pair{"victim", field(vp, "id")}, pair{"source", shinji}, pair{"hpLossOnly", true}, pair{"queue", queue})
					})
					var dyingStack V = choose(and(parent, func() V { return binary("!==", field(parent, "victim"), field(vp, "id")) }), func() V {
						return array(spread{coalesce(field(vout, "dyingStack"), func() V { return array() })}, parent)
					}, func() V { return field(vout, "dyingStack") })
					vout = processDying(object(spread{vout}, pair{"dying", dying}, pair{"dyingStack", dyingStack}, pair{"phase", "dying"}))
				}
			}
		}
	}
	var strip V = fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return choose(or(field(vc, "ink"), func() V { return field(vc, "wasInk") }), func() V { return object(spread{vc}, pair{"ink", false}, pair{"wasInk", undef}) }, func() V { return vc })
	})
	return object(spread{vout}, pair{"discard", method(field(vout, "discard"), "map", strip)}, pair{"table", method(field(vout, "table"), "map", fn(func(args ...V) V {
		var vt V = argument(args, 0)
		return choose(or(field(field(vt, "card"), "ink"), func() V { return field(field(vt, "card"), "wasInk") }), func() V { return object(spread{vt}, pair{"card", call(strip, field(vt, "card"))}) }, func() V { return vt })
	}))})
}

/* ---------- 【无懈可击】 ---------- */
