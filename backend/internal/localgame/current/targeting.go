package current

import (
	"math"

	"mingrensha/backend/internal/basepack"
)

/** 两名角色之间的距离：沿座位两个方向数存活角色，取较小者 */
func distance(args ...V) V {
	var vs V = argument(args, 0)
	var va V = argument(args, 1)
	var vb V = argument(args, 2)
	if truth(binary("===", va, vb)) {
		return float64(0)
	}
	var vn V = field(field(vs, "players"), "length")
	var walk V = fn(func(args ...V) V {
		var dir V = argument(args, 0)
		var vd V = float64(0)
		{
			var vi V = va
			for truth(binary("!==", vi, vb)) {
				vi = binary("%", binary("+", binary("+", vi, dir), vn), vn)
				if truth(field(field(field(vs, "players"), vi), "alive")) {
					_ = func() V { var tmp30 V = vd; vd = number(tmp30) + 1; return tmp30 }()
				}
			}
		}
		return vd
	})
	var vbase V = method(vMath, "min", call(walk, float64(1)), call(walk, -number(float64(1))))
	return method(vMath, "max", float64(1), binary("+", binary("-", vbase, choose(field(field(field(field(vs, "players"), va), "equips"), "minus"), func() V { return float64(1) }, func() V { return float64(0) })), choose(field(field(field(field(vs, "players"), vb), "equips"), "plus"), func() V { return float64(1) }, func() V { return float64(0) })))
}

/** 攻击范围：武器射程，无武器为 1 */
func attackRange(args ...V) V {
	state, seat := argument(args, 0), argument(args, 1)
	fact := field(state, "viewerAttackRange")
	if field(state, "viewerId") == seat && field(fact, "seat") == seat {
		if r, ok := field(fact, "range").(float64); ok && r >= 1 && float64(idx(r)) == r {
			return r
		}
	}
	return equipmentRange(state, seat)
}

func equipmentRange(state, seat V) V {
	return weaponRange(state, field(field(field(field(state, "players"), seat), "equips"), "weapon"))
}

