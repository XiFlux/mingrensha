package current

/** 身份场胜负判定 */
func checkResult(args ...V) V {
	var vs V = argument(args, 0)
	var alive V = method(field(vs, "players"), "filter", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return field(vp, "alive")
	}))
	if truth(isTeamMode(field(vs, "mode"))) {
		if truth(!truth(field(alive, "length"))) {
			return object(pair{"winners", array()}, pair{"title", "平局"}, pair{"detail", "双方均无存活角色。"})
		}
		var teams V = call(vSet, method(alive, "map", fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return field(vp, "team")
		})))
		if truth(binary("===", field(teams, "size"), float64(1))) {
			var vteam V = field(field(alive, float64(0)), "team")
			return object(pair{"winners", method(method(field(vs, "players"), "filter", fn(func(args ...V) V {
				var vp V = argument(args, 0)
				return binary("===", field(vp, "team"), vteam)
			})), "map", fn(func(args ...V) V {
				var vp V = argument(args, 0)
				return field(vp, "id")
			}))}, pair{"title", concat("", field(vTEAM_NAMES, vteam), "获胜")}, pair{"detail", "敌方已全部阵亡，队伍全体成员共享胜利。"})
		}
		return nil
	}
	if truth(binary("===", field(vs, "mode"), "demo6")) {
		if truth(!truth(field(field(field(vs, "players"), call(humanId, vs)), "alive"))) {
			return object(pair{"winners", method(alive, "map", fn(func(args ...V) V {
				var vp V = argument(args, 0)
				return field(vp, "id")
			}))}, pair{"title", "你已阵亡"}, pair{"detail", "演示对局结束。"})
		}
		if truth(binary("===", field(alive, "length"), float64(1))) {
			return object(pair{"winners", array(field(field(alive, float64(0)), "id"))}, pair{"title", concat("", nameOf(vs, field(field(alive, float64(0)), "id")), " 存活到最后")}, pair{"detail", "演示对局结束。"})
		}
		return nil
	}
	var commander V = method(field(vs, "players"), "find", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return binary("===", field(vp, "role"), "commander")
	}))
	var of V = fn(func(args ...V) V {
		var vr V = argument(args, 0)
		return method(field(vs, "players"), "filter", fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return binary("===", field(vp, "role"), vr)
		}))
	})
	if truth(!truth(field(commander, "alive"))) {
		if truth(and(binary("===", field(alive, "length"), float64(1)), func() V { return binary("===", field(field(alive, float64(0)), "role"), "agent") })) {
			return object(pair{"winners", array(field(field(alive, float64(0)), "id"))}, pair{"title", "特务获胜"}, pair{"detail", "特务清除了所有对手，最后击败了司令。"})
		}
		return object(pair{"winners", method(call(of, "rebel"), "map", fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return field(vp, "id")
		}))}, pair{"title", "叛徒获胜"}, pair{"detail", "司令阵亡，叛徒阵营获胜。"})
	}
	if truth(method(alive, "every", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return or(binary("===", field(vp, "role"), "commander"), func() V { return binary("===", field(vp, "role"), "staff") })
	}))) {
		return object(pair{"winners", method(array(spread{call(of, "commander")}, spread{call(of, "staff")}), "map", fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return field(vp, "id")
		}))}, pair{"title", "司令获胜"}, pair{"detail", "叛徒与特务已全部肃清，司令与参谋获胜。"})
	}
	return nil
}
func kill(args ...V) V {
	var vs V = argument(args, 0)
	var victim V = argument(args, 1)
	var source V = argument(args, 2)
	if truth(!truth(field(field(field(vs, "players"), victim), "alive"))) {
		return vs
	}
	var dead V = field(field(vs, "players"), victim)
	var vnext V = updatePlayer(vs, victim, fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"alive", false}, pair{"hand", array()}, pair{"buildings", array()}, pair{"equips", object()}, pair{"jian", array()}, pair{"hp", float64(0)}, pair{"armorPoints", float64(0)}, pair{"roleOpen", true})
	}))
	vnext = object(spread{vnext}, pair{"discard", array(spread{field(vnext, "discard")}, spread{field(dead, "hand")}, spread{equipList(dead)}, spread{coalesce(field(dead, "jian"), func() V { return array() })}, spread{coalesce(field(dead, "buildings"), func() V { return array() })})}, pair{"dying", nil})
	if truth(binary("===", field(dead, "charId"), "xujiayin")) {
		var cleared V = method(field(vnext, "players"), "some", fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return binary(">", coalesce(field(vp, "choujianDebt"), func() V { return float64(0) }), float64(0))
		}))
		vnext = object(spread{vnext}, pair{"players", method(field(vnext, "players"), "map", fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return object(spread{vp}, pair{"choujianDebt", float64(0)}, pair{"choujianRoundDebt", float64(0)}, pair{"choujianDebtRound", undef})
		}))})
		if truth(cleared) {
			vnext = pushLog(vnext, concat("", nameOf(vs, victim), " 阵亡，清除所有角色尚存的筹建减益。"), "system")
		}
	}
	var roleText V = choose(field(dead, "role"), func() V { return concat("，身份是【", roleName(field(dead, "role")), "】") }, func() V { return "" })
	if truth(and(binary("!==", source, nil), func() V { return binary("!==", source, victim) })) {
		var hit V = field(field(statsOf(vnext), "lastHit"), victim)
		vnext = bump(vnext, "kills", source)
		vnext = addMoment(vnext, binary("+", float64(3), choose(or(field(dead, "isHuman"), func() V { return field(field(field(vnext, "players"), source), "isHuman") }), func() V { return float64(2) }, func() V { return float64(0) })), concat("", who(vnext, source), " ", choose(and(hit, func() V { return binary("===", field(hit, "source"), source) }), func() V { return concat("", field(hit, "amount"), " 点伤害") }, func() V { return "" }), "击杀 ", who(vnext, victim), ""))
	} else {
		vnext = addMoment(vnext, float64(2), concat("", who(vnext, victim), " 阵亡"))
	}
	vnext = pushLog(vnext, concat("", nameOf(vnext, victim), " 阵亡", roleText, "。"), "hurt")
	if field(dead, "charId") == "lanping" {
		vnext = skillVoiceCue(vnext, victim, "lanping/death")
	}
	if truth(and(and(and(isIdentityMode(field(vnext, "mode")), func() V { return binary("!==", source, nil) }), func() V { return binary("!==", source, victim) }), func() V { return field(field(field(vnext, "players"), source), "alive") })) {
		if truth(binary("===", field(dead, "role"), "rebel")) {
			vnext = draw(vnext, source, float64(3))
			vnext = pushLog(vnext, concat("", nameOf(vnext, source), " 击杀叛徒，摸三张牌。"), "system")
		} else {
			if truth(and(binary("===", field(dead, "role"), "staff"), func() V { return binary("===", field(field(field(vnext, "players"), source), "role"), "commander") })) {
				var lost V = field(field(field(vnext, "players"), source), "hand")
				vnext = updatePlayer(vnext, source, fn(func(args ...V) V {
					var vp V = argument(args, 0)
					return object(spread{vp}, pair{"hand", array()})
				}))
				vnext = object(spread{vnext}, pair{"discard", array(spread{field(vnext, "discard")}, spread{lost})})
				vnext = pushLog(vnext, concat("司令 ", nameOf(vnext, source), " 误杀参谋，弃置全部 ", field(lost, "length"), " 张手牌。"), "system")
				if truth(method(lost, "some", fn(func(args ...V) V {
					var vc V = argument(args, 0)
					return !truth(field(vc, "virtual"))
				}))) {
					vnext = queueKatsuragi(vnext, source, float64(3))
				}
			}
		}
	}
	var vresult V = checkResult(vnext)
	if truth(vresult) {
		vnext = object(spread{vnext}, pair{"phase", "over"}, pair{"result", vresult}, pair{"pending", nil}, pair{"effectQueue", array()}, pair{"skillPrompt", nil}, pair{"ask", nil}, pair{"dying", nil}, pair{"shuluReturn", nil}, pair{"players", method(field(vnext, "players"), "map", fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return object(spread{vp}, pair{"roleOpen", true})
		}))})
		vnext = pushLog(vnext, concat("对局结束：", field(vresult, "title"), "。"), "system")
		return vnext
	}
	if truth(isTeamMode(field(vnext, "mode"))) {
		var teammate V = method(field(vnext, "players"), "find", fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return and(field(vp, "alive"), func() V { return binary("===", field(vp, "team"), field(dead, "team")) })
		}))
		if truth(teammate) {
			vnext = draw(vnext, field(teammate, "id"), field(field(vMODE_BALANCE, field(vnext, "mode")), "deathDraw"))
			vnext = pushLog(vnext, concat("", nameOf(vnext, field(teammate, "id")), " 因队友阵亡获得模式补偿，摸一张牌。"), "system")
		}
	}
	return object(spread{vnext}, pair{"phase", "play"})
}

