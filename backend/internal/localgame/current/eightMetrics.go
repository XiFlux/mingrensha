package current

func initEightMetrics(args ...V) V {
	var vs V = argument(args, 0)
	var vseed V = argument(args, 1)
	var openingProtection V = argument(args, 2)
	if missing(openingProtection) {
		openingProtection = false
	}
	if truth(binary("!==", field(vs, "mode"), "identity8")) {
		return vs
	}
	return object(spread{vs}, pair{"eightMetrics", object(pair{"openingProtection", openingProtection}, pair{"version", choose(openingProtection, func() V { return method(vIDENTITY8_VERSION, "replace", ".A", ".B") }, func() V { return vIDENTITY8_VERSION })}, pair{"seed", vseed}, pair{"startedAt", method(vDate, "now")}, pair{"events", float64(0)}, pair{"actions", float64(0)}, pair{"responseWindows", float64(0)}, pair{"recycles", float64(0)}, pair{"aoeByRound", object()}, pair{"luxunAoe", float64(0)}, pair{"huangBlockedHp", float64(0)}, pair{"lossByCause", object()}, pair{"rows", method(field(vs, "players"), "map", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(pair{"pid", field(vp, "id")}, pair{"character", field(vp, "charId")}, pair{"role", field(vp, "role")}, pair{"relativeSeat", binary("+", binary("%", binary("+", binary("-", field(vp, "id"), field(vs, "firstTurn")), float64(8)), float64(8)), float64(1))}, pair{"initialHp", field(vp, "hp")}, pair{"initialArmor", coalesce(field(vp, "armorPoints"), func() V { return float64(0) })}, pair{"openingHand", method(field(vp, "hand"), "map", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return object(spread{vc})
		}))}, pair{"hpLostBeforePlay", float64(0)}, pair{"armorSpentBeforePlay", float64(0)}, pair{"removedBeforePlay", float64(0)})
	}))})})
}
func stamp(args ...V) V {
	var vs V = argument(args, 0)
	var vm V = argument(args, 1)
	return object(pair{"event", binary("+", field(vm, "events"), float64(1))}, pair{"round", field(vs, "round")}, pair{"turn", field(vs, "turn")}, pair{"action", field(vm, "actions")}, pair{"elapsedMs", binary("-", method(vDate, "now"), field(vm, "startedAt"))})
}

