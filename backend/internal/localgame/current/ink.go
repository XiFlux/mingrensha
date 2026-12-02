package current

/** 只扩展合法可见牌区的读墨能力，不授予观看他人隐藏手牌的权限。 */
func canReadInk(args ...V) V {
	var vp V = argument(args, 0)
	if packModifier(vp, "seeInk") > 0 {
		return true
	}
	return or(ownsMechanic(vp, "ink-discard-loss"), func() V {
		return and(ownsMechanic(vp, "armor-ink"), func() V {
			return binary(">", coalesce(field(vp, "armorPoints"), func() V { return float64(0) }), float64(0))
		})
	})
}

/** 真正入手路径共用；合法性试算中的假手牌不能调用。 */
func receiveCards(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var cards V = argument(args, 2)
	if truth(!truth(field(cards, "length"))) {
		return vs
	}
	var vseen V = call(vSet, method(field(field(field(vs, "players"), pid), "hand"), "map", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return field(vc, "id")
	})))
	var incoming V = method(cards, "filter", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		if truth(method(vseen, "has", field(vc, "id"))) {
			return false
		}
		_ = method(vseen, "add", field(vc, "id"))
		return true
	}))
	if truth(!truth(field(incoming, "length"))) {
		return vs
	}
	var entering V = call(vSet, method(incoming, "map", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return field(vc, "id")
	})))
	var recipient V = field(field(vs, "players"), pid)
	var count V = field(method(incoming, "filter", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return !truth(field(vc, "virtual"))
	})), "length")
	if truth(count) {
		vs = queuePackage(vs, "cards.gained", pid, object(pair{"count", count}))
	}
	if truth(and(and(and(ownsMechanic(recipient, "legacy-gift"), func() V { return field(recipient, "alive") }), func() V { return !truth(field(recipient, "skillsDisabled")) }), func() V { return count })) {
		var event V = binary("+", coalesce(field(vs, "caiGainSeq"), func() V { return float64(0) }), float64(1))
		vs = object(spread{vs}, pair{"caiGainSeq", event}, pair{"caiGains", array(spread{coalesce(field(vs, "caiGains"), func() V { return array() })}, object(pair{"source", pid}, pair{"count", count}, pair{"event", event}))})
	}
	return object(spread{vs}, pair{"inkReveals", method(field(vs, "inkReveals"), "filter", fn(func(args ...V) V {
		var vr V = argument(args, 0)
		return !truth(method(entering, "has", field(vr, "cardId")))
	}))}, pair{"players", method(field(vs, "players"), "map", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return choose(binary("===", field(vp, "id"), pid), func() V { return object(spread{vp}, pair{"hand", array(spread{field(vp, "hand")}, spread{incoming})}) }, func() V { return vp })
	}))})
}

/** 仅在正护甲变为零的瞬间污染当时的手牌，后续入手不受影响。 */
func enforceSnow(args ...V) V {
	var vs V = argument(args, 0)
	var previous V = argument(args, 1)
	for _, p := range items(field(vs, "players")) {
		pid := field(p, "id")
		if number(packField(field(field(previous, "players"), pid), "armorPoints", 0.)) > 0 && number(packField(p, "armorPoints", 0.)) == 0 {
			ids := array()
			for _, c := range items(field(p, "hand")) {
				ids.values = append(ids.values, field(c, "id"))
			}
			vs = queuePackage(vs, "armor.depleted", pid, object(pair{"cards", ids}))
		}
	}
	var players V = method(field(vs, "players"), "map", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		if truth(or(or(or(or(or(or(!truth(previous), func() V { return !truth(field(vp, "alive")) }), func() V { return field(vp, "skillsDisabled") }), func() V { return !ownsMechanic(vp, "armor-ink") }), func() V {
			return binary("<=", coalesce(field(field(field(previous, "players"), field(vp, "id")), "armorPoints"), func() V { return float64(0) }), float64(0))
		}), func() V {
			return binary(">", coalesce(field(vp, "armorPoints"), func() V { return float64(0) }), float64(0))
		}), func() V {
			return !truth(method(field(vp, "hand"), "some", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return !truth(field(vc, "ink"))
			})))
		})) {
			return vp
		}
		return object(spread{vp}, pair{"hand", method(field(vp, "hand"), "map", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return choose(field(vc, "ink"), func() V { return vc }, func() V { return object(spread{vc}, pair{"ink", true}) })
		}))})
	}))
	return choose(method(players, "some", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		var vi V = argument(args, 1)
		return binary("!==", vp, field(field(vs, "players"), vi))
	})), func() V { return object(spread{vs}, pair{"players", players}) }, func() V { return vs })
}