/** 濒死询问：电脑自动决定，轮到本人时停下等待 */
func processDying(args ...V) V {
	var vs V = argument(args, 0)
	if truth(or(binary("===", field(vs, "phase"), "skill"), func() V { return binary("===", field(vs, "phase"), "resolving") })) {
		return vs
	}
	var vnext V = vs
	for truth(field(vnext, "dying")) {
		var vd V = field(vnext, "dying")
		var victim V = field(field(vnext, "players"), field(vd, "victim"))
		if truth(binary(">=", field(victim, "hp"), float64(1))) {
			vnext = pushLog(object(spread{vnext}, pair{"dying", nil}, pair{"phase", "play"}), concat("", nameOf(vnext, field(vd, "victim")), " 脱离濒死，体力 ", field(victim, "hp"), "/", field(victim, "maxHp"), "。"), "heal")
			return resumeDyingParent(vnext)
		}
		if truth(and(and(!truth(field(vd, "yinceChecked")), func() V { return !truth(field(vd, "hpLossOnly")) }), func() V { return binary("!==", field(vd, "source"), nil) })) {
			var cai V = method(field(vnext, "players"), "find", fn(func(args ...V) V {
				var vp V = argument(args, 0)
				return and(and(and(and(binary("===", field(vp, "charId"), "caiyp"), func() V { return field(vp, "alive") }), func() V { return !truth(field(vp, "skillsDisabled")) }), func() V { return binary("!==", field(vp, "id"), field(vd, "source")) }), func() V { return binary("!==", field(vp, "yinceRound"), field(vnext, "round")) })
			}))
			if truth(cai) {
				var choice V = object(pair{"type", "yince"}, pair{"source", field(cai, "id")}, pair{"attacker", field(vd, "source")}, pair{"victim", field(vd, "victim")})
				vnext = object(spread{vnext}, pair{"dying", object(spread{vd}, pair{"yinceChecked", true})}, pair{"phase", "skill"}, pair{"skillPrompt", choice})
				if truth(field(cai, "isHuman")) {
					return vnext
				}
				return resolveYince(vnext, choice, aiYince(vnext, choice))
			}
		}
		var asker V = field(field(vd, "queue"), float64(0))
		if truth(binary("===", asker, undef)) {
			var vk V = kill(vnext, field(vd, "victim"), field(vd, "source"))
			return choose(binary("===", field(vk, "phase"), "over"), func() V { return vk }, func() V { return resumeDyingParent(vk) })
		}
		var ap V = field(field(vnext, "players"), asker)
		if truth(!truth(field(ap, "alive"))) {
			vnext = object(spread{vnext}, pair{"dying", object(spread{vd}, pair{"queue", method(field(vd, "queue"), "slice", float64(1))})})
			continue
		}
		if truth(and(field(ap, "isHuman"), func() V {
			return method(playableCards(vnext, asker), "some", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return or(and(inkHidden(vnext, asker, vc), func() V {
					return !truth(method(coalesce(field(field(vd, "inkTried"), asker), func() V { return array() }), "includes", field(vc, "id")))
				}), func() V {
					return and(!truth(inkHidden(vnext, asker, vc)), func() V {
						return or(binary("===", field(vc, "kind"), "tao"), func() V {
							return and(binary("===", field(vc, "kind"), "jiu"), func() V { return binary("===", asker, field(vd, "victim")) })
						})
					})
				})
			}))
		})) {
			return object(spread{vnext}, pair{"phase", "dying"}, pair{"selectedCardId", nil}, pair{"selectedTargets", array()})
		}
		if truth(field(ap, "isHuman")) {
			vnext = object(spread{vnext}, pair{"dying", object(spread{vd}, pair{"queue", method(field(vd, "queue"), "slice", float64(1))})})
			continue
		}
		var kn V = knownHand(vnext, asker)
		var tao V = coalesce(method(kn, "find", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return binary("===", field(vc, "kind"), "tao")
		})), func() V {
			return choose(binary("===", asker, field(vd, "victim")), func() V {
				return method(kn, "find", fn(func(args ...V) V {
					var vc V = argument(args, 0)
					return binary("===", field(vc, "kind"), "jiu")
				}))
			}, func() V { return undef })
		})
		if truth(and(and(!truth(tao), func() V { return xuewangReady(vnext, asker, "tao") }), func() V { return aiWantsSave(vnext, asker, field(vd, "victim")) })) {
			var ink V = method(field(field(field(vnext, "players"), asker), "hand"), "find", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return inkHidden(vnext, asker, vc)
			}))
			vnext = updatePlayer(markXuewang(vnext, asker, "tao", "使用"), asker, fn(func(args ...V) V {
				var vp V = argument(args, 0)
				return object(spread{vp}, pair{"hand", method(field(vp, "hand"), "map", fn(func(args ...V) V {
					var vc V = argument(args, 0)
					return choose(binary("===", field(vc, "id"), field(ink, "id")), func() V { return object(spread{vc}, pair{"kind", "tao"}, pair{"wasInk", true}) }, func() V { return vc })
				}))})
			}))
			var vout V = useTaoOnDying(vnext, asker, field(ink, "id"))
			vnext = object(spread{vout}, pair{"discard", method(field(vout, "discard"), "map", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return choose(binary("===", field(vc, "id"), field(ink, "id")), func() V { return object(spread{vc}, pair{"kind", field(ink, "kind")}) }, func() V { return vc })
			}))})
			if truth(or(or(binary("===", field(vnext, "phase"), "skill"), func() V { return binary("===", field(vnext, "phase"), "resolving") }), func() V { return field(vnext, "rescueReturn") })) {
				return vnext
			}
			continue
		}
		if truth(and(!truth(tao), func() V { return aiWantsSave(vnext, asker, field(vd, "victim")) })) {
			var ink V = method(playableCards(vnext, asker), "find", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return and(inkHidden(vnext, asker, vc), func() V {
					return !truth(method(coalesce(field(field(vd, "inkTried"), asker), func() V { return array() }), "includes", field(vc, "id")))
				})
			}))
			if truth(ink) {
				vnext = object(spread{vnext}, pair{"dying", object(spread{vd}, pair{"inkTried", object(spread{field(vd, "inkTried")}, pair{asker, array(spread{coalesce(field(field(vd, "inkTried"), asker), func() V { return array() })}, field(ink, "id"))})})})
				var vr V = revealInkType(vnext, asker, ink, "基本牌", "dying")
				vnext = field(vr, "state")
				if truth(and(field(vr, "matched"), func() V {
					return or(binary("===", field(ink, "kind"), "tao"), func() V {
						return and(binary("===", field(ink, "kind"), "jiu"), func() V { return binary("===", asker, field(vd, "victim")) })
					})
				})) {
					vnext = useTaoOnDying(vnext, asker, field(ink, "id"))
				} else {
					if truth(field(vr, "matched")) {
						vnext = revealReason(vnext, asker, field(ink, "id"), concat("实际为【", field(field(vCARD_DEFS, field(ink, "kind")), "name"), "】，不能用于此次救援；留在", choose(binary("===", cardSource(vnext, asker, field(ink, "id")), "building"), func() V { return "楼区" }, func() V { return "手牌" }), ""))
					}
				}
				if truth(or(or(binary("===", field(vnext, "phase"), "skill"), func() V { return binary("===", field(vnext, "phase"), "resolving") }), func() V { return field(vnext, "rescueReturn") })) {
					return vnext
				}
				continue
			}
		}
		if truth(and(tao, func() V { return aiWantsSave(vnext, asker, field(vd, "victim")) })) {
			vnext = useTaoOnDying(vnext, asker, field(tao, "id"))
			if truth(or(or(binary("===", field(vnext, "phase"), "skill"), func() V { return binary("===", field(vnext, "phase"), "resolving") }), func() V { return field(vnext, "rescueReturn") })) {
				return vnext
			}
		} else {
			vnext = object(spread{vnext}, pair{"dying", object(spread{vd}, pair{"queue", method(field(vd, "queue"), "slice", float64(1))})})
		}
	}
	return vnext
}

