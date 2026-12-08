package current

func katsuragiEvent(args ...V) V {
	var vs V = argument(args, 0)
	var source V = argument(args, 1)
	var trigger V = argument(args, 2)
	if truth(binary("===", source, nil)) {
		return array()
	}
	var vp V = field(field(vs, "players"), source)
	if truth(or(or(!ownsMechanic(vp, str(choose(trigger == "baoxi", func() V { return "restore-chain-option" }, func() V { return "chain-ambush" }))), func() V { return !truth(field(vp, "alive")) }), func() V { return field(vp, "skillsDisabled") })) {
		return array()
	}
	return array(object(pair{"type", "katsuragi"}, pair{"source", source}, pair{"trigger", trigger}))
}
func queueKatsuragi(args ...V) V {
	var vs V = argument(args, 0)
	var source V = argument(args, 1)
	var trigger V = argument(args, 2)
	var events V = katsuragiEvent(vs, source, trigger)
	return choose(field(events, "length"), func() V {
		return object(spread{vs}, pair{"effectQueue", array(spread{events}, spread{field(vs, "effectQueue")})})
	}, func() V { return vs })
}

/** 新触发先于当前牌的剩余结算。受伤技若正在询问，等它退出后继续队列。 */
func scheduleKatsuragi(args ...V) V {
	var vs V = argument(args, 0)
	var events V = argument(args, 1)
	if missing(events) {
		events = array()
	}
	var queued V = float64(0)
	for truth(binary("===", field(field(field(vs, "effectQueue"), queued), "type"), "katsuragi")) {
		_ = func() V { var tmp43 V = queued; queued = number(tmp43) + 1; return tmp43 }()
	}
	if truth(and(!truth(field(events, "length")), func() V { return !truth(queued) })) {
		return vs
	}
	var tmp44 V = array(spread{events}, spread{method(field(vs, "effectQueue"), "slice", float64(0), queued)})
	var pending V = field(tmp44, 0)
	var rest V = method(tmp44, "slice", 1)

	var interrupted V = choose(binary("===", field(field(vs, "pending"), "type"), "aoe"), func() V { return object(spread{field(vs, "pending")}, pair{"resumed", true}) }, func() V { return field(vs, "pending") })
	var follow V = choose(and(binary("===", field(interrupted, "type"), "aoe"), func() V { return !truth(field(field(interrupted, "queue"), "length")) }), func() V { return nil }, func() V { return interrupted })
	return object(spread{vs}, pair{"phase", choose(binary("===", field(vs, "phase"), "skill"), func() V { return "skill" }, func() V { return "resolving" })}, pair{"pending", pending}, pair{"effectQueue", array(spread{rest}, spread{choose(follow, func() V { return array(follow) }, func() V { return array() })}, spread{method(field(vs, "effectQueue"), "slice", queued)})}, pair{"aim", nil})
}
func pauseTurnForKatsuragi(args ...V) V {
	var vs V = argument(args, 0)
	var step V = argument(args, 1)
	if truth(binary("!==", field(field(field(vs, "effectQueue"), float64(0)), "type"), "katsuragi")) {
		return vs
	}
	return scheduleKatsuragi(object(spread{vs}, pair{"pending", object(pair{"type", "turnStep"}, pair{"source", field(vs, "turn")}, pair{"step", step})}))
}
func interruptedTurnStage(args ...V) V {
	var vs V = argument(args, 0)
	for _, frame := range items(field(vs, "combatStack")) {
		if field(frame, "kind") == turnLossReclaim {
			return "end"
		}
	}
	var isContinuation V = fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return or(binary("===", field(vp, "type"), "turnStep"), func() V { return binary("===", field(vp, "type"), "buildingRewards") })
	})
	var continuation V = choose(call(isContinuation, field(vs, "pending")), func() V { return field(vs, "pending") }, func() V { return method(field(vs, "effectQueue"), "find", isContinuation) })
	if truth(binary("===", field(continuation, "type"), "buildingRewards")) {
		return "end"
	}
	if truth(binary("===", field(continuation, "type"), "turnStep")) {
		if truth(binary("===", field(continuation, "step"), "end")) {
			return "discard"
		}
		return choose(binary("===", field(continuation, "step"), "play"), func() V { return "draw" }, func() V { return "prepare" })
	}
	return undef
}
func katsuragiTargets(args ...V) V {
	var vs V = argument(args, 0)
	var option V = argument(args, 1)
	if truth(or(binary("===", option, nil), func() V { return binary("===", option, float64(2)) })) {
		return array()
	}
	return method(method(field(vs, "players"), "filter", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return and(field(vp, "alive"), func() V {
			return or(binary("===", option, float64(1)), func() V { return binary(">", cardCount(vp), float64(0)) })
		})
	})), "map", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return field(vp, "id")
	}))
}
func katsuragiChoices(args ...V) V {
	var vs V = argument(args, 0)
	var source V = argument(args, 1)
	var skill V = argument(args, 2)
	var trigger V = argument(args, 3)
	var vmode V = argument(args, 4)
	if missing(vmode) {
		vmode = "execute"
	}
	var disabled V = coalesce(field(field(field(field(vs, "players"), source), "katsuragi"), "disabled"), func() V { return array() })
	if truth(binary("===", vmode, "restore")) {
		return choose(binary("===", skill, "baoxi"), func() V {
			return method(method(vKATSURAGI_OPTIONS, "map", fn(func(args ...V) V {
				var option V = argument(args, 0)
				return field(option, "id")
			})), "filter", fn(func(args ...V) V {
				var vid V = argument(args, 0)
				return method(disabled, "includes", vid)
			}))
		}, func() V { return array() })
	}
	return method(method(vKATSURAGI_OPTIONS, "map", fn(func(args ...V) V {
		var option V = argument(args, 0)
		return field(option, "id")
	})), "filter", fn(func(args ...V) V {
		var vid V = argument(args, 0)
		return and(and(binary("!==", vid, trigger), func() V { return !truth(method(disabled, "includes", vid)) }), func() V {
			return choose(binary("===", vid, float64(2)), func() V {
				return or(binary(">", field(field(vs, "deck"), "length"), float64(0)), func() V { return binary(">", field(field(vs, "discard"), "length"), float64(0)) })
			}, func() V { return binary(">", field(katsuragiTargets(vs, vid), "length"), float64(0)) })
		})
	}))
}
func resolveKatsuragi(args ...V) V {
	var vs V = argument(args, 0)
	var event V = argument(args, 1)
	var tmp45 V = event
	var source V = field(tmp45, "source")
	var trigger V = field(tmp45, "trigger")

	if truth(!truth(field(katsuragiEvent(vs, source, trigger), "length"))) {
		return vs
	}
	var skill V = choose(binary("===", trigger, "baoxi"), func() V { return "baoxi" }, func() V { return "lianji" })
	var causedBy V = choose(binary("===", trigger, "baoxi"), func() V { return undef }, func() V { return trigger })
	var choices V = katsuragiChoices(vs, source, skill, causedBy)
	var restores V = katsuragiChoices(vs, source, skill, causedBy, "restore")
	if truth(and(!truth(field(choices, "length")), func() V { return !truth(field(restores, "length")) })) {
		return vs
	}
	if truth(field(field(field(vs, "players"), source), "isHuman")) {
		return object(spread{vs}, pair{"phase", "skill"}, pair{"skillPrompt", object(pair{"type", "katsuragi"}, pair{"source", source}, pair{"skill", skill}, pair{"trigger", causedBy}, pair{"mode", choose(field(choices, "length"), func() V { return "execute" }, func() V { return "restore" })}, pair{"option", nil}, pair{"target", nil})}, pair{"selectedCardId", nil}, pair{"selectedTargets", array()})
	}
	var enemies V = aiEnemies(vs, field(field(vs, "players"), source))
	for _, tmp46 := range items(array(float64(1), float64(3))) {
		var option V = tmp46
		if truth(!truth(method(choices, "includes", option))) {
			continue
		}
		var legal V = katsuragiTargets(vs, option)
		var target V = field(method(method(enemies, "filter", fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return method(legal, "includes", field(vp, "id"))
		})), "sort", fn(func(args ...V) V {
			var va V = argument(args, 0)
			var vb V = argument(args, 1)
			return aiCompareTargets(vs, source, va, vb)
		})), float64(0))
		if truth(target) {
			return executeKatsuragi(vs, source, skill, option, field(target, "id"))
		}
	}
	if truth(method(choices, "includes", float64(2))) {
		return executeKatsuragi(vs, source, skill, float64(2), source)
	}
	return choose(field(restores, "length"), func() V { return setKatsuragiOption(vs, source, field(restores, float64(0)), false) }, func() V { return vs })
}
func chooseKatsuragi(args ...V) V {
	var vs V = argument(args, 0)
	var vaction V = argument(args, 1)
	var pr V = choose(binary("===", field(field(vs, "skillPrompt"), "type"), "katsuragi"), func() V { return field(vs, "skillPrompt") }, func() V { return nil })
	if truth(or(or(or(or(binary("!==", field(vs, "phase"), "skill"), func() V { return !truth(pr) }), func() V { return binary("!==", field(pr, "source"), call(humanId, vs)) }), func() V { return !truth(field(field(field(vs, "players"), field(pr, "source")), "isHuman")) }), func() V { return !truth(field(katsuragiEvent(vs, field(pr, "source"), "baoxi"), "length")) })) {
		return vs
	}
	var tmp47 V = pr
	var source V = field(tmp47, "source")
	var skill V = field(tmp47, "skill")
	var trigger V = field(tmp47, "trigger")
	var vmode V = field(tmp47, "mode")
	var option V = field(tmp47, "option")
	var target V = field(tmp47, "target")

	if truth(binary("===", field(vaction, "type"), "KATSURAGI_PASS")) {
		return object(spread{vs}, pair{"phase", "play"}, pair{"skillPrompt", nil})
	}
	if truth(binary("===", field(vaction, "type"), "KATSURAGI_MODE")) {
		if truth(or(or(binary("!==", skill, "baoxi"), func() V { return binary("===", vmode, field(vaction, "mode")) }), func() V {
			return !truth(field(katsuragiChoices(vs, source, skill, trigger, field(vaction, "mode")), "length"))
		})) {
			return vs
		}
		return object(spread{vs}, pair{"skillPrompt", object(spread{pr}, pair{"mode", field(vaction, "mode")}, pair{"option", nil}, pair{"target", nil})})
	}
	var choices V = katsuragiChoices(vs, source, skill, trigger, vmode)
	if truth(binary("===", field(vaction, "type"), "KATSURAGI_SELECT")) {
		if truth(!truth(method(choices, "includes", field(vaction, "option")))) {
			return vs
		}
		return object(spread{vs}, pair{"skillPrompt", object(spread{pr}, pair{"option", choose(binary("===", field(vaction, "option"), option), func() V { return nil }, func() V { return field(vaction, "option") })}, pair{"target", nil})})
	}
	if truth(or(binary("===", option, nil), func() V { return !truth(method(choices, "includes", option)) })) {
		return vs
	}
	var legal V = katsuragiTargets(vs, option)
	if truth(binary("===", field(vaction, "type"), "KATSURAGI_TARGET")) {
		if truth(or(binary("!==", vmode, "execute"), func() V { return !truth(method(legal, "includes", field(vaction, "playerId"))) })) {
			return vs
		}
		return object(spread{vs}, pair{"skillPrompt", object(spread{pr}, pair{"target", choose(binary("===", field(vaction, "playerId"), target), func() V { return nil }, func() V { return field(vaction, "playerId") })})})
	}
	var vnext V = object(spread{vs}, pair{"phase", "play"}, pair{"skillPrompt", nil})
	if truth(binary("===", vmode, "restore")) {
		return setKatsuragiOption(vnext, source, option, false)
	}
	if truth(and(binary("!==", option, float64(2)), func() V {
		return or(binary("===", target, nil), func() V { return !truth(method(legal, "includes", target)) })
	})) {
		return vs
	}
	return executeKatsuragi(vnext, source, skill, option, coalesce(target, func() V { return source }))
}
func executeKatsuragi(args ...V) V {
	var vs V = argument(args, 0)
	var source V = argument(args, 1)
	var skill V = argument(args, 2)
	var option V = argument(args, 3)
	var target V = argument(args, 4)
	var title V = choose(binary("===", skill, "lianji"), func() V { return "连击" }, func() V { return "暴袭" })
	var who V = choose(binary("===", target, source), func() V { return "自己" }, func() V { return nameOf(vs, target) })
	var effect V = choose(binary("===", option, float64(1)), func() V { return concat("对 ", who, " 造成1点伤害") }, func() V {
		return choose(binary("===", option, float64(2)), func() V { return "摸1张牌" }, func() V { return concat("弃置 ", who, " 的1张牌") })
	})
	vs = skillActivationCue(vs, source, str(skill))
	var vnext V = pushLog(vs, concat("", nameOf(vs, source), " 发动【", title, "】，", effect, "。"), "system")
	if truth(binary("===", option, float64(2))) {
		return scheduleKatsuragi(setKatsuragiOption(draw(vnext, source, float64(1), skill), source, float64(2), true))
	}
	if truth(binary("===", option, float64(1))) {
		return damage(observeAiIntent(vnext, source, array(target), float64(1)), target, float64(1), source, false, skill)
	}
	return stepTake(observeAiIntent(vnext, source, array(target), float64(0.7)), object(pair{"type", "take"}, pair{"mode", "chai"}, pair{"context", skill}, pair{"source", source}, pair{"target", target}))
}
func setKatsuragiOption(args ...V) V {
	var vs V = argument(args, 0)
	var source V = argument(args, 1)
	var option V = argument(args, 2)
	var lock V = argument(args, 3)
	var disabled V = coalesce(field(field(field(field(vs, "players"), source), "katsuragi"), "disabled"), func() V { return array() })
	if truth(binary("===", method(disabled, "includes", option), lock)) {
		return vs
	}
	var vnext V = updatePlayer(vs, source, fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"katsuragi", object(pair{"disabled", choose(lock, func() V { return array(spread{disabled}, option) }, func() V {
			return method(disabled, "filter", fn(func(args ...V) V {
				var vid V = argument(args, 0)
				return binary("!==", vid, option)
			}))
		})})})
	}))
	var label V = field(method(vKATSURAGI_OPTIONS, "find", fn(func(args ...V) V {
		var item V = argument(args, 0)
		return binary("===", field(item, "id"), option)
	})), "label")
	if !truth(lock) {
		vnext = skillActivationCue(vnext, source, "baoxi")
	}
	var text V = choose(lock, func() V { return concat("的【连击】选项「", label, "」失效") }, func() V { return concat("发动【暴袭】，复原「", label, "」选项") })
	return pushLog(vnext, concat("", nameOf(vs, source), " ", text, "。"), "system")
}
