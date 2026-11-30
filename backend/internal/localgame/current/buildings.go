package current

/* ---------- 许家印：筹建、黑手 ---------- */
func buildingThreshold(args ...V) V {
	var vs V = argument(args, 0)
	return field(method(field(vs, "players"), "filter", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return field(vp, "alive")
	})), "length")
}

/** 保留旧调用方的说明接口，出牌阶段开始时自动供楼，不再允许主动发动。 */
func choujianUsability(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vp V = field(field(vs, "players"), pid)
	return object(pair{"ok", false}, pair{"reason", choose(binary("===", field(vp, "charId"), "xujiayin"), func() V { return "筹建在出牌阶段开始时自动询问；点击筹建仅切换楼区" }, func() V { return "没有【筹建】" })})
}

/** 本轮受筹建影响、尚可经供楼恢复的减益；旧轮欠额不进入本桶。 */
func choujianRecoverableDebt(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vp V = field(field(vs, "players"), pid)
	return choose(binary("===", field(vp, "choujianDebtRound"), field(vs, "round")), func() V {
		return method(vMath, "min", method(vMath, "max", float64(0), coalesce(field(vp, "choujianDebt"), func() V { return float64(0) })), method(vMath, "max", float64(0), coalesce(field(vp, "choujianRoundDebt"), func() V { return float64(0) })))
	}, func() V { return float64(0) })
}

