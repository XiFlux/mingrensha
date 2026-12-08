package current

func giveQianru(args ...V) V {
	var vs V = argument(args, 0)
	var pr V = argument(args, 1)
	var target V = argument(args, 2)
	var vids V = argument(args, 3)
	var giver V = field(field(vs, "players"), field(pr, "source"))
	var cards V = method(realHand(giver), "filter", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return method(vids, "includes", field(vc, "id"))
	}))
	if truth(or(or(or(!truth(field(field(field(vs, "players"), target), "alive")), func() V { return binary("===", target, field(giver, "id")) }), func() V { return binary("!==", field(vids, "length"), field(pr, "count")) }), func() V { return binary("!==", field(cards, "length"), field(pr, "count")) })) {
		return vs
	}
	var vnext V = updatePlayer(vs, field(giver, "id"), fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"hand", method(field(vp, "hand"), "filter", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return !truth(method(vids, "includes", field(vc, "id")))
		}))}, pair{"qianruTurn", coalesce(field(vs, "turnSerial"), func() V { return float64(0) })})
	}))
	vnext = receiveCards(vnext, target, cards)
	for _, tmp49 := range items(cards) {
		var card V = tmp49
		vnext = recordMove(vnext, object(pair{"card", card}, pair{"reason", "gain"}, pair{"from", object(pair{"pid", field(giver, "id")}, pair{"area", "hand"})}, pair{"to", object(pair{"pid", target}, pair{"area", "hand"})}))
	}
	vnext = skillActivationCue(vnext, field(giver, "id"), "qianru")
	return pushLog(vnext, concat("", nameOf(vs, field(giver, "id")), " 发动【谦儒】，交给 ", nameOf(vs, target), " ", field(cards, "length"), " 张手牌。"), "system")
}
func settleCai(args ...V) V {
	var vs V = argument(args, 0)
	var vnext V = vs
	for truth(and(binary("!==", field(vnext, "phase"), "over"), func() V { return !truth(field(vnext, "caiResume")) })) {
		if truth(binary("===", field(field(vnext, "skillPrompt"), "type"), "yince")) {
			break
		}
		var gain V = field(field(vnext, "caiGains"), float64(0))
		if truth(gain) {
			vnext = object(spread{vnext}, pair{"caiGains", method(field(vnext, "caiGains"), "slice", float64(1))})
			var giver V = field(field(vnext, "players"), field(gain, "source"))
			var targets V = method(field(vnext, "players"), "filter", fn(func(args ...V) V {
				var vp V = argument(args, 0)
				return and(field(vp, "alive"), func() V { return binary("!==", field(vp, "id"), field(giver, "id")) })
			}))
			if truth(or(or(or(!truth(field(giver, "alive")), func() V { return field(giver, "skillsDisabled") }), func() V { return binary("<", field(realHand(giver), "length"), field(gain, "count")) }), func() V { return !truth(field(targets, "length")) })) {
				continue
			}
			var pr V = object(pair{"type", "qianru"}, spread{gain})
			if truth(field(giver, "isHuman")) {
				return object(spread{vnext}, pair{"phase", "skill"}, pair{"skillPrompt", pr}, pair{"caiResume", object(pair{"phase", field(vnext, "phase")}, pair{"prompt", field(vnext, "skillPrompt")})})
			}
			var ally V = field(method(method(targets, "filter", fn(func(args ...V) V {
				var vp V = argument(args, 0)
				return and(!ownsMechanic(vp, "legacy-gift"), func() V { return aiAllied(vnext, field(giver, "id"), field(vp, "id")) })
			})), "sort", fn(func(args ...V) V {
				var va V = argument(args, 0)
				var vb V = argument(args, 1)
				return binary("-", field(realHand(va), "length"), field(realHand(vb), "length"))
			})), float64(0))
			if truth(ally) {
				var vpicks V = method(method(array(spread{realHand(giver)}), "sort", fn(func(args ...V) V {
					var va V = argument(args, 0)
					var vb V = argument(args, 1)
					return binary("-", cheapness(giver, vb, vs), cheapness(giver, va, vs))
				})), "slice", float64(0), field(pr, "count"))
				vnext = giveQianru(vnext, pr, field(ally, "id"), method(vpicks, "map", fn(func(args ...V) V {
					var vc V = argument(args, 0)
					return field(vc, "id")
				})))
			}
			continue
		}
		if truth(field(vnext, "dying")) {
			break
		}
		if field(vnext, "caiEnd") == "beforeEnd" {
			return completeEndTurn(object(spread{vnext}, pair{"caiEnd", undef}))
		}
		if truth(binary("===", field(vnext, "caiEnd"), "gifts")) {
			vnext = object(spread{vnext}, pair{"caiEnd", "refilled"})
			for _, tmp50 := range items(field(vnext, "players")) {
				var vp V = tmp50
				if truth(or(or(or(!ownsMechanic(vp, "legacy-gift"), func() V { return !truth(field(vp, "alive")) }), func() V { return field(vp, "skillsDisabled") }), func() V {
					return binary("!==", field(vp, "qianruTurn"), coalesce(field(vnext, "turnSerial"), func() V { return float64(0) }))
				})) {
					continue
				}
				var vn V = binary("-", field(vp, "maxHp"), field(realHand(vp), "length"))
				if truth(binary(">", vn, float64(0))) {
					var before V = field(realHand(vp), "length")
					vnext = draw(vnext, field(vp, "id"), vn)
					vnext = skillActivationCue(vnext, field(vp, "id"), "qianru")
					vnext = pushLog(vnext, concat("", nameOf(vnext, field(vp, "id")), " 因【谦儒】补摸 ", binary("-", field(realHand(field(field(vnext, "players"), field(vp, "id"))), "length"), before), " 张牌。"), "system")
				}
			}
			continue
		}
		if truth(binary("===", field(vnext, "caiEnd"), "refilled")) {
			vnext = advanceTurn(object(spread{vnext}, pair{"caiEnd", undef}))
			continue
		}
		break
	}
	if truth(and(binary("===", field(vnext, "phase"), "over"), func() V {
		return or(or(field(field(vnext, "caiGains"), "length"), func() V { return field(vnext, "caiResume") }), func() V { return field(vnext, "caiEnd") })
	})) {
		return object(spread{vnext}, pair{"caiGains", array()}, pair{"caiResume", undef}, pair{"caiEnd", undef})
	}
	return vnext
}
func aiYince(args ...V) V {
	var vs V = argument(args, 0)
	var pr V = argument(args, 1)
	if truth(!truth(aiWantsSave(vs, field(pr, "source"), field(pr, "victim")))) {
		return nil
	}
	var self V = field(field(vs, "players"), field(pr, "source"))
	var known V = array(spread{method(realHand(self), "filter", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return !truth(inkHidden(vs, field(self, "id"), vc))
	}))}, spread{equipList(self)})
	var publicEquips V = equipList(field(field(vs, "players"), field(pr, "attacker")))
	var choices V = method(caiSuits, "map", fn(func(args ...V) V {
		var suit V = argument(args, 0)
		return object(pair{"suit", suit}, pair{"margin", binary("-", field(method(known, "filter", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return binary("===", field(vc, "suit"), suit)
		})), "length"), field(method(publicEquips, "filter", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return binary("===", field(vc, "suit"), suit)
		})), "length"))})
	}))
	return coalesce(field(method(method(choices, "sort", fn(func(args ...V) V {
		var va V = argument(args, 0)
		var vb V = argument(args, 1)
		return binary("-", field(vb, "margin"), field(va, "margin"))
	})), "find", fn(func(args ...V) V {
		var vx V = argument(args, 0)
		return binary(">", field(vx, "margin"), float64(0))
	})), "suit"), func() V { return nil })
}
func resolveYince(args ...V) V {
	var vs V = argument(args, 0)
	var pr V = argument(args, 1)
	var suit V = argument(args, 2)
	var vnext V = object(spread{vs}, pair{"phase", "dying"}, pair{"skillPrompt", nil})
	if truth(!truth(suit)) {
		return processDying(vnext)
	}
	vnext = updatePlayer(vnext, field(pr, "source"), fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"yinceRound", field(vs, "round")})
	}))
	var counts V = array()
	var reveals V = array()
	for _, tmp51 := range items(array(field(pr, "source"), field(pr, "attacker"))) {
		var pid V = tmp51
		var vp V = field(field(vnext, "players"), pid)
		var hand V = method(realHand(vp), "filter", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return binary("===", field(vc, "suit"), suit)
		}))
		var equipment V = method(method(vObject, "keys", field(vp, "equips")), "filter", fn(func(args ...V) V {
			var slot V = argument(args, 0)
			return and(binary("===", field(field(field(vp, "equips"), slot), "suit"), suit), func() V { return !truth(field(field(field(vp, "equips"), slot), "virtual")) })
		}))
		var dropped V = array(spread{hand}, spread{method(equipment, "map", fn(func(args ...V) V {
			var slot V = argument(args, 0)
			return field(field(vp, "equips"), slot)
		}))})
		_ = method(counts, "push", field(dropped, "length"))
		// Record public faces at discard time. Physical IDs could track a card after a reshuffle.
		faces := array()
		for _, card := range items(dropped) {
			method(faces, "push", object(pair{"kind", field(card, "kind")}, pair{"rank", field(card, "rank")}))
		}
		method(reveals, "push", faces)
		if truth(!truth(field(dropped, "length"))) {
			continue
		}
		var equips V = object(spread{field(vp, "equips")})
		for _, tmp52 := range items(equipment) {
			var slot V = tmp52
			_ = delField(equips, slot)
		}
		vnext = updatePlayer(vnext, pid, fn(func(args ...V) V {
			var pl V = argument(args, 0)
			return object(spread{pl}, pair{"equips", equips}, pair{"hand", method(field(pl, "hand"), "filter", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return !truth(method(hand, "includes", vc))
			}))})
		}))
		vnext = object(spread{vnext}, pair{"discard", array(spread{field(vnext, "discard")}, spread{dropped})})
		for _, tmp53 := range items(hand) {
			var card V = tmp53
			vnext = recordMove(vnext, object(pair{"reason", "discard"}, pair{"from", object(pair{"pid", pid}, pair{"area", "hand"})}, pair{"to", object(pair{"area", "discard"})}, pair{"card", card}))
		}
		for _, tmp54 := range items(equipment) {
			var area V = tmp54
			vnext = recordMove(vnext, object(pair{"reason", "discard"}, pair{"from", object(pair{"pid", pid}, pair{"area", area})}, pair{"to", object(pair{"area", "discard"})}, pair{"card", field(field(vp, "equips"), area)}))
		}
		vnext = queueKatsuragi(vnext, pid, float64(3))
	}
	var healed V = binary(">", field(counts, float64(0)), field(counts, float64(1)))
	if truth(healed) {
		vnext = updatePlayer(vnext, field(pr, "victim"), fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return object(spread{vp}, pair{"hp", binary("+", field(vp, "hp"), float64(1))})
		}))
	}
	contest := object(pair{"cai", field(pr, "source")}, pair{"opponent", field(pr, "attacker")},
		pair{"ownCards", field(reveals, float64(0))}, pair{"opponentCards", field(reveals, float64(1))})
	vnext = skillActivationCue(vnext, field(pr, "source"), "yince")
	vnext = boardCue(vnext, object(pair{"kind", "yince"}, pair{"pid", field(pr, "victim")}, pair{"suit", suit}, pair{"own", field(counts, float64(0))}, pair{"opposing", field(counts, float64(1))}, pair{"contest", contest}))
	vnext = pushLog(vnext, concat("【隐恻】", field(vSUIT_NAME, suit), "：", nameOf(vnext, field(pr, "source")), " 弃 ", field(counts, float64(0)), " 张，", nameOf(vnext, field(pr, "attacker")), " 弃 ", field(counts, float64(1)), " 张。", choose(healed, func() V { return binary("+", nameOf(vnext, field(pr, "victim")), " 回复1点体力。") }, func() V { return "此次未回复体力。" }), ""), choose(healed, func() V { return "heal" }, func() V { return "system" }))
	vnext = dafen(vs, vnext)
	return choose(binary("===", field(vnext, "phase"), "dying"), func() V { return processDying(vnext) }, func() V { return vnext })
}
func answerCai(args ...V) V {
	var vs V = argument(args, 0)
	var va V = argument(args, 1)
	var pr V = argument(args, 2)
	if truth(binary("===", field(pr, "type"), "yince")) {
		if truth(binary("===", field(va, "type"), "CAI_PASS")) {
			return resolveYince(vs, pr, nil)
		}
		return choose(and(binary("===", field(va, "type"), "YINCE"), func() V { return method(caiSuits, "includes", field(va, "suit")) }), func() V { return resolveYince(vs, pr, field(va, "suit")) }, func() V { return vs })
	}
	if truth(!truth(field(vs, "caiResume"))) {
		return vs
	}
	var vnext V = vs
	if truth(and(binary("===", field(va, "type"), "QIANRU_GIVE"), func() V { return binary("===", field(va, "event"), field(pr, "event")) })) {
		vnext = giveQianru(vs, pr, field(va, "target"), field(va, "cardIds"))
		if truth(binary("===", vnext, vs)) {
			return vs
		}
	} else {
		if truth(binary("!==", field(va, "type"), "CAI_PASS")) {
			return vs
		}
	}
	var restored V = object(spread{vnext}, pair{"phase", field(field(vs, "caiResume"), "phase")}, pair{"skillPrompt", field(field(vs, "caiResume"), "prompt")}, pair{"caiResume", undef})
	return choose(and(binary("===", field(restored, "phase"), "dying"), func() V { return field(restored, "dying") }), func() V { return processDying(restored) }, func() V { return restored })
}