/** 内层救援者的濒死结束后，原求桃必须先结完，不能直接进入结束阶段发奖。 */
func resumeDyingParent(args ...V) V {
	var vs V = argument(args, 0)
	var vnext V = vs
	var stack V = array(spread{coalesce(field(vs, "dyingStack"), func() V { return array() })})
	for truth(field(stack, "length")) {
		var parent V = method(stack, "pop")
		vnext = object(spread{vnext}, pair{"dyingStack", stack})
		if truth(!truth(field(field(field(vnext, "players"), field(parent, "victim")), "alive"))) {
			continue
		}
		return processDying(object(spread{vnext}, pair{"dying", parent}, pair{"phase", "dying"}, pair{"skillPrompt", nil}, pair{"selectedCardId", nil}, pair{"selectedTargets", array()}))
	}
	return resume(object(spread{vnext}, pair{"dyingStack", array()}))
}
func useTaoOnDying(args ...V) V {
	var vs V = argument(args, 0)
	var saver V = argument(args, 1)
	var cardId V = argument(args, 2)
	var vd V = field(vs, "dying")
	var card V = playableCard(vs, saver, cardId)
	vs = observeAiIntent(vs, saver, array(field(vd, "victim")), -number(float64(1)))
	if truth(and(binary("===", field(field(field(vs, "players"), saver), "charId"), "jiang"), func() V {
		return method(field(vs, "players"), "some", fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return and(field(vp, "alive"), func() V { return field(vp, "meng") })
		}))
	})) {
		var vbase V = respondCard(vs, saver, cardId, "濒死救援")
		return startAllyTargets(object(spread{vbase}, pair{"effectQueue", array()}, pair{"rescueReturn", object(pair{"pending", field(vs, "pending")}, pair{"effectQueue", field(vs, "effectQueue")})}), saver, card, array(field(vd, "victim")), object(pair{"type", "rescue"}, pair{"source", saver}, pair{"target", field(vd, "victim")}))
	}
	var vnext V = recordCardCall(removePlayable(vs, saver, cardId), saver, field(card, "kind"))
	vnext = huobi(vnext, saver, card)
	vnext = xuewangDraw(vnext, saver, card)
	if truth(binary("===", cardSource(vs, saver, cardId), "building")) {
		vnext = recordMove(vnext, object(pair{"reason", "use"}, pair{"from", object(pair{"pid", saver}, pair{"area", "building"})}, pair{"to", object(pair{"area", "discard"})}, pair{"card", card}))
	}
	vnext = updatePlayer(vnext, field(vd, "victim"), fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"hp", binary("+", field(vp, "hp"), float64(1))})
	}))
	vnext = object(spread{vnext}, pair{"discard", array(spread{field(vnext, "discard")}, object(spread{card}, pair{"ink", false}, pair{"wasInk", undef}))}, pair{"hurt", nil})
	var label V = cardLabel(card)
	var text V = choose(binary("===", saver, field(vd, "victim")), func() V {
		return concat("", nameOf(vnext, saver), " 使用", label, "自救，回复 1 点体力。")
	}, func() V {
		return concat("", nameOf(vnext, saver), " 对 ", nameOf(vnext, field(vd, "victim")), " 使用", label, "，回复 1 点体力。")
	})
	return pushLog(vnext, text, "heal")
}
func damage(args ...V) V {
	var vs V = argument(args, 0)
	var target V = argument(args, 1)
	var amount0 V = argument(args, 2)
	var source V = argument(args, 3)
	var bySha V = argument(args, 4)
	if missing(bySha) {
		bySha = false
	}
	var fromSkill V = argument(args, 5)
	var amount V = amount0
	var vnext V = vs
	if truth(and(and(and(binary("!==", source, nil), func() V { return bySha }), func() V { return hasWeapon(vs, source, "mauser") }), func() V {
		return binary("===", field(realHand(field(field(vs, "players"), target)), "length"), float64(0))
	})) {
		_ = func() V { var tmp33 V = binary("+", amount, float64(1)); amount = tmp33; return tmp33 }()
		vnext = pushLog(vnext, concat("", nameOf(vnext, source), " 的【毛瑟枪】生效：", nameOf(vnext, target), " 没有手牌，伤害 +1。"))
	}
	var tl V = field(field(field(vnext, "players"), target), "lp")
	if truth(and(field(tl, "luanquan"), func() V { return field(tl, "weianLost") })) {
		_ = func() V { var tmp34 V = binary("+", amount, float64(1)); amount = tmp34; return tmp34 }()
		vnext = skillActivationCue(vnext, target, "luanquan")
		vnext = pushLog(vnext, concat("", nameOf(vnext, target), " 的【乱权】：没有【危安】，受到的伤害 +1。"))
	}
	var juq V = field(field(vnext, "players"), target)
	var src V = choose(binary("===", source, nil), func() V { return undef }, func() V { return field(field(vnext, "players"), source) })
	if truth(and(and(and(and(and(binary("===", field(juq, "charId"), "zhangxl"), func() V { return !truth(field(juq, "skillsDisabled")) }), func() V { return binary("!==", source, target) }), func() V { return src }), func() V { return binary(">", field(src, "hp"), field(juq, "hp")) }), func() V {
		return binary(">", field(realHand(src), "length"), field(realHand(juq), "length"))
	})) {
		_ = func() V { var tmp35 V = binary("+", amount, float64(1)); amount = tmp35; return tmp35 }()
		vnext = skillActivationCue(vnext, target, "juqiang")
		vnext = pushLog(vnext, concat("", nameOf(vnext, target), " 的【惧强】：", nameOf(vnext, field(src, "id")), " 的体力与手牌都多于他，伤害 +1。"))
	}
	var tp V = field(field(vnext, "players"), target)
	if truth(and(binary("===", field(tp, "charId"), "wangyq"), func() V { return field(tp, "alive") })) {
		if truth(field(tp, "isHuman")) {
			return object(spread{vnext}, pair{"phase", "skill"}, pair{"skillPrompt", object(pair{"type", "shouxi"}, pair{"target", target}, pair{"source", source}, pair{"amount", amount}, pair{"bySha", bySha}, pair{"fromSkill", fromSkill})}, pair{"selectedCardId", nil}, pair{"selectedTargets", array()})
		}
		if truth(binary(">=", amount, field(tp, "hp"))) {
			return startShouxi(vnext, target, source, amount, bySha, fromSkill)
		}
	}
	return applyDamage(vnext, target, amount, source, bySha, fromSkill)
}