/** 仅恢复本全局轮的筹建减益，保留旧轮欠额和独立的永久奖励。 */
func clearCurrentChoujianDebt(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vrecover V = choujianRecoverableDebt(vs, pid)
	return updatePlayer(vs, pid, fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"choujianDebt", method(vMath, "max", float64(0), binary("-", coalesce(field(vp, "choujianDebt"), func() V { return float64(0) }), vrecover))}, pair{"choujianDebtRound", field(vs, "round")}, pair{"choujianRoundDebt", float64(0)})
	}))
}
func applyChoujianPrepare(args ...V) V {
	var vs V = argument(args, 0)
	var source V = field(vs, "turn")
	var vp V = field(field(vs, "players"), source)
	if truth(or(or(or(!truth(field(vp, "alive")), func() V { return binary("!==", field(vp, "charId"), "xujiayin") }), func() V { return field(vp, "skillsDisabled") }), func() V { return field(vp, "buildingPrepareDone") })) {
		return vs
	}
	var vnext V = object(spread{vs}, pair{"players", method(field(vs, "players"), "map", fn(func(args ...V) V {
		var pl V = argument(args, 0)
		return choose(field(pl, "alive"), func() V {
			return object(spread{pl}, pair{"choujianDebt", binary("+", method(vMath, "max", float64(0), coalesce(field(pl, "choujianDebt"), func() V { return float64(0) })), float64(1))}, pair{"choujianDebtRound", field(vs, "round")}, pair{"choujianRoundDebt", binary("+", choujianRecoverableDebt(vs, field(pl, "id")), float64(1))})
		}, func() V { return pl })
	}))})
	vnext = updatePlayer(vnext, source, fn(func(args ...V) V {
		var pl V = argument(args, 0)
		return object(spread{pl}, pair{"buildingPrepareDone", true})
	}))
	vnext = skillActivationCue(vnext, source, "choujian")
	return pushLog(vnext, concat("", nameOf(vs, source), " 的准备阶段：【筹建】令所有存活角色的手牌上限减少1；本轮减益可经供楼恢复，旧轮欠额保留。"), "system")
}
func aiBuildingDonation(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var source V = argument(args, 2)
	var vp V = field(field(vs, "players"), pid)
	var cards V = realHand(vp)
	if truth(!truth(field(cards, "length"))) {
		return array()
	}
	var debt V = choujianRecoverableDebt(vs, pid)
	var self V = binary("===", pid, source)
	var friendly V = or(self, func() V { return aiAllied(vs, pid, source) })
	var surplus V = binary(">", field(cards, "length"), method(vMath, "max", float64(1), field(vp, "hp")))
	if truth(and(!truth(and(binary(">", debt, float64(0)), func() V { return or(surplus, func() V { return friendly }) })), func() V { return !truth(and(friendly, func() V { return surplus })) })) {
		return array()
	}
	var card V = field(method(array(spread{cards}), "sort", fn(func(args ...V) V {
		var va V = argument(args, 0)
		var vb V = argument(args, 1)
		return binary("-", cheapness(vp, vb), cheapness(vp, va))
	})), float64(0))
	return array(field(card, "id"))
}
func donateBuildings(args ...V) V {
	var vs V = argument(args, 0)
	var source V = argument(args, 1)
	var pid V = argument(args, 2)
	var vids V = argument(args, 3)
	if truth(or(binary("!==", field(call(vSet, vids), "size"), field(vids, "length")), func() V {
		return method(vids, "some", fn(func(args ...V) V {
			var vid V = argument(args, 0)
			return !truth(ownedCard(field(field(vs, "players"), pid), vid))
		}))
	})) {
		return vs
	}
	var cards V = method(vids, "map", fn(func(args ...V) V {
		var vid V = argument(args, 0)
		return ownedCard(field(field(vs, "players"), pid), vid)
	}))
	var vnext V = vs
	for _, tmp59 := range items(cards) {
		var vc V = tmp59
		var area V = choose(method(field(field(field(vs, "players"), pid), "hand"), "some", fn(func(args ...V) V {
			var vx V = argument(args, 0)
			return binary("===", field(vx, "id"), field(vc, "id"))
		})), func() V { return "hand" }, func() V {
			return method(method(vObject, "keys", field(field(field(vs, "players"), pid), "equips")), "find", fn(func(args ...V) V {
				var vk V = argument(args, 0)
				return binary("===", field(field(field(field(field(vs, "players"), pid), "equips"), vk), "id"), field(vc, "id"))
			}))
		})
		vnext = updatePlayer(vnext, pid, fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return object(spread{vp}, pair{"hand", method(field(vp, "hand"), "filter", fn(func(args ...V) V {
				var vx V = argument(args, 0)
				return binary("!==", field(vx, "id"), field(vc, "id"))
			}))}, pair{"equips", method(vObject, "fromEntries", method(method(vObject, "entries", field(vp, "equips")), "filter", fn(func(args ...V) V {
				var tmp60 V = argument(args, 0)
				var vx V = field(tmp60, 1)

				return binary("!==", field(vx, "id"), field(vc, "id"))
			})))})
		}))
		vnext = updatePlayer(vnext, source, fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return object(spread{vp}, pair{"buildings", array(spread{coalesce(field(vp, "buildings"), func() V { return array() })}, vc)})
		}))
		vnext = object(spread{vnext}, pair{"inkReveals", method(field(vnext, "inkReveals"), "filter", fn(func(args ...V) V {
			var vr V = argument(args, 0)
			return binary("!==", field(vr, "cardId"), field(vc, "id"))
		}))})
		vnext = recordMove(vnext, object(pair{"reason", "building"}, pair{"from", object(pair{"pid", pid}, pair{"area", area})}, pair{"to", object(pair{"pid", source}, pair{"area", "building"})}, pair{"card", vc}))
	}
	var vrecover V = choose(field(cards, "length"), func() V { return choujianRecoverableDebt(vnext, pid) }, func() V { return float64(0) })
	if truth(field(cards, "length")) {
		vnext = clearCurrentChoujianDebt(vnext, pid)
		vnext = updatePlayer(vnext, source, fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return object(spread{vp}, pair{"choujianParticipants", array(spread{call(vSet, array(spread{coalesce(field(vp, "choujianParticipants"), func() V { return array() })}, pid))})})
		}))
	}
	return pushLog(vnext, concat("", nameOf(vs, pid), " ", choose(field(cards, "length"), func() V {
		return concat("将", field(cards, "length"), "张牌置为 ", nameOf(vs, source), " 的楼，恢复本轮筹建减益", vrecover, "，保留旧轮欠额", coalesce(field(field(field(vnext, "players"), pid), "choujianDebt"), func() V { return float64(0) }), "，并成为本回合参与者")
	}, func() V { return "不参与此次供楼，保留筹建减益" }), "。"), "system")
}
func processChoujian(args ...V) V {
	var vs V = argument(args, 0)
	var vnext V = vs
	for truth(binary("===", field(field(vnext, "skillPrompt"), "type"), "choujian")) {
		var pr V = field(vnext, "skillPrompt")
		var pid V = field(field(pr, "queue"), float64(0))
		if truth(!truth(field(field(field(vnext, "players"), field(pr, "source")), "alive"))) {
			return object(spread{vnext}, pair{"phase", "play"}, pair{"skillPrompt", nil})
		}
		if truth(binary("===", pid, undef)) {
			return object(spread{vnext}, pair{"phase", "play"}, pair{"skillPrompt", nil})
		}
		if truth(!truth(field(field(field(vnext, "players"), pid), "alive"))) {
			vnext = object(spread{vnext}, pair{"skillPrompt", object(spread{pr}, pair{"queue", method(field(pr, "queue"), "slice", float64(1))}, pair{"selectedIds", array()})})
			continue
		}
		if truth(field(field(field(vnext, "players"), pid), "isHuman")) {
			return vnext
		}
		vnext = donateBuildings(vnext, field(pr, "source"), pid, aiBuildingDonation(vnext, pid, field(pr, "source")))
		vnext = object(spread{vnext}, pair{"skillPrompt", object(spread{pr}, pair{"queue", method(field(pr, "queue"), "slice", float64(1))}, pair{"selectedIds", array()})})
	}
	return vnext
}
func startChoujian(args ...V) V {
	var vs V = argument(args, 0)
	var source V = argument(args, 1)
	var vp V = field(field(vs, "players"), source)
	if truth(or(or(or(!truth(field(vp, "alive")), func() V { return binary("!==", field(vp, "charId"), "xujiayin") }), func() V { return field(vp, "skillsDisabled") }), func() V { return field(vp, "buildingPlayDone") })) {
		return vs
	}
	var vnext V = updatePlayer(vs, source, fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"buildingPlayDone", true})
	}))
	vnext = skillActivationCue(vnext, source, "choujian")
	return processChoujian(pushLog(object(spread{vnext}, pair{"phase", "skill"}, pair{"skillPrompt", object(pair{"type", "choujian"}, pair{"source", source}, pair{"queue", array(source, spread{seatSequence(vs, source)})}, pair{"selectedIds", array()})}, pair{"selectedCardId", nil}, pair{"selectedTargets", array()}), concat("", nameOf(vs, source), " 的出牌阶段开始：【筹建】令所有存活角色按座次自主供楼，实际供牌者恢复本轮筹建减益。"), "system"))
}