func weaponRange(state, weapon V) V {
	return coalesce(field(cardEffect(state, field(weapon, "kind")), "range"), func() V { return float64(basepack.DefaultWeaponRange) })
}
func hasWeapon(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vkind V = argument(args, 2)
	return binary("===", field(field(field(field(field(vs, "players"), pid), "equips"), "weapon"), "kind"), vkind)
}
func usesDistance(args ...V) V {
	var vs V = argument(args, 0)
	return binary("!==", field(vs, "mode"), "demo6")
}
func bingjianReady(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vp V = field(field(vs, "players"), pid)
	return and(and(and(and(and(and(and(binary("===", field(vs, "phase"), "play"), func() V { return binary("===", field(vs, "turn"), pid) }), func() V { return !truth(field(vs, "inkCommit")) }), func() V { return !truth(!truth(field(vp, "alive"))) }), func() V { return ownsMechanic(vp, "slash-levy") }), func() V { return !truth(field(vp, "skillsDisabled")) }), func() V { return !truth(field(vp, "bingjianUsed")) }), func() V {
		return method(field(vs, "players"), "some", fn(func(args ...V) V {
			var other V = argument(args, 0)
			return and(binary("!==", field(other, "id"), pid), func() V { return field(other, "alive") })
		}))
	})
}
func bingjianSha(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vc V = argument(args, 2)
	return and(and(and(!truth(field(vc, "virtual")), func() V { return !truth(inkHidden(vs, pid, vc)) }), func() V { return binary("===", field(vc, "kind"), "sha") }), func() V {
		return method(field(field(field(vs, "players"), pid), "hand"), "some", fn(func(args ...V) V {
			var card V = argument(args, 0)
			return binary("===", field(card, "id"), field(vc, "id"))
		}))
	})
}
func answerBingjian(args ...V) V {
	var vs V = argument(args, 0)
	var source V = argument(args, 1)
	var pid V = argument(args, 2)
	var card V = argument(args, 3)
	if truth(!truth(card)) {
		var vnext V = updatePlayer(vs, pid, fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return object(spread{vp}, pair{"bingjianBan", "next"})
		}))
		return pushLog(vnext, concat("", nameOf(vs, pid), " 未交【杀】，下个出牌阶段禁用【杀】。"), "system")
	}
	var vnext V = updatePlayer(vs, pid, fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"hand", method(field(vp, "hand"), "filter", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return binary("!==", field(vc, "id"), field(card, "id"))
		}))})
	}))
	vnext = receiveCards(vnext, source, array(card))
	vnext = recordMove(vnext, object(pair{"card", card}, pair{"reason", "gain"}, pair{"from", object(pair{"pid", pid}, pair{"area", "hand"})}, pair{"to", object(pair{"pid", source}, pair{"area", "hand"})}))
	vnext = updatePlayer(vnext, source, fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"bingjianBonus", binary("+", coalesce(field(vp, "bingjianBonus"), func() V { return float64(0) }), float64(1))})
	}))
	return pushLog(vnext, concat("", nameOf(vs, pid), " 交给 ", nameOf(vs, source), " 一张【杀】。"), "system")
}
func askBingjian(args ...V) V {
	var vs V = argument(args, 0)
	var source V = argument(args, 1)
	var remaining V = argument(args, 2)
	var vnext V = object(spread{vs}, pair{"phase", "play"}, pair{"skillPrompt", nil}, pair{"selectedCardId", nil}, pair{"selectedTargets", array()})
	for _, tmp31 := range items(method(remaining, "entries")) {
		var tmp32 V = tmp31
		var index V = field(tmp32, 0)
		var pid V = field(tmp32, 1)

		var vp V = field(field(vnext, "players"), pid)
		if truth(!truth(field(vp, "alive"))) {
			continue
		}
		if truth(field(vp, "isHuman")) {
			return object(spread{vnext}, pair{"phase", "skill"}, pair{"skillPrompt", object(pair{"type", "bingjian"}, pair{"source", source}, pair{"queue", method(remaining, "slice", index)}, pair{"confirm", false})})
		}
		var card V = choose(aiAllied(vnext, pid, source), func() V {
			return method(field(vp, "hand"), "find", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return bingjianSha(vnext, pid, vc)
			}))
		}, func() V { return undef })
		vnext = answerBingjian(vnext, source, pid, card)
	}
	return vnext
}
func startBingjian(args ...V) V {
	var vs V = argument(args, 0)
	var source V = argument(args, 1)
	var vn V = field(field(vs, "players"), "length")
	var queue V = method(method(vArray, "from", object(pair{"length", binary("-", vn, float64(1))}), fn(func(args ...V) V {
		var v_ V = argument(args, 0)
		_ = v_
		var vi V = argument(args, 1)
		return binary("%", binary("+", binary("+", source, vi), float64(1)), vn)
	})), "filter", fn(func(args ...V) V {
		var vid V = argument(args, 0)
		return field(field(field(vs, "players"), vid), "alive")
	}))
	var vnext V = updatePlayer(vs, source, fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"bingjianUsed", true})
	}))
	vnext = skillActivationCue(vnext, source, "bingjian")
	vnext = boardCue(pushLog(vnext, concat("", nameOf(vs, source), " 发动限定技【兵谏】。"), "system"), object(pair{"kind", "bingjian"}, pair{"pid", source}))
	return askBingjian(vnext, source, queue)
}
func shaLimit(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	if missing(pid) {
		pid = field(vs, "turn")
	}
	var vp V = field(field(vs, "players"), pid)
	return binary("+", binary("+", binary("+", 1.+punishmentQuota(vs, pid), coalesce(field(vp, "bingjianBonus"), func() V { return float64(0) })), historyBonus(vp, "slashUses", 1)), choose(and(binary("===", field(vs, "mode"), "landlord3"), func() V { return binary("===", field(vp, "team"), "landlord") }), func() V { return field(modeSetting(vs, "balance"), "shaBonus") }, func() V { return float64(0) }))
}

