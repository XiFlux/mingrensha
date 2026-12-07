package current

import "maps"

var vHUMAN V
var humanId V
var vSTART_HAND V
var vMAX_MULLIGANS V
var vDRAW_PER_TURN V

func nameOf(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vp V = field(field(vs, "players"), pid)
	if sheet := field(vp, "packSheet"); !missing(sheet) && sheet != nil {
		return field(definitionDisplay(sheet, formOf(vp)), "name")
	}
	return field(displayOf(field(vp, "charId"), formOf(vp)), "name")
}
func roleName(args ...V) V {
	var vr V = argument(args, 0)
	return choose(vr, func() V { return field(field(vROLES, vr), "name") }, func() V { return "" })
}
func cardLabel(args ...V) V {
	var vc V = argument(args, 0)
	return concat("【", field(field(cardDefinitions(argument(args, 1)), field(vc, "kind")), "name"), "】")
}
func pushLog(args ...V) V {
	var vs V = argument(args, 0)
	var text V = argument(args, 1)
	var tone V = argument(args, 2)
	if missing(tone) {
		tone = "normal"
	}
	var entry V = object(pair{"id", field(vs, "logSeq")}, pair{"round", field(vs, "round")}, pair{"text", text}, pair{"tone", tone})
	return object(spread{vs}, pair{"log", method(array(spread{field(vs, "log")}, entry), "slice", -number(float64(160)))}, pair{"logSeq", binary("+", field(vs, "logSeq"), float64(1))})
}

/* ---------- 本局数据 ---------- */
func statsOf(args ...V) V {
	var vs V = argument(args, 0)
	var vn V = field(field(vs, "players"), "length")
	return coalesce(field(vs, "stats"), func() V {
		return object(pair{"dmg", method(call(vArray, vn), "fill", float64(0))}, pair{"kills", method(call(vArray, vn), "fill", float64(0))}, pair{"cards", method(call(vArray, vn), "fill", float64(0))}, pair{"lastHit", method(call(vArray, vn), "fill", nil)})
	})
}
func bump(args ...V) V {
	var vs V = argument(args, 0)
	var vkey V = argument(args, 1)
	var pid V = argument(args, 2)
	var by V = argument(args, 3)
	if missing(by) {
		by = float64(1)
	}
	var st V = statsOf(vs)
	if truth(or(binary("<", pid, float64(0)), func() V { return binary(">=", pid, field(field(st, vkey), "length")) })) {
		return vs
	}
	return object(spread{vs}, pair{"stats", object(spread{st}, pair{vkey, method(field(st, vkey), "map", fn(func(args ...V) V {
		var vv V = argument(args, 0)
		var vi V = argument(args, 1)
		return choose(binary("===", vi, pid), func() V { return binary("+", vv, by) }, func() V { return vv })
	}))})})
}