/** 界面预估：放弃响应时将受到的伤害；uncertain 表示之后还有判定等不确定步骤（如王亚樵受袭） */
func predictDamage(args ...V) V {
	var vs V = argument(args, 0)
	var target V = argument(args, 1)
	var source V = argument(args, 2)
	var vbase V = argument(args, 3)
	var bySha V = argument(args, 4)
	var amount V = vbase
	var vt V = field(field(vs, "players"), target)
	var src V = field(field(vs, "players"), source)
	if truth(and(and(bySha, func() V { return hasWeapon(vs, source, "mauser") }), func() V { return binary("===", field(realHand(vt), "length"), float64(0)) })) {
		_ = func() V { var tmp36 V = binary("+", amount, float64(1)); amount = tmp36; return tmp36 }()
	}
	if truth(and(field(field(vt, "lp"), "luanquan"), func() V { return field(field(vt, "lp"), "weianLost") })) {
		_ = func() V { var tmp37 V = binary("+", amount, float64(1)); amount = tmp37; return tmp37 }()
	}
	if truth(and(and(and(and(and(binary("===", field(vt, "charId"), "zhangxl"), func() V { return !truth(field(vt, "skillsDisabled")) }), func() V { return binary("!==", source, target) }), func() V { return src }), func() V { return binary(">", field(src, "hp"), field(vt, "hp")) }), func() V {
		return binary(">", field(realHand(src), "length"), field(realHand(vt), "length"))
	})) {
		_ = func() V { var tmp38 V = binary("+", amount, float64(1)); amount = tmp38; return tmp38 }()
	}
	return object(pair{"amount", amount}, pair{"uncertain", binary("===", field(vt, "charId"), "wangyq")})
}

