package current

/** 本回合还在【归路】转化期：X在回合开始固定，出牌阶段前X张牌视为决斗 */
func guiluActive(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	p := field(field(vs, "players"), pid)
	if !missing(field(p, "packSheet")) && !ownsMechanic(p, "collector-mode") {
		return false
	}
	var w V = field(field(field(vs, "players"), pid), "wjw")
	return and(and(and(and(!truth(!truth(w)), func() V { return binary("===", field(vs, "turn"), pid) }), func() V { return binary("===", field(vs, "phase"), "play") }), func() V { return binary("!==", field(w, "mission"), "fail") }), func() V { return binary("<", field(w, "converted"), field(w, "lost")) })
}

/** 归路转化：把一张手牌当作暗杀或决斗使用 */
func playConverted(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var cardId V = argument(args, 2)
	var vkind V = argument(args, 3)
	var target V = argument(args, 4)
	var real V = method(field(field(field(vs, "players"), pid), "hand"), "find", fn(func(args ...V) V {
		var vx V = argument(args, 0)
		return binary("===", field(vx, "id"), cardId)
	}))
	if truth(or(!truth(real), func() V { return binary("===", target, undef) })) {
		return vs
	}
	var virt V = object(spread{real}, pair{"kind", vkind}, pair{"converted", true})
	if truth(or(!truth(field(cardUsability(vs, pid, virt), "ok")), func() V { return !truth(method(legalTargets(vs, pid, virt), "includes", target)) })) {
		return vs
	}
	var vnext V = updatePlayer(vs, pid, fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"wjw", object(spread{field(vp, "wjw")}, pair{"converted", binary("+", field(field(vp, "wjw"), "converted"), float64(1))})})
	}))
	vnext = skillActivationCue(vnext, pid, "guilu")
	vnext = pushLog(vnext, concat("", nameOf(vs, pid), " 的【归路】：将", cardLabel(real, vs), "当作", cardLabel(virt, vs), "对 ", nameOf(vs, target), " 使用。"))
	vnext = object(spread{vnext}, pair{"aim", object(pair{"source", pid}, pair{"target", target}, pair{"key", field(vnext, "seq")})}, pair{"selectedTargets", array()})
	var pd V = choose(binary("===", vkind, "ansha"), func() V { return object(pair{"type", "ansha"}, pair{"source", pid}, pair{"target", target}) }, func() V {
		return object(pair{"type", "duel"}, pair{"source", pid}, pair{"target", target}, pair{"cur", target})
	})
	return playCard(vnext, pid, field(real, "id"), pd, concat("归路·", field(field(cardDefinitions(vs), vkind), "name"), " → ", nameOf(vs, target), ""), virt)
}

/** 朝措：自己回合内伤害一达到 x 就立刻计入；第 2 次达成立刻成功（没造成伤害不算达成，x 为 0 时有伤害即达成） */
func chaocuoHit(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	p := field(field(vs, "players"), pid)
	if !missing(field(p, "packSheet")) && !ownsMechanic(p, "conversion-mission") {
		return vs
	}
	var w V = field(field(field(vs, "players"), pid), "wjw")
	if truth(or(or(or(or(binary("!==", field(w, "mission"), "pending"), func() V { return binary("!==", field(vs, "turn"), pid) }), func() V { return field(w, "hitThisTurn") }), func() V { return binary("<=", field(w, "dealt"), float64(0)) }), func() V { return binary("<", field(w, "dealt"), field(w, "lost")) })) {
		return vs
	}
	var hitStreak V = binary("+", field(w, "hitStreak"), float64(1))
	var vnext V = updatePlayer(vs, pid, fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"wjw", object(spread{field(vp, "wjw")}, pair{"hitThisTurn", true}, pair{"hitStreak", hitStreak}, pair{"missStreak", float64(0)})})
	}))
	if truth(binary(">=", hitStreak, float64(2))) {
		return chaocuoEnd(vnext, pid, "success", "连续两回合达成")
	}
	vnext = skillActivationCue(vnext, pid, "chaocuo")
	return pushLog(vnext, concat("", nameOf(vs, pid), " 的【朝措】：本回合已造成 ", field(w, "dealt"), " 点伤害，达成 ", hitStreak, "/2。"), "system")
}