/** 结算页用的称呼：本人写作“你” */
func who(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	return choose(and(!truth(field(vs, "online")), func() V { return field(field(field(vs, "players"), pid), "isHuman") }), func() V { return "你" }, func() V { return nameOf(vs, pid) })
}
func addMoment(args ...V) V {
	var vs V = argument(args, 0)
	var weight V = argument(args, 1)
	var text V = argument(args, 2)
	return object(spread{vs}, pair{"moments", method(array(spread{coalesce(field(vs, "moments"), func() V { return array() })}, object(pair{"round", field(vs, "round")}, pair{"seq", field(vs, "seq")}, pair{"weight", weight}, pair{"text", concat("第 ", field(vs, "round"), " 轮 ", text, "")})), "slice", -number(float64(60)))})
}
func updatePlayer(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vfn V = argument(args, 2)
	var cause V = argument(args, 3)
	var before V = field(field(vs, "players"), pid)
	var after V = call(vfn, before)
	var capLoss float64
	handCap := ownsMechanic(after, "hand-health-cap")
	if handCap {
		after, capLoss = constrainHandHealth(before, after)
	}
	vs = recordEightPlayer(object(spread{vs}, pair{"players", method(field(vs, "players"), "map", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return choose(binary("===", field(vp, "id"), pid), func() V { return after }, func() V { return vp })
	}))}), before, after, cause)
	vs = recordReclaimLosses(vs, before, after)
	if number(field(after, "hp")) < number(field(before, "hp")) {
		vs = clampPunishment(vs, pid)
	}
	if handCap {
		return recordHandHealth(vs, before, after, capLoss)
	}
	return vs
}
func boardCue(args ...V) V {
	var vs V = argument(args, 0)
	var effect V = argument(args, 1)
	var history V = coalesce(field(vs, "boardCues"), func() V { return array() })
	var vid V = binary("+", coalesce(field(field(history, binary("-", field(history, "length"), float64(1))), "id"), func() V { return float64(0) }), float64(1))
	return object(spread{vs}, pair{"boardCues", array(spread{method(history, "slice", -number(float64(31)))}, object(spread{effect}, pair{"id", vid}))})
}
func recordMove(args ...V) V {
	var vs V = argument(args, 0)
	var event V = argument(args, 1)
	from, reason := field(event, "from"), field(event, "reason")
	if field(from, "area") == "building" && (reason == "use" || reason == "equip") {
		vs = skillActivationCue(vs, field(from, "pid"), "heishou")
	}
	if truth(and(binary("===", field(field(event, "to"), "area"), "hand"), func() V { return binary("!==", field(field(event, "to"), "pid"), undef) })) {
		var entered V = method(field(field(field(vs, "players"), field(field(event, "to"), "pid")), "hand"), "find", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return binary("===", field(vc, "id"), field(field(event, "card"), "id"))
		}))
		if truth(entered) {
			event = object(spread{event}, pair{"card", entered})
		}
	}
	if area := field(from, "area"); area == "hand" || area == "equipment" || area == "weapon" || area == "armor" || area == "plus" || area == "minus" {
		vs = queuePackage(vs, "cards.lost", field(from, "pid"), object(pair{"count", 1.}, pair{"area", field(from, "area")}))
	}
	var vid V = binary("+", coalesce(field(vs, "cardMoveSeq"), func() V { return float64(0) }), float64(1))
	return object(spread{vs}, pair{"cardMoveSeq", vid}, pair{"cardMoves", method(array(spread{coalesce(field(vs, "cardMoves"), func() V { return array() })}, object(spread{event}, pair{"id", vid})), "slice", -number(float64(128)))})
}
func draw(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vn V = argument(args, 2)
	var fromSkill V = argument(args, 3)
	p := field(field(vs, "players"), pid)
	if ownsMechanic(p, "hand-health-cap") && (!truth(field(p, "alive")) || handCapDeathPending(vs, pid)) {
		return vs
	}
	var deck V = field(vs, "deck")
	var discard V = field(vs, "discard")
	var rng V = field(vs, "rng")
	var recycles V = float64(0)
	var got V = array()
	{
		var vi V = float64(0)
		for ; truth(binary("<", vi, vn)); _ = func() V { var tmp18 V = vi; vi = number(tmp18) + 1; return tmp18 }() {
			if truth(binary("===", field(deck, "length"), float64(0))) {
				if truth(field(discard, "length")) {
					_ = func() V { var tmp19 V = recycles; recycles = number(tmp19) + 1; return tmp19 }()
				}
				var vr V = shuffle(discard, rng)
				deck = field(vr, "out")
				rng = field(vr, "seed")
				discard = array()
			}
			var vc V = field(deck, float64(0))
			if truth(!truth(vc)) {
				break
			}
			_ = method(got, "push", vc)
			deck = method(deck, "slice", float64(1))
		}
	}
	var vnext V = object(spread{vs}, pair{"deck", deck}, pair{"discard", discard}, pair{"rng", rng}, pair{"lastDraw", choose(field(got, "length"), func() V {
		return object(pair{"pid", pid}, pair{"count", field(got, "length")}, pair{"key", field(vs, "seq")})
	}, func() V { return field(vs, "lastDraw") })}, pair{"seq", binary("+", field(vs, "seq"), float64(1))})
	var vout V = receiveCards(vnext, pid, got)
	for _, tmp20 := range items(got) {
		var card V = tmp20
		vout = recordMove(vout, object(pair{"reason", "draw"}, pair{"from", object(pair{"area", "deck"})}, pair{"to", object(pair{"pid", pid}, pair{"area", "hand"})}, pair{"card", card}))
	}
	if truth(and(field(vout, "eightMetrics"), func() V { return recycles })) {
		vout = object(spread{vout}, pair{"eightMetrics", object(spread{field(vout, "eightMetrics")}, pair{"recycles", binary("+", field(field(vout, "eightMetrics"), "recycles"), recycles)})})
	}
	return choose(and(field(got, "length"), func() V { return binary("!==", fromSkill, "lianji") }), func() V { return queueKatsuragi(vout, pid, float64(2)) }, func() V { return vout })
}

