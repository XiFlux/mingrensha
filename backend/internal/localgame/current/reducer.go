package current

/** 当前程序没有存档恢复入口；旧测试/试演快照只补新增默认值，不覆写已有集合。 */
func normalizeRoleState(args ...V) V {
	var vs V = argument(args, 0)
	if truth(and(and(binary("!==", field(vs, "turnSerial"), undef), func() V { return binary("!==", field(vs, "playPhaseSerial"), undef) }), func() V {
		return method(field(vs, "players"), "every", fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return and(and(binary("!==", field(vp, "armorPoints"), undef), func() V { return field(vp, "huobiTriggeredTypes") }), func() V { return field(vp, "hengmeiUnlimitedTypes") })
		}))
	})) {
		return vs
	}
	return object(spread{vs}, pair{"turnSerial", coalesce(field(vs, "turnSerial"), func() V { return float64(0) })}, pair{"playPhaseSerial", coalesce(field(vs, "playPhaseSerial"), func() V { return float64(0) })}, pair{"players", method(field(vs, "players"), "map", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"armorPoints", method(vMath, "max", float64(0), method(vMath, "floor", coalesce(field(vp, "armorPoints"), func() V { return float64(0) })))}, pair{"huobiTriggeredTypes", coalesce(field(vp, "huobiTriggeredTypes"), func() V { return array() })}, pair{"hengmeiUnlimitedTypes", coalesce(field(vp, "hengmeiUnlimitedTypes"), func() V { return array() })}, pair{"huangBangzhuUsed", coalesce(field(vp, "huangBangzhuUsed"), func() V { return false })}, pair{"shuluUsed", coalesce(field(vp, "shuluUsed"), func() V { return false })})
	}))})
}
func reducer(args ...V) V {
	s, a := argument(args, 0), argument(args, 1)
	if field(a, "type") == "PACKAGE_USE" {
		return startPackageAction(s, a)
	}
	if field(field(s, "skillPrompt"), "type") == "package" {
		if field(a, "type") == "AUTO_FINISH" {
			a = packageDefault(field(s, "skillPrompt"))
		}
		next := answerPackage(s, a)
		if next == s {
			return s
		}
		return settlePackages(reduceAllAfter(next))
	}
	return settlePackages(reduceRules(args...))
}
func reduceRules(args ...V) V {
	var vs V = argument(args, 0)
	var va V = argument(args, 1)
	if truth(binary("===", field(vs, "phase"), "mulligan")) {
		return choose(binary("===", field(va, "type"), "RESTART"), func() V { return createGame(field(va, "config")) }, func() V { return decideMulligan(vs, va) })
	}
	if truth(or(binary("===", field(va, "type"), "MULLIGAN_KEEP"), func() V { return binary("===", field(va, "type"), "MULLIGAN_REDRAW") })) {
		return vs
	}
	var vnext V = reduceState(vs, va)
	return choose(or(binary("===", field(va, "type"), "AUTO_FINISH"), func() V { return binary("===", vnext, vs) }), func() V { return vnext }, func() V { return observeEight(vnext) })
}
func reduceState(args ...V) V {
	var vs V = argument(args, 0)
	var va V = argument(args, 1)
	vs = resumeLegacyFenggong(clearAlliedYuhuo(normalizeRoleState(vs)))
	if truth(binary("===", field(va, "type"), "AUTO_FINISH")) {
		return autoFinish(vs)
	}
	var prompt V = field(vs, "skillPrompt")
	var vresult V = undef
	if truth(and(binary("===", field(vs, "phase"), "skill"), func() V {
		return or(binary("===", field(prompt, "type"), "qianru"), func() V { return binary("===", field(prompt, "type"), "yince") })
	})) {
		var answered V = answerCai(vs, va, prompt)
		if truth(binary("===", answered, vs)) {
			return vs
		}
		vresult = reduceAllAfter(answered)
	} else {
		vresult = reduceAllAfter(reduce(vs, va))
	}
	var vnext V = cleanInkReveals(dafen(vs, purgeVirtual(vresult)))
	if truth(binary("===", field(vnext, "phase"), "over")) {
		return object(spread{vnext}, pair{"caiEnd", undef}, pair{"caiGains", undef}, pair{"caiResume", undef}, pair{"cardUse", nil}, pair{"pending", nil}, pair{"effectQueue", array()}, pair{"skillPrompt", nil}, pair{"ask", nil}, pair{"dying", nil}, pair{"dyingStack", array()}, pair{"rescueReturn", nil}, pair{"wuxie", nil}, pair{"damageContext", nil}, pair{"shuluReturn", nil}, pair{"xuEndReturn", nil}, pair{"turnEnd", nil}, pair{"prepareAfterDying", false})
	}
	return settleCai(choose(and(and(!truth(field(vnext, "caiEnd")), func() V { return binary("===", field(vnext, "phase"), "play") }), func() V { return !truth(field(field(field(vnext, "players"), field(vnext, "turn")), "alive")) }), func() V { return endTurn(vnext) }, func() V { return vnext }))
}

/** 电脑按正常规则把本局打完（本人已阵亡时使用）；无法推进时停在当前状态 */
func autoFinish(args ...V) V {
	var s0 V = argument(args, 0)
	var vs V = s0
	{
		var vi V = float64(0)
		for ; truth(and(binary("<", vi, float64(20000)), func() V { return binary("!==", field(vs, "phase"), "over") })); _ = func() V { var tmp73 V = vi; vi = number(tmp73) + 1; return tmp73 }() {
			var va V = nil
			if truth(binary("===", field(vs, "phase"), "resolving")) {
				va = object(pair{"type", "RESOLVE"})
			} else {
				if truth(and(binary("===", field(vs, "phase"), "play"), func() V { return binary("!==", field(vs, "turn"), call(humanId, vs)) })) {
					va = coalesce(aiDecide(vs), func() V { return object(pair{"type", "END_TURN"}) })
				} else {
					if truth(and(binary("===", field(vs, "phase"), "skill"), func() V { return binary("===", field(field(vs, "skillPrompt"), "type"), "wuxie") })) {
						va = object(pair{"type", "WUXIE"}, pair{"use", aiWuxieChoice(vs)})
					}
				}
			}
			if truth(!truth(va)) {
				break
			}
			var vnext V = reducer(vs, va)
			if truth(binary("===", vnext, vs)) {
				break
			}
			vs = vnext
		}
	}
	return choose(binary("===", vs, s0), func() V { return vs }, func() V {
		return object(spread{vs}, pair{"cardCalls", field(s0, "cardCalls")}, pair{"boardCues", field(s0, "boardCues")}, pair{"healthLossCues", field(s0, "healthLossCues")})
	})
}