/** 朝措：回合结束时，本回合没达成则连续达成清零；没造成伤害计一次落空，连续两次失败 */
func chaocuoTurn(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	p := field(field(vs, "players"), pid)
	if !missing(field(p, "packSheet")) && !ownsMechanic(p, "conversion-mission") {
		return vs
	}
	var w V = field(field(field(vs, "players"), pid), "wjw")
	var miss V = binary("===", field(w, "dealt"), float64(0))
	var hitStreak V = choose(field(w, "hitThisTurn"), func() V { return field(w, "hitStreak") }, func() V { return float64(0) })
	var missStreak V = choose(miss, func() V { return binary("+", field(w, "missStreak"), float64(1)) }, func() V { return float64(0) })
	var vnext V = updatePlayer(vs, pid, fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"wjw", object(spread{field(vp, "wjw")}, pair{"hitStreak", hitStreak}, pair{"missStreak", missStreak})})
	}))
	if truth(binary(">=", missStreak, float64(2))) {
		return chaocuoEnd(vnext, pid, "fail", "连续两回合没有造成伤害")
	}
	return vnext
}
func chaocuoEnd(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	p := field(field(vs, "players"), pid)
	if !missing(field(p, "packSheet")) && !ownsMechanic(p, "conversion-mission") {
		return vs
	}
	var vresult V = argument(args, 2)
	var why V = argument(args, 3)
	var vnext V = updatePlayer(vs, pid, fn(func(args ...V) V {
		var vp V = argument(args, 0)
		var maxHp V = choose(binary("===", vresult, "success"), func() V { return method(vMath, "max", float64(1), binary("-", field(vp, "maxHp"), float64(1))) }, func() V { return field(vp, "maxHp") })
		var hp V = choose(binary("===", vresult, "fail"), func() V { return method(vMath, "min", maxHp, binary("+", field(vp, "hp"), float64(1))) }, func() V { return method(vMath, "min", field(vp, "hp"), maxHp) })
		return object(spread{vp}, pair{"maxHp", maxHp}, pair{"hp", hp}, pair{"wjw", object(spread{field(vp, "wjw")}, pair{"mission", vresult})})
	}))
	if truth(binary("===", vresult, "success")) {
		vnext = draw(vnext, pid, float64(2))
	}
	vnext = skillActivationCue(vnext, pid, "chaocuo")
	vnext = pushLog(vnext, choose(binary("===", vresult, "success"), func() V {
		return concat("", nameOf(vs, pid), " 的任务【朝措】成功（", why, "）：减1点体力上限并摸两张牌，获得【慨歌】。")
	}, func() V {
		return concat("", nameOf(vs, pid), " 的任务【朝措】失败（", why, "）：回复1点体力，失去【归路】。")
	}), "system")
	return vnext
}
func recordCardCall(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vkind V = argument(args, 2)
	if truth(binary("===", field(field(cardDefinitions(vs), vkind), "type"), "装备牌")) {
		return vs
	}
	var calls V = coalesce(field(vs, "cardCalls"), func() V { return array() })
	var vid V = binary("+", coalesce(field(field(calls, binary("-", field(calls, "length"), float64(1))), "id"), func() V { return float64(0) }), float64(1))
	return object(spread{vs}, pair{"cardCalls", array(spread{method(calls, "slice", -number(float64(63)))}, object(pair{"id", vid}, pair{"pid", pid}, pair{"kind", vkind}))})
}

/** 一次牌使用只登记一次，群攻/多目标全部结算后才追加使用。 */
var vDAMAGE_KINDS V