/** 弃牌阶段需要弃置的张数 */
func handLimitBreakdown(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	if missing(pid) {
		pid = field(vs, "turn")
	}
	var vp V = field(field(vs, "players"), pid)
	var fixed V = false
	var vbase V = choose(fixed, func() V { return field(vp, "maxHp") }, func() V { return method(vMath, "max", float64(0), field(vp, "hp")) })
	var choujianDebt V = method(vMath, "max", float64(0), coalesce(field(vp, "choujianDebt"), func() V { return float64(0) }))
	var permanentBonus V = coalesce(field(vp, "permanentHandLimitBonus"), func() V { return float64(0) })
	var otherModifier V = binary("-", binary("+", choose(ownsMechanic(vp, "legacy-hand-limit"), func() V { return float64(2) }, func() V { return float64(0) }), choose(binary("===", field(field(field(vp, "equips"), "armor"), "kind"), "shinjibag"), func() V { return float64(2) }, func() V { return float64(0) })), choose(field(vp, "yuhuo"), func() V { return float64(1) }, func() V { return float64(0) }))
	otherModifier = number(otherModifier) + packModifier(vp, "handLimit")
	return object(pair{"base", vbase}, pair{"choujianDebt", choujianDebt}, pair{"permanentBonus", permanentBonus}, pair{"otherModifier", otherModifier}, pair{"fixed", fixed}, pair{"limit", method(vMath, "max", float64(0), choose(fixed, func() V { return vbase }, func() V {
		return binary("-", binary("+", binary("+", vbase, otherModifier), permanentBonus), choujianDebt)
	}))})
}
func handLimit(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	if missing(pid) {
		pid = field(vs, "turn")
	}
	return field(handLimitBreakdown(vs, pid), "limit")
}
func discardNeed(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	if missing(pid) {
		pid = field(vs, "turn")
	}
	var vp V = field(field(vs, "players"), pid)
	if historyBonus(vp, "skipDiscard", 1) > 0 {
		return float64(0)
	}
	var counted V = choose(ownsMechanic(vp, "ink-discard-loss") || packModifier(vp, "inkHandExempt") > 0, func() V {
		return method(realHand(vp), "filter", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return !truth(field(vc, "ink"))
		}))
	}, func() V { return realHand(vp) })
	return choose(field(vp, "alive"), func() V {
		return method(vMath, "max", float64(0), binary("-", field(counted, "length"), handLimit(vs, pid)))
	}, func() V { return float64(0) })
}

/** 区域内的牌数：手牌 + 装备 */
func cardCount(args ...V) V {
	var vp V = argument(args, 0)
	return binary("+", field(realHand(vp), "length"), field(equipList(vp), "length"))
}

