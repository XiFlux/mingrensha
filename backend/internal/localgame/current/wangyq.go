package current

/* ---------- 王亚樵：除奸、受袭 ---------- */
func anshaHit(s, pd V, bonus float64) V {
	source, target := field(pd, "source"), field(pd, "target")
	dmg := number(effectAmount(s, pd, "ansha")) + bonus
	s = pushLog(s, concat(nameOf(s, source), " 的【暗杀】命中 ", nameOf(s, target), "。"))
	return cardDamage(s, pd, target, dmg, source)
}

/** 移去一名角色的 1 张“奸”（进入弃牌堆） */
func removeJian(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var by V = argument(args, 2)
	var jian V = coalesce(field(field(field(vs, "players"), pid), "jian"), func() V { return array() })
	if truth(!truth(field(jian, "length"))) {
		return vs
	}
	var vnext V = updatePlayer(vs, pid, fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"jian", method(jian, "slice", float64(1))})
	}))
	vnext = skillActivationCue(vnext, by, "chujian")
	return pushLog(object(spread{vnext}, pair{"discard", array(spread{field(vnext, "discard")}, field(jian, float64(0)))}), concat("", nameOf(vs, by), " 移去 ", nameOf(vs, pid), " 的 1 张“奸”，此【暗杀】伤害 +1。"), "system")
}
func zhijianUsability(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vp V = field(field(vs, "players"), pid)
	if truth(!ownsMechanic(vp, "mark-prey")) {
		return object(pair{"ok", false}, pair{"reason", "没有此技能"})
	}
	if truth(or(binary("!==", field(vs, "turn"), pid), func() V { return binary("!==", field(vs, "phase"), "play") })) {
		return object(pair{"ok", false}, pair{"reason", "只能在出牌阶段发动"})
	}
	if truth(!truth(field(realHand(vp), "length"))) {
		return object(pair{"ok", false}, pair{"reason", "没有手牌"})
	}
	if truth(!truth(field(zhijianTargets(vs, pid), "length"))) {
		return object(pair{"ok", false}, pair{"reason", "本回合已对每名角色置过“奸”"})
	}
	return object(pair{"ok", true})
}
func zhijianTargets(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var done V = coalesce(field(field(field(vs, "players"), pid), "zhijianDone"), func() V { return array() })
	return method(method(field(vs, "players"), "filter", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return and(and(field(vp, "alive"), func() V { return binary("!==", field(vp, "id"), pid) }), func() V { return !truth(method(done, "includes", field(vp, "id"))) })
	})), "map", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return field(vp, "id")
	}))
}

/** 可被移去两张“奸”的角色 */
func chujianFroms(args ...V) V {
	var vs V = argument(args, 0)
	return method(method(field(vs, "players"), "filter", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return and(field(vp, "alive"), func() V {
			return binary(">=", coalesce(field(field(vp, "jian"), "length"), func() V { return float64(0) }), float64(2))
		})
	})), "map", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return field(vp, "id")
	}))
}

/** 移去 from 的两张“奸”后，仍有“奸”的其他角色（无距离限制） */
func chujianTargets(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var from V = argument(args, 2)
	return method(method(field(vs, "players"), "filter", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		if punishmentBlocks(vs, pid, field(vp, "id"), "ansha") {
			return false
		}
		return and(and(field(vp, "alive"), func() V { return binary("!==", field(vp, "id"), pid) }), func() V {
			return binary(">=", binary("-", coalesce(field(field(vp, "jian"), "length"), func() V { return float64(0) }), choose(binary("===", field(vp, "id"), from), func() V { return float64(2) }, func() V { return float64(0) })), float64(1))
		})
	})), "map", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return field(vp, "id")
	}))
}
func chujianUsability(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vp V = field(field(vs, "players"), pid)
	if truth(!ownsMechanic(vp, "mark-prey")) {
		return object(pair{"ok", false}, pair{"reason", "没有此技能"})
	}
	if truth(or(binary("!==", field(vs, "turn"), pid), func() V { return binary("!==", field(vs, "phase"), "play") })) {
		return object(pair{"ok", false}, pair{"reason", "只能在出牌阶段发动"})
	}
	if truth(field(vp, "chujianUsed")) {
		return object(pair{"ok", false}, pair{"reason", "本回合已移去过“奸”发动暗杀"})
	}
	var froms V = chujianFroms(vs)
	if truth(!truth(field(froms, "length"))) {
		return object(pair{"ok", false}, pair{"reason", "没有角色拥有两张“奸”"})
	}
	if truth(!truth(method(froms, "some", fn(func(args ...V) V {
		var vf V = argument(args, 0)
		return field(chujianTargets(vs, pid, vf), "length")
	})))) {
		return object(pair{"ok", false}, pair{"reason", "移去两张后没有仍有“奸”的角色"})
	}
	return object(pair{"ok", true})
}

