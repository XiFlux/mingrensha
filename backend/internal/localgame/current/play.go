package current

func humanOrAiPlay(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var cardId V = argument(args, 2)
	var chosen V = argument(args, 3)
	var juntong V = argument(args, 4)
	if missing(juntong) {
		juntong = false
	}
	var v_as V = argument(args, 5)
	_ = v_as
	if truth(juntong) {
		return playJuntong(vs, pid, cardId, coalesce(chosen, func() V { return array() }))
	}
	if truth(guiluActive(vs, pid)) {
		return playConverted(vs, pid, cardId, "juedou", field(chosen, float64(0)))
	}
	return humanOrAiPlayRaw(vs, pid, cardId, chosen)
}
func humanOrAiPlayRaw(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var cardId V = argument(args, 2)
	var chosen V = argument(args, 3)
	var real V = playableCard(vs, pid, cardId)
	if truth(or(!truth(real), func() V { return inkHidden(vs, pid, real) })) {
		return vs
	}
	if truth(binary("===", field(real, "kind"), "ansha")) {
		var played V = playAnsha(vs, pid, cardId, coalesce(chosen, func() V { return array() }))
		if truth(or(or(or(binary("===", played, vs), func() V { return !truth(real) }), func() V { return !ownsMechanic(field(field(vs, "players"), pid), "alliance-mark") }), func() V { return binary("!==", field(field(played, "pending"), "type"), "ansha") })) {
			return played
		}
		return startAllyTargets(played, pid, object(spread{real}, pair{"kind", "ansha"}), array(field(field(played, "pending"), "target")), field(played, "pending"))
	}
	var target V = field(chosen, float64(0))
	var vc V = playableCard(vs, pid, cardId)
	var vnext V = directPlay(vs, pid, cardId, target)
	if truth(or(or(or(or(binary("===", vnext, vs), func() V { return !truth(vc) }), func() V { return !ownsMechanic(field(field(vs, "players"), pid), "alliance-mark") }), func() V { return !truth(field(vnext, "pending")) }), func() V { return field(field(cardDefinitions(vs), field(vc, "kind")), "equip") })) {
		return vnext
	}
	var pd V = field(vnext, "pending")
	var targets V = choose(binary("===", field(pd, "type"), "aoe"), func() V { return field(pd, "queue") }, func() V {
		return choose(and(binary("in", "target", pd), func() V { return binary("!==", field(pd, "target"), undef) }), func() V { return array(field(pd, "target")) }, func() V { return array(pid) })
	})
	return startAllyTargets(vnext, pid, vc, targets, pd)
}
func directPlay(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var cardId V = argument(args, 2)
	var target V = argument(args, 3)
	var vc V = playableCard(vs, pid, cardId)
	if truth(or(!truth(vc), func() V { return !truth(field(cardUsability(vs, pid, vc), "ok")) })) {
		return vs
	}
	var who V = nameOf(vs, pid)
	effect := cardEffect(vs, field(vc, "kind"))
	switch field(effect, "use") {
	case "attack":
		{
			if truth(or(binary("===", target, undef), func() V { return !truth(method(legalTargets(vs, pid, vc), "includes", target)) })) {
				return vs
			}
			var dmg V = binary("+", field(effect, "amount"), or(field(field(field(vs, "players"), pid), "drunk"), func() V { return float64(0) }))
			var vnext V = pushLog(vs, concat("", who, " 对 ", nameOf(vs, target), " 使用【杀】", choose(binary(">", dmg, float64(1)), func() V { return "（酒）" }, func() V { return "" }), "。"))
			vnext = updatePlayer(vnext, pid, fn(func(args ...V) V {
				var vp V = argument(args, 0)
				return object(spread{vp}, pair{"drunk", float64(0)})
			}))
			vnext = object(spread{vnext}, pair{"shaUsed", choose(hengmeiUnlimited(vs, pid, vc), func() V { return field(vs, "shaUsed") }, func() V { return true })}, pair{"shaTimes", choose(hengmeiUnlimited(vs, pid, vc), func() V { return field(vs, "shaTimes") }, func() V {
				return binary("+", coalesce(field(vs, "shaTimes"), func() V { return float64(0) }), float64(1))
			})}, pair{"aim", object(pair{"source", pid}, pair{"target", target}, pair{"key", field(vnext, "seq")})})
			if historyBonus(field(field(vs, "players"), pid), "slashUses", 1) > 0 && !truth(hengmeiUnlimited(vs, pid, vc)) && number(field(vnext, "shaTimes")) == number(shaLimit(vs, pid)) {
				vnext = modifierCue(vnext, pid, nil, "slashUses", "luanquan")
			}
			return playCard(vnext, pid, field(vc, "id"), object(pair{"type", "sha"}, pair{"source", pid}, pair{"target", target}, pair{"dmg", dmg}, pair{"black", !truth(isRed(field(vc, "suit")))}), concat("→ ", nameOf(vs, target), ""))
		}
	case "drink":
		{
			var vnext V = choose(hengmeiUnlimited(vs, pid, vc), func() V { return vs }, func() V {
				return updatePlayer(vs, pid, fn(func(args ...V) V {
					var vp V = argument(args, 0)
					return object(spread{vp}, pair{"jiuUsed", true})
				}))
			})
			return playCard(vnext, pid, field(vc, "id"), object(pair{"type", "jiu"}, pair{"cardKind", field(vc, "kind")}, pair{"source", pid}), "")
		}
	case "duel":

		fallthrough
	case "discardTarget":

		fallthrough
	case "steal":
		{
			if truth(or(binary("===", target, undef), func() V { return !truth(method(legalTargets(vs, pid, vc), "includes", target)) })) {
				return vs
			}
			var vnext V = pushLog(vs, concat("", who, " 对 ", nameOf(vs, target), " 使用", cardLabel(vc, vs), "。"))
			vnext = object(spread{vnext}, pair{"aim", object(pair{"source", pid}, pair{"target", target}, pair{"key", field(vnext, "seq")})})
			var pd V = choose(binary("===", field(effect, "use"), "duel"), func() V {
				return object(pair{"type", "duel"}, pair{"cardKind", field(vc, "kind")}, pair{"source", pid}, pair{"target", target}, pair{"cur", target})
			}, func() V {
				return object(pair{"type", "take"}, pair{"mode", choose(field(effect, "use") == "steal", func() V { return "shun" }, func() V { return "chai" })}, pair{"source", pid}, pair{"target", target})
			})
			return playCard(vnext, pid, field(vc, "id"), pd, concat("→ ", nameOf(vs, target), ""))
		}
	case "areaResponse":
		{
			var queue V = aoeTargets(vs, pid, field(vc, "kind"))
			var vnext V = pushLog(vs, concat("", who, " 使用", cardLabel(vc, vs), "。"))
			if truth(field(queue, "length")) {
				vnext = object(spread{vnext}, pair{"aim", object(pair{"source", pid}, pair{"target", field(queue, float64(0))}, pair{"targets", queue}, pair{"key", field(vnext, "seq")})})
			}
			return playCard(vnext, pid, field(vc, "id"), object(pair{"type", "aoe"}, pair{"kind", field(vc, "kind")}, pair{"source", pid}, pair{"queue", queue}), "→ 所有其他角色")
		}
	case "heal":
		return playCard(vs, pid, field(vc, "id"), object(pair{"type", "tao"}, pair{"cardKind", field(vc, "kind")}, pair{"source", pid}), "")
	case "draw":
		return playCard(vs, pid, field(vc, "id"), object(pair{"type", "wuzhong"}, pair{"cardKind", field(vc, "kind")}, pair{"source", pid}), "")
	case "equip":
		return equipCard(vs, pid, vc)
	default:
		return vs
	}
}