/* ---------- 开局 ---------- */
var vDEMO6_CONFIG V
var vJIANG_DEMO_CONFIG V

/** 蓝萍技能试演：六人局，本人为蓝萍；地址栏 ?mode=lanping */
var vLANPING_DEMO_CONFIG V

/** 王亚樵技能试演：六人局，本人为王亚樵；地址栏 ?mode=wangyq */
var vWANGYQ_DEMO_CONFIG V

/** 汪精卫技能试演 */
var vWANGJW_DEMO_CONFIG V

/** 新手教学：本人杜月笙为司令先行动；下家黄金荣为叛徒，手里有杀，会在第二回合对你出杀 */
var vTUTORIAL_CONFIG V

/** 伸治技能试演 */
var vJUNPEI_DEMO_CONFIG V
var vSHINJI_DEMO_CONFIG V

/** 鲁迅、张啸林技能试演 */
var vLUXUN_DEMO_CONFIG V
var vZHANGXL_DEMO_CONFIG V

/** 戴笠技能试演：六人局，无身份与距离，军争牌堆 */
var vDAILI_DEMO_CONFIG V

/** 正常起手与属性；仅固定角色、牌堆种类和随机种子，便于演示技能。 */
var vSONG_DEMO_CONFIG V
var vSONG_OTHER_CONFIG V
var vJIANG_ALLY_CONFIG V