/** 实体手牌：鲁迅的虚拟牌不算手牌，其他角色看不到、拿不到，也不计入手牌上限 */
func realHand(args ...V) V {
	var vp V = argument(args, 0)
	return choose(method(field(vp, "hand"), "some", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return field(vc, "virtual")
	})), func() V {
		return method(field(vp, "hand"), "filter", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return !truth(field(vc, "virtual"))
		}))
	}, func() V { return field(vp, "hand") })
}
func legalTargets(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vc V = argument(args, 2)
	if truth(or(!truth(vc), func() V { return !truth(field(cardEffect(vs, field(vc, "kind")), "needsTarget")) })) {
		return array()
	}
	return method(method(field(vs, "players"), "filter", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		if truth(or(!truth(field(vp, "alive")), func() V { return binary("===", field(vp, "id"), pid) })) {
			return false
		}
		target, kind := field(vp, "id"), field(vc, "kind")
		if punishmentBlocks(vs, pid, target, kind) || excludesCard(vp, kind) || truth(fudiBlocked(vs, pid, target, kind)) {
			return false
		}
		var hm V = punishmentSkipsDistance(vs, pid, target) || truth(hengmeiDistance(vs, pid, vc))
		switch field(cardEffect(vs, field(vc, "kind")), "use") {
		case "attack":
			return or(or(hm, func() V { return !truth(usesDistance(vs)) }), func() V {
				return binary("<=", distance(vs, pid, field(vp, "id")), attackRange(vs, pid))
			})
		case "discardTarget":
			return binary(">", cardCount(vp), float64(0))
		case "steal":
			return and(binary(">", cardCount(vp), float64(0)), func() V {
				return or(or(hm, func() V { return !truth(usesDistance(vs)) }), func() V { return binary("<=", distance(vs, pid, field(vp, "id")), float64(1)) })
			})
		case "assassination":
			if packCardRule(field(field(vs, "players"), pid), field(vc, "kind"), "ignoreHP") > 0 {
				return or(hm, func() V { return binary("<=", distance(vs, pid, field(vp, "id")), 1.) })
			}
			if truth(and(ownsMechanic(field(field(vs, "players"), pid), "assassination-stock"), func() V { return !truth(field(field(field(vs, "players"), pid), "skillsDisabled")) })) {
				return or(hm, func() V { return binary("<=", distance(vs, pid, field(vp, "id")), float64(1)) })
			}
			if truth(and(field(vc, "converted"), func() V { return ownsMechanic(field(field(vs, "players"), pid), "collector-mode") })) {
				return true
			}
			return and(or(hm, func() V { return binary("<=", distance(vs, pid, field(vp, "id")), float64(1)) }), func() V {
				return or(ownsMechanic(field(field(vs, "players"), pid), "mark-prey"), func() V { return binary(">=", field(vp, "hp"), field(field(field(vs, "players"), pid), "hp")) })
			})
		default:
			return true
		}
	})), "map", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return field(vp, "id")
	}))
}

/** 戴笠【暗流】令暗杀可额外指定一人，每人仍独立校验距离。 */
func maxTargets(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vc V = argument(args, 2)
	p := field(field(vs, "players"), pid)
	if extra := packCardRule(p, field(vc, "kind"), "extraTargets"); extra > 0 {
		return math.Min(8., 1.+extra)
	}
	return choose(and(and(binary("===", field(vc, "kind"), "ansha"), func() V { return ownsMechanic(field(field(vs, "players"), pid), "assassination-stock") }), func() V { return !truth(field(field(field(vs, "players"), pid), "skillsDisabled")) }), func() V { return float64(2) }, func() V { return float64(1) })
}

/** 预览与实际群攻共用，保留友伤、戏骨与附敌的合法性。 */
func aoeTargets(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vkind V = argument(args, 2)
	var vn V = field(field(vs, "players"), "length")
	return method(method(vArray, "from", object(pair{"length", binary("-", vn, float64(1))}), fn(func(args ...V) V {
		var v_ V = argument(args, 0)
		_ = v_
		var vi V = argument(args, 1)
		return binary("%", binary("+", binary("+", pid, float64(1)), vi), vn)
	})), "filter", fn(func(args ...V) V {
		var vi V = argument(args, 0)
		return truth(field(field(field(vs, "players"), vi), "alive")) && !punishmentBlocks(vs, pid, vi, vkind) && !excludesCard(field(field(vs, "players"), vi), vkind) && !truth(fudiBlocked(vs, pid, vi, vkind))
	}))
}