/** 受袭：判定后，有“奸”的角色按座次可用一张“奸”替换判定牌；最终红色伤害 −1，黑色伤害 +1 */
func startShouxi(args ...V) V {
	var vs V = argument(args, 0)
	var target V = argument(args, 1)
	var source V = argument(args, 2)
	var amount V = argument(args, 3)
	var bySha V = argument(args, 4)
	var fromSkill V = argument(args, 5)
	var vj V = judge(vs, target, "受袭")
	if truth(!truth(field(vj, "card"))) {
		return applyDamage(field(vj, "state"), target, amount, source, bySha, fromSkill)
	}
	var vnext V = skillActivationCue(field(vj, "state"), target, "shouxi")
	vnext = pushLog(vnext, concat("", nameOf(vs, target), " 发动【受袭】，判定牌为", cardLabel(field(vj, "card")), "（", choose(isRed(field(field(vj, "card"), "suit")), func() V { return "红" }, func() V { return "黑" }), "色）。"))
	var vn V = field(field(vs, "players"), "length")
	var queue V = method(method(vArray, "from", object(pair{"length", binary("-", vn, float64(1))}), fn(func(args ...V) V {
		var v_ V = argument(args, 0)
		_ = v_
		var vi V = argument(args, 1)
		return binary("%", binary("+", binary("+", target, float64(1)), vi), vn)
	})), "filter", fn(func(args ...V) V {
		var vi V = argument(args, 0)
		return and(field(field(field(vnext, "players"), vi), "alive"), func() V {
			return binary(">", coalesce(field(field(field(field(vnext, "players"), vi), "jian"), "length"), func() V { return float64(0) }), float64(0))
		})
	}))
	return stepSwap(vnext, object(pair{"type", "jianswap"}, pair{"target", target}, pair{"source", source}, pair{"amount", amount}, pair{"bySha", bySha}, pair{"card", field(vj, "card")}, pair{"queue", queue}, pair{"fromSkill", fromSkill}))
}
func stepSwap(args ...V) V {
	var vs V = argument(args, 0)
	var pr0 V = argument(args, 1)
	var vnext V = vs
	var pr V = pr0
	for truth(field(field(pr, "queue"), "length")) {
		var vp V = field(field(vnext, "players"), field(field(pr, "queue"), float64(0)))
		if truth(or(!truth(field(vp, "alive")), func() V { return !truth(field(field(vp, "jian"), "length")) })) {
			pr = object(spread{pr}, pair{"queue", method(field(pr, "queue"), "slice", float64(1))})
			continue
		}
		if truth(field(vp, "isHuman")) {
			return object(spread{vnext}, pair{"phase", "skill"}, pair{"skillPrompt", pr}, pair{"selectedCardId", nil}, pair{"selectedTargets", array()})
		}
		var venemy V = method(aiEnemies(vnext, vp), "some", fn(func(args ...V) V {
			var ve V = argument(args, 0)
			return binary("===", field(ve, "id"), field(pr, "target"))
		}))
		var red V = isRed(field(field(pr, "card"), "suit"))
		pr = object(spread{pr}, pair{"queue", method(field(pr, "queue"), "slice", float64(1))})
		if truth(binary("===", venemy, red)) {
			var vr V = swapJudge(vnext, pr, field(vp, "id"))
			vnext = field(vr, "state")
			pr = field(vr, "pr")
		}
	}
	var red V = isRed(field(field(pr, "card"), "suit"))
	vnext = pushLog(object(spread{vnext}, pair{"skillPrompt", nil}, pair{"phase", choose(binary("===", field(vnext, "phase"), "skill"), func() V { return "play" }, func() V { return field(vnext, "phase") })}), concat("【受袭】最终判定为", choose(red, func() V { return "红色，伤害 −1" }, func() V { return "黑色，伤害 +1" }), "。"))
	return applyDamage(vnext, field(pr, "target"), method(vMath, "max", float64(0), binary("+", field(pr, "amount"), choose(red, func() V { return -number(float64(1)) }, func() V { return float64(1) }))), field(pr, "source"), field(pr, "bySha"), field(pr, "fromSkill"))
}