/** 成本先结算，保证弃墨失血及濒死救援先于获得、使用暗杀。 */
func playJuntong(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var cardId V = argument(args, 2)
	var targets V = argument(args, 3)
	if truth(!truth(field(juntongUsability(vs, pid), "ok"))) {
		return vs
	}
	var cost V = method(realHand(field(field(vs, "players"), pid)), "find", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return binary("===", field(vc, "id"), cardId)
	}))
	var legal V = legalTargets(vs, pid, vANSHA_PROBE)
	var picked V = array(spread{call(vSet, targets)})
	if truth(or(or(or(or(!truth(cost), func() V { return !truth(field(picked, "length")) }), func() V { return binary("!==", field(picked, "length"), field(targets, "length")) }), func() V { return binary(">", field(picked, "length"), maxTargets(vs, pid, vANSHA_PROBE)) }), func() V {
		return method(picked, "some", fn(func(args ...V) V {
			var vid V = argument(args, 0)
			return !truth(method(legal, "includes", vid))
		}))
	})) {
		return vs
	}
	var vnext V = updatePlayer(vs, pid, fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"juntongUsed", true}, pair{"hand", method(field(vp, "hand"), "filter", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return binary("!==", field(vc, "id"), field(cost, "id"))
		}))})
	}))
	vnext = recordMove(object(spread{vnext}, pair{"discard", array(spread{field(vnext, "discard")}, cost)}, pair{"discardFx", object(pair{"pid", pid}, pair{"cards", array(cost)}, pair{"key", field(vnext, "seq")})}, pair{"seq", binary("+", field(vnext, "seq"), float64(1))}), object(pair{"reason", "discard"}, pair{"from", object(pair{"pid", pid}, pair{"area", "hand"})}, pair{"to", object(pair{"area", "discard"})}, pair{"card", cost}))
	vnext = skillActivationCue(vnext, pid, "juntong")
	vnext = pushLog(vnext, concat("", nameOf(vs, pid), " 发动【军统】，弃置", cardLabel(cost, vs), "。"), "system")
	return object(spread{vnext}, pair{"phase", "resolving"}, pair{"pending", object(pair{"type", "juntong"}, pair{"source", pid}, pair{"targets", picked})}, pair{"juntongMode", false}, pair{"selectedCardId", nil}, pair{"selectedTargets", array()}, pair{"aim", nil})
}
func finishJuntong(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var targets V = argument(args, 2)
	if truth(!truth(field(field(field(vs, "players"), pid), "alive"))) {
		return resume(vs)
	}
	var vi V = method(field(vs, "deck"), "findIndex", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return and(binary("===", field(vc, "kind"), "ansha"), func() V { return !truth(field(vc, "virtual")) })
	}))
	if truth(binary("<", vi, float64(0))) {
		return pushLog(vs, "【军统】牌堆中已无【暗杀】。", "system")
	}
	var card V = field(field(vs, "deck"), vi)
	var vnext V = receiveCards(object(spread{vs}, pair{"deck", method(field(vs, "deck"), "filter", fn(func(args ...V) V {
		var v_ V = argument(args, 0)
		_ = v_
		var vn V = argument(args, 1)
		return binary("!==", vn, vi)
	}))}), pid, array(card))
	vnext = recordMove(vnext, object(pair{"reason", "gain"}, pair{"from", object(pair{"area", "deck"})}, pair{"to", object(pair{"pid", pid}, pair{"area", "hand"})}, pair{"card", card}))
	vnext = pushLog(vnext, concat("", nameOf(vs, pid), " 从牌堆中获得一张【暗杀】并使用。"), "system")
	var legal V = legalTargets(vnext, pid, card)
	var picked V = method(targets, "filter", fn(func(args ...V) V {
		var vid V = argument(args, 0)
		return method(legal, "includes", vid)
	}))
	var revealed V = updatePlayer(vnext, pid, fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"hand", method(field(vp, "hand"), "map", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return choose(binary("===", field(vc, "id"), field(card, "id")), func() V {
				return object(spread{vc}, pair{"ink", false}, pair{"wasInk", or(field(card, "ink"), func() V { return undef })})
			}, func() V { return vc })
		}))})
	}))
	return choose(field(picked, "length"), func() V { return playAnsha(revealed, pid, field(card, "id"), picked) }, func() V { return revealed })
}