/** 逐次属性变更记录，避免同一动作内扣血后救回被净差值掩盖。 */
func recordEightPlayer(args ...V) V {
	var vs V = argument(args, 0)
	var before V = argument(args, 1)
	var after V = argument(args, 2)
	var cause V = argument(args, 3)
	var vm V = field(vs, "eightMetrics")
	if truth(!truth(vm)) {
		return vs
	}
	var hp V = method(vMath, "max", float64(0), binary("-", field(before, "hp"), field(after, "hp")))
	var armor V = method(vMath, "max", float64(0), binary("-", coalesce(field(before, "armorPoints"), func() V { return float64(0) }), coalesce(field(after, "armorPoints"), func() V { return float64(0) })))
	var died V = and(field(before, "alive"), func() V { return !truth(field(after, "alive")) })
	var dying V = and(binary(">", field(before, "hp"), float64(0)), func() V { return binary("<=", field(after, "hp"), float64(0)) })
	if truth(and(and(and(!truth(hp), func() V { return !truth(armor) }), func() V { return !truth(died) }), func() V { return !truth(dying) })) {
		return vs
	}
	var row V = field(field(vm, "rows"), field(after, "id"))
	var at V = stamp(vs, vm)
	var ctx V = field(vs, "damageContext")
	var vnext V = object(spread{row}, pair{"hpLostBeforePlay", binary("+", field(row, "hpLostBeforePlay"), choose(field(row, "firstPlay"), func() V { return float64(0) }, func() V { return hp }))}, pair{"armorSpentBeforePlay", binary("+", field(row, "armorSpentBeforePlay"), choose(or(field(row, "firstPlay"), func() V { return died }), func() V { return float64(0) }, func() V { return armor }))}, spread{choose(and(dying, func() V { return !truth(field(row, "firstDying")) }), func() V { return object(pair{"firstDying", at}) }, func() V { return object() })}, spread{choose(died, func() V { return object(pair{"death", at}) }, func() V { return object() })})
	var vkind V = coalesce(cause, func() V { return choose(ctx, func() V { return "伤害" }, func() V { return "其他失去体力" }) })
	var source V = field(ctx, "source")
	var blocked V = and(and(and(hp, func() V { return binary("!=", source, nil) }), func() V { return binary("===", field(field(field(vs, "players"), source), "charId"), "huang") }), func() V { return wangweiBlocked(vs, field(after, "id"), source, field(after, "id")) })
	return object(spread{vs}, pair{"eightMetrics", object(spread{vm}, pair{"events", field(at, "event")}, pair{"rows", method(field(vm, "rows"), "map", fn(func(args ...V) V {
		var vr V = argument(args, 0)
		return choose(binary("===", field(vr, "pid"), field(after, "id")), func() V { return vnext }, func() V { return vr })
	}))}, pair{"huangBlockedHp", binary("+", field(vm, "huangBlockedHp"), choose(blocked, func() V { return hp }, func() V { return float64(0) }))}, pair{"lossByCause", choose(hp, func() V {
		return object(spread{field(vm, "lossByCause")}, pair{vkind, binary("+", coalesce(field(field(vm, "lossByCause"), vkind), func() V { return float64(0) }), hp)})
	}, func() V { return field(vm, "lossByCause") })})})
}
func recordEightRemoved(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vm V = field(vs, "eightMetrics")
	if truth(or(!truth(vm), func() V { return field(field(field(vm, "rows"), pid), "firstPlay") })) {
		return vs
	}
	return object(spread{vs}, pair{"eightMetrics", object(spread{vm}, pair{"rows", method(field(vm, "rows"), "map", fn(func(args ...V) V {
		var vr V = argument(args, 0)
		return choose(binary("===", field(vr, "pid"), pid), func() V {
			return object(spread{vr}, pair{"removedBeforePlay", binary("+", field(vr, "removedBeforePlay"), float64(1))})
		}, func() V { return vr })
	}))})})
}
func recordEightUse(args ...V) V {
	var vs V = argument(args, 0)
	var source V = argument(args, 1)
	var vkind V = argument(args, 2)
	var vm V = field(vs, "eightMetrics")
	if truth(or(!truth(vm), func() V { return !truth(method(array("nanman", "wanjian"), "includes", vkind)) })) {
		return vs
	}
	return object(spread{vs}, pair{"eightMetrics", object(spread{vm}, pair{"aoeByRound", object(spread{field(vm, "aoeByRound")}, pair{field(vs, "round"), binary("+", coalesce(field(field(vm, "aoeByRound"), field(vs, "round")), func() V { return float64(0) }), float64(1))})}, pair{"luxunAoe", binary("+", field(vm, "luxunAoe"), choose(and(binary("===", field(field(field(vs, "players"), source), "charId"), "luxun"), func() V {
		return field(field(field(field(vs, "table"), binary("-", field(field(vs, "table"), "length"), float64(1))), "card"), "virtual")
	}), func() V { return float64(1) }, func() V { return float64(0) }))})})
}