/** 已经过正常弃牌阶段，结束阶段只检查一批，不再重新弃牌或传播雄㚖。 */
func checkBuildingEnd(args ...V) V {
	var vs V = argument(args, 0)
	var source V = coalesce(field(field(vs, "turnEnd"), "source"), func() V { return field(vs, "turn") })
	var vp V = field(field(vs, "players"), source)
	if truth(or(or(!truth(field(vp, "alive")), func() V { return binary("!==", field(vp, "charId"), "xujiayin") }), func() V { return field(vp, "skillsDisabled") })) {
		return completeEndTurn(object(spread{vs}, pair{"phase", "play"}, pair{"skillPrompt", nil}))
	}
	if truth(field(vp, "buildingEndDone")) {
		return completeEndTurn(object(spread{vs}, pair{"phase", "play"}, pair{"skillPrompt", nil}))
	}
	var vnext V = updatePlayer(vs, source, fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"buildingEndDone", true})
	}))
	var vx V = buildingThreshold(vnext)
	if truth(or(binary("<", vx, float64(1)), func() V {
		return binary("<", field(coalesce(field(vp, "buildings"), func() V { return array() }), "length"), vx)
	})) {
		return completeEndTurn(vnext)
	}
	var pay V = object(spread{vnext}, pair{"phase", "skill"}, pair{"xuView", choose(binary("===", source, call(humanId, vs)), func() V { return true }, func() V { return field(vnext, "xuView") })}, pair{"skillPrompt", object(pair{"type", "buildingpay"}, pair{"source", source}, pair{"x", vx}, pair{"selectedIds", array()})}, pair{"selectedCardId", nil}, pair{"selectedTargets", array()})
	if truth(field(vp, "isHuman")) {
		return pay
	}
	var selectedIds V = method(method(method(array(spread{coalesce(field(vp, "buildings"), func() V { return array() })}), "sort", fn(func(args ...V) V {
		var va V = argument(args, 0)
		var vb V = argument(args, 1)
		return binary("-", cheapness(vp, vb), cheapness(vp, va))
	})), "slice", float64(0), vx), "map", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return field(vc, "id")
	}))
	return payBuildings(object(spread{pay}, pair{"skillPrompt", object(pair{"type", "buildingpay"}, pair{"source", source}, pair{"x", vx}, pair{"selectedIds", selectedIds})}))
}
func payBuildings(args ...V) V {
	var vs V = argument(args, 0)
	var pr V = field(vs, "skillPrompt")
	if truth(binary("!==", field(pr, "type"), "buildingpay")) {
		return vs
	}
	var cards V = coalesce(field(field(field(vs, "players"), field(pr, "source")), "buildings"), func() V { return array() })
	if truth(or(or(binary("!==", field(field(pr, "selectedIds"), "length"), field(pr, "x")), func() V { return binary("!==", field(call(vSet, field(pr, "selectedIds")), "size"), field(pr, "x")) }), func() V {
		return method(field(pr, "selectedIds"), "some", fn(func(args ...V) V {
			var vid V = argument(args, 0)
			return !truth(method(cards, "some", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return binary("===", field(vc, "id"), vid)
			})))
		}))
	})) {
		return vs
	}
	var lost V = method(field(pr, "selectedIds"), "map", fn(func(args ...V) V {
		var vid V = argument(args, 0)
		return method(cards, "find", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return binary("===", field(vc, "id"), vid)
		}))
	}))
	var vnext V = updatePlayer(vs, field(pr, "source"), fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"buildings", method(cards, "filter", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return !truth(method(field(pr, "selectedIds"), "includes", field(vc, "id")))
		}))})
	}))
	var participants V = call(vSet, coalesce(field(field(field(vs, "players"), field(pr, "source")), "choujianParticipants"), func() V { return array() }))
	var queue V = method(array(field(pr, "source"), spread{seatSequence(vs, field(pr, "source"))}), "filter", fn(func(args ...V) V {
		var pid V = argument(args, 0)
		return and(method(participants, "has", pid), func() V { return field(field(field(vs, "players"), pid), "alive") })
	}))
	vnext = object(spread{vnext}, pair{"discard", array(spread{field(vnext, "discard")}, spread{lost})}, pair{"skillPrompt", nil}, pair{"phase", "resolving"}, pair{"xuEndReturn", object(pair{"source", field(pr, "source")}, pair{"x", field(pr, "x")}, pair{"queue", queue})}, pair{"selectedCardId", nil}, pair{"selectedTargets", array()})
	for _, tmp61 := range items(lost) {
		var vc V = tmp61
		vnext = recordMove(vnext, object(pair{"reason", "discard"}, pair{"from", object(pair{"pid", field(pr, "source")}, pair{"area", "building"})}, pair{"to", object(pair{"area", "discard"})}, pair{"card", vc}))
	}
	vnext = skillActivationCue(vnext, field(pr, "source"), "choujian")
	return pushLog(vnext, concat("", nameOf(vs, field(pr, "source")), " 的结束阶段【筹建】：楼数不少于", field(pr, "x"), "，弃置", field(pr, "x"), "张楼，本回合仍存活的参与者各选一项奖励。"), "system")
}
func rewardBuildings(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var options V = argument(args, 2)
	var pr V = field(vs, "skillPrompt")
	if truth(or(or(or(binary("!==", field(pr, "type"), "buildingreward"), func() V { return binary("!==", field(options, "length"), float64(1)) }), func() V {
		return !truth(method(array(float64(1), float64(2), float64(3)), "includes", field(options, float64(0))))
	}), func() V { return !truth(field(field(field(vs, "players"), field(pr, "source")), "alive")) })) {
		return vs
	}
	var vnext V = vs
	var option V = field(options, float64(0))
	if truth(binary("===", option, float64(1))) {
		vnext = draw(vnext, pid, float64(2))
	}
	if truth(binary("===", option, float64(2))) {
		vnext = updatePlayer(vnext, pid, fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return object(spread{vp}, pair{"hp", method(vMath, "min", field(vp, "maxHp"), binary("+", field(vp, "hp"), float64(1)))})
		}))
	}
	if truth(binary("===", option, float64(3))) {
		vnext = updatePlayer(vnext, pid, fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return object(spread{vp}, pair{"permanentHandLimitBonus", binary("+", coalesce(field(vp, "permanentHandLimitBonus"), func() V { return float64(0) }), float64(2))})
		}))
	}
	return pushLog(vnext, concat("", nameOf(vs, pid), " 选择筹建奖励：", choose(binary("===", option, float64(1)), func() V { return "摸两张牌" }, func() V {
		return choose(binary("===", option, float64(2)), func() V { return "回复1点体力" }, func() V { return "本局手牌上限+2" })
	}), "。"), "system")
}
func processBuildingRewards(args ...V) V {
	var vs V = argument(args, 0)
	var vnext V = vs
	for truth(binary("===", field(field(vnext, "skillPrompt"), "type"), "buildingreward")) {
		var pr V = field(vnext, "skillPrompt")
		var pid V = field(field(pr, "queue"), float64(0))
		if truth(binary("===", field(field(field(vnext, "effectQueue"), float64(0)), "type"), "katsuragi")) {
			return scheduleKatsuragi(object(spread{vnext}, pair{"phase", "play"}, pair{"turnEnd", nil}, pair{"skillPrompt", nil}, pair{"pending", object(pair{"type", "buildingRewards"}, pair{"source", field(pr, "source")}, pair{"queue", field(pr, "queue")})}))
		}
		if truth(!truth(field(field(field(vnext, "players"), field(pr, "source")), "alive"))) {
			return completeEndTurn(object(spread{vnext}, pair{"xuEndReturn", nil}, pair{"phase", "play"}, pair{"skillPrompt", nil}))
		}
		if truth(binary("===", pid, undef)) {
			return completeEndTurn(object(spread{vnext}, pair{"xuEndReturn", nil}, pair{"phase", "play"}, pair{"skillPrompt", nil}))
		}
		if truth(!truth(field(field(field(vnext, "players"), pid), "alive"))) {
			vnext = object(spread{vnext}, pair{"skillPrompt", object(spread{pr}, pair{"queue", method(field(pr, "queue"), "slice", float64(1))}, pair{"selected", array()})})
			continue
		}
		if truth(field(field(field(vnext, "players"), pid), "isHuman")) {
			return vnext
		}
		var vp V = field(field(vnext, "players"), pid)
		var fixed V = field(handLimitBreakdown(vnext, pid), "fixed")
		var option V = choose(and(binary("<=", field(vp, "hp"), float64(2)), func() V { return binary("<", field(vp, "hp"), field(vp, "maxHp")) }), func() V { return float64(2) }, func() V {
			return choose(and(!truth(fixed), func() V {
				return binary(">", binary("+", field(realHand(vp), "length"), float64(2)), handLimit(vnext, pid))
			}), func() V { return float64(3) }, func() V {
				return choose(binary("<", field(vp, "hp"), field(vp, "maxHp")), func() V { return float64(2) }, func() V { return float64(1) })
			})
		})
		vnext = rewardBuildings(vnext, pid, array(option))
		vnext = object(spread{vnext}, pair{"skillPrompt", object(spread{pr}, pair{"queue", method(field(pr, "queue"), "slice", float64(1))}, pair{"selected", array()})})
	}
	return vnext
}
func resumeBuildingEnd(args ...V) V {
	var vs V = argument(args, 0)
	var ret V = field(vs, "xuEndReturn")
	if truth(!truth(ret)) {
		return vs
	}
	if truth(!truth(field(field(field(vs, "players"), field(ret, "source")), "alive"))) {
		return completeEndTurn(object(spread{vs}, pair{"xuEndReturn", nil}, pair{"phase", "play"}, pair{"skillPrompt", nil}, pair{"pending", nil}))
	}
	if truth(field(vs, "dying")) {
		return vs
	}
	return processBuildingRewards(object(spread{vs}, pair{"xuEndReturn", nil}, pair{"phase", "skill"}, pair{"skillPrompt", object(pair{"type", "buildingreward"}, pair{"source", field(ret, "source")}, pair{"queue", field(ret, "queue")}, pair{"selected", array()})}))
}
