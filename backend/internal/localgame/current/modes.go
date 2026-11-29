package current

var vMODES V
var vTEAM_NAMES V

/** 数字版与纸模共用的固定规则版本，人物效果在此基础上叠加。 */
var vMODE_BALANCE V

func isTeamMode(args ...V) V {
	var vmode V = argument(args, 0)
	return or(binary("===", vmode, "team4"), func() V { return binary("===", vmode, "landlord3") })
}
func teamAt(args ...V) V {
	var vmode V = argument(args, 0)
	var vseat V = argument(args, 1)
	return choose(binary("===", vmode, "team4"), func() V {
		return choose(or(binary("===", vseat, float64(1)), func() V { return binary("===", vseat, float64(4)) }), func() V { return "alpha" }, func() V { return "beta" })
	}, func() V {
		return choose(binary("===", vmode, "landlord3"), func() V {
			return choose(binary("===", vseat, float64(1)), func() V { return "landlord" }, func() V { return "farmers" })
		}, func() V { return undef })
	})
}
func allied(args ...V) V {
	var vs V = argument(args, 0)
	var va V = argument(args, 1)
	var vb V = argument(args, 2)
	if truth(binary("===", va, vb)) {
		return true
	}
	var vp V = field(field(vs, "players"), va)
	var q V = field(field(vs, "players"), vb)
	return choose(isTeamMode(field(vs, "mode")), func() V {
		return and(!truth(!truth(field(vp, "team"))), func() V { return binary("===", field(vp, "team"), field(q, "team")) })
	}, func() V { return isAlly(field(vp, "role"), field(q, "role")) })
}
func allegiance(args ...V) V {
	var vp V = argument(args, 0)
	return choose(field(vp, "team"), func() V {
		return concat("", field(vp, "logicalSeat"), "号 · ", field(vTEAM_NAMES, field(vp, "team")), "")
	}, func() V { return "" })
}
func modeGoal(args ...V) V {
	var vs V = argument(args, 0)
	var vp V = field(field(vs, "players"), coalesce(field(vs, "viewerId"), func() V { return float64(0) }))
	if truth(binary("===", field(vs, "mode"), "team4")) {
		return concat("", field(vTEAM_NAMES, field(vp, "team")), " · 消灭敌队两人")
	}
	if truth(binary("===", field(vs, "mode"), "landlord3")) {
		return choose(binary("===", field(vp, "team"), "landlord"), func() V { return "地主 · 消灭两名农民" }, func() V { return "农民 · 击败地主" })
	}
	return ""
}

// 模式独立白名单；新增角色需要先完成规则验证再进入此名单。
var vMODE_ROSTER_VERSION V
var vTESTED V

func modePool(args ...V) V {

	return method(method(vCHARACTERS, "filter", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return and(method(vTESTED, "includes", field(vc, "id")), func() V { return binary(">", field(call(skillsOf, field(vc, "id")), "length"), float64(0)) })
	})), "map", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return field(vc, "id")
	}))
}
func createDraft(args ...V) V {
	var vmode V = argument(args, 0)
	var vseed V = argument(args, 1)
	var practice V = argument(args, 2)
	if missing(practice) {
		practice = "random"
	}
	var pool V = argument(args, 3)
	if missing(pool) {
		pool = modePool()
	}
	var count V = field(field(vMODES, vmode), "count")
	if truth(binary("<", field(pool, "length"), count)) {
		panic(call(vError, concat("可用技能人物不足 ", count, " 位，无法组局。")))
	}
	var mixed V = field(shuffle(pool, vseed), "out")
	var humanSeat V = choose(binary("===", vmode, "team4"), func() V { return binary("+", binary("%", vseed, float64(4)), float64(1)) }, func() V {
		return choose(binary("===", practice, "landlord"), func() V { return float64(1) }, func() V {
			return choose(binary("===", practice, "farmer"), func() V { return binary("+", float64(2), binary("%", vseed, float64(2))) }, func() V { return binary("+", binary("%", vseed, float64(3)), float64(1)) })
		})
	})
	return object(pair{"mode", vmode}, pair{"seed", vseed}, pair{"humanSeat", humanSeat}, pair{"pool", choose(binary("===", vmode, "team4"), func() V { return method(mixed, "slice", float64(0), float64(8)) }, func() V { return mixed })}, pair{"order", choose(binary("===", vmode, "team4"), func() V { return array(float64(2), float64(1), float64(4), float64(3)) }, func() V { return array(float64(1), float64(2), float64(3)) })})
}
func draftCandidates(args ...V) V {
	var vplan V = argument(args, 0)
	var vpicks V = argument(args, 1)
	var vseat V = argument(args, 2)
	var remaining V = method(field(vplan, "pool"), "filter", fn(func(args ...V) V {
		var vid V = argument(args, 0)
		return !truth(method(method(vObject, "values", vpicks), "includes", vid))
	}))
	if truth(binary("===", field(vplan, "mode"), "team4")) {
		return remaining
	}
	if truth(binary("===", vseat, float64(1))) {
		return method(field(vplan, "pool"), "slice", float64(0), float64(5))
	}
	var rest V = field(shuffle(method(field(vplan, "pool"), "filter", fn(func(args ...V) V {
		var vid V = argument(args, 0)
		return binary("!==", vid, field(vpicks, float64(1)))
	})), binary("+", field(vplan, "seed"), float64(31))), "out")
	var vn V = method(vMath, "min", float64(3), method(vMath, "floor", binary("/", field(rest, "length"), float64(2))))
	return method(rest, "slice", binary("*", binary("-", vseat, float64(2)), vn), binary("*", binary("-", vseat, float64(1)), vn))
}
func draftConfig(args ...V) V {
	var vplan V = argument(args, 0)
	var vpicks V = argument(args, 1)
	if truth(method(field(vplan, "order"), "some", fn(func(args ...V) V {
		var vseat V = argument(args, 0)
		return !truth(field(vpicks, vseat))
	}))) {
		panic(call(vError, "尚未完成选将"))
	}
	var vn V = field(field(vMODES, field(vplan, "mode")), "count")
	var vchars V = method(vArray, "from", object(pair{"length", vn}), fn(func(args ...V) V {
		var v_ V = argument(args, 0)
		_ = v_
		var vi V = argument(args, 1)
		return field(vpicks, binary("+", binary("%", binary("+", binary("-", field(vplan, "humanSeat"), float64(1)), vi), vn), float64(1)))
	}))
	if truth(or(binary("!==", field(call(vSet, vchars), "size"), vn), func() V {
		return method(vchars, "some", fn(func(args ...V) V {
			var vid V = argument(args, 0)
			return !truth(method(field(vplan, "pool"), "includes", vid))
		}))
	})) {
		panic(call(vError, "人物配置不合法"))
	}
	return object(pair{"mode", field(vplan, "mode")}, pair{"seed", field(vplan, "seed")}, pair{"chars", vchars}, pair{"humanSeat", field(vplan, "humanSeat")})
}