/** 戴笠【军统】：真实弃牌成本，取得并使用牌堆中的实体暗杀。 */
func juntongUsability(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vp V = field(field(vs, "players"), pid)
	if truth(or(or(!truth(field(vp, "alive")), func() V { return !ownsMechanic(vp, "search-and-play") }), func() V { return field(vp, "skillsDisabled") })) {
		return object(pair{"ok", false}, pair{"reason", "没有此技能"})
	}
	if truth(field(vp, "juntongUsed")) {
		return object(pair{"ok", false}, pair{"reason", "本出牌阶段已发动过【军统】"})
	}
	if truth(or(binary("!==", field(vs, "turn"), pid), func() V { return binary("!==", field(vs, "phase"), "play") })) {
		return object(pair{"ok", false}, pair{"reason", "只能在出牌阶段发动"})
	}
	if truth(!truth(field(realHand(vp), "length"))) {
		return object(pair{"ok", false}, pair{"reason", "没有可弃置的手牌"})
	}
	if truth(!truth(coalesce(field(vs, "juntongAvailable"), func() V {
		return method(field(vs, "deck"), "some", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return and(binary("===", field(vc, "kind"), "ansha"), func() V { return !truth(field(vc, "virtual")) })
		}))
	}))) {
		return object(pair{"ok", false}, pair{"reason", "牌堆中没有【暗杀】"})
	}
	if truth(!truth(field(legalTargets(vs, pid, vANSHA_PROBE), "length"))) {
		return object(pair{"ok", false}, pair{"reason", "没有可指定的角色"})
	}
	return object(pair{"ok", true})
}

var vANSHA_PROBE V