func createGame(args ...V) V {
	return newGame(argument(args, 0), false)
}
func newGame(config V, privateCardIDs bool) V {
	if missing(config) {
		config = vDEMO6_CONFIG
	}
	base := baseForConfig(config)
	profile := modeProfile(base, field(config, "mode"))
	var vn V = field(field(config, "chars"), "length")
	if truth(and(isTeamMode(field(config, "mode")), func() V {
		return or(or(or(binary("!==", vn, field(profile, "count")), func() V { return binary("!==", field(call(vSet, field(config, "chars")), "size"), vn) }), func() V {
			return binary("<", coalesce(field(config, "humanSeat"), func() V { return float64(1) }), float64(1))
		}), func() V {
			return binary(">", coalesce(field(config, "humanSeat"), func() V { return float64(1) }), vn)
		})
	})) {
		panic(call(vError, "模式人数、人物或逻辑座次不合法"))
	}
	if truth(and(binary("===", field(config, "mode"), "identity8"), func() V {
		return or(or(or(binary("!==", vn, float64(8)), func() V { return binary("!==", field(call(vSet, field(config, "chars")), "size"), float64(8)) }), func() V { return !truth(field(config, "roles")) }), func() V {
			return binary("!==", method(method(array(spread{field(config, "roles")}), "sort"), "join"), method(method(array(spread{field(profile, "roles")}), "sort"), "join"))
		})
	})) {
		panic(call(vError, "八人身份配置不合法"))
	}
	var seats V = field(field(base, "seats"), vn)
	var deck0 V = initializeCardIDs(openingDeck(base, profile, config), privateCardIDs)
	var fixedHuman V = array()
	if truth(binary("===", field(config, "mode"), "demo6")) {
		for _, tmp21 := range items(choose(field(config, "skillDemo"), func() V { return field(profile, "skillOpeningHand") }, func() V { return field(profile, "openingHand") })) {
			var vk V = tmp21
			_ = method(fixedHuman, "push", method(deck0, "find", fn(func(args ...V) V {
				var vd V = argument(args, 0)
				return and(binary("===", field(vd, "kind"), vk), func() V { return !truth(method(fixedHuman, "includes", vd)) })
			})))
		}
	}
	var sh V = shuffle(method(deck0, "filter", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return !truth(method(fixedHuman, "includes", vc))
	})), field(config, "seed"))
	var deck V = field(sh, "out")
	var players V = method(field(config, "chars"), "map", fn(func(args ...V) V {
		var charId V = argument(args, 0)
		var vi V = argument(args, 1)
		var logicalSeat V = choose(isTeamMode(field(config, "mode")), func() V {
			return binary("+", binary("%", binary("+", binary("-", coalesce(field(config, "humanSeat"), func() V { return float64(1) }), float64(1)), vi), vn), float64(1))
		}, func() V { return binary("+", vi, float64(1)) })
		var vteam V = profileTeam(profile, logicalSeat)
		var startHand V = openingHandSize(profile, logicalSeat)
		var hand V = undef
		if truth(and(binary("===", vi, vHUMAN), func() V { return field(fixedHuman, "length") })) {
			hand = fixedHuman
		} else {
			hand = method(deck, "slice", float64(0), startHand)
			deck = method(deck, "slice", startHand)
		}
		var role V = choose(isIdentityMode(field(config, "mode")), func() V { return coalesce(field(field(config, "roles"), vi), func() V { return nil }) }, func() V { return nil })
		definition := findPack(field(config, "packRoster"), charId)
		var vbase V
		if missing(definition) {
			vbase = startingHealth(charId)
		} else {
			vbase = characterHealth(definition, false)
		}
		sheet := packageSheet(definition)
		owner := object(pair{"charId", charId}, pair{"packSheet", sheet})
		var bonus V = healthBonus(profile, role, vteam)
		var blank V = and(binary("===", field(config, "mode"), "demo6"), func() V { return !truth(field(config, "skillDemo")) })
		var hp V = choose(blank, func() V { return float64(4) }, func() V { return binary("+", field(vbase, "hp"), bonus) })
		var maxHp V = choose(blank, func() V { return float64(4) }, func() V { return binary("+", field(vbase, "maxHp"), bonus) })
		return object(pair{"id", vi}, pair{"charId", charId}, pair{"packSheet", sheet}, pair{"hp", hp}, pair{"maxHp", maxHp}, pair{"hand", hand}, pair{"buildings", array()}, pair{"choujianUsed", false}, pair{"buildingPrepareDone", false}, pair{"buildingPlayDone", false}, pair{"buildingEndDone", false}, pair{"choujianDebt", float64(0)}, pair{"choujianRoundDebt", float64(0)}, pair{"choujianParticipants", array()}, pair{"permanentHandLimitBonus", float64(0)}, pair{"armorPoints", choose(blank, func() V { return float64(0) }, func() V { return field(vbase, "armor") })}, pair{"huobiTriggeredTypes", array()}, pair{"hengmeiUnlimitedTypes", array()}, pair{"huangBangzhuUsed", false}, pair{"shuluUsed", false}, pair{"alive", true}, pair{"seat", field(seats, vi)}, pair{"isHuman", choose(field(config, "humanIds"), func() V { return method(field(config, "humanIds"), "includes", vi) }, func() V { return binary("===", vi, vHUMAN) })}, pair{"equips", object()}, pair{"drunk", float64(0)}, pair{"jiuUsed", false}, pair{"role", role}, pair{"roleOpen", binary("===", role, "commander")}, pair{"meng", false}, pair{"chongyan", false}, pair{"yuhuo", false}, pair{"huidiUsed", false}, pair{"juntongUsed", false}, pair{"wanzunUsed", false}, pair{"turns", float64(0)}, pair{"lp", choose(ownsMechanic(owner, "healing-to-attack") || ownsMechanic(owner, "damage-choice") || ownsMechanic(owner, "out-of-turn-dodge"), func() V {
			return object(pair{"awakened", false}, pair{"weian", float64(1)}, pair{"weianLost", !ownsMechanic(owner, "damage-choice")}, pair{"xigu", ownsMechanic(owner, "out-of-turn-dodge")}, pair{"luanquan", false})
		}, func() V { return undef })}, pair{"wjw", choose(ownsMechanic(owner, "conversion-mission") || ownsMechanic(owner, "collector-mode"), func() V {
			return object(pair{"lost", float64(0)}, pair{"converted", float64(0)}, pair{"dealt", float64(0)}, pair{"prepDone", false}, pair{"hitStreak", float64(0)}, pair{"missStreak", float64(0)}, pair{"mission", "pending"}, pair{"kaigeUsed", false})
		}, func() V { return undef })})
	}))
	if truth(or(field(config, "tutorial"), func() V {
		return and(binary("===", field(config, "mode"), "demo6"), func() V { return !truth(field(config, "skillDemo")) })
	})) {
		_ = method(players, "forEach", fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return func() V { var tmp22 V = true; setField(vp, "skillsDisabled", tmp22); return tmp22 }()
		}))
	}
	if truth(field(config, "tutorial")) {
		var takeKinds V = fn(func(args ...V) V {
			var kinds V = argument(args, 0)
			return method(kinds, "map", fn(func(args ...V) V {
				var vk V = argument(args, 0)
				var vi V = method(deck, "findIndex", fn(func(args ...V) V {
					var vc V = argument(args, 0)
					return binary("===", field(vc, "kind"), vk)
				}))
				var vc V = field(deck, vi)
				deck = array(spread{method(deck, "slice", float64(0), vi)}, spread{method(deck, "slice", binary("+", vi, float64(1)))})
				return vc
			}))
		})
		var back V = method(players, "flatMap", fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return field(vp, "hand")
		}))
		deck = array(spread{deck}, spread{back})
		setField(field(players, float64(0)), "hand", call(takeKinds, array("sha", "shan", "tao", "sha", "jiu", "shan", "sha")))
		setField(field(players, float64(1)), "hand", call(takeKinds, array("sha", "sha", "tao", "jiu")))
		for _, tmp23 := range items(method(players, "slice", float64(2))) {
			var vp V = tmp23
			setField(vp, "hand", call(takeKinds, array("shan", "tao", "jiu", "shan")))
		}
		deck = array(spread{call(takeKinds, array("tao", "shan"))}, spread{deck})
	}
	var lpTurns V = or(call(vNumber, field(field(config, "debug"), "lpturns")), func() V { return float64(0) })
	if truth(binary(">", lpTurns, float64(0))) {
		for _, tmp24 := range items(players) {
			var vp V = tmp24
			if truth(field(vp, "lp")) || (field(vp, "id") == 0. && !missing(field(vp, "packSheet"))) {
				setField(vp, "turns", lpTurns)
			}
		}
	}
	var handDemo V = or(call(vNumber, field(field(config, "debug"), "handdemo")), func() V { return float64(0) })
	if truth(binary(">", handDemo, float64(0))) {
		setField(field(players, vHUMAN), "hand", array(spread{field(field(players, vHUMAN), "hand")}, spread{method(deck, "slice", float64(0), handDemo)}))
		deck = method(deck, "slice", handDemo)
	}
	if truth(field(field(config, "debug"), "inkdemo")) {
		setField(field(players, vHUMAN), "hand", method(field(field(players, vHUMAN), "hand"), "map", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			var vi V = argument(args, 1)
			return choose(binary("<", vi, float64(2)), func() V { return object(spread{vc}, pair{"ink", true}) }, func() V { return vc })
		})))
	}
	if truth(field(field(config, "debug"), "wuxiedemo")) {
		var take V = fn(func(args ...V) V {
			var vk V = argument(args, 0)
			var vi V = method(deck, "findIndex", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return binary("===", field(vc, "kind"), vk)
			}))
			var vc V = field(deck, vi)
			deck = array(spread{method(deck, "slice", float64(0), vi)}, spread{method(deck, "slice", binary("+", vi, float64(1)))})
			return vc
		})
		setField(field(players, vHUMAN), "hand", array(spread{method(field(field(players, vHUMAN), "hand"), "slice", float64(0), float64(2))}, call(take, "wuxie"), call(take, "wuxie"), call(take, "juedou")))
		setField(field(players, binary("%", binary("+", vHUMAN, float64(1)), vn)), "hand", array(spread{field(field(players, binary("%", binary("+", vHUMAN, float64(1)), vn)), "hand")}, call(take, "wuxie")))
	}
	if truth(field(field(config, "debug"), "markdemo")) {
		_ = method(players, "forEach", fn(func(args ...V) V {
			var vp V = argument(args, 0)
			var vi V = argument(args, 1)
			if truth(binary("===", binary("%", vi, float64(2)), float64(0))) {
				setField(vp, "meng", true)
			}
			if truth(binary("!==", binary("%", vi, float64(3)), float64(2))) {
				setField(vp, "jian", method(deck, "splice", float64(0), binary("+", float64(1), binary("%", vi, float64(2)))))
			}
			return undef
		}))
		var zx V = method(players, "find", fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return ownsMechanic(vp, "superior-attacker-damage")
		}))
		if truth(zx) {
			setField(zx, "fudi", method(method(players, "filter", fn(func(args ...V) V {
				var vp V = argument(args, 0)
				return binary("!==", field(vp, "id"), field(zx, "id"))
			})), "map", fn(func(args ...V) V {
				var vp V = argument(args, 0)
				var vi V = argument(args, 1)
				return object(pair{"pid", field(vp, "id")}, pair{"type", field(array("基本牌", "锦囊牌", "装备牌"), binary("%", vi, float64(3)))})
			})))
		}
	}
	if truth(field(field(config, "debug"), "equipdemo")) {
		for _, tmp25 := range items(players) {
			var vp V = tmp25
			for _, tmp26 := range items(array("weapon", "armor", "plus", "minus")) {
				var slot V = tmp26
				var vi V = method(deck, "findIndex", fn(func(args ...V) V {
					var vc V = argument(args, 0)
					return binary("===", field(field(field(field(base, "cards"), field(vc, "kind")), "equip"), "slot"), slot)
				}))
				if truth(and(binary(">=", vi, float64(0)), func() V {
					return binary("!==", binary("%", binary("+", field(vp, "id"), field(slot, "length")), float64(3)), float64(0))
				})) {
					setField(field(vp, "equips"), slot, field(deck, vi))
					deck = array(spread{method(deck, "slice", float64(0), vi)}, spread{method(deck, "slice", binary("+", vi, float64(1)))})
				}
			}
		}
	}
	if truth(isTeamMode(field(config, "mode"))) {
		_ = method(players, "forEach", fn(func(args ...V) V {
			var vp V = argument(args, 0)
			var vi V = argument(args, 1)
			setField(vp, "logicalSeat", binary("+", binary("%", binary("+", binary("-", coalesce(field(config, "humanSeat"), func() V { return float64(1) }), float64(1)), vi), vn), float64(1)))
			setField(vp, "team", profileTeam(profile, field(vp, "logicalSeat")))
			setField(vp, "normalDraws", float64(0))
			return undef
		}))
	}
	var vfirst V = choose(isIdentityMode(field(config, "mode")), func() V {
		return method(players, "findIndex", fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return binary("===", field(vp, "role"), "commander")
		}))
	}, func() V {
		return choose(isTeamMode(field(config, "mode")), func() V {
			return method(players, "findIndex", fn(func(args ...V) V {
				var vp V = argument(args, 0)
				return binary("===", field(vp, "logicalSeat"), float64(1))
			}))
		}, func() V { return vHUMAN })
	})
	baseMode := frozenMode(base, field(config, "mode"))
	if field(profile, "family") == "identity" {
		// Use the roles already dealt, including in a draft restored across an upgrade.
		counts := identityCounts(field(config, "roles"))
		standard := identityCounts(field(modeProfile(standardBase, field(config, "mode")), "roles"))
		if !maps.Equal(counts, standard) {
			setField(baseMode, "roleCounts", fromWire(counts))
		}
	}
	var vs V = object(pair{"baseMode", baseMode}, pair{"packCatalogId", field(config, "packCatalogId")}, pair{"packRulesDigest", field(config, "packRulesDigest")}, pair{"online", !truth(!truth(field(config, "humanIds")))}, pair{"mode", field(config, "mode")}, pair{"turnSerial", float64(0)}, pair{"playPhaseSerial", float64(0)}, pair{"damageContext", nil}, pair{"armorFx", nil}, pair{"shuluReturn", nil}, pair{"players", players}, pair{"deck", deck}, pair{"discard", array()}, pair{"turn", vfirst}, pair{"firstTurn", vfirst}, pair{"roundQueue", choose(isTeamMode(field(config, "mode")), func() V {
		return method(method(array(spread{players}), "sort", fn(func(args ...V) V {
			var va V = argument(args, 0)
			var vb V = argument(args, 1)
			return binary("-", field(va, "logicalSeat"), field(vb, "logicalSeat"))
		})), "map", fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return field(vp, "id")
		}))
	}, func() V { return undef })}, pair{"round", float64(1)}, pair{"phase", "play"}, pair{"pending", nil}, pair{"effectQueue", array()}, pair{"skillPrompt", nil}, pair{"huidi", nil}, pair{"rescueReturn", nil}, pair{"dying", nil}, pair{"ask", nil}, pair{"shaUsed", false}, pair{"table", array()}, pair{"seq", float64(0)}, pair{"selectedCardId", nil}, pair{"selectedTargets", array()}, pair{"discardSel", array()}, pair{"log", array()}, pair{"logSeq", float64(0)}, pair{"hurt", nil}, pair{"healthLossCues", array()}, pair{"lastDraw", nil}, pair{"aim", nil}, pair{"discardFx", nil}, pair{"takeRequest", nil}, pair{"takeSeq", float64(0)}, pair{"cardMoves", array()}, pair{"cardMoveSeq", float64(0)}, pair{"juntongMode", false}, pair{"rng", field(sh, "seed")}, pair{"result", nil})
	if truth(isIdentityMode(field(config, "mode"))) {
		var me V = field(players, vHUMAN)
		vs = pushLog(vs, concat("身份场开局：司令 ", nameOf(vs, vfirst), "（体力 ", field(field(players, vfirst), "hp"), "/", field(field(players, vfirst), "maxHp"), "）。", choose(field(vs, "online"), func() V { return "" }, func() V { return concat("你的身份是【", roleName(field(me, "role")), "】。") }), ""), "system")
		if truth(field(config, "skillDemo")) {
			vs = pushLog(vs, "身份技能试演：身份、体力与技能均使用当前配置，按正式对局规则结算。", "system")
		}
	} else {
		if truth(isTeamMode(field(config, "mode"))) {
			vs = pushLog(vs, concat("", field(field(vMODES, field(config, "mode")), "name"), "开局：", field(field(vMODES, field(config, "mode")), "order"), "", choose(field(vs, "online"), func() V { return "" }, func() V {
				return concat(" 你为", field(field(players, float64(0)), "logicalSeat"), "号", field(vTEAM_NAMES, field(field(players, float64(0)), "team")), "。")
			}), ""), "system")
		} else {
			vs = pushLog(vs, choose(field(config, "skillDemo"), func() V {
				return concat("", nameOf(vs, vHUMAN), "技能试演：六人，无身份与距离；属性与技能规则使用正式对局结算。")
			}, func() V { return "演示对局开始：六人均为 4/4 白板，无角色技能。" }), "system")
		}
	}
	if !missing(field(config, "packRoster")) {
		setField(vs, "packRuntimeVersion", float64(PackageRuntimeVersion))
	}
	for _, p := range items(players) {
		if skill := combatSkill(p, phaseUseAwakening); !missing(skill) {
			setField(p, "packMarks", setFamiliarMark(p, skill, 1, false))
		}
		if ownsMechanic(p, "hand-health-cap") {
			limit := handHealthLimit(p)
			setField(p, "maxHp", limit)
			setField(p, "hp", min(number(field(p, "hp")), limit))
		}
	}
	setField(vs, "packSubscriptions", buildSubscriptions(players))
	var anliu V = object()
	for _, tmp27 := range items(players) {
		var vp V = tmp27
		if cards := packOpeningCards(vp); len(items(cards)) > 0 {
			setField(anliu, field(vp, "id"), initializeCardIDs(cards, privateCardIDs))
			continue
		}
		if truth(and(ownsMechanic(vp, "assassination-stock"), func() V { return !truth(field(vp, "skillsDisabled")) })) {
			setField(anliu, field(vp, "id"), initializeCardIDs(buildAnshaCards(field(vp, "id")), privateCardIDs))
		}
	}
	if truth(and(and(field(config, "openingMulligan"), func() V { return !truth(field(config, "tutorial")) }), func() V { return !truth(field(config, "skillDemo")) })) {
		var queue V = method(method(players, "filter", fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return field(vp, "isHuman")
		})), "map", fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return field(vp, "id")
		}))
		if truth(field(queue, "length")) {
			vs = initEightMetrics(vs, field(config, "seed"), !truth(!truth(field(config, "openingProtection"))))
			return object(spread{vs}, pair{"phase", "mulligan"}, pair{"mulligan", object(pair{"queue", queue}, pair{"used", float64(0)}, pair{"anliu", anliu})})
		}
	}
	return startFirstTurn(vs, field(config, "seed"), !truth(!truth(field(config, "openingProtection"))), anliu)
}
func startFirstTurn(args ...V) V {
	var vs V = argument(args, 0)
	var vseed V = argument(args, 1)
	var openingProtection V = argument(args, 2)
	var anliu V = argument(args, 3)
	if missing(anliu) {
		anliu = object()
	}
	for _, tmp28 := range items(field(vs, "players")) {
		var vp V = tmp28
		if truth(field(field(anliu, field(vp, "id")), "length")) {
			var mixed V = shuffle(array(spread{field(vs, "deck")}, spread{field(anliu, field(vp, "id"))}), field(vs, "rng"))
			vs = noteOpeningAdditions(object(spread{vs}, pair{"deck", field(mixed, "out")}, pair{"rng", field(mixed, "seed")}), vp, len(items(field(anliu, field(vp, "id")))))
		}
	}
	for _, tmp29 := range items(field(vs, "players")) {
		var vp V = tmp29
		if truth(and(ownsMechanic(vp, "legacy-opening-draw"), func() V { return !truth(field(vp, "skillsDisabled")) })) {
			var before V = field(field(field(field(vs, "players"), field(vp, "id")), "hand"), "length")
			vs = draw(vs, field(vp, "id"), float64(2))
			vs = skillActivationCue(vs, field(vp, "id"), "lizhi")
			vs = pushLog(vs, concat("", nameOf(vs, field(vp, "id")), " 发动【丽质】，游戏开始时额外摸 ", binary("-", field(field(field(field(vs, "players"), field(vp, "id")), "hand"), "length"), before), " 张牌，手牌上限始终+2。"), "system")
		}
	}
	vs = initEightMetrics(vs, vseed, openingProtection)
	started := queuePackage(vs, "game.start", nil)
	if started != vs {
		return settlePackages(object(spread{started}, pair{"packAfter", "opening"}))
	}
	return beginPackageOpening(vs)
}
func beginPackageOpening(s V) V {
	return settlePackages(observeEight(settleCai(beginTurn(s)), false))
}
func decideMulligan(args ...V) V {
	var vs V = argument(args, 0)
	var vaction V = argument(args, 1)
	var window V = field(vs, "mulligan")
	var pid V = call(humanId, vs)
	if truth(or(or(!truth(window), func() V { return binary("!==", field(field(window, "queue"), float64(0)), pid) }), func() V { return !truth(field(field(field(vs, "players"), pid), "isHuman")) })) {
		return vs
	}
	if truth(binary("===", field(vaction, "type"), "MULLIGAN_KEEP")) {
		var queue V = method(field(window, "queue"), "slice", float64(1))
		if truth(field(queue, "length")) {
			return object(spread{vs}, pair{"mulligan", object(spread{window}, pair{"queue", queue}, pair{"used", float64(0)})})
		}
		return startFirstTurn(object(spread{vs}, pair{"phase", "play"}, pair{"mulligan", undef}), coalesce(field(field(vs, "eightMetrics"), "seed"), func() V { return float64(0) }), !truth(!truth(field(field(vs, "eightMetrics"), "openingProtection"))), field(window, "anliu"))
	}
	if truth(or(binary("!==", field(vaction, "type"), "MULLIGAN_REDRAW"), func() V { return binary(">=", field(window, "used"), vMAX_MULLIGANS) })) {
		return vs
	}
	var oldHand V = field(field(field(vs, "players"), pid), "hand")
	if truth(or(!truth(field(oldHand, "length")), func() V { return binary("<", field(field(vs, "deck"), "length"), field(oldHand, "length")) })) {
		return vs
	}
	var hand V = method(field(vs, "deck"), "slice", float64(0), field(oldHand, "length"))
	var mixed V = shuffle(array(spread{method(field(vs, "deck"), "slice", field(oldHand, "length"))}, spread{oldHand}), field(vs, "rng"))
	return object(spread{vs}, pair{"deck", field(mixed, "out")}, pair{"rng", field(mixed, "seed")}, pair{"mulligan", object(spread{window}, pair{"used", binary("+", field(window, "used"), float64(1))})}, pair{"players", method(field(vs, "players"), "map", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return choose(binary("===", field(vp, "id"), pid), func() V { return object(spread{vp}, pair{"hand", hand}) }, func() V { return vp })
	}))})
}

/* ---------- 距离与攻击范围 ---------- */