/** 使用实体【暗杀】，多目标按座次依次结算。 */
func playAnsha(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var cardId V = argument(args, 2)
	var targets V = argument(args, 3)
	var real V = playableCard(vs, pid, cardId)
	if truth(!truth(real)) {
		return vs
	}
	var virt V = object(spread{real}, pair{"kind", "ansha"})
	if truth(!truth(field(cardUsability(vs, pid, virt), "ok"))) {
		return vs
	}
	var legal V = legalTargets(vs, pid, virt)
	var picked V = array(spread{call(vSet, targets)})
	if truth(or(or(or(!truth(field(picked, "length")), func() V { return binary("!==", field(picked, "length"), field(targets, "length")) }), func() V { return binary(">", field(picked, "length"), maxTargets(vs, pid, virt)) }), func() V {
		return method(picked, "some", fn(func(args ...V) V {
			var vt V = argument(args, 0)
			return !truth(method(legal, "includes", vt))
		}))
	})) {
		return vs
	}
	_ = method(picked, "sort", fn(func(args ...V) V {
		var va V = argument(args, 0)
		var vb V = argument(args, 1)
		return binary("-", binary("%", binary("+", binary("-", va, pid), field(field(vs, "players"), "length")), field(field(vs, "players"), "length")), binary("%", binary("+", binary("-", vb, pid), field(field(vs, "players"), "length")), field(field(vs, "players"), "length")))
	}))
	var who V = nameOf(vs, pid)
	var names V = method(method(picked, "map", fn(func(args ...V) V {
		var vt V = argument(args, 0)
		return nameOf(vs, vt)
	})), "join", "、")
	actor := field(field(vs, "players"), pid)
	character := field(actor, "charId")
	if (character == "daili" && !truth(field(actor, "skillsDisabled"))) || character == "wangyq" {
		usesException := len(items(picked)) > 1
		for _, target := range items(picked) {
			if number(field(field(field(vs, "players"), target), "hp")) < number(field(actor, "hp")) {
				usesException = true
				break
			}
		}
		if usesException {
			if character == "daili" {
				vs = skillActivationCue(vs, pid, "anliu")
			} else {
				vs = skillActivationCue(vs, pid, "chujian")
			}
		}
	}
	var vnext V = pushLog(vs, concat("", who, " 对 ", names, " 使用【暗杀】。"))
	vnext = object(spread{vnext}, pair{"aim", object(pair{"source", pid}, pair{"target", field(picked, float64(0))}, pair{"targets", picked}, pair{"key", field(vnext, "seq")})})
	var tmp77 V = method(picked, "map", fn(func(args ...V) V {
		var target V = argument(args, 0)
		return object(pair{"type", "ansha"}, pair{"source", pid}, pair{"target", target})
	}))
	var vfirst V = field(tmp77, 0)
	var rest V = method(tmp77, "slice", 1)

	vnext = playCard(vnext, pid, field(real, "id"), vfirst, concat("→ ", names, ""), virt)
	vnext = observeAiCard(vnext, pid, "ansha", method(picked, "slice", float64(1)))
	return object(spread{vnext}, pair{"cardUse", choose(field(vnext, "cardUse"), func() V { return object(spread{field(vnext, "cardUse")}, pair{"targets", picked}) }, func() V { return nil })}, pair{"effectQueue", array(spread{rest}, spread{field(vnext, "effectQueue")})})
}

/* ---------- 汪精卫：归路、朝措、慨歌 ---------- */