func recordCardUse(s, source, card, targets V) V {
	s = recordCardActivity(countCommittedUse(s, source), source, field(card, "kind"), targets)
	return startAllyTargets(s, source, card, targets, field(s, "pending"))
}

// Legacy card-call/AI telemetry also includes a dodge played in response.
func recordCardActivity(vs, source, vkind, targets V) V {
	tailCount := field(field(vs, "effectQueue"), "length")
	vs = queuePackage(vs, "card.used", source, object(pair{"kind", vkind}, pair{"targets", targets}))
	vs = recordCardCall(vs, source, vkind)
	vs = xiguVoices(vs, source, vkind)
	vs = recordEightUse(vs, source, vkind)
	vs = observeAiCard(vs, source, vkind, targets)
	return choose(method(vDAMAGE_KINDS, "includes", vkind), func() V {
		return object(spread{vs}, pair{"cardUse", object(pair{"source", source}, pair{"kind", vkind}, pair{"targets", array(spread{targets})}, pair{"tailCount", tailCount})})
	}, func() V { return vs })
}
func maybeKaige(args ...V) V {
	var vs V = argument(args, 0)
	var use V = field(vs, "cardUse")
	if truth(or(!truth(use), func() V { return binary("===", field(field(vs, "skillPrompt"), "type"), "target") })) {
		return vs
	}
	var vnext V = object(spread{vs}, pair{"cardUse", nil})
	if truth(or(!truth(field(field(use, "targets"), "length")), func() V { return binary("===", field(vs, "phase"), "over") })) {
		return vnext
	}
	var follow V = array()
	var user V = field(field(vnext, "players"), field(use, "source"))
	if truth(and(and(and(binary("===", field(use, "kind"), "nanman"), func() V { return ownsMechanic(user, "loot-unharmed") }), func() V { return !truth(field(user, "skillsDisabled")) }), func() V { return !truth(field(user, "duYanliLost")) })) {
		_ = method(follow, "push", object(pair{"type", "duYanli"}, pair{"source", field(user, "id")}, pair{"targets", field(use, "targets")}, pair{"remaining", choose(binary("===", field(user, "duDouble"), "yanli"), func() V { return float64(2) }, func() V { return float64(1) })}))
	}
	for _, tmp78 := range items(field(vnext, "players")) {
		var w V = tmp78
		if !missing(field(w, "packSheet")) && !ownsMechanic(w, "mission-assault") {
			continue
		}
		if truth(or(or(or(!truth(field(w, "alive")), func() V { return field(w, "skillsDisabled") }), func() V { return binary("!==", field(field(w, "wjw"), "mission"), "success") }), func() V { return field(field(w, "wjw"), "kaigeUsed") })) {
			continue
		}
		if truth(method(field(vnext, "effectQueue"), "some", fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return and(binary("===", field(vp, "type"), "kaige"), func() V { return binary("===", field(vp, "source"), field(w, "id")) })
		}))) {
			continue
		}
		if truth(!truth(method(realHand(w), "some", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return binary("===", field(vc, "kind"), field(use, "kind"))
		})))) {
			vnext = updatePlayer(vnext, field(w, "id"), fn(func(args ...V) V {
				var vp V = argument(args, 0)
				return object(spread{vp}, pair{"wjw", object(spread{field(vp, "wjw")}, pair{"kaigeUsed", true})})
			}))
			vnext = skillActivationCue(vnext, field(w, "id"), "kaige")
			var card V = method(field(vnext, "deck"), "find", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return binary("===", field(vc, "kind"), field(use, "kind"))
			}))
			if truth(card) {
				vnext = receiveCards(object(spread{vnext}, pair{"deck", method(field(vnext, "deck"), "filter", fn(func(args ...V) V {
					var vc V = argument(args, 0)
					return binary("!==", field(vc, "id"), field(card, "id"))
				}))}), field(w, "id"), array(card))
				vnext = pushLog(vnext, concat("", nameOf(vnext, field(w, "id")), " 发动【慨歌】，从牌堆获得一张【", field(field(cardDefinitions(vs), field(use, "kind")), "name"), "】。"), "system")
			} else {
				vnext = pushLog(vnext, concat("", nameOf(vnext, field(w, "id")), " 的【慨歌】：牌堆中没有【", field(field(cardDefinitions(vs), field(use, "kind")), "name"), "】，本回合次数已消耗。"), "system")
			}
		} else {
			_ = method(follow, "push", object(pair{"type", "kaige"}, pair{"source", field(w, "id")}, pair{"user", field(use, "source")}, pair{"kind", field(use, "kind")}, pair{"target", field(field(use, "targets"), float64(0))}, pair{"targets", field(use, "targets")}))
		}
	}
	var cut V = method(vMath, "max", float64(0), binary("-", field(field(vnext, "effectQueue"), "length"), field(use, "tailCount")))
	return choose(field(follow, "length"), func() V {
		return object(spread{vnext}, pair{"effectQueue", array(spread{method(field(vnext, "effectQueue"), "slice", float64(0), cut)}, spread{follow}, spread{method(field(vnext, "effectQueue"), "slice", cut)})})
	}, func() V { return vnext })
}
func kaigeView(args ...V) V {
	var vs V = argument(args, 0)
	var wid V = argument(args, 1)
	var times V = choose(binary("===", field(vs, "turn"), wid), func() V {
		return coalesce(field(vs, "shaTimes"), func() V {
			return choose(field(vs, "shaUsed"), func() V { return float64(1) }, func() V { return float64(0) })
		})
	}, func() V {
		return coalesce(field(field(field(field(vs, "players"), wid), "wjw"), "kaigeShaUsed"), func() V { return float64(0) })
	})
	return object(spread{vs}, pair{"turn", wid}, pair{"phase", "play"}, pair{"shaUsed", binary(">", times, float64(0))}, pair{"shaTimes", times}, pair{"juntongMode", false}, pair{"huomoFree", nil}, pair{"inkCommit", nil})
}
func kaigeCard(args ...V) V {
	var vs V = argument(args, 0)
	var wid V = argument(args, 1)
	var vkind V = argument(args, 2)
	var targets V = argument(args, 3)
	var view V = kaigeView(vs, wid)
	if truth(and(and(binary("===", field(vs, "turn"), wid), func() V { return guiluActive(view, wid) }), func() V { return binary("!==", vkind, "juedou") })) {
		return undef
	}
	return method(realHand(field(field(vs, "players"), wid)), "find", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return and(and(and(binary("===", field(vc, "kind"), vkind), func() V { return !truth(inkHidden(vs, wid, vc)) }), func() V { return field(cardUsability(view, wid, vc), "ok") }), func() V {
			return choose(or(binary("===", vkind, "nanman"), func() V { return binary("===", vkind, "wanjian") }), func() V { return binary(">", field(aoeTargets(view, wid, vkind), "length"), float64(0)) }, func() V {
				return method(targets, "some", fn(func(args ...V) V {
					var vt V = argument(args, 0)
					return method(legalTargets(view, wid, vc), "includes", vt)
				}))
			})
		})
	}))
}
func offerKaige(args ...V) V {
	var vs V = argument(args, 0)
	var pd V = argument(args, 1)
	var vp V = field(field(vs, "players"), field(pd, "source"))
	if !missing(field(vp, "packSheet")) && !ownsMechanic(vp, "mission-assault") {
		return vs
	}
	if truth(or(or(or(!truth(field(vp, "alive")), func() V { return field(vp, "skillsDisabled") }), func() V { return binary("!==", field(field(vp, "wjw"), "mission"), "success") }), func() V { return field(field(vp, "wjw"), "kaigeUsed") })) {
		return vs
	}
	var card V = kaigeCard(vs, field(vp, "id"), field(pd, "kind"), field(pd, "targets"))
	if truth(!truth(card)) {
		return vs
	}
	var legal V = legalTargets(kaigeView(vs, field(vp, "id")), field(vp, "id"), card)
	var targets V = method(field(pd, "targets"), "filter", fn(func(args ...V) V {
		var vt V = argument(args, 0)
		return method(legal, "includes", vt)
	}))
	var pr V = object(spread{pd}, pair{"targets", targets}, pair{"target", coalesce(field(targets, float64(0)), func() V { return field(pd, "target") })})
	if truth(field(vp, "isHuman")) {
		return object(spread{vs}, pair{"phase", "skill"}, pair{"skillPrompt", pr})
	}
	var enemies V = call(vSet, method(aiEnemies(vs, vp), "map", fn(func(args ...V) V {
		var q V = argument(args, 0)
		return field(q, "id")
	})))
	var effective V = choose(or(binary("===", field(pd, "kind"), "nanman"), func() V { return binary("===", field(pd, "kind"), "wanjian") }), func() V { return aoeTargets(vs, field(vp, "id"), field(pd, "kind")) }, func() V { return targets })
	if truth(!truth(method(effective, "some", fn(func(args ...V) V {
		var vt V = argument(args, 0)
		return method(enemies, "has", vt)
	})))) {
		return vs
	}
	var choice V = method(method(array(spread{targets}), "sort", fn(func(args ...V) V {
		var va V = argument(args, 0)
		var vb V = argument(args, 1)
		return aiCompareTargets(vs, field(vp, "id"), field(field(vs, "players"), va), field(field(vs, "players"), vb))
	})), "find", fn(func(args ...V) V {
		var vt V = argument(args, 0)
		return method(enemies, "has", vt)
	}))
	return doKaige(vs, field(vp, "id"), field(pd, "user"), coalesce(choice, func() V { return field(pr, "target") }), field(pd, "kind"), targets)
}
func doKaige(args ...V) V {
	var vs V = argument(args, 0)
	var wid V = argument(args, 1)
	var user V = argument(args, 2)
	var target V = argument(args, 3)
	var vkind V = argument(args, 4)
	var targets V = argument(args, 5)
	var card V = kaigeCard(vs, wid, vkind, targets)
	if truth(!truth(card)) {
		return vs
	}
	var view V = kaigeView(vs, wid)
	var vnext V = updatePlayer(view, wid, fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"wjw", object(spread{field(vp, "wjw")}, pair{"kaigeUsed", true})})
	}))
	vnext = choose(and(binary("===", field(vs, "turn"), wid), func() V { return guiluActive(vnext, wid) }), func() V { return playConverted(vnext, wid, field(card, "id"), "juedou", target) }, func() V { return humanOrAiPlayRaw(vnext, wid, field(card, "id"), array(target)) })
	vnext = object(spread{vnext}, pair{"turn", field(vs, "turn")}, pair{"shaUsed", choose(binary("===", field(vs, "turn"), wid), func() V { return field(vnext, "shaUsed") }, func() V { return field(vs, "shaUsed") })}, pair{"shaTimes", choose(binary("===", field(vs, "turn"), wid), func() V { return field(vnext, "shaTimes") }, func() V { return field(vs, "shaTimes") })})
	if truth(and(binary("===", vkind, "sha"), func() V { return binary("!==", field(vs, "turn"), wid) })) {
		vnext = updatePlayer(vnext, wid, fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return object(spread{vp}, pair{"wjw", object(spread{field(vp, "wjw")}, pair{"kaigeShaUsed", binary("+", coalesce(field(field(vp, "wjw"), "kaigeShaUsed"), func() V { return float64(0) }), float64(1))})})
		}))
	}
	vnext = skillActivationCue(vnext, wid, "kaige")
	return pushLog(vnext, concat("", nameOf(vs, wid), " 发动【慨歌】：", nameOf(vs, user), " 的牌结算结束后，使用【", field(field(cardDefinitions(vs), vkind), "name"), "】。"), "system")
}

/* ---------- 伸治：活墨、达奋、墨水牌、伸治背包 ---------- */
var shinjiAlive V