/** 用一张“奸”替换当前判定牌：原判定牌进入弃牌堆 */
func swapJudge(args ...V) V {
	var vs V = argument(args, 0)
	var pr V = argument(args, 1)
	var pid V = argument(args, 2)
	var vc V = field(field(field(field(vs, "players"), pid), "jian"), float64(0))
	var vnext V = updatePlayer(vs, pid, fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"jian", method(field(vp, "jian"), "slice", float64(1))})
	}))
	vnext = object(spread{vnext}, pair{"table", method(field(vnext, "table"), "map", fn(func(args ...V) V {
		var vt V = argument(args, 0)
		return choose(binary("===", field(field(vt, "card"), "id"), field(field(pr, "card"), "id")), func() V { return object(spread{vt}, pair{"card", vc}) }, func() V { return vt })
	}))}, pair{"discard", array(spread{field(vnext, "discard")}, field(pr, "card"))})
	vnext = pushLog(vnext, concat("", nameOf(vs, pid), " 用一张“奸”替换判定牌，新判定牌为", cardLabel(vc), "（", choose(isRed(field(vc, "suit")), func() V { return "红" }, func() V { return "黑" }), "色）。"), "system")
	return object(pair{"state", vnext}, pair{"pr", object(spread{pr}, pair{"card", vc})})
}
func applyDamage(args ...V) V {
	var vs V = argument(args, 0)
	var target V = argument(args, 1)
	var amount V = argument(args, 2)
	var source V = argument(args, 3)
	var bySha V = argument(args, 4)
	var fromSkill V = argument(args, 5)
	var vm V = field(vs, "eightMetrics")
	var row V = field(field(vm, "rows"), target)
	if truth(and(and(and(and(binary(">", amount, float64(0)), func() V { return field(vm, "openingProtection") }), func() V { return row }), func() V { return !truth(field(row, "firstPlay")) }), func() V { return !truth(field(row, "protectionUsed")) })) {
		vs = object(spread{vs}, pair{"eightMetrics", object(spread{vm}, pair{"rows", method(field(vm, "rows"), "map", fn(func(args ...V) V {
			var vr V = argument(args, 0)
			return choose(binary("===", field(vr, "pid"), target), func() V { return object(spread{vr}, pair{"protectionUsed", true}) }, func() V { return vr })
		}))})})
		_ = func() V { var tmp39 V = binary("-", amount, float64(1)); amount = tmp39; return tmp39 }()
		vs = pushLog(vs, concat("", nameOf(vs, target), " 的实验开局保护减少1点伤害。"), "system")
	}
	if truth(binary("<=", amount, float64(0))) {
		var vnext V = pushLog(vs, concat("", nameOf(vs, target), " 没有受到伤害。"))
		return choose(and(fromSkill, func() V { return binary("!==", source, nil) }), func() V { return setKatsuragiOption(vnext, source, float64(1), true) }, func() V { return scheduleKatsuragi(vnext) })
	}
	var volley V = field(vs, "pending")
	if truth(and(and(and(and(and(and(binary("===", field(volley, "type"), "aoe"), func() V { return binary("===", field(volley, "kind"), "nanman") }), func() V { return binary("===", field(volley, "source"), source) }), func() V { return !truth(bySha) }), func() V { return !truth(fromSkill) }), func() V {
		return binary("===", field(field(field(vs, "players"), field(volley, "source")), "charId"), "du")
	}), func() V {
		return binary(">", amount, coalesce(field(field(field(vs, "players"), target), "armorPoints"), func() V { return float64(0) }))
	})) {
		var index V = method(field(vs, "effectQueue"), "findIndex", fn(func(args ...V) V {
			var ve V = argument(args, 0)
			return and(binary("===", field(ve, "type"), "duYanli"), func() V { return binary("===", field(ve, "source"), source) })
		}))
		if truth(binary(">=", index, float64(0))) {
			vs = object(spread{vs}, pair{"effectQueue", method(field(vs, "effectQueue"), "map", fn(func(args ...V) V {
				var ve V = argument(args, 0)
				var vi V = argument(args, 1)
				return choose(and(binary("===", vi, index), func() V { return binary("===", field(ve, "type"), "duYanli") }), func() V {
					return object(spread{ve}, pair{"targets", method(field(ve, "targets"), "filter", fn(func(args ...V) V {
						var vid V = argument(args, 0)
						return binary("!==", vid, target)
					}))})
				}, func() V { return ve })
			}))})
		}
	}
	return continueDamage(object(spread{vs}, pair{"damageContext", object(pair{"event", field(vs, "seq")}, pair{"target", target}, pair{"source", source}, pair{"total", amount}, pair{"remaining", amount}, pair{"hpLoss", float64(0)}, pair{"bySha", bySha}, pair{"point", float64(0)}, pair{"fromSkill", fromSkill})}))
}
func gainArmor(args ...V) V {
	var vs V = argument(args, 0)
	var source V = argument(args, 1)
	var target V = argument(args, 2)
	var amount V = argument(args, 3)
	if truth(or(!truth(field(field(field(vs, "players"), target), "alive")), func() V { return binary("<=", amount, float64(0)) })) {
		return vs
	}
	vs = observeAiIntent(vs, source, array(target), -number(float64(0.5)))
	var vnext V = updatePlayer(vs, target, fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"armorPoints", binary("+", coalesce(field(vp, "armorPoints"), func() V { return float64(0) }), method(vMath, "floor", amount))})
	}))
	return pushLog(boardCue(object(spread{vnext}, pair{"seq", binary("+", field(vnext, "seq"), float64(1))}, pair{"armorFx", object(pair{"source", source}, pair{"target", target}, pair{"amount", amount}, pair{"key", field(vnext, "seq")})}), object(pair{"kind", "armor"}, pair{"pid", target}, pair{"amount", amount})), concat("", nameOf(vs, target), " 获得 ", amount, " 点护甲。"), "system")
}

/** 加减伤在入口锁定，逐点扣甲/体力并处理濒死；浴雪在整次伤害结束后仅询问一次。 */
func continueDamage(args ...V) V {
	var vs V = argument(args, 0)
	var resuming V = argument(args, 1)
	if missing(resuming) {
		resuming = false
	}
	var vnext V = vs
	for truth(field(vnext, "damageContext")) {
		var ctx V = field(vnext, "damageContext")
		var vp V = field(field(vnext, "players"), field(ctx, "target"))
		if truth(or(!truth(field(vp, "alive")), func() V { return binary("===", field(vnext, "phase"), "over") })) {
			return finishDamageEvent(vnext, resuming)
		}
		if truth(and(and(binary("===", field(ctx, "remaining"), float64(0)), func() V { return binary("!==", field(ctx, "yuxueX"), undef) }), func() V {
			return binary("===", coalesce(field(vp, "armorPoints"), func() V { return float64(0) }), float64(0))
		})) {
			if truth(binary("<=", field(vp, "hp"), float64(0))) {
				return vnext
			}
			if truth(field(vp, "isHuman")) {
				return object(spread{vnext}, pair{"phase", "skill"}, pair{"skillPrompt", object(pair{"type", "yuxue"}, pair{"source", field(vp, "id")}, pair{"amount", field(ctx, "yuxueX")}, pair{"point", field(ctx, "point")}, pair{"total", field(ctx, "total")}, pair{"remaining", field(ctx, "remaining")}, pair{"target", nil})}, pair{"selectedCardId", nil}, pair{"selectedTargets", array()})
			}
			var amount V = field(ctx, "yuxueX")
			vnext = object(spread{vnext}, pair{"damageContext", object(spread{ctx}, pair{"yuxueX", undef})})
			vnext = skillActivationCue(vnext, field(vp, "id"), "yuxue")
			vnext = gainArmor(vnext, field(vp, "id"), field(vp, "id"), amount)
			continue
		}
		if truth(binary("<=", field(ctx, "remaining"), float64(0))) {
			return finishDamageEvent(vnext, resuming)
		}
		var step V = object(spread{ctx}, pair{"point", binary("+", field(ctx, "point"), float64(1))}, pair{"remaining", binary("-", field(ctx, "remaining"), float64(1))})
		if truth(binary(">", coalesce(field(vp, "armorPoints"), func() V { return float64(0) }), float64(0))) {
			vnext = enforceSnow(updatePlayer(object(spread{vnext}, pair{"damageContext", step}), field(vp, "id"), fn(func(args ...V) V {
				var pl V = argument(args, 0)
				return object(spread{pl}, pair{"armorPoints", method(vMath, "max", float64(0), binary("-", coalesce(field(pl, "armorPoints"), func() V { return float64(0) }), float64(1)))})
			})), vnext)
			if field(vp, "charId") == "tokugawa_gashuin" && !truth(field(vp, "skillsDisabled")) && number(field(vp, "armorPoints")) == 1 {
				vnext = skillActivationCue(vnext, field(vp, "id"), "xuehai")
			}
			vnext = pushLog(vnext, concat("", nameOf(vnext, field(vp, "id")), " 的护甲抵挡第 ", field(step, "point"), "/", field(ctx, "total"), " 点伤害，护甲 −1。"), "system")
			continue
		}
		var hp V = binary("-", field(vp, "hp"), float64(1))
		vnext = updatePlayer(object(spread{vnext}, pair{"damageContext", object(spread{step}, pair{"hpLoss", binary("+", field(ctx, "hpLoss"), float64(1))}, pair{"yuxueX", choose(and(binary("===", field(vp, "charId"), "tokugawa_gashuin"), func() V { return !truth(field(vp, "skillsDisabled")) }), func() V { return binary("-", field(vp, "maxHp"), hp) }, func() V { return undef })})}), field(vp, "id"), fn(func(args ...V) V {
			var pl V = argument(args, 0)
			return object(spread{pl}, pair{"hp", hp})
		}))
		vnext = healthLossFx(vnext, field(vp, "id"), float64(1), "damage", field(ctx, "event"))
		vnext = pushLog(vnext, concat("", nameOf(vnext, field(vp, "id")), " 受到第 ", field(step, "point"), "/", field(ctx, "total"), " 点伤害，体力 ", method(vMath, "max", float64(0), hp), "/", field(vp, "maxHp"), "。"), "hurt")
		if truth(binary("<=", hp, float64(0))) {
			if truth(binary("===", field(vnext, "mode"), "demo6")) {
				if truth(binary("===", field(field(vp, "wjw"), "mission"), "pending")) {
					vnext = chaocuoEnd(vnext, field(vp, "id"), "fail", "进入濒死状态")
				} else {
					vnext = kill(vnext, field(vp, "id"), field(ctx, "source"))
				}
				if truth(binary("===", field(vnext, "phase"), "over")) {
					return finishDamageEvent(vnext, resuming)
				}
				if truth(!truth(field(field(field(vnext, "players"), field(vp, "id")), "alive"))) {
					return finishDamageEvent(vnext, resuming)
				}
			} else {
				var queue V = method(method(vArray, "from", object(pair{"length", field(field(vnext, "players"), "length")}), fn(func(args ...V) V {
					var v_ V = argument(args, 0)
					_ = v_
					var vi V = argument(args, 1)
					return binary("%", binary("+", field(vnext, "turn"), vi), field(field(vnext, "players"), "length"))
				})), "filter", fn(func(args ...V) V {
					var vi V = argument(args, 0)
					return field(field(field(vnext, "players"), vi), "alive")
				}))
				vnext = object(spread{vnext}, pair{"dying", object(pair{"victim", field(vp, "id")}, pair{"source", field(ctx, "source")}, pair{"queue", queue})}, pair{"phase", "dying"})
				vnext = pushLog(vnext, concat("", nameOf(vnext, field(vp, "id")), " 进入濒死状态，需要 ", binary("-", float64(1), hp), " 个【桃】。"), "hurt")
				if truth(binary("===", field(field(vp, "wjw"), "mission"), "pending")) {
					vnext = chaocuoEnd(vnext, field(vp, "id"), "fail", "进入濒死状态")
				}
				return processDying(vnext)
			}
		}
	}
	return vnext
}