func cardUsability(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vc V = argument(args, 2)
	var vp V = field(field(vs, "players"), pid)
	if truth(and(and(and(and(binary("===", pid, call(humanId, vs)), func() V { return field(vs, "juntongMode") }), func() V { return binary("===", field(vs, "phase"), "play") }), func() V { return binary("===", field(vs, "turn"), pid) }), func() V { return binary("!==", field(vc, "id"), field(vANSHA_PROBE, "id")) })) {
		return choose(or(field(vc, "virtual"), func() V {
			return !truth(method(field(vp, "hand"), "some", fn(func(args ...V) V {
				var vx V = argument(args, 0)
				return binary("===", field(vx, "id"), field(vc, "id"))
			})))
		}), func() V { return object(pair{"ok", false}, pair{"reason", "请选择一张实体手牌弃置"}) }, func() V { return juntongUsability(vs, pid) })
	}
	if truth(and(binary("===", field(vs, "phase"), "discard"), func() V { return binary("===", pid, call(humanId, vs)) })) {
		return choose(and(field(vc, "ink"), func() V { return ownsMechanic(vp, "ink-discard-loss") }), func() V {
			return object(pair{"ok", false}, pair{"reason", "【达奋】墨水牌不占手牌上限，无需弃置"})
		}, func() V { return object(pair{"ok", true}) })
	}
	if truth(and(inkHidden(vs, pid, vc), func() V {
		return or(binary("===", field(vs, "phase"), "respond"), func() V {
			return and(binary("===", field(vs, "phase"), "play"), func() V { return binary("===", field(vs, "turn"), pid) })
		})
	})) {
		return object(pair{"ok", true})
	}
	if truth(and(binary("===", field(vs, "phase"), "respond"), func() V { return binary("===", pid, call(humanId, vs)) })) {
		var need V = coalesce(field(field(vs, "ask"), "need"), func() V { return "shan" })
		if truth(binary("!==", field(vc, "kind"), need)) {
			return object(pair{"ok", false}, pair{"reason", concat("此时需要打出【", field(field(cardDefinitions(vs), need), "name"), "】")})
		}
		var against V = respondAgainst(vs)
		if truth(and(binary("!==", against, nil), func() V { return fudiBlocked(vs, pid, against, field(vc, "kind")) })) {
			return object(pair{"ok", false}, pair{"reason", concat("【附敌】：不能用", field(field(cardDefinitions(vs), field(vc, "kind")), "type"), "响应", nameOf(vs, against), "")})
		}
		return object(pair{"ok", true})
	}
	if truth(binary("===", field(vs, "phase"), "dying")) {
		if truth(binary("===", field(vc, "kind"), "tao")) {
			return object(pair{"ok", true})
		}
		if truth(and(binary("===", field(vc, "kind"), "jiu"), func() V { return binary("===", field(field(vs, "dying"), "victim"), pid) })) {
			return object(pair{"ok", true})
		}
		return object(pair{"ok", false}, pair{"reason", "濒死求援时只能使用【桃】（自救也可用【酒】）"})
	}
	if truth(binary("===", field(vc, "kind"), "wuxie")) {
		return choose(and(and(binary("===", field(vs, "phase"), "skill"), func() V { return binary("===", field(field(vs, "skillPrompt"), "type"), "wuxie") }), func() V { return binary("===", field(field(vs, "skillPrompt"), "source"), pid) }), func() V { return object(pair{"ok", true}) }, func() V {
			return object(pair{"ok", false}, pair{"reason", "【无懈可击】只能在锦囊牌对目标生效前使用"})
		})
	}
	if truth(or(binary("!==", field(vs, "turn"), pid), func() V { return binary("!==", field(vs, "phase"), "play") })) {
		return object(pair{"ok", false}, pair{"reason", "不是你的出牌阶段"})
	}
	switch field(cardEffect(vs, field(vc, "kind")), "use") {
	case "attack":
		if truth(binary("===", field(vp, "bingjianBan"), "active")) {
			return object(pair{"ok", false}, pair{"reason", "【兵谏】本出牌阶段不能使用【杀】"})
		}
		if truth(and(and(and(field(vs, "shaUsed"), func() V { return !truth(hasWeapon(vs, pid, "tommy")) }), func() V { return !truth(hengmeiUnlimited(vs, pid, vc)) }), func() V {
			return binary(">=", coalesce(field(vs, "shaTimes"), func() V { return float64(1) }), shaLimit(vs, pid))
		})) {
			return object(pair{"ok", false}, pair{"reason", concat("本回合【杀】次数已用尽（上限 ", shaLimit(vs, pid), "）", choose(and(field(vc, "virtual"), func() V { return (ownsMechanic(vp, "virtual-use-limit") || packModifier(vp, "virtualNoDistance") > 0) }), func() V { return "；虚拟牌仅免距离，须先合法使用虚拟基本牌解锁基本类次数" }, func() V { return "" }), "")})
		}
		if truth(binary("===", field(legalTargets(vs, pid, vc), "length"), float64(0))) {
			return object(pair{"ok", false}, pair{"reason", "攻击范围内没有可指定的角色"})
		}
		return object(pair{"ok", true})
	case "dodge":
		return object(pair{"ok", false}, pair{"reason", "【闪】只能在成为【杀】的目标时打出"})
	case "heal":
		return choose(binary("<", field(vp, "hp"), field(vp, "maxHp")), func() V { return object(pair{"ok", true}) }, func() V { return object(pair{"ok", false}, pair{"reason", "体力已满，不能使用【桃】"}) })
	case "drink":
		return choose(wineUses(vp) >= 1.+punishmentQuota(vs, pid) && !truth(hengmeiUnlimited(vs, pid, vc)), func() V {
			return object(pair{"ok", false}, pair{"reason", concat("本回合【酒】次数已用尽（上限 ", 1.+punishmentQuota(vs, pid), "）", choose(and(field(vc, "virtual"), func() V { return (ownsMechanic(vp, "virtual-use-limit") || packModifier(vp, "virtualNoDistance") > 0) }), func() V { return "；基本类尚未解锁，虚拟酒也受次数限制" }, func() V { return "" }), "")})
		}, func() V { return object(pair{"ok", true}) })
	case "draw":
		return object(pair{"ok", true})
	case "areaResponse":
		if activePunishmentMechanic(vs, pid, punishmentTargeting) && len(items(aoeTargets(vs, pid, field(vc, "kind")))) == 0 {
			return object(pair{"ok", false}, pair{"reason", "没有带罚的合法群攻目标"})
		}
		return object(pair{"ok", true})
	case "duel":

		fallthrough
	case "discardTarget":

		fallthrough
	case "steal":

		fallthrough
	case "assassination":
		return choose(field(legalTargets(vs, pid, vc), "length"), func() V { return object(pair{"ok", true}) }, func() V {
			return object(pair{"ok", false}, pair{"reason", choose(binary("===", field(vc, "kind"), "shun"), func() V { return "距离 1 以内没有区域内有牌的角色" }, func() V {
				return choose(binary("===", field(vc, "kind"), "ansha"), func() V { return "距离 1 以内没有体力值不小于你的角色" }, func() V { return "没有可指定的角色" })
			})})
		})
	default:
		return object(pair{"ok", true})
	}
}