/** 虚拟牌不进入弃牌堆、牌堆或“奸” */
func purgeVirtual(args ...V) V {
	var vs V = argument(args, 0)
	var vv V = fn(func(args ...V) V {
		var cs V = argument(args, 0)
		return method(cs, "some", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return field(vc, "virtual")
		}))
	})
	if truth(and(and(!truth(call(vv, field(vs, "discard"))), func() V { return !truth(call(vv, field(vs, "deck"))) }), func() V {
		return !truth(method(field(vs, "players"), "some", fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return call(vv, coalesce(field(vp, "jian"), func() V { return array() }))
		})))
	})) {
		return vs
	}
	return object(spread{vs}, pair{"discard", method(field(vs, "discard"), "filter", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return !truth(field(vc, "virtual"))
	}))}, pair{"deck", method(field(vs, "deck"), "filter", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return !truth(field(vc, "virtual"))
	}))}, pair{"players", method(field(vs, "players"), "map", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return choose(call(vv, coalesce(field(vp, "jian"), func() V { return array() })), func() V {
			return object(spread{vp}, pair{"jian", method(field(vp, "jian"), "filter", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return !truth(field(vc, "virtual"))
			}))})
		}, func() V { return vp })
	}))})
}
func reduceAllAfter(args ...V) V {
	var vstate V = argument(args, 0)
	var vnext V = maybeKaige(vstate)
	if truth(and(binary("===", field(vnext, "phase"), "pick"), func() V { return binary("===", field(field(vnext, "pending"), "type"), "take") })) {
		var vp V = field(vnext, "pending")
		if truth(!truth(canTakeFrom(vnext, vp))) {
			vnext = pushLog(object(spread{vnext}, pair{"phase", "play"}, pair{"pending", nil}, pair{"takeRequest", nil}), "当前目标已无可处理的牌，继续结算。")
		}
	}
	if truth(and(and(binary("===", field(vnext, "phase"), "play"), func() V { return !truth(field(field(vnext, "effectQueue"), "length")) }), func() V { return field(vnext, "rescueReturn") })) {
		vnext = processDying(object(spread{vnext}, pair{"pending", field(field(vnext, "rescueReturn"), "pending")}, pair{"effectQueue", field(field(vnext, "rescueReturn"), "effectQueue")}, pair{"rescueReturn", nil}, pair{"phase", "dying"}))
	}
	if truth(binary("===", field(vnext, "phase"), "over")) {
		if truth(field(vnext, "damageContext")) {
			vnext = finishDamageEvent(vnext)
		}
		return object(spread{vnext}, pair{"effectQueue", array()}, pair{"skillPrompt", nil}, pair{"rescueReturn", nil}, pair{"wuxie", nil}, pair{"damageContext", nil}, pair{"shuluReturn", nil})
	}
	if truth(and(and(binary("===", field(vnext, "phase"), "play"), func() V { return !truth(field(vnext, "pending")) }), func() V { return field(field(vnext, "effectQueue"), "length") })) {
		var tmp74 V = field(vnext, "effectQueue")
		var pending V = field(tmp74, 0)
		var rest V = method(tmp74, "slice", 1)

		return object(spread{vnext}, pair{"pending", pending}, pair{"effectQueue", rest}, pair{"phase", "resolving"}, pair{"aim", choose(and(and(binary("===", field(pending, "type"), "aoe"), func() V { return !truth(field(pending, "resumed")) }), func() V { return field(field(pending, "queue"), "length") }), func() V {
			return object(pair{"source", field(pending, "source")}, pair{"target", field(field(pending, "queue"), float64(0))}, pair{"targets", field(pending, "queue")}, pair{"key", field(vnext, "seq")})
		}, func() V {
			return choose(and(binary("in", "target", pending), func() V { return binary("!==", field(pending, "target"), undef) }), func() V {
				return object(pair{"source", field(pending, "source")}, pair{"target", field(pending, "target")}, pair{"key", field(vnext, "seq")})
			}, func() V { return nil })
		})}, pair{"seq", binary("+", field(vnext, "seq"), float64(1))})
	}
	if truth(and(and(!truth(field(vnext, "caiEnd")), func() V { return binary("===", field(vnext, "phase"), "play") }), func() V { return !truth(field(field(field(vnext, "players"), field(vnext, "turn")), "alive")) })) {
		return endTurn(vnext)
	}
	return vnext
}
func reduce(args ...V) V {
	var vs V = argument(args, 0)
	var va V = argument(args, 1)
	switch field(va, "type") {
	case "MULLIGAN_KEEP":

		fallthrough
	case "MULLIGAN_REDRAW":
		return vs
	case "BINGJIAN":
		{
			var source V = field(va, "playerId")
			if truth(!truth(bingjianReady(vs, source))) {
				return vs
			}
			if truth(!truth(field(field(field(vs, "players"), source), "isHuman"))) {
				return startBingjian(vs, source)
			}
			return object(spread{vs}, pair{"phase", "skill"}, pair{"selectedCardId", nil}, pair{"selectedTargets", array()}, pair{"skillPrompt", object(pair{"type", "bingjian"}, pair{"source", source}, pair{"queue", array(source)}, pair{"confirm", true})})
		}
	case "BINGJIAN_CONFIRM":
		{
			var pr V = field(vs, "skillPrompt")
			if truth(or(or(or(binary("!==", field(vs, "phase"), "skill"), func() V { return binary("!==", field(pr, "type"), "bingjian") }), func() V { return !truth(field(pr, "confirm")) }), func() V { return binary("!==", field(pr, "source"), call(humanId, vs)) })) {
				return vs
			}
			var vnext V = object(spread{vs}, pair{"phase", "play"}, pair{"skillPrompt", nil})
			return choose(field(va, "use"), func() V { return startBingjian(vnext, field(pr, "source")) }, func() V { return vnext })
		}
	case "BINGJIAN_GIVE":
		{
			var pr V = field(vs, "skillPrompt")
			if truth(or(or(or(binary("!==", field(vs, "phase"), "skill"), func() V { return binary("!==", field(pr, "type"), "bingjian") }), func() V { return field(pr, "confirm") }), func() V { return binary("!==", field(field(pr, "queue"), float64(0)), call(humanId, vs)) })) {
				return vs
			}
			var pid V = field(field(pr, "queue"), float64(0))
			var card V = method(field(field(field(vs, "players"), pid), "hand"), "find", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return and(binary("===", field(vc, "id"), field(va, "cardId")), func() V { return bingjianSha(vs, pid, vc) })
			}))
			if truth(and(binary("!==", field(va, "cardId"), nil), func() V { return !truth(card) })) {
				return vs
			}
			return askBingjian(answerBingjian(vs, field(pr, "source"), pid, card), field(pr, "source"), method(field(pr, "queue"), "slice", float64(1)))
		}
	case "QIANRU_GIVE":

		fallthrough
	case "YINCE":

		fallthrough
	case "CAI_PASS":
		return vs
	case "DU_BANGZHU":
		return doDuBangzhu(vs, field(va, "playerId"))
	case "DU_ZETU":
		return choose(and(and(binary("===", field(vs, "phase"), "skill"), func() V { return binary("===", field(field(vs, "skillPrompt"), "type"), "duZetu") }), func() V { return binary("===", call(humanId, vs), field(field(vs, "skillPrompt"), "source")) }), func() V { return decideDuZetu(vs, field(va, "choice")) }, func() V { return vs })
	case "DU_ACTIVATE":

		fallthrough
	case "DU_TARGET":

		fallthrough
	case "DU_CARD":

		fallthrough
	case "DU_CONFIRM":

		fallthrough
	case "DU_PASS":
		return answerDu(vs, va)
	case "KATSURAGI_MODE":

		fallthrough
	case "KATSURAGI_SELECT":

		fallthrough
	case "KATSURAGI_TARGET":

		fallthrough
	case "KATSURAGI_CONFIRM":

		fallthrough
	case "KATSURAGI_PASS":
		return chooseKatsuragi(vs, va)
	case "XU_TOGGLE_VIEW":
		return choose(and(and(canUseZone(field(field(vs, "players"), call(humanId, vs)), "buildings"), func() V { return field(field(field(vs, "players"), call(humanId, vs)), "alive") }), func() V { return !truth(field(vs, "inkCommit")) }), func() V {
			return object(spread{vs}, pair{"xuView", !truth(field(vs, "xuView"))}, pair{"selectedCardId", nil}, pair{"selectedTargets", array()}, pair{"inkDeclare", nil})
		}, func() V { return vs })
	case "CHOUJIAN_START":
		return vs
	case "CHOUJIAN_SELECT":
		{
			var pr V = field(vs, "skillPrompt")
			if truth(or(or(or(binary("!==", field(vs, "phase"), "skill"), func() V { return binary("!==", field(pr, "type"), "choujian") }), func() V {
				return !truth(field(field(field(vs, "players"), field(field(pr, "queue"), float64(0))), "isHuman"))
			}), func() V {
				return !truth(ownedCard(field(field(vs, "players"), field(field(pr, "queue"), float64(0))), field(va, "cardId")))
			})) {
				return vs
			}
			return object(spread{vs}, pair{"skillPrompt", object(spread{pr}, pair{"selectedIds", choose(method(field(pr, "selectedIds"), "includes", field(va, "cardId")), func() V {
				return method(field(pr, "selectedIds"), "filter", fn(func(args ...V) V {
					var vid V = argument(args, 0)
					return binary("!==", vid, field(va, "cardId"))
				}))
			}, func() V { return array(spread{field(pr, "selectedIds")}, field(va, "cardId")) })})})
		}
	case "CHOUJIAN_CONFIRM":
		{
			var pr V = field(vs, "skillPrompt")
			if truth(or(or(or(binary("!==", field(vs, "phase"), "skill"), func() V { return binary("!==", field(pr, "type"), "choujian") }), func() V {
				return !truth(field(field(field(vs, "players"), field(field(pr, "queue"), float64(0))), "isHuman"))
			}), func() V {
				return method(field(pr, "selectedIds"), "some", fn(func(args ...V) V {
					var vid V = argument(args, 0)
					return !truth(ownedCard(field(field(vs, "players"), field(field(pr, "queue"), float64(0))), vid))
				}))
			})) {
				return vs
			}
			var vn V = donateBuildings(vs, field(pr, "source"), field(field(pr, "queue"), float64(0)), field(pr, "selectedIds"))
			return processChoujian(object(spread{vn}, pair{"skillPrompt", object(spread{pr}, pair{"queue", method(field(pr, "queue"), "slice", float64(1))}, pair{"selectedIds", array()})}))
		}
	case "BUILDING_PAY_SELECT":
		{
			var pr V = field(vs, "skillPrompt")
			if truth(or(or(or(binary("!==", field(vs, "phase"), "skill"), func() V { return binary("!==", field(pr, "type"), "buildingpay") }), func() V { return !truth(field(field(field(vs, "players"), field(pr, "source")), "isHuman")) }), func() V {
				return !truth(method(field(field(field(vs, "players"), field(pr, "source")), "buildings"), "some", fn(func(args ...V) V {
					var vc V = argument(args, 0)
					return binary("===", field(vc, "id"), field(va, "cardId"))
				})))
			})) {
				return vs
			}
			if truth(method(field(pr, "selectedIds"), "includes", field(va, "cardId"))) {
				return object(spread{vs}, pair{"skillPrompt", object(spread{pr}, pair{"selectedIds", method(field(pr, "selectedIds"), "filter", fn(func(args ...V) V {
					var vid V = argument(args, 0)
					return binary("!==", vid, field(va, "cardId"))
				}))})})
			}
			return choose(binary(">=", field(field(pr, "selectedIds"), "length"), field(pr, "x")), func() V { return vs }, func() V {
				return object(spread{vs}, pair{"skillPrompt", object(spread{pr}, pair{"selectedIds", array(spread{field(pr, "selectedIds")}, field(va, "cardId"))})})
			})
		}
	case "BUILDING_PAY_CONFIRM":
		return choose(and(and(binary("===", field(vs, "phase"), "skill"), func() V { return binary("===", field(field(vs, "skillPrompt"), "type"), "buildingpay") }), func() V {
			return field(field(field(vs, "players"), field(field(vs, "skillPrompt"), "source")), "isHuman")
		}), func() V { return payBuildings(vs) }, func() V { return vs })
	case "BUILDING_REWARD_SELECT":
		{
			var pr V = field(vs, "skillPrompt")
			if truth(or(or(or(binary("!==", field(vs, "phase"), "skill"), func() V { return binary("!==", field(pr, "type"), "buildingreward") }), func() V {
				return !truth(field(field(field(vs, "players"), field(field(pr, "queue"), float64(0))), "isHuman"))
			}), func() V {
				return !truth(method(array(float64(1), float64(2), float64(3)), "includes", field(va, "option")))
			})) {
				return vs
			}
			if truth(method(field(pr, "selected"), "includes", field(va, "option"))) {
				return object(spread{vs}, pair{"skillPrompt", object(spread{pr}, pair{"selected", method(field(pr, "selected"), "filter", fn(func(args ...V) V {
					var vx V = argument(args, 0)
					return binary("!==", vx, field(va, "option"))
				}))})})
			}
			return object(spread{vs}, pair{"skillPrompt", object(spread{pr}, pair{"selected", array(field(va, "option"))})})
		}
	case "BUILDING_REWARD_CONFIRM":
		{
			var pr V = field(vs, "skillPrompt")
			if truth(or(or(or(binary("!==", field(vs, "phase"), "skill"), func() V { return binary("!==", field(pr, "type"), "buildingreward") }), func() V {
				return !truth(field(field(field(vs, "players"), field(field(pr, "queue"), float64(0))), "isHuman"))
			}), func() V { return binary("!==", field(field(pr, "selected"), "length"), float64(1)) })) {
				return vs
			}
			var vn V = rewardBuildings(vs, field(field(pr, "queue"), float64(0)), field(pr, "selected"))
			return processBuildingRewards(object(spread{vn}, pair{"skillPrompt", object(spread{pr}, pair{"queue", method(field(pr, "queue"), "slice", float64(1))}, pair{"selected", array()})}))
		}
	case "YUXUE_TARGET":
		{
			var pr V = field(vs, "skillPrompt")
			return choose(and(and(binary("===", field(vs, "phase"), "skill"), func() V { return binary("===", field(pr, "type"), "yuxue") }), func() V { return field(field(field(vs, "players"), field(va, "playerId")), "alive") }), func() V {
				return object(spread{vs}, pair{"skillPrompt", object(spread{pr}, pair{"target", field(va, "playerId")})})
			}, func() V { return vs })
		}
	case "YUXUE_CONFIRM":

		fallthrough
	case "YUXUE_PASS":
		{
			var pr V = field(vs, "skillPrompt")
			var ctx V = field(vs, "damageContext")
			if truth(or(or(or(binary("!==", field(vs, "phase"), "skill"), func() V { return binary("!==", field(pr, "type"), "yuxue") }), func() V { return !truth(ctx) }), func() V { return binary("===", field(ctx, "yuxueX"), undef) })) {
				return vs
			}
			if truth(and(binary("===", field(va, "type"), "YUXUE_CONFIRM"), func() V {
				return or(binary("===", field(pr, "target"), nil), func() V { return !truth(field(field(field(vs, "players"), field(pr, "target")), "alive")) })
			})) {
				return vs
			}
			var vnext V = object(spread{vs}, pair{"skillPrompt", nil}, pair{"phase", "play"}, pair{"damageContext", object(spread{ctx}, pair{"yuxueX", undef})})
			if truth(binary("===", field(va, "type"), "YUXUE_CONFIRM")) {
				vnext = skillActivationCue(vnext, field(pr, "source"), "yuxue")
				vnext = gainArmor(vnext, field(pr, "source"), field(pr, "target"), field(pr, "amount"))
			}
			return continueDamage(vnext, true)
		}
	case "HUANG_BANGZHU":
		return doHuangBangzhu(vs, field(va, "playerId"), field(va, "cardIds"), field(va, "declared"))
	case "SHULU":
		return doShulu(vs, field(va, "playerId"), field(va, "target"))
	case "USE_WANZUN":
		{
			if truth(!truth(field(wanzunUsability(vs, field(va, "playerId")), "ok"))) {
				return vs
			}
			var source V = field(va, "playerId")
			if truth(field(va, "targets")) {
				return startWanzun(vs, source, field(va, "targets"))
			}
			var cand V = wanzunCandidates(vs, source)
			if truth(!truth(field(field(field(vs, "players"), source), "isHuman"))) {
				return startWanzun(vs, source, aiWanzunTargets(vs, source))
			}
			if truth(binary("<=", field(cand, "length"), float64(2))) {
				return startWanzun(vs, source, cand)
			}
			return object(spread{vs}, pair{"phase", "skill"}, pair{"skillPrompt", object(pair{"type", "wanzunpick"}, pair{"source", source}, pair{"picks", array()})}, pair{"selectedCardId", nil}, pair{"selectedTargets", array()})
		}
	case "WANZUN_PICK":
		{
			var pr V = field(vs, "skillPrompt")
			if truth(or(or(binary("!==", field(vs, "phase"), "skill"), func() V { return binary("!==", field(pr, "type"), "wanzunpick") }), func() V {
				return !truth(method(wanzunCandidates(vs, field(pr, "source")), "includes", field(va, "playerId")))
			})) {
				return vs
			}
			if truth(method(field(pr, "picks"), "includes", field(va, "playerId"))) {
				return object(spread{vs}, pair{"skillPrompt", object(spread{pr}, pair{"picks", method(field(pr, "picks"), "filter", fn(func(args ...V) V {
					var vid V = argument(args, 0)
					return binary("!==", vid, field(va, "playerId"))
				}))})})
			}
			return choose(binary(">=", field(field(pr, "picks"), "length"), float64(2)), func() V { return vs }, func() V {
				return object(spread{vs}, pair{"skillPrompt", object(spread{pr}, pair{"picks", array(spread{field(pr, "picks")}, field(va, "playerId"))})})
			})
		}
	case "WANZUN_GO":
		{
			var pr V = field(vs, "skillPrompt")
			if truth(or(or(binary("!==", field(vs, "phase"), "skill"), func() V { return binary("!==", field(pr, "type"), "wanzunpick") }), func() V { return !truth(field(field(pr, "picks"), "length")) })) {
				return vs
			}
			return startWanzun(object(spread{vs}, pair{"phase", "play"}, pair{"skillPrompt", nil}), field(pr, "source"), field(pr, "picks"))
		}
	case "WANZUN_CANCEL":
		{
			var pr V = field(vs, "skillPrompt")
			return choose(and(binary("===", field(vs, "phase"), "skill"), func() V { return binary("===", field(pr, "type"), "wanzunpick") }), func() V { return object(spread{vs}, pair{"phase", "play"}, pair{"skillPrompt", nil}) }, func() V { return vs })
		}
	case "WANZUN_SELECT":
		{
			var pr V = field(vs, "skillPrompt")
			if truth(or(or(or(binary("!==", field(vs, "phase"), "skill"), func() V { return binary("!==", field(pr, "type"), "wanzun") }), func() V { return binary("!==", field(field(pr, "queue"), float64(0)), call(humanId, vs)) }), func() V {
				return !truth(ownedCard(field(field(vs, "players"), call(humanId, vs)), field(va, "cardId")))
			})) {
				return vs
			}
			return object(spread{vs}, pair{"skillPrompt", object(spread{pr}, pair{"selectedId", choose(binary("===", field(pr, "selectedId"), field(va, "cardId")), func() V { return nil }, func() V { return field(va, "cardId") })})})
		}
	case "WANZUN_CONFIRM":
		{
			var pr V = field(vs, "skillPrompt")
			if truth(or(or(or(or(binary("!==", field(vs, "phase"), "skill"), func() V { return binary("!==", field(pr, "type"), "wanzun") }), func() V { return binary("!==", field(field(pr, "queue"), float64(0)), call(humanId, vs)) }), func() V { return !truth(field(pr, "selectedId")) }), func() V {
				return !truth(ownedCard(field(field(vs, "players"), call(humanId, vs)), field(pr, "selectedId")))
			})) {
				return vs
			}
			var vnext V = moveToDeck(vs, array(object(pair{"playerId", call(humanId, vs)}, pair{"cardId", field(pr, "selectedId")})), "bottom")
			return processWanzun(object(spread{vnext}, pair{"skillPrompt", object(spread{pr}, pair{"queue", method(field(pr, "queue"), "slice", float64(1))}, pair{"count", binary("+", field(pr, "count"), float64(1))}, pair{"selectedId", nil})}))
		}
	case "CIYOU_CHOOSE":
		{
			var pr V = field(vs, "skillPrompt")
			return choose(and(and(binary("===", field(vs, "phase"), "skill"), func() V { return binary("===", field(pr, "type"), "ciyou") }), func() V { return binary("===", field(pr, "source"), call(humanId, vs)) }), func() V { return chooseCiyou(vs, field(va, "end")) }, func() V { return vs })
		}
	case "CIYOU_MOVE":
		{
			var pr V = field(vs, "skillPrompt")
			if truth(or(or(or(or(or(binary("!==", field(vs, "phase"), "skill"), func() V { return binary("!==", field(pr, "type"), "ciyou") }), func() V { return binary("!==", field(pr, "source"), call(humanId, vs)) }), func() V { return binary("!==", field(pr, "stage"), "order") }), func() V { return !truth(method(vNumber, "isInteger", field(va, "index"))) }), func() V {
				return !truth(method(array(-number(float64(1)), float64(1)), "includes", field(va, "direction")))
			})) {
				return vs
			}
			var vj V = binary("+", field(va, "index"), field(va, "direction"))
			if truth(or(or(or(binary("<", field(va, "index"), float64(0)), func() V { return binary(">=", field(va, "index"), field(field(pr, "cards"), "length")) }), func() V { return binary("<", vj, float64(0)) }), func() V { return binary(">=", vj, field(field(pr, "cards"), "length")) })) {
				return vs
			}
			var cards V = array(spread{field(pr, "cards")})
			var tmp75 V = array(field(cards, vj), field(cards, field(va, "index")))
			setField(cards, field(va, "index"), field(tmp75, 0))
			setField(cards, vj, field(tmp75, 1))

			return object(spread{vs}, pair{"skillPrompt", object(spread{pr}, pair{"cards", cards})})
		}
	case "CIYOU_REORDER":
		{
			var pr V = field(vs, "skillPrompt")
			if truth(or(or(or(binary("!==", field(vs, "phase"), "skill"), func() V { return binary("!==", field(pr, "type"), "ciyou") }), func() V { return binary("!==", field(pr, "source"), call(humanId, vs)) }), func() V { return binary("!==", field(pr, "stage"), "order") })) {
				return vs
			}
			var from V = method(field(pr, "cards"), "findIndex", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return binary("===", field(vc, "id"), field(va, "cardId"))
			}))
			var to V = method(field(pr, "cards"), "findIndex", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return binary("===", field(vc, "id"), field(va, "targetId"))
			}))
			if truth(or(or(binary("<", from, float64(0)), func() V { return binary("<", to, float64(0)) }), func() V { return binary("===", from, to) })) {
				return vs
			}
			var cards V = array(spread{field(pr, "cards")})
			_ = method(cards, "splice", to, float64(0), field(method(cards, "splice", from, float64(1)), float64(0)))
			return object(spread{vs}, pair{"skillPrompt", object(spread{pr}, pair{"cards", cards})})
		}
	case "CIYOU_CONFIRM":
		{
			var pr V = field(vs, "skillPrompt")
			return choose(and(and(binary("===", field(vs, "phase"), "skill"), func() V { return binary("===", field(pr, "type"), "ciyou") }), func() V { return binary("===", field(pr, "source"), call(humanId, vs)) }), func() V { return finishCiyou(vs) }, func() V { return vs })
		}
	case "USE_HUIDI":
		{
			if truth(!truth(field(huidiUsability(vs, field(va, "playerId")), "ok"))) {
				return vs
			}
			var vnext V = updatePlayer(vs, field(va, "playerId"), fn(func(args ...V) V {
				var vp V = argument(args, 0)
				return object(spread{vp}, pair{"huidiUsed", true})
			}))
			pid := field(va, "playerId")
			vnext = skillVoiceCue(vnext, pid, jiangTake("huidi", int(number(field(vs, "round"))+number(pid))))
			vnext = skillActivationCue(vnext, pid, "huidi")
			return pushLog(object(spread{vnext}, pair{"huidi", object(pair{"source", field(va, "playerId")}, pair{"floodRound", binary("+", field(vs, "round"), float64(1))}, pair{"aftermathRound", binary("+", field(vs, "round"), float64(2))})}), concat("", nameOf(vs, field(va, "playerId")), " 发动限定技【毁堤】：第 ", binary("+", field(vs, "round"), float64(1)), " 轮【冲淹】，第 ", binary("+", field(vs, "round"), float64(2)), " 轮【余祸】。"), "system")
		}
	case "LIANMOU_OFFER":
		return choose(and(and(binary("===", field(vs, "phase"), "skill"), func() V { return binary("===", field(field(vs, "skillPrompt"), "type"), "lianmou") }), func() V {
			return binary("===", field(field(field(vs, "skillPrompt"), "queue"), float64(0)), call(humanId, vs))
		}), func() V { return processOffers(offer(vs, field(va, "accept"))) }, func() V { return vs })
	case "SKILL_MODE":
		return choose(and(and(binary("===", field(vs, "phase"), "skill"), func() V { return binary("===", field(field(vs, "skillPrompt"), "type"), "target") }), func() V {
			return binary("===", field(field(field(vs, "skillPrompt"), "queue"), float64(0)), call(humanId, vs))
		}), func() V {
			return object(spread{vs}, pair{"skillPrompt", object(spread{field(vs, "skillPrompt")}, pair{"operation", field(va, "operation")}, pair{"candidate", nil})})
		}, func() V { return vs })
	case "SKILL_SELECT":
		{
			var pr V = field(vs, "skillPrompt")
			if truth(or(or(or(binary("!==", field(vs, "phase"), "skill"), func() V { return binary("!==", field(pr, "type"), "target") }), func() V { return binary("!==", field(field(pr, "queue"), float64(0)), call(humanId, vs)) }), func() V { return !truth(method(skillTargetOptions(vs), "includes", field(va, "playerId"))) })) {
				return vs
			}
			return object(spread{vs}, pair{"skillPrompt", object(spread{pr}, pair{"candidate", choose(binary("===", field(pr, "candidate"), field(va, "playerId")), func() V { return nil }, func() V { return field(va, "playerId") })})})
		}
	case "SKILL_CONFIRM":
		{
			var pr V = field(vs, "skillPrompt")
			if truth(or(or(or(or(binary("!==", field(vs, "phase"), "skill"), func() V { return binary("!==", field(pr, "type"), "target") }), func() V { return binary("!==", field(field(pr, "queue"), float64(0)), call(humanId, vs)) }), func() V { return binary("===", field(pr, "candidate"), nil) }), func() V { return !truth(method(skillTargetOptions(vs), "includes", field(pr, "candidate"))) })) {
				return vs
			}
			return processTargetEdits(modifiedTargets(vs, pr, field(pr, "candidate")))
		}
	case "SKILL_PASS":
		{
			var pr V = field(vs, "skillPrompt")
			return choose(and(and(binary("===", field(vs, "phase"), "skill"), func() V { return binary("===", field(pr, "type"), "target") }), func() V { return binary("===", field(field(pr, "queue"), float64(0)), call(humanId, vs)) }), func() V { return processTargetEdits(modifiedTargets(vs, pr, nil)) }, func() V { return vs })
		}
	case "FLOOD_KEEP":
		{
			var pr V = field(vs, "skillPrompt")
			if truth(or(or(or(or(binary("!==", field(vs, "phase"), "skill"), func() V { return binary("!==", field(pr, "type"), "chongyan") }), func() V { return binary("!==", field(pr, "playerId"), call(humanId, vs)) }), func() V { return !truth(field(field(field(vs, "players"), call(humanId, vs)), "meng")) }), func() V { return binary("!==", field(va, "area"), "hand") })) {
				return vs
			}
			var me V = field(field(vs, "players"), call(humanId, vs))
			if truth(!truth(method(field(me, "hand"), "some", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return binary("===", field(vc, "id"), field(va, "cardId"))
			})))) {
				return vs
			}
			var keepN V = binary("-", field(field(me, "hand"), "length"), floodDropCount(me))
			if truth(method(field(pr, "keep"), "includes", field(va, "cardId"))) {
				return object(spread{vs}, pair{"skillPrompt", object(spread{pr}, pair{"keep", method(field(pr, "keep"), "filter", fn(func(args ...V) V {
					var vid V = argument(args, 0)
					return binary("!==", vid, field(va, "cardId"))
				}))})})
			}
			return choose(binary(">=", field(field(pr, "keep"), "length"), keepN), func() V { return vs }, func() V {
				return object(spread{vs}, pair{"skillPrompt", object(spread{pr}, pair{"keep", array(spread{field(pr, "keep")}, field(va, "cardId"))})})
			})
		}
	case "FLOOD_CONFIRM":
		{
			var pr V = field(vs, "skillPrompt")
			if truth(or(or(binary("!==", field(vs, "phase"), "skill"), func() V { return binary("!==", field(pr, "type"), "chongyan") }), func() V { return binary("!==", field(pr, "playerId"), call(humanId, vs)) })) {
				return vs
			}
			if truth(and(field(field(pr, "keep"), "length"), func() V {
				return binary("!==", field(field(pr, "keep"), "length"), binary("-", field(field(field(field(vs, "players"), call(humanId, vs)), "hand"), "length"), floodDropCount(field(field(vs, "players"), call(humanId, vs)))))
			})) {
				return vs
			}
			return finishFlood(floodDiscard(vs, call(humanId, vs), choose(field(field(pr, "keep"), "length"), func() V { return field(pr, "keep") }, func() V { return nil })))
		}
	case "RESTART":
		return createGame(field(va, "config"))
	case "SELECT_CARD":
		{
			var pr V = field(vs, "skillPrompt")
			if truth(and(binary("===", field(vs, "phase"), "skill"), func() V { return binary("===", field(pr, "type"), "bingjian") })) {
				var pid V = field(field(pr, "queue"), float64(0))
				if truth(or(or(field(pr, "confirm"), func() V { return binary("!==", pid, call(humanId, vs)) }), func() V {
					return !truth(method(field(field(field(vs, "players"), pid), "hand"), "some", fn(func(args ...V) V {
						var vc V = argument(args, 0)
						return and(binary("===", field(vc, "id"), field(va, "cardId")), func() V { return bingjianSha(vs, pid, vc) })
					})))
				})) {
					return vs
				}
				return object(spread{vs}, pair{"selectedCardId", choose(binary("===", field(vs, "selectedCardId"), field(va, "cardId")), func() V { return nil }, func() V { return field(va, "cardId") })})
			}
			if truth(field(vs, "wyq")) {
				if truth(or(or(or(binary("!==", field(field(vs, "wyq"), "mode"), "zhijian"), func() V { return binary("!==", field(vs, "phase"), "play") }), func() V { return binary("!==", field(vs, "turn"), call(humanId, vs)) }), func() V {
					return !truth(method(realHand(field(field(vs, "players"), call(humanId, vs))), "some", fn(func(args ...V) V {
						var vc V = argument(args, 0)
						return binary("===", field(vc, "id"), field(va, "cardId"))
					})))
				})) {
					return vs
				}
				var on V = method(field(field(vs, "wyq"), "cards"), "includes", field(va, "cardId"))
				if truth(and(!truth(on), func() V { return binary(">=", field(field(field(vs, "wyq"), "cards"), "length"), float64(2)) })) {
					return vs
				}
				return object(spread{vs}, pair{"wyq", object(spread{field(vs, "wyq")}, pair{"cards", choose(on, func() V {
					return method(field(field(vs, "wyq"), "cards"), "filter", fn(func(args ...V) V {
						var vid V = argument(args, 0)
						return binary("!==", vid, field(va, "cardId"))
					}))
				}, func() V { return array(spread{field(field(vs, "wyq"), "cards")}, field(va, "cardId")) })})})
			}
			if truth(or(or(binary("===", field(vs, "phase"), "respond"), func() V { return binary("===", dyingAsker(vs), call(humanId, vs)) }), func() V {
				return and(and(binary("===", field(vs, "phase"), "skill"), func() V { return binary("===", field(field(vs, "skillPrompt"), "type"), "wuxie") }), func() V { return binary("===", field(field(vs, "skillPrompt"), "source"), call(humanId, vs)) })
			})) {
				return object(spread{vs}, pair{"selectedCardId", choose(binary("===", field(vs, "selectedCardId"), field(va, "cardId")), func() V { return nil }, func() V { return field(va, "cardId") })})
			}
			if truth(or(binary("!==", field(vs, "phase"), "play"), func() V { return binary("!==", field(vs, "turn"), call(humanId, vs)) })) {
				return vs
			}
			if truth(field(vs, "inkCommit")) {
				return vs
			}
			if truth(binary("===", field(vs, "selectedCardId"), field(va, "cardId"))) {
				return object(spread{vs}, pair{"selectedCardId", nil}, pair{"selectedTargets", array()}, pair{"inkDeclare", nil})
			}
			return object(spread{vs}, pair{"selectedCardId", field(va, "cardId")}, pair{"selectedTargets", array()}, pair{"inkDeclare", nil})
		}
	case "TOGGLE_TARGET":
		{
			if truth(field(vs, "wyq")) {
				var w V = field(vs, "wyq")
				if truth(or(binary("!==", field(vs, "phase"), "play"), func() V { return binary("!==", field(vs, "turn"), call(humanId, vs)) })) {
					return vs
				}
				var pid V = field(va, "playerId")
				if truth(binary("===", field(w, "target"), pid)) {
					return object(spread{vs}, pair{"wyq", object(spread{w}, pair{"target", nil})})
				}
				if truth(binary("===", field(w, "mode"), "zhijian")) {
					return choose(method(zhijianTargets(vs, call(humanId, vs)), "includes", pid), func() V { return object(spread{vs}, pair{"wyq", object(spread{w}, pair{"target", pid})}) }, func() V { return vs })
				}
				if truth(binary("===", field(w, "from"), nil)) {
					return choose(method(chujianFroms(vs), "includes", pid), func() V { return object(spread{vs}, pair{"wyq", object(spread{w}, pair{"from", pid})}) }, func() V { return vs })
				}
				if truth(method(chujianTargets(vs, call(humanId, vs), field(w, "from")), "includes", pid)) {
					return object(spread{vs}, pair{"wyq", object(spread{w}, pair{"target", pid})})
				}
				if truth(binary("===", pid, field(w, "from"))) {
					return object(spread{vs}, pair{"wyq", object(spread{w}, pair{"from", nil}, pair{"target", nil})})
				}
				return vs
			}
			var vc V = selectedCard(vs)
			if truth(or(!truth(vc), func() V { return binary("!==", field(vs, "phase"), "play") })) {
				return vs
			}
			if truth(inkHidden(vs, call(humanId, vs), vc)) {
				return vs
			}
			if truth(!truth(field(cardUsability(vs, call(humanId, vs), vc), "ok"))) {
				return vs
			}
			if truth(!truth(method(legalTargets(vs, call(humanId, vs), vc), "includes", field(va, "playerId")))) {
				return vs
			}
			if truth(method(field(vs, "selectedTargets"), "includes", field(va, "playerId"))) {
				return object(spread{vs}, pair{"selectedTargets", method(field(vs, "selectedTargets"), "filter", fn(func(args ...V) V {
					var vid V = argument(args, 0)
					return binary("!==", vid, field(va, "playerId"))
				}))})
			}
			var vmax V = maxTargets(vs, call(humanId, vs), vc)
			var kept V = choose(binary(">=", field(field(vs, "selectedTargets"), "length"), vmax), func() V {
				return method(field(vs, "selectedTargets"), "slice", float64(0), binary("-", vmax, float64(1)))
			}, func() V { return field(vs, "selectedTargets") })
			return object(spread{vs}, pair{"selectedTargets", array(spread{kept}, field(va, "playerId"))})
		}
	case "WEIAN":
		{
			var pd V = field(vs, "pending")
			if truth(or(or(binary("!==", field(vs, "phase"), "respond"), func() V { return binary("!==", field(pd, "type"), "sha") }), func() V { return !truth(field(field(vs, "ask"), "weian")) })) {
				return vs
			}
			return useWeian(vs, call(humanId, vs), field(pd, "source"))
		}
	case "FENGGONG_TOGGLE":
		{
			var pr V = field(vs, "skillPrompt")
			if truth(or(or(binary("!==", field(vs, "phase"), "skill"), func() V { return binary("!==", field(pr, "type"), "fenggong") }), func() V { return binary("!==", field(pr, "source"), call(humanId, vs)) })) {
				return vs
			}
			pick := field(va, "pick")
			if pick != float64(1) && pick != float64(2) && pick != float64(3) {
				return vs
			}
			var on V = method(field(pr, "picks"), "includes", pick)
			if truth(and(!truth(on), func() V { return binary(">=", field(field(pr, "picks"), "length"), float64(2)) })) {
				return vs
			}
			return object(spread{vs}, pair{"skillPrompt", object(spread{pr}, pair{"picks", choose(on, func() V {
				return method(field(pr, "picks"), "filter", fn(func(args ...V) V {
					var vx V = argument(args, 0)
					return binary("!==", vx, field(va, "pick"))
				}))
			}, func() V { return array(spread{field(pr, "picks")}, field(va, "pick")) })})})
		}
	case "FENGGONG_CONFIRM":
		{
			var pr V = field(vs, "skillPrompt")
			if truth(or(or(or(binary("!==", field(vs, "phase"), "skill"), func() V { return binary("!==", field(pr, "type"), "fenggong") }), func() V { return binary("!==", field(pr, "source"), call(humanId, vs)) }), func() V { return binary("!==", field(field(pr, "picks"), "length"), float64(2)) })) {
				return vs
			}
			return startChoujian(applyFenggong(vs, field(pr, "source"), field(pr, "picks")), field(pr, "source"))
		}
	case "GUILU":

		fallthrough
	case "GUILU_AS":
		return vs
	case "KAIGE_TARGET":
		{
			var pr V = field(vs, "skillPrompt")
			return choose(and(and(and(binary("===", field(vs, "phase"), "skill"), func() V { return binary("===", field(pr, "type"), "kaige") }), func() V { return binary("===", field(pr, "source"), call(humanId, vs)) }), func() V { return method(field(pr, "targets"), "includes", field(va, "target")) }), func() V {
				return object(spread{vs}, pair{"skillPrompt", object(spread{pr}, pair{"target", field(va, "target")})})
			}, func() V { return vs })
		}
	case "KAIGE":
		{
			var pr V = field(vs, "skillPrompt")
			if truth(or(or(binary("!==", field(vs, "phase"), "skill"), func() V { return binary("!==", field(pr, "type"), "kaige") }), func() V { return binary("!==", field(pr, "source"), call(humanId, vs)) })) {
				return vs
			}
			var back V = object(spread{vs}, pair{"skillPrompt", nil}, pair{"phase", "play"})
			return choose(field(va, "use"), func() V {
				return doKaige(back, field(pr, "source"), field(pr, "user"), field(pr, "target"), field(pr, "kind"), field(pr, "targets"))
			}, func() V { return back })
		}
	case "HUOMO_START":
		{
			if truth(!truth(field(huomoUsability(vs, field(va, "playerId")), "ok"))) {
				return vs
			}
			var vnext V = updatePlayer(vs, field(va, "playerId"), fn(func(args ...V) V {
				var vp V = argument(args, 0)
				return object(spread{vp}, pair{"huomoPlay", true})
			}))
			if truth(!truth(field(field(field(vs, "players"), field(va, "playerId")), "isHuman"))) {
				return aiHuomoPlay(vnext, field(va, "playerId"))
			}
			return object(spread{vnext}, pair{"phase", "skill"}, pair{"skillPrompt", object(pair{"type", "huomo"}, pair{"source", field(va, "playerId")}, pair{"when", "play"}, pair{"target", nil}, pair{"picks", array()})}, pair{"selectedCardId", nil}, pair{"selectedTargets", array()})
		}
	case "HUOMO_TARGET":
		{
			var pr V = field(vs, "skillPrompt")
			if truth(or(or(or(binary("!==", field(vs, "phase"), "skill"), func() V { return binary("!==", field(pr, "type"), "huomo") }), func() V { return binary("!==", field(pr, "source"), call(humanId, vs)) }), func() V { return !truth(field(field(field(vs, "players"), field(va, "playerId")), "alive")) })) {
				return vs
			}
			var vx V = method(vMath, "max", float64(0), field(field(field(vs, "players"), field(pr, "source")), "hp"))
			return object(spread{vs}, pair{"skillPrompt", object(spread{pr}, pair{"target", choose(binary("===", field(pr, "target"), field(va, "playerId")), func() V { return nil }, func() V { return field(va, "playerId") })}, pair{"picks", array()}, pair{"order", choose(binary("===", field(pr, "when"), "prepare"), func() V {
				return method(method(field(vs, "deck"), "slice", float64(0), vx), "map", fn(func(args ...V) V {
					var vc V = argument(args, 0)
					return field(vc, "id")
				}))
			}, func() V { return undef })})})
		}
	case "HUOMO_MOVE":
		{
			var pr V = field(vs, "skillPrompt")
			if truth(or(or(or(binary("!==", field(vs, "phase"), "skill"), func() V { return binary("!==", field(pr, "type"), "huomo") }), func() V { return binary("!==", field(pr, "source"), call(humanId, vs)) }), func() V { return !truth(field(pr, "order")) })) {
				return vs
			}
			var vi V = method(field(pr, "order"), "indexOf", field(va, "cardId"))
			var vj V = binary("+", vi, field(va, "dir"))
			if truth(or(or(binary("<", vi, float64(0)), func() V { return binary("<", vj, float64(0)) }), func() V { return binary(">=", vj, field(field(pr, "order"), "length")) })) {
				return vs
			}
			var vorder V = array(spread{field(pr, "order")})
			var tmp76 V = array(field(vorder, vj), field(vorder, vi))
			setField(vorder, vi, field(tmp76, 0))
			setField(vorder, vj, field(tmp76, 1))

			return object(spread{vs}, pair{"skillPrompt", object(spread{pr}, pair{"order", vorder})})
		}
	case "HUOMO_REORDER":
		{
			var pr V = field(vs, "skillPrompt")
			if truth(or(or(or(binary("!==", field(vs, "phase"), "skill"), func() V { return binary("!==", field(pr, "type"), "huomo") }), func() V { return binary("!==", field(pr, "source"), call(humanId, vs)) }), func() V { return !truth(field(pr, "order")) })) {
				return vs
			}
			var from V = method(field(pr, "order"), "indexOf", field(va, "cardId"))
			var to V = method(field(pr, "order"), "indexOf", field(va, "targetId"))
			if truth(or(or(binary("<", from, float64(0)), func() V { return binary("<", to, float64(0)) }), func() V { return binary("===", from, to) })) {
				return vs
			}
			var vorder V = array(spread{field(pr, "order")})
			_ = method(vorder, "splice", to, float64(0), field(method(vorder, "splice", from, float64(1)), float64(0)))
			return object(spread{vs}, pair{"skillPrompt", object(spread{pr}, pair{"order", vorder})})
		}
	case "HUOMO_PICK":
		{
			var pr V = field(vs, "skillPrompt")
			if truth(or(or(or(binary("!==", field(vs, "phase"), "skill"), func() V { return binary("!==", field(pr, "type"), "huomo") }), func() V { return binary("!==", field(pr, "source"), call(humanId, vs)) }), func() V { return binary("===", field(pr, "target"), nil) })) {
				return vs
			}
			if truth(binary("===", field(pr, "when"), "play")) {
				return choose(method(huomoTakeable(vs, field(pr, "source"), field(pr, "target")), "some", fn(func(args ...V) V {
					var vc V = argument(args, 0)
					return binary("===", field(vc, "id"), field(va, "cardId"))
				})), func() V {
					return object(spread{vs}, pair{"skillPrompt", object(spread{pr}, pair{"picks", choose(binary("===", field(field(pr, "picks"), float64(0)), field(va, "cardId")), func() V { return array() }, func() V { return array(field(va, "cardId")) })})})
				}, func() V { return vs })
			}
			if truth(!truth(method(huomoPool(vs, field(pr, "source"), field(pr, "target")), "some", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return binary("===", field(vc, "id"), field(va, "cardId"))
			})))) {
				return vs
			}
			var on V = method(field(pr, "picks"), "includes", field(va, "cardId"))
			if truth(and(!truth(on), func() V {
				return binary(">=", field(field(pr, "picks"), "length"), method(vMath, "max", float64(0), field(field(field(vs, "players"), field(pr, "source")), "hp")))
			})) {
				return vs
			}
			return object(spread{vs}, pair{"skillPrompt", object(spread{pr}, pair{"picks", choose(on, func() V {
				return method(field(pr, "picks"), "filter", fn(func(args ...V) V {
					var vx V = argument(args, 0)
					return binary("!==", vx, field(va, "cardId"))
				}))
			}, func() V { return array(spread{field(pr, "picks")}, field(va, "cardId")) })})})
		}
	case "HUOMO_CONFIRM":

		fallthrough
	case "HUOMO_SKIP":
		{
			var pr V = field(vs, "skillPrompt")
			if truth(or(or(binary("!==", field(vs, "phase"), "skill"), func() V { return binary("!==", field(pr, "type"), "huomo") }), func() V { return binary("!==", field(pr, "source"), call(humanId, vs)) })) {
				return vs
			}
			var vnext V = object(spread{vs}, pair{"skillPrompt", nil}, pair{"phase", "play"})
			if truth(binary("===", field(pr, "when"), "prepare")) {
				if truth(and(binary("===", field(va, "type"), "HUOMO_CONFIRM"), func() V { return binary("!==", field(pr, "target"), nil) })) {
					vnext = pollute(reorderTop(vnext, field(pr, "order")), field(pr, "source"), field(pr, "target"), field(pr, "picks"))
				}
				return finishPrepare(vnext)
			}
			if truth(and(and(binary("===", field(va, "type"), "HUOMO_CONFIRM"), func() V { return binary("!==", field(pr, "target"), nil) }), func() V { return field(field(pr, "picks"), "length") })) {
				return huomoUse(vnext, field(pr, "source"), field(pr, "target"), field(field(pr, "picks"), float64(0)))
			}
			if truth(and(binary("===", field(va, "type"), "HUOMO_SKIP"), func() V { return binary("===", field(pr, "target"), nil) })) {
				vnext = updatePlayer(vnext, field(pr, "source"), fn(func(args ...V) V {
					var vp V = argument(args, 0)
					return object(spread{vp}, pair{"huomoPlay", false})
				}))
			} else {
				if truth(binary("!==", field(pr, "target"), nil)) {
					vnext = skillActivationCue(vnext, field(pr, "source"), "huomo")
					vnext = pushLog(vnext, concat("", nameOf(vs, field(pr, "source")), " 发动【活墨】，查看了 ", nameOf(vs, field(pr, "target")), " 的手牌。"), "system")
				}
			}
			return vnext
		}
	case "INK_TYPE_REVEAL":
		return inkTypeReveal(vs, field(va, "playerId"), field(va, "cardId"), field(va, "declaredType"))
	case "INK_REVEAL":
		{
			if truth(or(or(binary("!==", field(vs, "turn"), field(va, "playerId")), func() V { return binary("!==", field(vs, "phase"), "play") }), func() V { return field(vs, "inkCommit") })) {
				return vs
			}
			var vc V = method(field(field(field(vs, "players"), field(va, "playerId")), "hand"), "find", fn(func(args ...V) V {
				var vx V = argument(args, 0)
				return binary("===", field(vx, "id"), field(va, "cardId"))
			}))
			if truth(or(or(or(!truth(vc), func() V { return !truth(inkHidden(vs, field(va, "playerId"), vc)) }), func() V { return !truth(field(va, "as")) }), func() V { return !truth(xuewangReady(vs, field(va, "playerId"), field(va, "as"))) })) {
				return vs
			}
			return inkDeclaredPlay(vs, field(va, "playerId"), field(vc, "id"), field(va, "as"), field(va, "targets"))
		}
	case "INK_DYING":
		{
			if truth(or(binary("!==", dyingAsker(vs), call(humanId, vs)), func() V { return !truth(field(vs, "dying")) })) {
				return vs
			}
			var vc V = method(field(field(field(vs, "players"), call(humanId, vs)), "hand"), "find", fn(func(args ...V) V {
				var vx V = argument(args, 0)
				return binary("===", field(vx, "id"), field(va, "cardId"))
			}))
			if truth(or(!truth(vc), func() V { return !truth(inkHidden(vs, call(humanId, vs), vc)) })) {
				return vs
			}
			var declared V = coalesce(field(va, "as"), func() V { return "tao" })
			if truth(and(binary("===", declared, "jiu"), func() V { return binary("!==", field(field(vs, "dying"), "victim"), call(humanId, vs)) })) {
				return vs
			}
			if truth(xuewangReady(vs, call(humanId, vs), declared)) {
				var vbase V = updatePlayer(markXuewang(vs, call(humanId, vs), declared, "使用"), call(humanId, vs), fn(func(args ...V) V {
					var vp V = argument(args, 0)
					return object(spread{vp}, pair{"hand", method(field(vp, "hand"), "map", fn(func(args ...V) V {
						var vx V = argument(args, 0)
						return choose(binary("===", field(vx, "id"), field(vc, "id")), func() V { return object(spread{vx}, pair{"kind", declared}, pair{"ink", false}, pair{"wasInk", true}) }, func() V { return vx })
					}))})
				}))
				var vout V = useTaoOnDying(vbase, call(humanId, vs), field(vc, "id"))
				return processDying(object(spread{vout}, pair{"discard", method(field(vout, "discard"), "map", fn(func(args ...V) V {
					var vx V = argument(args, 0)
					return choose(binary("===", field(vx, "id"), field(vc, "id")), func() V { return object(spread{vx}, pair{"kind", field(vc, "kind")}) }, func() V { return vx })
				}))}))
			}
			return vs
		}
	case "AUTO_FINISH":
		return autoFinish(vs)
	case "INK_DECLARE":
		{
			if truth(or(or(binary("!==", field(vs, "phase"), "play"), func() V { return binary("!==", field(vs, "turn"), call(humanId, vs)) }), func() V { return !truth(field(vs, "selectedCardId")) })) {
				return vs
			}
			var vc V = method(field(field(field(vs, "players"), call(humanId, vs)), "hand"), "find", fn(func(args ...V) V {
				var vx V = argument(args, 0)
				return binary("===", field(vx, "id"), field(vs, "selectedCardId"))
			}))
			if truth(or(!truth(vc), func() V { return !truth(inkHidden(vs, call(humanId, vs), vc)) })) {
				return vs
			}
			if truth(binary("===", field(va, "kind"), nil)) {
				return object(spread{vs}, pair{"inkDeclare", nil}, pair{"selectedTargets", array()})
			}
			return choose(method(inkDeclareOptions(vs, call(humanId, vs), vc), "some", fn(func(args ...V) V {
				var vo V = argument(args, 0)
				return binary("===", field(vo, "kind"), field(va, "kind"))
			})), func() V {
				return object(spread{vs}, pair{"inkDeclare", field(va, "kind")}, pair{"selectedTargets", array()})
			}, func() V { return vs })
		}
	case "JINFU_START":
		if truth(or(!truth(field(jinfuUsability(vs, field(va, "playerId")), "ok")), func() V { return !truth(field(field(field(vs, "players"), field(va, "playerId")), "isHuman")) })) {
			return vs
		}
		return object(spread{vs}, pair{"phase", "skill"}, pair{"skillPrompt", object(pair{"type", "jinfu"}, pair{"source", field(va, "playerId")}, pair{"picks", array()})}, pair{"selectedCardId", nil}, pair{"selectedTargets", array()}, pair{"inkDeclare", nil})
	case "JINFU_PICK":
		{
			var pr V = field(vs, "skillPrompt")
			if truth(or(or(binary("!==", field(vs, "phase"), "skill"), func() V { return binary("!==", field(pr, "type"), "jinfu") }), func() V {
				return !truth(method(realHand(field(field(vs, "players"), field(pr, "source"))), "some", fn(func(args ...V) V {
					var vc V = argument(args, 0)
					return binary("===", field(vc, "id"), field(va, "cardId"))
				})))
			})) {
				return vs
			}
			if truth(method(field(pr, "picks"), "includes", field(va, "cardId"))) {
				return object(spread{vs}, pair{"skillPrompt", object(spread{pr}, pair{"picks", method(field(pr, "picks"), "filter", fn(func(args ...V) V {
					var vid V = argument(args, 0)
					return binary("!==", vid, field(va, "cardId"))
				}))})})
			}
			return choose(binary(">=", field(field(pr, "picks"), "length"), float64(2)), func() V { return vs }, func() V {
				return object(spread{vs}, pair{"skillPrompt", object(spread{pr}, pair{"picks", array(spread{field(pr, "picks")}, field(va, "cardId"))})})
			})
		}
	case "JINFU_GO":
		{
			var pr V = field(vs, "skillPrompt")
			if truth(or(or(binary("!==", field(vs, "phase"), "skill"), func() V { return binary("!==", field(pr, "type"), "jinfu") }), func() V { return !truth(field(field(pr, "picks"), "length")) })) {
				return vs
			}
			return doJinfu(object(spread{vs}, pair{"phase", "play"}, pair{"skillPrompt", nil}), field(pr, "source"), field(pr, "picks"), field(va, "option"))
		}
	case "JINFU_CANCEL":
		{
			var pr V = field(vs, "skillPrompt")
			return choose(and(binary("===", field(vs, "phase"), "skill"), func() V { return binary("===", field(pr, "type"), "jinfu") }), func() V { return object(spread{vs}, pair{"phase", "play"}, pair{"skillPrompt", nil}) }, func() V { return vs })
		}
	case "JINFU":
		return choose(field(jinfuUsability(vs, field(va, "playerId")), "ok"), func() V { return doJinfu(vs, field(va, "playerId"), field(va, "cardIds"), field(va, "option")) }, func() V { return vs })
	case "XIONGBO":
		{
			if truth(!truth(field(xiongboUsability(vs, field(va, "playerId")), "ok"))) {
				return vs
			}
			var vnext V = updatePlayer(vs, field(va, "playerId"), fn(func(args ...V) V {
				var vp V = argument(args, 0)
				return object(spread{vp}, pair{"xiongboUsed", true})
			}))
			vnext = skillActivationCue(vnext, field(va, "playerId"), "xiongbo")
			return pushLog(object(spread{vnext}, pair{"xiongbo", field(va, "playerId")}), concat("", nameOf(vs, field(va, "playerId")), " 发动限定技【雄㚖】：此后每名角色的回合结束时，牌堆中的墨水牌各污染一张牌。"), "system")
		}
	case "WUXIE":
		{
			var pr V = field(vs, "skillPrompt")
			var w V = field(vs, "wuxie")
			if truth(or(or(binary("!==", field(vs, "phase"), "skill"), func() V { return binary("!==", field(pr, "type"), "wuxie") }), func() V { return !truth(w) })) {
				return vs
			}
			var cleared V = object(spread{vs}, pair{"skillPrompt", nil}, pair{"phase", "resolving"})
			if truth(!truth(field(va, "use"))) {
				return stepWuxie(cleared)
			}
			if truth(!truth(wuxieCard(vs, field(pr, "source"), w))) {
				return vs
			}
			var hand V = playableCards(vs, field(pr, "source"))
			var card V = choose(field(va, "cardId"), func() V {
				return method(hand, "find", fn(func(args ...V) V {
					var vc V = argument(args, 0)
					return binary("===", field(vc, "id"), field(va, "cardId"))
				}))
			}, func() V {
				return choose(binary("===", field(va, "method"), "normal"), func() V {
					return method(hand, "find", fn(func(args ...V) V {
						var vc V = argument(args, 0)
						return and(binary("===", field(vc, "kind"), "wuxie"), func() V { return !truth(inkHidden(vs, field(pr, "source"), vc)) })
					}))
				}, func() V {
					return choose(binary("===", field(va, "method"), "xuewang"), func() V {
						return method(hand, "find", fn(func(args ...V) V {
							var vc V = argument(args, 0)
							return inkHidden(vs, field(pr, "source"), vc)
						}))
					}, func() V { return wuxieCard(vs, field(pr, "source"), w) })
				})
			})
			if truth(!truth(card)) {
				return vs
			}
			var hidden V = inkHidden(vs, field(pr, "source"), card)
			if truth(and(binary("===", field(va, "method"), "normal"), func() V { return or(hidden, func() V { return binary("!==", field(card, "kind"), "wuxie") }) })) {
				return vs
			}
			if truth(and(binary("===", field(va, "method"), "xuewang"), func() V {
				return or(!truth(hidden), func() V { return !truth(xuewangReady(vs, field(pr, "source"), "wuxie")) })
			})) {
				return vs
			}
			if truth(and(hidden, func() V { return !truth(xuewangReady(vs, field(pr, "source"), "wuxie")) })) {
				return inkTypeReveal(vs, field(pr, "source"), field(card, "id"), "锦囊牌")
			}
			return playWuxie(cleared, field(pr, "source"), field(card, "id"))
		}
	case "BANGZHU":
		return doBangzhu(vs, field(va, "playerId"))
	case "FUDI_CARD":
		{
			var pr V = field(vs, "skillPrompt")
			if truth(or(or(or(binary("!==", field(vs, "phase"), "skill"), func() V { return binary("!==", field(pr, "type"), "fudi") }), func() V { return binary("!==", field(pr, "source"), call(humanId, vs)) }), func() V {
				return !truth(ownedCard(field(field(vs, "players"), call(humanId, vs)), field(va, "cardId")))
			})) {
				return vs
			}
			return object(spread{vs}, pair{"skillPrompt", object(spread{pr}, pair{"cardId", choose(binary("===", field(pr, "cardId"), field(va, "cardId")), func() V { return nil }, func() V { return field(va, "cardId") })})})
		}
	case "FUDI_TARGET":
		{
			var pr V = field(vs, "skillPrompt")
			if truth(or(or(or(binary("!==", field(vs, "phase"), "skill"), func() V { return binary("!==", field(pr, "type"), "fudi") }), func() V { return binary("!==", field(pr, "source"), call(humanId, vs)) }), func() V {
				return !truth(method(fudiTargets(vs, call(humanId, vs)), "includes", field(va, "playerId")))
			})) {
				return vs
			}
			return object(spread{vs}, pair{"skillPrompt", object(spread{pr}, pair{"target", choose(binary("===", field(pr, "target"), field(va, "playerId")), func() V { return nil }, func() V { return field(va, "playerId") })})})
		}
	case "FUDI_CONFIRM":
		{
			var pr V = field(vs, "skillPrompt")
			if truth(or(or(or(or(binary("!==", field(vs, "phase"), "skill"), func() V { return binary("!==", field(pr, "type"), "fudi") }), func() V { return binary("!==", field(pr, "source"), call(humanId, vs)) }), func() V { return binary("===", field(pr, "cardId"), nil) }), func() V { return binary("===", field(pr, "target"), nil) })) {
				return vs
			}
			if truth(or(!truth(ownedCard(field(field(vs, "players"), field(pr, "source")), field(pr, "cardId"))), func() V {
				return !truth(method(fudiTargets(vs, field(pr, "source")), "includes", field(pr, "target")))
			})) {
				return vs
			}
			var vnext V = doFudi(object(spread{vs}, pair{"skillPrompt", nil}, pair{"phase", "play"}), call(humanId, vs), field(pr, "cardId"), field(pr, "target"))
			return resume(vnext)
		}
	case "FUDI_PASS":
		{
			var pr V = field(vs, "skillPrompt")
			if truth(or(or(binary("!==", field(vs, "phase"), "skill"), func() V { return binary("!==", field(pr, "type"), "fudi") }), func() V { return binary("!==", field(pr, "source"), call(humanId, vs)) })) {
				return vs
			}
			return resume(object(spread{vs}, pair{"skillPrompt", nil}, pair{"phase", "play"}))
		}
	case "WYQ_MODE":
		{
			if truth(or(binary("===", field(va, "mode"), nil), func() V { return binary("===", field(field(vs, "wyq"), "mode"), field(va, "mode")) })) {
				return object(spread{vs}, pair{"wyq", nil}, pair{"selectedCardId", nil}, pair{"selectedTargets", array()})
			}
			var u V = choose(binary("===", field(va, "mode"), "zhijian"), func() V { return zhijianUsability(vs, call(humanId, vs)) }, func() V { return chujianUsability(vs, call(humanId, vs)) })
			if truth(!truth(field(u, "ok"))) {
				return vs
			}
			return object(spread{vs}, pair{"wyq", object(pair{"mode", field(va, "mode")}, pair{"cards", array()}, pair{"from", nil}, pair{"target", nil})}, pair{"selectedCardId", nil}, pair{"selectedTargets", array()})
		}
	case "WYQ_CONFIRM":
		{
			var w V = field(vs, "wyq")
			if truth(or(or(or(!truth(w), func() V { return binary("!==", field(vs, "phase"), "play") }), func() V { return binary("!==", field(vs, "turn"), call(humanId, vs)) }), func() V { return binary("===", field(w, "target"), nil) })) {
				return vs
			}
			if truth(binary("===", field(w, "mode"), "zhijian")) {
				return choose(field(field(w, "cards"), "length"), func() V {
					return object(spread{doZhijian(vs, call(humanId, vs), field(w, "cards"), field(w, "target"))}, pair{"wyq", nil})
				}, func() V { return vs })
			}
			return choose(binary("===", field(w, "from"), nil), func() V { return vs }, func() V { return doChujian(vs, call(humanId, vs), field(w, "from"), field(w, "target")) })
		}
	case "AI_ZHIJIAN":
		if truth(or(or(binary("!==", field(vs, "turn"), field(va, "playerId")), func() V { return binary("!==", field(vs, "phase"), "play") }), func() V { return !truth(field(zhijianUsability(vs, field(va, "playerId")), "ok")) })) {
			return vs
		}
		return doZhijian(vs, field(va, "playerId"), field(va, "cardIds"), field(va, "target"))
	case "AI_CHUJIAN":
		if truth(or(binary("!==", field(vs, "turn"), field(va, "playerId")), func() V { return binary("!==", field(vs, "phase"), "play") })) {
			return vs
		}
		return doChujian(vs, field(va, "playerId"), field(va, "from"), field(va, "target"))
	case "SHOUXI":
		{
			var pr V = field(vs, "skillPrompt")
			if truth(or(or(binary("!==", field(vs, "phase"), "skill"), func() V { return binary("!==", field(pr, "type"), "shouxi") }), func() V { return binary("!==", field(pr, "target"), call(humanId, vs)) })) {
				return vs
			}
			var vnext V = object(spread{vs}, pair{"skillPrompt", nil}, pair{"phase", "play"})
			if truth(field(va, "judge")) {
				vnext = startShouxi(vnext, field(pr, "target"), field(pr, "source"), field(pr, "amount"), field(pr, "bySha"), field(pr, "fromSkill"))
			} else {
				vnext = applyDamage(pushLog(vnext, concat("", nameOf(vnext, call(humanId, vs)), " 不发动【受袭】。")), field(pr, "target"), field(pr, "amount"), field(pr, "source"), field(pr, "bySha"), field(pr, "fromSkill"))
			}
			return choose(binary("===", field(vnext, "phase"), "play"), func() V { return resume(vnext) }, func() V { return vnext })
		}
	case "JIANSWAP":
		{
			var pr V = field(vs, "skillPrompt")
			if truth(or(or(binary("!==", field(vs, "phase"), "skill"), func() V { return binary("!==", field(pr, "type"), "jianswap") }), func() V { return binary("!==", field(field(pr, "queue"), float64(0)), call(humanId, vs)) })) {
				return vs
			}
			var cur V = object(spread{pr}, pair{"queue", method(field(pr, "queue"), "slice", float64(1))})
			var vnext V = vs
			if truth(and(field(va, "use"), func() V { return field(field(field(field(vs, "players"), call(humanId, vs)), "jian"), "length") })) {
				var vr V = swapJudge(vnext, cur, call(humanId, vs))
				vnext = field(vr, "state")
				cur = field(vr, "pr")
			}
			vnext = stepSwap(object(spread{vnext}, pair{"skillPrompt", nil}, pair{"phase", "play"}), cur)
			return choose(binary("===", field(vnext, "phase"), "play"), func() V { return resume(vnext) }, func() V { return vnext })
		}
	case "JIANBONUS":
		{
			var pr V = field(vs, "skillPrompt")
			if truth(or(or(binary("!==", field(vs, "phase"), "skill"), func() V { return binary("!==", field(pr, "type"), "jianbonus") }), func() V { return binary("!==", field(pr, "source"), call(humanId, vs)) })) {
				return vs
			}
			var vnext V = object(spread{vs}, pair{"skillPrompt", nil}, pair{"phase", "play"})
			var vn V = choose(and(field(va, "use"), func() V { return field(field(field(field(vnext, "players"), field(pr, "target")), "jian"), "length") }), func() V { return float64(1) }, func() V { return float64(0) })
			if truth(vn) {
				vnext = removeJian(vnext, field(pr, "target"), field(pr, "source"))
			}
			vnext = anshaHit(vnext, field(pr, "source"), field(pr, "target"), binary("+", float64(1), vn))
			return choose(binary("===", field(vnext, "phase"), "play"), func() V { return resume(vnext) }, func() V { return vnext })
		}
	case "TOGGLE_JUNTONG":
		{
			if truth(and(!truth(field(vs, "juntongMode")), func() V { return !truth(field(juntongUsability(vs, call(humanId, vs)), "ok")) })) {
				return vs
			}
			return object(spread{vs}, pair{"juntongMode", !truth(field(vs, "juntongMode"))}, pair{"selectedCardId", nil}, pair{"selectedTargets", array()})
		}
	case "CANCEL_TARGET":
		return object(spread{vs}, pair{"selectedTargets", array()})
	case "CANCEL":
		if truth(field(vs, "inkCommit")) {
			return object(spread{vs}, pair{"selectedTargets", array()})
		}
		return object(spread{vs}, pair{"selectedCardId", nil}, pair{"selectedTargets", array()}, pair{"wyq", nil}, pair{"juntongMode", false})
	case "PLAY":
		{
			if truth(!truth(field(playButtonState(vs), "ok"))) {
				return vs
			}
			var vc V = selectedCard(vs)
			var vraw V = playableCard(vs, call(humanId, vs), field(vc, "id"))
			if truth(and(and(and(and(field(vs, "inkDeclare"), func() V { return !truth(field(vs, "juntongMode")) }), func() V { return !truth(guiluActive(vs, call(humanId, vs))) }), func() V { return vraw }), func() V { return inkHidden(vs, call(humanId, vs), vraw) })) {
				return object(spread{inkDeclaredPlay(vs, call(humanId, vs), field(vc, "id"), field(vs, "inkDeclare"), field(vs, "selectedTargets"))}, pair{"inkDeclare", nil}, pair{"inkCommit", nil})
			}
			return object(spread{humanOrAiPlay(vs, call(humanId, vs), field(vc, "id"), field(vs, "selectedTargets"), field(vs, "juntongMode"))}, pair{"juntongMode", false}, pair{"inkCommit", nil}, pair{"huomoFree", nil}, pair{"inkDeclare", nil})
		}
	case "AI_PLAY":
		if truth(or(binary("!==", field(vs, "turn"), field(va, "playerId")), func() V { return binary("!==", field(vs, "phase"), "play") })) {
			return vs
		}
		return humanOrAiPlay(vs, field(va, "playerId"), field(va, "cardId"), coalesce(field(va, "targets"), func() V {
			return choose(binary("===", field(va, "target"), undef), func() V { return undef }, func() V { return array(field(va, "target")) })
		}), field(va, "juntong"), field(va, "as"))
	case "RESOLVE":
		if truth(binary("!==", field(vs, "phase"), "resolving")) {
			return vs
		}
		return resolve(vs)
	case "RESPOND":
		{
			var pd V = field(vs, "pending")
			if truth(or(or(binary("!==", field(vs, "phase"), "respond"), func() V { return !truth(pd) }), func() V { return !truth(field(vs, "ask")) })) {
				return vs
			}
			if owner := wangweiBlocker(vs, call(humanId, vs), field(pd, "source"), choose(binary("===", field(pd, "type"), "duel"), func() V { return field(pd, "target") }, func() V { return call(humanId, vs) })); owner != nil {
				return reduce(skillActivationCue(vs, owner, "wangwei"), object(pair{"type", "GIVE_UP"}))
			}
			var vc V = playableCard(vs, call(humanId, vs), field(va, "cardId"))
			if truth(!truth(vc)) {
				return vs
			}
			var s0 V = vs
			var xw V = false
			if truth(and(inkHidden(vs, call(humanId, vs), vc), func() V { return xuewangReady(vs, call(humanId, vs), field(field(vs, "ask"), "need")) })) {
				s0 = markXuewang(vs, call(humanId, vs), field(field(vs, "ask"), "need"), "打出")
				vc = object(spread{vc}, pair{"kind", field(field(vs, "ask"), "need")}, pair{"ink", false})
				xw = true
			} else {
				if truth(inkHidden(vs, call(humanId, vs), vc)) {
					return inkTypeReveal(vs, call(humanId, vs), field(vc, "id"), "基本牌")
				}
			}
			if truth(xw) {
				var need V = field(field(vs, "ask"), "need")
				var base0 V = object(spread{s0}, pair{"ask", nil}, pair{"selectedCardId", nil})
				var vout V = choose(binary("===", field(pd, "type"), "sha"), func() V {
					return playCard(base0, call(humanId, vs), field(vc, "id"), object(pair{"type", "shan"}, pair{"source", field(pd, "source")}, pair{"target", call(humanId, vs)}), "响应", vc)
				}, func() V {
					return choose(binary("===", field(pd, "type"), "aoe"), func() V {
						return stepAoe(respondCard(base0, call(humanId, vs), field(vc, "id"), field(field(cardDefinitions(vs), field(pd, "kind")), "name"), need), pd)
					}, func() V {
						return choose(binary("===", field(pd, "type"), "duel"), func() V {
							return stepDuel(respondCard(base0, call(humanId, vs), field(vc, "id"), "决斗", need), object(spread{pd}, pair{"cur", choose(binary("===", field(pd, "cur"), field(pd, "source")), func() V { return field(pd, "target") }, func() V { return field(pd, "source") })}))
						}, func() V { return vs })
					})
				})
				return tagTable(vout, field(vc, "id"), concat("雪王·", field(field(cardDefinitions(vs), need), "name"), ""))
			}
			if truth(binary("!==", field(vc, "kind"), field(field(vs, "ask"), "need"))) {
				return vs
			}
			var vbase V = object(spread{s0}, pair{"ask", nil}, pair{"selectedCardId", nil})
			if truth(binary("===", field(pd, "type"), "sha")) {
				return playCard(vbase, call(humanId, vs), field(vc, "id"), object(pair{"type", "shan"}, pair{"source", field(pd, "source")}, pair{"target", call(humanId, vs)}), "响应")
			}
			if truth(binary("===", field(pd, "type"), "aoe")) {
				return stepAoe(respondCard(vbase, call(humanId, vs), field(vc, "id"), field(field(cardDefinitions(vs), field(pd, "kind")), "name")), pd)
			}
			if truth(binary("===", field(pd, "type"), "duel")) {
				return stepDuel(respondCard(vbase, call(humanId, vs), field(vc, "id"), "决斗"), object(spread{pd}, pair{"cur", choose(binary("===", field(pd, "cur"), field(pd, "source")), func() V { return field(pd, "target") }, func() V { return field(pd, "source") })}))
			}
			return vs
		}
	case "GIVE_UP":
		{
			var pd V = field(vs, "pending")
			if truth(or(binary("!==", field(vs, "phase"), "respond"), func() V { return !truth(pd) })) {
				return vs
			}
			var vnext V = object(spread{vs}, pair{"phase", "play"}, pair{"ask", nil}, pair{"selectedCardId", nil})
			vnext = pushLog(vnext, concat("", nameOf(vnext, call(humanId, vs)), " 放弃响应。"))
			if truth(binary("===", field(pd, "type"), "sha")) {
				return damage(object(spread{vnext}, pair{"pending", nil}), call(humanId, vs), field(pd, "dmg"), field(pd, "source"), true)
			}
			if truth(binary("===", field(pd, "type"), "aoe")) {
				var entersDying V = and(binary("!==", field(vnext, "mode"), "demo6"), func() V {
					return binary("<=", binary("-", field(field(field(vnext, "players"), call(humanId, vs)), "hp"), method(vMath, "max", float64(0), binary("-", float64(1), coalesce(field(field(field(vnext, "players"), call(humanId, vs)), "armorPoints"), func() V { return float64(0) })))), float64(0))
				})
				vnext = damage(object(spread{vnext}, pair{"pending", pd}), call(humanId, vs), float64(1), field(pd, "source"))
				return choose(or(entersDying, func() V { return binary("!==", field(vnext, "phase"), "play") }), func() V { return vnext }, func() V { return stepAoe(vnext, pd) })
			}
			if truth(binary("===", field(pd, "type"), "duel")) {
				return damage(object(spread{vnext}, pair{"pending", nil}), call(humanId, vs), float64(1), choose(binary("===", field(pd, "cur"), field(pd, "source")), func() V { return field(pd, "target") }, func() V { return field(pd, "source") }))
			}
			return vs
		}
	case "MIRROR_JUDGE":
		{
			var pd V = field(vs, "pending")
			if truth(or(or(binary("!==", field(vs, "phase"), "respond"), func() V { return !truth(pd) }), func() V { return !truth(field(field(vs, "ask"), "mirror")) })) {
				return vs
			}
			if owner := wangweiBlocker(vs, call(humanId, vs), field(pd, "source"), choose(binary("===", field(pd, "type"), "duel"), func() V { return field(pd, "target") }, func() V { return call(humanId, vs) })); owner != nil {
				return reduce(skillActivationCue(vs, owner, "wangwei"), object(pair{"type", "GIVE_UP"}))
			}
			var vj V = judge(vs, call(humanId, vs), "护心镜")
			var vnext V = field(vj, "state")
			if truth(!truth(and(field(vj, "card"), func() V { return isRed(field(field(vj, "card"), "suit")) }))) {
				if truth(field(vj, "card")) {
					vnext = pushLog(vnext, "【护心镜】判定为黑色，未能生效。")
				}
				return object(spread{vnext}, pair{"ask", object(spread{field(vs, "ask")}, pair{"mirror", false}, pair{"text", method(field(field(vs, "ask"), "text"), "replace", "可发动【护心镜】判定，或", "")})})
			}
			vnext = recordCardCall(vnext, call(humanId, vs), "shan")
			var message V = concat("【护心镜】判定为红色，视为 ", nameOf(vnext, call(humanId, vs)), " 打出了【闪】。")
			vnext = object(spread{vnext}, pair{"ask", nil}, pair{"selectedCardId", nil})
			vnext = choose(binary("===", field(pd, "type"), "sha"), func() V { return dodgeSha(vnext, call(humanId, vs), field(pd, "source"), message) }, func() V { return pushLog(vnext, message) })
			if truth(binary("===", field(pd, "type"), "aoe")) {
				return stepAoe(vnext, pd)
			}
			return object(spread{vnext}, pair{"pending", nil}, pair{"phase", "play"})
		}
	case "PICK_CARD":
		{
			var pd V = field(vs, "pending")
			if truth(or(or(or(or(or(binary("!==", field(vs, "phase"), "pick"), func() V { return binary("!==", field(pd, "type"), "take") }), func() V { return binary("!==", field(pd, "source"), call(humanId, vs)) }), func() V { return !truth(field(vs, "takeRequest")) }), func() V { return binary("!==", field(va, "requestId"), field(field(vs, "takeRequest"), "id")) }), func() V { return binary("!==", field(va, "revision"), field(field(vs, "takeRequest"), "revision")) })) {
				return vs
			}
			return takeCard(vs, pd, field(va, "area"), field(va, "slot"))
		}
	case "DYING_SAVE":
		{
			if truth(binary("!==", dyingAsker(vs), call(humanId, vs))) {
				return vs
			}
			var tao V = method(playableCards(vs, call(humanId, vs)), "find", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return and(and(or(!truth(field(va, "cardId")), func() V { return binary("===", field(vc, "id"), field(va, "cardId")) }), func() V { return binary("===", field(vc, "kind"), "tao") }), func() V { return !truth(inkHidden(vs, call(humanId, vs), vc)) })
			}))
			if truth(!truth(tao)) {
				return vs
			}
			return processDying(useTaoOnDying(vs, call(humanId, vs), field(tao, "id")))
		}
	case "DYING_JIU":
		{
			if truth(or(binary("!==", dyingAsker(vs), call(humanId, vs)), func() V { return binary("!==", field(field(vs, "dying"), "victim"), call(humanId, vs)) })) {
				return vs
			}
			var jiu V = method(playableCards(vs, call(humanId, vs)), "find", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return and(and(or(!truth(field(va, "cardId")), func() V { return binary("===", field(vc, "id"), field(va, "cardId")) }), func() V { return binary("===", field(vc, "kind"), "jiu") }), func() V { return !truth(inkHidden(vs, call(humanId, vs), vc)) })
			}))
			if truth(!truth(jiu)) {
				return vs
			}
			return processDying(useTaoOnDying(vs, call(humanId, vs), field(jiu, "id")))
		}
	case "DYING_PASS":
		{
			if truth(or(binary("!==", dyingAsker(vs), call(humanId, vs)), func() V { return !truth(field(vs, "dying")) })) {
				return vs
			}
			return processDying(object(spread{vs}, pair{"dying", object(spread{field(vs, "dying")}, pair{"queue", method(field(field(vs, "dying"), "queue"), "slice", float64(1))})}))
		}
	case "END_TURN":
		{
			if truth(binary("!==", field(vs, "phase"), "play")) {
				return vs
			}
			if truth(field(vs, "inkCommit")) {
				return vs
			}
			if truth(binary("===", field(field(field(vs, "players"), field(vs, "turn")), "bingjianBan"), "active")) {
				vs = updatePlayer(vs, field(vs, "turn"), fn(func(args ...V) V {
					var vp V = argument(args, 0)
					return object(spread{vp}, pair{"bingjianBan", undef})
				}))
			}
			if truth(field(vs, "wyq")) {
				vs = object(spread{vs}, pair{"wyq", nil})
			}
			var vp V = field(field(vs, "players"), field(vs, "turn"))
			return choose(and(and(ownsMechanic(vp, "red-heal"), func() V { return !truth(field(vp, "skillsDisabled")) }), func() V { return !truth(field(vp, "duJiuhuLost")) }), func() V {
				return offerDuJiuhu(vs, choose(binary("===", field(vp, "duDouble"), "jiuhu"), func() V { return float64(2) }, func() V { return float64(1) }))
			}, func() V { return enterDiscard(vs) })
		}
	case "TOGGLE_DISCARD":
		{
			if truth(binary("!==", field(vs, "phase"), "discard")) {
				return vs
			}
			var dc V = method(realHand(field(field(vs, "players"), call(humanId, vs))), "find", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return binary("===", field(vc, "id"), field(va, "cardId"))
			}))
			if truth(or(!truth(dc), func() V {
				return and(field(dc, "ink"), func() V {
					return (ownsMechanic(field(field(vs, "players"), call(humanId, vs)), "ink-discard-loss") || packModifier(field(field(vs, "players"), call(humanId, vs)), "inkHandExempt") > 0)
				})
			})) {
				return vs
			}
			if truth(method(field(vs, "discardSel"), "includes", field(va, "cardId"))) {
				return object(spread{vs}, pair{"discardSel", method(field(vs, "discardSel"), "filter", fn(func(args ...V) V {
					var vid V = argument(args, 0)
					return binary("!==", vid, field(va, "cardId"))
				}))})
			}
			if truth(binary(">=", field(field(vs, "discardSel"), "length"), discardNeed(vs, call(humanId, vs)))) {
				return vs
			}
			return object(spread{vs}, pair{"discardSel", array(spread{field(vs, "discardSel")}, field(va, "cardId"))})
		}
	case "CLEAR_DISCARD":
		return choose(binary("===", field(vs, "phase"), "discard"), func() V { return object(spread{vs}, pair{"discardSel", array()}) }, func() V { return vs })
	case "CONFIRM_DISCARD":
		{
			if truth(or(binary("!==", field(vs, "phase"), "discard"), func() V {
				return binary("!==", field(field(vs, "discardSel"), "length"), discardNeed(vs, call(humanId, vs)))
			})) {
				return vs
			}
			return endTurn(object(spread{vs}, pair{"phase", "play"}), field(vs, "discardSel"))
		}
	}
	return undef
}
