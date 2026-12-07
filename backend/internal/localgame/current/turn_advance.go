package current

func completeEndTurn(args ...V) V {
	s := argument(args, 0)
	v := queuePackage(s, "turn.end", field(s, "turn"))
	if len(items(field(v, "packQueue"))) > 0 {
		return settlePackages(object(spread{v}, pair{"packAfter", "end"}))
	}
	return beginReclaimEnd(s)
}
func finishPackageEnd(vs V) V {
	if truth(method(field(vs, "players"), "some", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return and(and(ownsMechanic(vp, "legacy-gift"), func() V { return field(vp, "alive") }), func() V { return !truth(field(vp, "skillsDisabled")) })
	}))) {
		return settleCai(object(spread{vs}, pair{"turnEnd", nil}, pair{"xuEndReturn", nil}, pair{"caiEnd", "gifts"}))
	}
	return advanceTurn(vs)
}
func advanceTurn(args ...V) V {
	var vs V = argument(args, 0)
	var vnext V = object(spread{vs}, pair{"turnEnd", nil}, pair{"xuEndReturn", nil})
	var cur V = field(field(vnext, "players"), field(vnext, "turn"))
	if truth(and(and(and(ownsMechanic(cur, "skill-path-choice"), func() V { return field(cur, "alive") }), func() V { return !truth(field(cur, "skillsDisabled")) }), func() V { return !truth(field(cur, "duDouble")) })) {
		var vused V = binary("===", field(cur, "duBangzhuTurn"), coalesce(field(vnext, "turnSerial"), func() V { return float64(0) }))
		if truth(choose(vused, func() V { return !truth(field(cur, "duJiuhuLost")) }, func() V { return !truth(field(cur, "duYanliLost")) })) {
			vnext = updatePlayer(vnext, field(cur, "id"), fn(func(args ...V) V {
				var vp V = argument(args, 0)
				return choose(vused, func() V { return object(spread{vp}, pair{"duJiuhuLost", true}) }, func() V { return object(spread{vp}, pair{"duYanliLost", true}) })
			}))
			vnext = skillActivationCue(vnext, field(cur, "id"), "zetu")
			vnext = pushLog(vnext, concat("杜月笙 的【择途】令其失去【", choose(vused, func() V { return "救护" }, func() V { return "烟利" }), "】。"), "system")
		}
	}
	vnext = object(spread{vnext}, pair{"discard", array(spread{field(vnext, "discard")}, spread{method(method(field(vnext, "table"), "map", fn(func(args ...V) V {
		var vt V = argument(args, 0)
		return field(vt, "card")
	})), "filter", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return !truth(field(vc, "virtual"))
	}))})}, pair{"table", array()})
	vnext = object(spread{vnext}, pair{"players", method(field(vnext, "players"), "map", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return choose(method(field(vp, "hand"), "some", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return field(vc, "virtual")
		})), func() V {
			return object(spread{vp}, pair{"hand", method(field(vp, "hand"), "filter", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return !truth(field(vc, "virtual"))
			}))})
		}, func() V { return vp })
	}))})
	if truth(field(field(field(field(vnext, "players"), field(cur, "id")), "fudi"), "length")) {
		vnext = pushLog(updatePlayer(vnext, field(cur, "id"), fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return object(spread{vp}, pair{"fudi", array()})
		})), concat("", nameOf(vnext, field(cur, "id")), " 的【附敌】效果结束。"), "system")
	}
	if truth(and(binary("===", field(field(field(field(vnext, "players"), field(cur, "id")), "wjw"), "mission"), "pending"), func() V { return field(field(field(vnext, "players"), field(cur, "id")), "alive") })) {
		vnext = chaocuoTurn(vnext, field(cur, "id"))
	}
	vnext = object(spread{vnext}, pair{"players", method(field(vnext, "players"), "map", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return choose(and(field(vp, "wjw"), func() V {
			return or(field(field(vp, "wjw"), "kaigeUsed"), func() V { return field(field(vp, "wjw"), "kaigeShaUsed") })
		}), func() V {
			return object(spread{vp}, pair{"wjw", object(spread{field(vp, "wjw")}, pair{"kaigeUsed", false}, pair{"kaigeShaUsed", float64(0)})})
		}, func() V { return vp })
	}))}, pair{"guiluAs", "juedou"})
	vnext = updatePlayer(vnext, field(cur, "id"), fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"bingjianBonus", float64(0)}, pair{"bingjianBan", choose(binary("===", field(vp, "bingjianBan"), "active"), func() V { return undef }, func() V { return field(vp, "bingjianBan") })}, pair{"jiuUsed", false}, pair{"jiuTimes", 0.}, pair{"juntongUsed", false}, pair{"wanzunUsed", false}, pair{"choujianUsed", false}, pair{"choujianParticipants", array()}, pair{"chujianUsed", false}, pair{"zhijianDone", array()}, pair{"bangzhuUsed", false}, pair{"huomoPrep", false}, pair{"huomoPlay", false}, pair{"jinfuUsed", false})
	}))
	vnext = object(spread{vnext}, pair{"players", method(field(vnext, "players"), "map", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return choose(field(vp, "drunk"), func() V { return object(spread{vp}, pair{"drunk", float64(0)}) }, func() V { return vp })
	}))})
	vnext = object(spread{vnext}, pair{"players", method(field(vnext, "players"), "map", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"huobiTriggeredTypes", array()}, pair{"hengmeiUnlimitedTypes", array()}, pair{"equips", method(vObject, "fromEntries", method(method(vObject, "entries", field(vp, "equips")), "filter", fn(func(args ...V) V {
			var tmp55 V = argument(args, 0)
			var vc V = field(tmp55, 1)

			return !truth(field(vc, "virtual"))
		})))})
	}))}, pair{"damageContext", nil})
	var vn V = field(field(vnext, "players"), "length")
	var vt V = field(vnext, "turn")
	var round V = field(vnext, "round")
	var roundQueue V = field(vnext, "roundQueue")
	if truth(isTeamMode(field(vnext, "mode"))) {
		roundQueue = method(coalesce(roundQueue, func() V {
			return method(method(array(spread{field(vnext, "players")}), "sort", fn(func(args ...V) V {
				var va V = argument(args, 0)
				var vb V = argument(args, 1)
				return binary("-", field(va, "logicalSeat"), field(vb, "logicalSeat"))
			})), "map", fn(func(args ...V) V {
				var vp V = argument(args, 0)
				return field(vp, "id")
			}))
		}), "filter", fn(func(args ...V) V {
			var vid V = argument(args, 0)
			return and(binary("!==", vid, field(vnext, "turn")), func() V { return field(field(field(vnext, "players"), vid), "alive") })
		}))
		if truth(!truth(field(roundQueue, "length"))) {
			_ = func() V { var tmp56 V = binary("+", round, float64(1)); round = tmp56; return tmp56 }()
			roundQueue = method(method(method(array(spread{field(vnext, "players")}), "filter", fn(func(args ...V) V {
				var vp V = argument(args, 0)
				return field(vp, "alive")
			})), "sort", fn(func(args ...V) V {
				var va V = argument(args, 0)
				var vb V = argument(args, 1)
				return binary("-", field(va, "logicalSeat"), field(vb, "logicalSeat"))
			})), "map", fn(func(args ...V) V {
				var vp V = argument(args, 0)
				return field(vp, "id")
			}))
		}
		vt = field(roundQueue, float64(0))
	} else {
		{
			var vi V = float64(0)
			for ; truth(binary("<", vi, vn)); _ = func() V { var tmp57 V = vi; vi = number(tmp57) + 1; return tmp57 }() {
				vt = binary("%", binary("+", vt, float64(1)), vn)
				if truth(binary("===", vt, field(vnext, "firstTurn"))) {
					_ = func() V { var tmp58 V = binary("+", round, float64(1)); round = tmp58; return tmp58 }()
				}
				if truth(field(field(field(vnext, "players"), vt), "alive")) {
					break
				}
			}
		}
	}
	vnext = object(spread{vnext}, pair{"roundQueue", roundQueue})
	vnext = object(spread{vnext}, pair{"turn", vt}, pair{"round", round}, pair{"shaUsed", false}, pair{"shaTimes", float64(0)}, pair{"phase", "play"}, pair{"pending", nil}, pair{"selectedCardId", nil}, pair{"selectedTargets", array()}, pair{"discardSel", array()}, pair{"juntongMode", false}, pair{"wyq", nil}, pair{"inkCommit", nil}, pair{"inkDeclare", nil}, pair{"huomoFree", nil}, pair{"aim", nil}, pair{"effectQueue", array()}, pair{"skillPrompt", nil}, pair{"rescueReturn", nil})
	if truth(binary("!==", round, field(vs, "round"))) {
		vnext = roundSkills(vnext)
	}
	return beginTurn(vnext)
}