/** 只在所有阻塞流程完成、确实能主动操作时登记出牌机会。 */
func observeEight(args ...V) V {
	var vs V = argument(args, 0)
	var vaction V = argument(args, 1)
	if missing(vaction) {
		vaction = true
	}
	if truth(!truth(field(vs, "eightMetrics"))) {
		return vs
	}
	var vm V = object(spread{field(vs, "eightMetrics")}, pair{"actions", binary("+", field(field(vs, "eightMetrics"), "actions"), choose(vaction, func() V { return float64(1) }, func() V { return float64(0) }))})
	if truth(and(and(and(and(and(and(and(and(and(binary("===", field(vs, "phase"), "play"), func() V { return !truth(field(vs, "pending")) }), func() V { return !truth(field(vs, "skillPrompt")) }), func() V { return !truth(field(field(vs, "effectQueue"), "length")) }), func() V { return !truth(field(vs, "dying")) }), func() V { return !truth(field(vs, "damageContext")) }), func() V { return !truth(field(vs, "turnEnd")) }), func() V { return !truth(field(vs, "rescueReturn")) }), func() V {
		return binary(">", coalesce(field(vs, "playPhaseSerial"), func() V { return float64(0) }), float64(0))
	}), func() V { return field(field(field(vs, "players"), field(vs, "turn")), "alive") })) {
		var row V = field(field(vm, "rows"), field(vs, "turn"))
		if truth(binary("!==", field(row, "lastPlaySerial"), field(vs, "playPhaseSerial"))) {
			var at V = stamp(vs, vm)
			var vp V = field(field(vs, "players"), field(vs, "turn"))
			var vr V = object(spread{row}, pair{"lastPlaySerial", field(vs, "playPhaseSerial")}, spread{choose(!truth(field(row, "firstPlay")), func() V {
				return object(pair{"firstPlay", at}, pair{"handAtFirstPlay", field(method(field(vp, "hand"), "filter", fn(func(args ...V) V {
					var vc V = argument(args, 0)
					return !truth(field(vc, "virtual"))
				})), "length")}, pair{"readableAtFirstPlay", field(method(field(vp, "hand"), "filter", fn(func(args ...V) V {
					var vc V = argument(args, 0)
					return and(!truth(field(vc, "virtual")), func() V {
						return or(or(!truth(field(vc, "ink")), func() V { return binary("===", field(vp, "charId"), "shinji") }), func() V {
							return and(binary("===", field(vp, "charId"), "tokugawa_gashuin"), func() V {
								return binary(">", coalesce(field(vp, "armorPoints"), func() V { return float64(0) }), float64(0))
							})
						})
					})
				})), "length")})
			}, func() V {
				return choose(!truth(field(row, "secondPlay")), func() V { return object(pair{"secondPlay", at}) }, func() V { return object() })
			})})
			vm = object(spread{vm}, pair{"events", field(at, "event")}, pair{"rows", method(field(vm, "rows"), "map", fn(func(args ...V) V {
				var vx V = argument(args, 0)
				return choose(binary("===", field(vx, "pid"), field(vs, "turn")), func() V { return vr }, func() V { return vx })
			}))})
		}
	}
	var pr V = field(vs, "skillPrompt")
	var vowner V = coalesce(field(field(field(vs, "dying"), "queue"), float64(0)), func() V {
		return choose(and(pr, func() V { return binary("in", "queue", pr) }), func() V { return field(field(pr, "queue"), float64(0)) }, func() V {
			return choose(and(pr, func() V { return binary("in", "source", pr) }), func() V { return field(pr, "source") }, func() V { return coalesce(field(field(vs, "ask"), "playerId"), func() V { return field(vs, "turn") }) })
		})
	})
	var vkey V = choose(method(array("respond", "dying", "skill"), "includes", field(vs, "phase")), func() V {
		return concat("", field(vs, "turnSerial"), "/", field(vs, "phase"), "/", coalesce(coalesce(field(pr, "type"), func() V { return field(field(vs, "ask"), "need") }), func() V { return "" }), "/", vowner, "/", coalesce(field(field(vs, "wuxie"), "chain"), func() V { return float64(0) }), "/", field(vs, "seq"), "")
	}, func() V { return undef })
	if truth(and(vkey, func() V { return binary("!==", vkey, field(vm, "lastWindow")) })) {
		vm = object(spread{vm}, pair{"responseWindows", binary("+", field(vm, "responseWindows"), float64(1))})
	}
	vm = object(spread{vm}, pair{"lastWindow", vkey})
	if truth(and(binary("===", field(vs, "phase"), "over"), func() V { return !truth(field(vm, "end")) })) {
		var at V = stamp(vs, vm)
		vm = object(spread{vm}, pair{"end", at}, pair{"events", field(at, "event")})
	}
	return object(spread{vs}, pair{"eightMetrics", vm})
}

/** 公开进度只给当前操作者与剩余数量；不暴露候选牌或响应者手牌。 */
func responseProgress(args ...V) V {
	var vs V = argument(args, 0)
	if truth(binary("===", field(vs, "phase"), "over")) {
		return nil
	}
	if truth(and(binary("===", field(vs, "phase"), "dying"), func() V { return field(vs, "dying") })) {
		return object(pair{"actor", field(field(field(vs, "dying"), "queue"), float64(0))}, pair{"label", "救援"}, pair{"remaining", field(field(field(vs, "dying"), "queue"), "length")})
	}
	var vp V = field(vs, "skillPrompt")
	if truth(and(binary("===", field(vs, "phase"), "skill"), func() V { return vp })) {
		if truth(binary("===", field(vp, "type"), "wuxie")) {
			return object(pair{"actor", field(vp, "source")}, pair{"label", "无懈响应"}, pair{"remaining", binary("+", coalesce(field(field(field(vs, "wuxie"), "queue"), "length"), func() V { return float64(0) }), float64(1))})
		}
		if truth(binary("in", "queue", vp)) {
			return object(pair{"actor", field(field(vp, "queue"), float64(0))}, pair{"label", coalesce(field(object(pair{"lianmou", "联谋"}, pair{"choujian", "筹建"}, pair{"wanzun", "挽尊"}, pair{"target", "调整目标"}, pair{"buildingreward", "筹建奖励"}), field(vp, "type")), func() V { return "技能响应" })}, pair{"remaining", field(field(vp, "queue"), "length")})
		}
	}
	if truth(binary("===", field(vs, "phase"), "respond")) {
		return object(pair{"actor", coalesce(field(field(vs, "ask"), "playerId"), func() V {
			return choose(binary("===", field(field(vs, "pending"), "type"), "sha"), func() V { return field(field(vs, "pending"), "target") }, func() V {
				return choose(binary("===", field(field(vs, "pending"), "type"), "duel"), func() V { return field(field(vs, "pending"), "cur") }, func() V { return field(vs, "turn") })
			})
		})}, pair{"label", "出牌响应"}, pair{"remaining", float64(1)})
	}
	return nil
}