/** 军统选择成本期间，以暗杀预览其目标合法性，不改变实体成本牌。 */
/** 只扩大正常使用牌源；手牌成本、手牌数、拆顺等仍使用 realHand/ownedCard。 */
func playableCards(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vp V = field(field(vs, "players"), pid)
	if truth(!truth(vp)) {
		return array()
	}
	return choose(and(canUseZone(vp, "buildings"), func() V { return !truth(field(vp, "skillsDisabled")) }), func() V {
		return array(spread{field(vp, "hand")}, spread{coalesce(field(vp, "buildings"), func() V { return array() })})
	}, func() V { return field(vp, "hand") })
}
func playableCard(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vid V = argument(args, 2)
	return method(playableCards(vs, pid), "find", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return binary("===", field(vc, "id"), vid)
	}))
}
func cardSource(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vid V = argument(args, 2)
	var vp V = field(field(vs, "players"), pid)
	if truth(!truth(vp)) {
		return undef
	}
	if truth(method(field(vp, "hand"), "some", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return binary("===", field(vc, "id"), vid)
	}))) {
		return "hand"
	}
	if truth(and(and(canUseZone(vp, "buildings"), func() V { return !truth(field(vp, "skillsDisabled")) }), func() V {
		return method(field(vp, "buildings"), "some", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return binary("===", field(vc, "id"), vid)
		}))
	})) {
		return "building"
	}
	return undef
}
func removePlayable(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vid V = argument(args, 2)
	var area V = cardSource(vs, pid, vid)
	if truth(!truth(area)) {
		return vs
	}
	return updatePlayer(vs, pid, fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return choose(binary("===", area, "building"), func() V {
			return object(spread{vp}, pair{"buildings", method(coalesce(field(vp, "buildings"), func() V { return array() }), "filter", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return binary("!==", field(vc, "id"), vid)
			}))})
		}, func() V {
			return object(spread{vp}, pair{"hand", method(field(vp, "hand"), "filter", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return binary("!==", field(vc, "id"), vid)
			}))})
		})
	}))
}
func recordBuildingUse(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vc V = argument(args, 2)
	var area V = argument(args, 3)
	return choose(binary("===", area, "building"), func() V {
		return recordMove(vs, object(pair{"reason", "use"}, pair{"from", object(pair{"pid", pid}, pair{"area", area})}, pair{"to", object(pair{"area", "table"})}, pair{"card", vc}))
	}, func() V { return vs })
}
func selectedCard(args ...V) V {
	var vs V = argument(args, 0)
	if truth(!truth(field(vs, "selectedCardId"))) {
		return nil
	}
	var vc V = coalesce(playableCard(vs, call(humanId, vs), field(vs, "selectedCardId")), func() V { return nil })
	if truth(and(and(vc, func() V { return field(vs, "juntongMode") }), func() V { return binary("===", field(vs, "phase"), "play") })) {
		return object(spread{vc}, pair{"kind", "ansha"}, pair{"ink", false})
	}
	if truth(and(vc, func() V { return guiluActive(vs, call(humanId, vs)) })) {
		return object(spread{vc}, pair{"kind", "juedou"}, pair{"converted", true}, pair{"ink", false})
	}
	if truth(and(and(and(vc, func() V { return field(vs, "inkDeclare") }), func() V { return binary("===", field(vs, "phase"), "play") }), func() V { return inkHidden(vs, call(humanId, vs), vc) })) {
		return object(spread{vc}, pair{"kind", field(vs, "inkDeclare")}, pair{"ink", false})
	}
	return vc
}