/** 置奸：将任意张手牌背面朝上置于一名其他角色的角色牌上 */
func doZhijian(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var cardIds V = argument(args, 2)
	var target V = argument(args, 3)
	if truth(!truth(method(zhijianTargets(vs, pid), "includes", target))) {
		return vs
	}
	var cards V = method(method(realHand(field(field(vs, "players"), pid)), "filter", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return method(cardIds, "includes", field(vc, "id"))
	})), "slice", float64(0), float64(2))
	if truth(!truth(field(cards, "length"))) {
		return vs
	}
	var vids V = call(vSet, method(cards, "map", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return field(vc, "id")
	})))
	var vnext V = updatePlayer(observeAiIntent(vs, pid, array(target), float64(0.5)), pid, fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"hand", method(field(vp, "hand"), "filter", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return !truth(method(vids, "has", field(vc, "id")))
		}))}, pair{"zhijianDone", array(spread{coalesce(field(vp, "zhijianDone"), func() V { return array() })}, target)})
	}))
	vnext = updatePlayer(vnext, target, fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"jian", array(spread{coalesce(field(vp, "jian"), func() V { return array() })}, spread{cards})})
	}))
	vnext = object(spread{vnext}, pair{"aim", object(pair{"source", pid}, pair{"target", target}, pair{"key", field(vnext, "seq")})}, pair{"seq", binary("+", field(vnext, "seq"), float64(1))})
	vnext = boardCue(vnext, object(pair{"kind", "place-jian"}, pair{"source", pid}, pair{"pid", target}, pair{"amount", field(cards, "length")}))
	vnext = skillActivationCue(vnext, pid, "chujian")
	return pushLog(vnext, concat("", nameOf(vs, pid), " 发动【除奸】·置奸，将 ", field(cards, "length"), " 张手牌扣置于 ", nameOf(vs, target), "，作为“奸”。"), "system")
}

/** 除奸：移去 from 的两张“奸”，视为对 target 使用一张暗杀 */
func doChujian(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var from V = argument(args, 2)
	var target V = argument(args, 3)
	if truth(or(or(!truth(field(chujianUsability(vs, pid), "ok")), func() V { return !truth(method(chujianFroms(vs), "includes", from)) }), func() V { return !truth(method(chujianTargets(vs, pid, from), "includes", target)) })) {
		return vs
	}
	var vremoved V = method(field(field(field(vs, "players"), from), "jian"), "slice", float64(0), float64(2))
	var vnext V = updatePlayer(vs, from, fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"jian", method(field(vp, "jian"), "slice", float64(2))})
	}))
	vnext = updatePlayer(vnext, pid, fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"chujianUsed", true})
	}))
	vnext = object(spread{vnext}, pair{"discard", array(spread{field(vnext, "discard")}, spread{vremoved})})
	vnext = skillActivationCue(vnext, pid, "chujian")
	vnext = pushLog(vnext, concat("", nameOf(vs, pid), " 发动【除奸】，移去 ", nameOf(vs, from), " 的两张“奸”，视为对 ", nameOf(vs, target), " 使用【暗杀】。"))
	return recordCardUse(object(spread{vnext}, pair{"wyq", nil}, pair{"selectedCardId", nil}, pair{"selectedTargets", array()}, pair{"phase", "resolving"}, pair{"pending", object(pair{"type", "ansha"}, pair{"source", pid}, pair{"target", target}, pair{"chujian", true})}, pair{"aim", object(pair{"source", pid}, pair{"target", target}, pair{"key", field(vnext, "seq")})}, pair{"seq", binary("+", field(vnext, "seq"), float64(1))}), pid, object(pair{"id", concat("chujian-", pid, "-", field(vnext, "seq"))}, pair{"kind", "ansha"}, pair{"virtual", true}), array(target))
}