/** 一段伤害的统计、背包、狙击、附敌只执行一次；护甲吸收不算损血。 */
func finishDamageEvent(args ...V) V {
	var vs V = argument(args, 0)
	var resuming V = argument(args, 1)
	if missing(resuming) {
		resuming = false
	}
	var ctx V = field(vs, "damageContext")
	if truth(!truth(ctx)) {
		return vs
	}
	var vnext V = object(spread{vs}, pair{"damageContext", nil})
	var tmp40 V = ctx
	var target V = field(tmp40, "target")
	var source V = field(tmp40, "source")
	var bySha V = field(tmp40, "bySha")
	var amount V = field(tmp40, "hpLoss")
	var fromSkill V = field(tmp40, "fromSkill")

	if truth(and(fromSkill, func() V { return binary("!==", source, nil) })) {
		vnext = setKatsuragiOption(vnext, source, float64(1), true)
	}
	if truth(binary("<=", amount, float64(0))) {
		return scheduleKatsuragi(object(spread{vnext}, pair{"phase", choose(and(resuming, func() V { return field(vnext, "pending") }), func() V { return "resolving" }, func() V { return field(vnext, "phase") })}))
	}
	if truth(binary("!==", source, nil)) {
		if truth(and(binary("===", source, field(vnext, "turn")), func() V { return binary("===", field(field(field(vnext, "players"), source), "charId"), "du") })) {
			vnext = updatePlayer(vnext, source, fn(func(args ...V) V {
				var vp V = argument(args, 0)
				return object(spread{vp}, pair{"duDamageTurn", coalesce(field(vnext, "turnSerial"), func() V { return float64(0) })})
			}))
		}
		var st V = statsOf(vnext)
		vnext = bump(object(spread{vnext}, pair{"stats", object(spread{st}, pair{"lastHit", method(field(st, "lastHit"), "map", fn(func(args ...V) V {
			var h V = argument(args, 0)
			var vi V = argument(args, 1)
			return choose(binary("===", vi, target), func() V { return object(pair{"source", source}, pair{"amount", amount}) }, func() V { return h })
		}))})}), "dmg", source, amount)
		if truth(binary(">=", amount, float64(2))) {
			vnext = addMoment(vnext, float64(2), concat("", who(vnext, source), " 对 ", who(vnext, target), " 造成 ", amount, " 点伤害"))
		}
	}
	if truth(and(binary("!==", source, nil), func() V { return field(field(field(vnext, "players"), source), "wjw") })) {
		vnext = updatePlayer(vnext, source, fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return object(spread{vp}, pair{"wjw", object(spread{field(vp, "wjw")}, pair{"dealt", binary("+", field(field(vp, "wjw"), "dealt"), amount)})})
		}))
		vnext = chaocuoHit(vnext, source)
	}
	vnext = revealInk(vnext, target)
	if truth(and(and(and(binary("!==", source, nil), func() V {
		return binary("===", field(field(field(field(field(vnext, "players"), target), "equips"), "armor"), "kind"), "shinjibag")
	}), func() V { return field(field(field(vnext, "players"), source), "alive") }), func() V { return !truth(and(bySha, func() V { return hasWeapon(vnext, source, "browning") })) })) {
		var pool V = method(realHand(field(field(vnext, "players"), source)), "filter", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return !truth(field(vc, "ink"))
		}))
		if truth(field(pool, "length")) {
			var vr V = nextRng(binary("+", field(vnext, "rng"), binary("*", field(vnext, "seq"), float64(7))))
			var pick V = field(pool, method(vMath, "floor", binary("*", field(vr, "value"), field(pool, "length"))))
			vnext = updatePlayer(object(spread{vnext}, pair{"rng", field(vr, "seed")}), source, fn(func(args ...V) V {
				var vp V = argument(args, 0)
				return object(spread{vp}, pair{"hand", method(field(vp, "hand"), "map", fn(func(args ...V) V {
					var vc V = argument(args, 0)
					return choose(binary("===", field(vc, "id"), field(pick, "id")), func() V { return object(spread{vc}, pair{"ink", true}) }, func() V { return vc })
				}))})
			}))
			vnext = pushLog(vnext, concat("", nameOf(vnext, target), " 的【伸治背包】：", nameOf(vnext, source), " 的一张手牌被墨水污染。"), "system")
		}
	}
	var sniperDiscard V = false
	if truth(and(and(binary("!==", source, nil), func() V { return bySha }), func() V { return hasWeapon(vnext, source, "sniper") })) {
		var veq V = field(field(field(vnext, "players"), target), "equips")
		var slot V = choose(field(veq, "plus"), func() V { return "plus" }, func() V { return choose(field(veq, "minus"), func() V { return "minus" }, func() V { return nil }) })
		if truth(slot) {
			var lost V = field(veq, slot)
			vnext = updatePlayer(vnext, target, fn(func(args ...V) V {
				var vp V = argument(args, 0)
				return object(spread{vp}, pair{"equips", object(spread{field(vp, "equips")}, pair{slot, undef})})
			}))
			vnext = pushLog(object(spread{vnext}, pair{"discard", array(spread{field(vnext, "discard")}, lost)}), concat("", nameOf(vnext, source), " 的【狙击枪】弃置了 ", nameOf(vnext, target), " 的", cardLabel(lost), "。"))
			sniperDiscard = !truth(field(lost, "virtual"))
		}
	}
	var hp V = field(field(field(vnext, "players"), target), "hp")
	vnext = object(spread{vnext}, pair{"hurt", object(pair{"playerId", target}, pair{"key", field(vnext, "seq")}, pair{"amount", amount})}, pair{"seq", binary("+", field(vnext, "seq"), float64(1))})
	vnext = pushLog(vnext, choose(binary("===", source, nil), func() V {
		return concat("", nameOf(vnext, target), " 受到 ", amount, " 点无来源伤害，体力 ", method(vMath, "max", float64(0), hp), "/", field(field(field(vnext, "players"), target), "maxHp"), "。")
	}, func() V {
		return concat("", nameOf(vnext, target), " 受到 ", nameOf(vnext, source), " 造成的 ", amount, " 点伤害，体力 ", method(vMath, "max", float64(0), hp), "/", field(field(field(vnext, "players"), target), "maxHp"), "。")
	}), "hurt")
	if truth(binary("===", field(vnext, "phase"), "over")) {
		return vnext
	}
	var events V = array(spread{choose(binary("===", fromSkill, "lianji"), func() V { return array() }, func() V { return katsuragiEvent(vnext, source, float64(1)) })}, spread{katsuragiEvent(vnext, target, "baoxi")}, spread{choose(sniperDiscard, func() V { return katsuragiEvent(vnext, source, float64(3)) }, func() V { return array() })})
	if truth(binary(">", hp, float64(0))) {
		vnext = scheduleKatsuragi(fudiTrigger(object(spread{vnext}, pair{"phase", "play"}), target), events)
		return choose(and(and(resuming, func() V { return binary("===", field(vnext, "phase"), "play") }), func() V { return field(vnext, "pending") }), func() V { return object(spread{vnext}, pair{"phase", "resolving"}) }, func() V { return vnext })
	}
	if truth(!truth(field(field(field(vnext, "players"), target), "alive"))) {
		vnext = scheduleKatsuragi(vnext, events)
		return object(spread{vnext}, pair{"phase", choose(and(resuming, func() V { return field(vnext, "pending") }), func() V { return "resolving" }, func() V { return field(vnext, "phase") })})
	}
	if truth(and(binary("===", field(vnext, "mode"), "demo6"), func() V {
		return binary("===", field(field(field(field(vnext, "players"), target), "wjw"), "mission"), "pending")
	})) {
		return chaocuoEnd(vnext, target, "fail", "进入濒死状态")
	}
	if truth(binary("===", field(vnext, "mode"), "demo6")) {
		return kill(vnext, target, source)
	}
	var vn V = field(field(vnext, "players"), "length")
	var queue V = method(method(vArray, "from", object(pair{"length", vn}), fn(func(args ...V) V {
		var v_ V = argument(args, 0)
		_ = v_
		var vi V = argument(args, 1)
		return binary("%", binary("+", field(vnext, "turn"), vi), vn)
	})), "filter", fn(func(args ...V) V {
		var vi V = argument(args, 0)
		return field(field(field(vnext, "players"), vi), "alive")
	}))
	vnext = object(spread{vnext}, pair{"dying", object(pair{"victim", target}, pair{"source", source}, pair{"queue", queue})}, pair{"phase", "dying"})
	vnext = pushLog(vnext, concat("", nameOf(vnext, target), " 进入濒死状态，需要 ", binary("-", float64(1), hp), " 个【桃】。"), "hurt")
	if truth(binary("===", field(field(field(field(vnext, "players"), target), "wjw"), "mission"), "pending")) {
		vnext = chaocuoEnd(vnext, target, "fail", "进入濒死状态")
	}
	return processDying(vnext)
}
func dodgeSha(args ...V) V {
	var vs V = argument(args, 0)
	var playerId V = argument(args, 1)
	var source V = argument(args, 2)
	var message V = argument(args, 3)
	var vnext V = pushLog(object(spread{vs}, pair{"dodge", object(pair{"playerId", playerId}, pair{"key", field(vs, "logSeq")})}, pair{"aim", nil}), message)
	var attacker V = field(field(vs, "players"), source)
	if truth(or(or(binary("!==", field(attacker, "charId"), "zhang"), func() V { return !truth(field(attacker, "alive")) }), func() V { return field(attacker, "skillsDisabled") })) {
		return vnext
	}
	vnext = skillActivationCue(vnext, source, "zhengjun")
	return pushLog(draw(vnext, source, float64(1)), concat("", nameOf(vs, source), " 发动【整军】，摸一张牌。"), "system")
}
