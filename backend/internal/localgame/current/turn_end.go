package current

func discardCards(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vids V = argument(args, 2)
	var dropped V = method(field(field(field(vs, "players"), pid), "hand"), "filter", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return method(vids, "includes", field(vc, "id"))
	}))
	var vnext V = updatePlayer(vs, pid, fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"hand", method(field(vp, "hand"), "filter", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return !truth(method(vids, "includes", field(vc, "id")))
		}))})
	}))
	vnext = object(spread{vnext}, pair{"discard", array(spread{field(vnext, "discard")}, spread{dropped})}, pair{"discardFx", object(pair{"pid", pid}, pair{"cards", dropped}, pair{"key", field(vnext, "seq")})}, pair{"seq", binary("+", field(vnext, "seq"), float64(1))})
	vnext = queuePackage(vnext, "cards.lost", pid, object(pair{"count", field(dropped, "length")}, pair{"area", "hand"}))
	vnext = pushLog(vnext, concat("", nameOf(vnext, pid), " 弃牌阶段弃置 ", field(dropped, "length"), " 张：", method(method(dropped, "map", fn(func(args ...V) V { return cardLabel(argument(args, 0), vs) })), "join", ""), "。"))
	return choose(method(dropped, "some", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return !truth(field(vc, "virtual"))
	})), func() V { return queueKatsuragi(vnext, pid, float64(3)) }, func() V { return vnext })
}

/** 电脑弃牌：保留桃；杀与闪各留两张为宜，多出的先弃；已有同栏装备的装备牌最先弃 */
func aiDiscardPick(args ...V) V {
	var vp V = argument(args, 0)
	vs := argument(args, 2)
	var need V = argument(args, 1)
	var count V = object()
	var score V = fn(func(args ...V) V {
		var vc V = argument(args, 0)
		var vn V = func() V {
			var tmp48 V = binary("+", coalesce(field(count, field(vc, "kind")), func() V { return float64(0) }), float64(1))
			setField(count, field(vc, "kind"), tmp48)
			return tmp48
		}()
		var veq V = field(field(cardDefinitions(vs), field(vc, "kind")), "equip")
		if truth(veq) {
			return choose(field(field(vp, "equips"), field(veq, "slot")), func() V { return float64(0) }, func() V { return float64(3) })
		}
		switch field(vc, "kind") {
		case "tao":
			return float64(9)
		case "sha":

			fallthrough
		case "shan":
			return choose(binary("<=", vn, float64(2)), func() V { return float64(6) }, func() V { return float64(2) })
		case "jiu":
			return float64(4)
		default:
			return float64(5)
		}
	})
	var scored V = method(method(realHand(vp), "filter", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return !truth(and(field(vc, "ink"), func() V { return (ownsMechanic(vp, "ink-discard-loss") || packModifier(vp, "inkHandExempt") > 0) }))
	})), "map", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return object(pair{"c", vc}, pair{"v", choose(field(vc, "ink"), func() V { return float64(20) }, func() V { return call(score, vc) })})
	}))
	return method(method(method(scored, "sort", fn(func(args ...V) V {
		var va V = argument(args, 0)
		var vb V = argument(args, 1)
		return binary("-", field(va, "v"), field(vb, "v"))
	})), "slice", float64(0), need), "map", fn(func(args ...V) V {
		var vx V = argument(args, 0)
		return field(field(vx, "c"), "id")
	}))
}
func endTurn(args ...V) V {
	var vs V = argument(args, 0)
	var discardIds V = argument(args, 1)
	if truth(field(vs, "xuEndReturn")) {
		return resumeBuildingEnd(vs)
	}
	if truth(field(vs, "turnEnd")) {
		return checkBuildingEnd(vs)
	}
	var cur V = field(field(vs, "players"), field(vs, "turn"))
	var vnext V = choose(field(discardIds, "length"), func() V { return discardCards(vs, field(cur, "id"), discardIds) }, func() V { return vs })
	if truth(and(binary("!==", field(vnext, "xiongbo"), nil), func() V { return binary("!==", field(vnext, "xiongbo"), undef) })) {
		vnext = xiongboSpread(vnext)
	}
	if truth(field(cur, "alive")) && historyBonus(cur, "skipDiscard", 1) > 0 && len(items(realHand(cur))) > int(number(handLimit(vnext, field(cur, "id")))) {
		vnext = modifierCue(vnext, field(cur, "id"), nil, "skipDiscard", "luanquan")
	}
	var need V = discardNeed(vnext, field(cur, "id"))
	if truth(and(and(!truth(discardIds), func() V { return binary(">", need, float64(0)) }), func() V { return !truth(field(cur, "isHuman")) })) {
		vnext = discardCards(vnext, field(cur, "id"), aiDiscardPick(cur, need, vs))
	}
	if field(vnext, "discard") != field(vs, "discard") && len(items(field(field(vnext, "packSubscriptions"), "ink.discarded"))) > 0 {
		vnext = dafen(vs, vnext)
		if len(items(field(vnext, "packQueue"))) > 0 {
			return settlePackages(object(spread{vnext}, pair{"packAfter", "discarded"}))
		}
	}
	return finishDiscardBatch(vs, vnext)
}
func finishDiscardBatch(vs, vnext V) V {
	cur := field(field(vnext, "players"), field(vnext, "turn"))
	var paused V = pauseTurnForKatsuragi(vnext, "end")
	if truth(binary("!==", paused, vnext)) {
		return dafen(vs, paused)
	}
	if truth(and(and(ownsMechanic(cur, "place-building"), func() V { return !truth(field(cur, "skillsDisabled")) }), func() V { return field(cur, "alive") })) {
		vnext = object(spread{vnext}, pair{"turnEnd", object(pair{"source", field(cur, "id")}, pair{"stage", "afterDiscard"})})
		if truth(and(call(shinjiAlive, vnext), func() V {
			return method(field(vnext, "discard"), "some", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return field(vc, "ink")
			}))
		})) {
			return object(spread{vnext}, pair{"phase", "resolving"}, pair{"pending", nil})
		}
		return checkBuildingEnd(vnext)
	}
	if truth(and(and(and(binary("!==", field(vnext, "discard"), field(vs, "discard")), func() V { return call(shinjiAlive, vnext) }), func() V {
		return method(field(vnext, "discard"), "some", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return field(vc, "ink")
		}))
	}), func() V {
		return method(field(vnext, "players"), "some", fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return and(and(ownsMechanic(vp, "legacy-gift"), func() V { return field(vp, "alive") }), func() V { return !truth(field(vp, "skillsDisabled")) })
		}))
	})) {
		if hasReclaimLosses(vnext) {
			return settleCai(dafen(vs, object(spread{vnext}, pair{"caiEnd", "beforeEnd"})))
		}
		return settleCai(dafen(vs, object(spread{vnext}, pair{"caiEnd", "gifts"})))
	}
	return completeEndTurn(vnext)
}

var caiSuits V