/** 电脑王亚樵：先找伤害最高的除奸；否则把多余的牌扣在体力最低的敌人身上 */
func aiWangyq(args ...V) V {
	var vs V = argument(args, 0)
	var me V = argument(args, 1)
	var foes V = aiEnemies(vs, me)
	var foeIds V = call(vSet, method(foes, "map", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return field(vp, "id")
	})))
	if truth(field(chujianUsability(vs, field(me, "id")), "ok")) {
		var best V = nil
		for _, tmp88 := range items(chujianFroms(vs)) {
			var from V = tmp88
			for _, tmp89 := range items(chujianTargets(vs, field(me, "id"), from)) {
				var vt V = tmp89
				if truth(!truth(method(foeIds, "has", vt))) {
					continue
				}
				var dmg V = binary("+", float64(1), choose(binary(">", binary("-", field(field(field(field(vs, "players"), vt), "jian"), "length"), choose(binary("===", vt, from), func() V { return float64(2) }, func() V { return float64(0) })), float64(0)), func() V { return float64(1) }, func() V { return float64(0) }))
				var hp V = field(field(field(vs, "players"), vt), "hp")
				if truth(or(or(!truth(best), func() V { return binary(">", dmg, field(best, "dmg")) }), func() V {
					return and(binary("===", dmg, field(best, "dmg")), func() V {
						return or(binary("<", hp, field(best, "hp")), func() V {
							return and(binary("===", hp, field(best, "hp")), func() V {
								return or(binary("<", aiCompareTargets(vs, field(me, "id"), field(field(vs, "players"), vt), field(field(vs, "players"), field(best, "target"))), float64(0)), func() V {
									return and(binary("===", vt, field(best, "target")), func() V {
										return binary("<", aiTieBreak(vs, field(me, "id"), from, field(best, "from")), float64(0))
									})
								})
							})
						})
					})
				})) {
					best = object(pair{"from", from}, pair{"target", vt}, pair{"dmg", dmg}, pair{"hp", hp})
				}
			}
		}
		if truth(best) {
			return object(pair{"type", "AI_CHUJIAN"}, pair{"playerId", field(me, "id")}, pair{"from", field(best, "from")}, pair{"target", field(best, "target")})
		}
	}
	if truth(or(!truth(field(zhijianUsability(vs, field(me, "id")), "ok")), func() V { return !truth(field(foes, "length")) })) {
		return nil
	}
	var okT V = call(vSet, zhijianTargets(vs, field(me, "id")))
	var vt V = field(method(method(foes, "filter", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return method(okT, "has", field(vp, "id"))
	})), "sort", fn(func(args ...V) V {
		var va V = argument(args, 0)
		var vb V = argument(args, 1)
		return or(binary("-", field(va, "hp"), field(vb, "hp")), func() V {
			return binary("-", coalesce(field(field(vb, "jian"), "length"), func() V { return float64(0) }), coalesce(field(field(va, "jian"), "length"), func() V { return float64(0) }))
		})
	})), float64(0))
	if truth(!truth(vt)) {
		return nil
	}
	var spare V = method(method(array(spread{field(me, "hand")}), "filter", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return and(or(inkHidden(vs, field(me, "id"), vc), func() V {
			return and(binary("!==", field(vc, "kind"), "tao"), func() V { return binary("!==", field(vc, "kind"), "ansha") })
		}), func() V { return binary(">=", cheapness(me, vc, vs), float64(4)) })
	})), "sort", fn(func(args ...V) V {
		var va V = argument(args, 0)
		var vb V = argument(args, 1)
		return binary("-", cheapness(me, vb, vs), cheapness(me, va, vs))
	}))
	var want V = method(vMath, "min", float64(2), choose(field(me, "chujianUsed"), func() V {
		return method(vMath, "max", float64(0), binary("-", field(realHand(me), "length"), handLimit(vs, field(me, "id"))))
	}, func() V {
		return method(vMath, "max", float64(0), binary("-", float64(3), coalesce(field(field(vt, "jian"), "length"), func() V { return float64(0) })))
	}))
	var cards V = method(spare, "slice", float64(0), want)
	return choose(field(cards, "length"), func() V {
		return object(pair{"type", "AI_ZHIJIAN"}, pair{"playerId", field(me, "id")}, pair{"cardIds", method(cards, "map", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return field(vc, "id")
		}))}, pair{"target", field(vt, "id")})
	}, func() V { return nil })
}