/** 本人“出牌”按钮状态 */
func playButtonState(args ...V) V {
	var vs V = argument(args, 0)
	if truth(or(binary("!==", field(vs, "phase"), "play"), func() V { return binary("!==", field(vs, "turn"), call(humanId, vs)) })) {
		return object(pair{"ok", false}, pair{"reason", "等待其他角色行动"})
	}
	var vc V = selectedCard(vs)
	if truth(!truth(vc)) {
		return object(pair{"ok", false}, pair{"reason", "请先选择一张手牌"})
	}
	if truth(inkHidden(vs, call(humanId, vs), vc)) {
		return object(pair{"ok", false}, pair{"reason", "墨水牌看不清：先声明基本、锦囊或装备类型"})
	}
	var u V = cardUsability(vs, call(humanId, vs), vc)
	if truth(!truth(field(u, "ok"))) {
		return u
	}
	if truth(field(vs, "juntongMode")) {
		var u2 V = juntongUsability(vs, call(humanId, vs))
		if truth(!truth(field(u2, "ok"))) {
			return u2
		}
	}
	if truth(and(field(field(cardDefinitions(vs), field(vc, "kind")), "needsTarget"), func() V { return binary("===", field(field(vs, "selectedTargets"), "length"), float64(0)) })) {
		return object(pair{"ok", false}, pair{"reason", "请选择一名目标角色"})
	}
	return object(pair{"ok", true})
}

/** 濒死时还需要几个【桃】 */
func taoNeeded(args ...V) V {
	var vs V = argument(args, 0)
	if truth(!truth(field(vs, "dying"))) {
		return float64(0)
	}
	return method(vMath, "max", float64(0), binary("-", float64(1), field(field(field(vs, "players"), field(field(vs, "dying"), "victim")), "hp")))
}

/** 当前被询问是否救人的角色 */
func dyingAsker(args ...V) V {
	var vs V = argument(args, 0)
	return choose(and(binary("===", field(vs, "phase"), "dying"), func() V { return field(vs, "dying") }), func() V {
		return coalesce(field(field(field(vs, "dying"), "queue"), float64(0)), func() V { return nil })
	}, func() V { return nil })
}

/* ---------- 结算 ---------- */
func playCard(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var cardId V = argument(args, 2)
	var pending V = argument(args, 3)
	var note V = argument(args, 4)
	var usedCard V = argument(args, 5)
	var card V = playableCard(vs, pid, cardId)
	if truth(!truth(card)) {
		return vs
	}
	if note != "响应" {
		vs = countCommittedUse(vs, pid)
	}
	var vnext V = bump(removePlayable(vs, pid, cardId), "cards", pid)
	if truth(binary("!==", note, "响应")) {
		vnext = huobi(vnext, pid, coalesce(usedCard, func() V { return card }))
	}
	vnext = xuewangDraw(vnext, pid, card)
	vnext = recordBuildingUse(vnext, pid, card, cardSource(vs, pid, cardId))
	vnext = object(spread{vnext}, pair{"table", array(spread{field(vnext, "table")}, object(pair{"card", card}, pair{"from", pid}, pair{"fromZone", cardSource(vs, pid, cardId)}, pair{"seq", field(vnext, "seq")}, pair{"note", note}))}, pair{"seq", binary("+", field(vnext, "seq"), float64(1))}, pair{"phase", "resolving"}, pair{"pending", pending}, pair{"selectedCardId", nil}, pair{"selectedTargets", array()})
	var targets V = choose(binary("===", field(pending, "type"), "aoe"), func() V { return field(pending, "queue") }, func() V {
		return choose(and(binary("in", "target", pending), func() V { return binary("!==", field(pending, "target"), undef) }), func() V { return array(field(pending, "target")) }, func() V { return array() })
	})
	effective := coalesce(usedCard, func() V { return card })
	if all := argument(args, 6); !missing(all) {
		targets = all
	}
	vnext = recordCardActivity(vnext, pid, field(effective, "kind"), targets)
	if note == "响应" {
		return vnext
	}
	if field(pending, "type") != "aoe" && len(items(targets)) == 0 {
		targets = array(pid)
	}
	return startAllyTargets(vnext, pid, effective, targets, pending)
}
