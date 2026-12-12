package current

/** One decision owner, including out-of-turn rescue and every skill window. */
func decisionOwner(args ...V) V {
	var vs V = argument(args, 0)
	if truth(binary("===", field(vs, "phase"), "mulligan")) {
		return coalesce(field(field(field(vs, "mulligan"), "queue"), float64(0)), func() V { return nil })
	}
	if truth(or(binary("===", field(vs, "phase"), "over"), func() V { return binary("===", field(vs, "phase"), "resolving") })) {
		return nil
	}
	if truth(binary("===", field(vs, "phase"), "dying")) {
		return coalesce(field(field(field(vs, "dying"), "queue"), float64(0)), func() V { return nil })
	}
	if truth(binary("===", field(vs, "phase"), "pick")) {
		return coalesce(field(field(vs, "takeRequest"), "source"), func() V { return nil })
	}
	if truth(binary("===", field(vs, "phase"), "respond")) {
		if truth(binary("!==", field(field(vs, "ask"), "playerId"), undef)) {
			return field(field(vs, "ask"), "playerId")
		}
		var vp V = field(vs, "pending")
		return choose(binary("===", field(vp, "type"), "sha"), func() V { return field(vp, "target") }, func() V {
			return choose(binary("===", field(vp, "type"), "duel"), func() V { return field(vp, "cur") }, func() V { return nil })
		})
	}
	if truth(binary("===", field(vs, "phase"), "skill")) {
		var vp V = field(vs, "skillPrompt")
		if truth(!truth(vp)) {
			return nil
		}
		if truth(binary("in", "queue", vp)) {
			return coalesce(field(field(vp, "queue"), float64(0)), func() V { return nil })
		}
		if truth(binary("===", field(vp, "type"), "chongyan")) {
			return field(vp, "playerId")
		}
		if truth(binary("===", field(vp, "type"), "shouxi")) {
			return field(vp, "target")
		}
		return field(vp, "source")
	}
	return field(vs, "turn")
}

// Selections within a window may change the room version without opening a new decision.
func timedDecision(args ...V) V {
	var vs V = argument(args, 0)
	var actor V = decisionOwner(vs)
	if truth(or(binary("===", actor, nil), func() V { return !truth(field(field(field(vs, "players"), actor), "isHuman")) })) {
		return nil
	}
	var prompt V = choose(binary("===", field(vs, "phase"), "skill"), func() V { return field(vs, "skillPrompt") }, func() V { return nil })
	var vkind V = choose(binary("===", field(prompt, "type"), "wuxie"), func() V { return "respond" }, func() V { return field(vs, "phase") })
	var duWindow V = choose(or(binary("===", field(prompt, "type"), "duJiuhu"), func() V { return binary("===", field(prompt, "type"), "duYanli") }), func() V { return prompt }, func() V { return nil })
	var detail V = choose(duWindow, func() V { return concat("", field(duWindow, "type"), "/", field(duWindow, "remaining"), "") }, func() V {
		return choose(binary("===", field(vs, "phase"), "pick"), func() V { return field(field(vs, "takeRequest"), "id") }, func() V {
			return choose(binary("===", field(vs, "phase"), "dying"), func() V { return field(field(vs, "dying"), "victim") }, func() V {
				return choose(binary("===", field(prompt, "type"), "yuxue"), func() V { return concat("yuxue:", field(prompt, "point"), "") }, func() V { return field(prompt, "type") })
			})
		})
	})
	var shared V = or(binary("===", vkind, "dying"), func() V {
		return and(and(!truth(!truth(prompt)), func() V { return binary("!==", field(prompt, "type"), "bingjian") }), func() V {
			return or(binary("===", field(prompt, "type"), "wuxie"), func() V { return binary("in", "queue", prompt) })
		})
	})
	if field(prompt, "type") == "package" {
		detail = field(prompt, "windowId")
	} else if field(prompt, "type") == "jianbonus" && !missing(field(prompt, "bianjianIndex")) {
		detail = concat("jianbonus/", field(prompt, "target"), "/", field(prompt, "bianjianIndex"))
	}
	var window V = field(vs, "wuxie")
	var group V = choose(and(binary("===", field(prompt, "type"), "wuxie"), func() V { return window }), func() V {
		return array(field(window, "tableSeq"), field(window, "kind"), field(window, "source"), field(window, "target"), field(window, "chain"))
	}, func() V {
		return choose(and(prompt, func() V { return binary("in", "queue", prompt) }), func() V { return array(field(prompt, "type"), field(prompt, "source")) }, func() V { return array(detail) })
	})
	return object(pair{"actor", actor}, pair{"kind", vkind}, pair{"shared", shared}, pair{"key", method(array(field(vs, "round"), field(vs, "turn"), field(vs, "phase"), spread{choose(shared, func() V { return group }, func() V { return array(actor, detail) })}), "join", "/")})
}

/** Resolve a single outstanding choice through the same reducer as a player.
 * Mandatory selections keep already chosen cards. Optional responses pass. */
func defaultDecision(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var me V = field(field(vs, "players"), pid)
	if pr := field(vs, "skillPrompt"); field(pr, "type") == "package" {
		return packageDefault(pr)
	}
	switch field(vs, "phase") {
	case "mulligan":
		return object(pair{"type", "MULLIGAN_KEEP"})
	case "dying":
		return object(pair{"type", "DYING_PASS"})
	case "respond":
		return object(pair{"type", "GIVE_UP"})
	case "play":
		{
			if truth(!truth(field(vs, "inkCommit"))) {
				return object(pair{"type", "END_TURN"})
			}
			if truth(field(playButtonState(vs), "ok")) {
				return object(pair{"type", "PLAY"})
			}
			var target V = field(legalTargets(vs, pid, selectedCard(vs)), float64(0))
			return choose(binary("===", target, undef), func() V { return nil }, func() V { return object(pair{"type", "TOGGLE_TARGET"}, pair{"playerId", target}) })
		}
	case "discard":
		{
			if truth(binary(">=", field(field(vs, "discardSel"), "length"), discardNeed(vs, pid))) {
				return object(pair{"type", "CONFIRM_DISCARD"})
			}
			var vc V = method(field(me, "hand"), "find", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return and(and(!truth(field(vc, "virtual")), func() V {
					return !truth(and((ownsMechanic(me, "ink-discard-loss") || packModifier(me, "inkHandExempt") > 0), func() V { return field(vc, "ink") }))
				}), func() V { return !truth(method(field(vs, "discardSel"), "includes", field(vc, "id"))) })
			}))
			return choose(vc, func() V { return object(pair{"type", "TOGGLE_DISCARD"}, pair{"cardId", field(vc, "id")}) }, func() V { return nil })
		}
	case "pick":
		{
			var req V = field(vs, "takeRequest")
			if truth(!truth(req)) {
				return nil
			}
			var area V = choose(field(field(req, "handIds"), "length"), func() V { return "hand" }, func() V { return field(method(vObject, "keys", field(req, "equipment")), float64(0)) })
			return choose(area, func() V {
				return object(pair{"type", "PICK_CARD"}, pair{"requestId", field(req, "id")}, pair{"revision", field(req, "revision")}, pair{"area", area}, spread{choose(binary("===", area, "hand"), func() V { return object(pair{"slot", float64(0)}) }, func() V { return object() })})
			}, func() V { return nil })
		}
	case "skill":
		break
	default:
		return nil
	}
	var vp V = field(vs, "skillPrompt")
	if truth(!truth(vp)) {
		return nil
	}
	switch field(vp, "type") {
	case "wuxie":
		return object(pair{"type", "WUXIE"}, pair{"use", false})
	case "qianru":

		fallthrough
	case "yince":
		return object(pair{"type", "CAI_PASS"})
	case "duZetu":
		return object(pair{"type", "DU_ZETU"}, pair{"choice", choose(binary(">", field(me, "maxHp"), float64(2)), func() V { return "restore" }, func() V { return "yanli" })})
	case "duJiuhu":

		fallthrough
	case "duYanli":
		return object(pair{"type", "DU_PASS"})
	case "target":
		return object(pair{"type", "SKILL_PASS"})
	case "yuxue":
		return object(pair{"type", "YUXUE_PASS"})
	case "lianmou":
		return object(pair{"type", "LIANMOU_OFFER"}, pair{"accept", false})
	case "bingjian":
		return choose(field(vp, "confirm"), func() V { return object(pair{"type", "BINGJIAN_CONFIRM"}, pair{"use", false}) }, func() V { return object(pair{"type", "BINGJIAN_GIVE"}, pair{"cardId", nil}) })
	case "katsuragi":
		return object(pair{"type", "KATSURAGI_PASS"})
	case "huomo":
		return object(pair{"type", "HUOMO_SKIP"})
	case "shouxi":
		return object(pair{"type", "SHOUXI"}, pair{"judge", false})
	case "jianbonus":
		return object(pair{"type", "JIANBONUS"}, pair{"use", false})
	case "jianswap":
		return object(pair{"type", "JIANSWAP"}, pair{"use", false})
	case "kaige":
		return object(pair{"type", "KAIGE"}, pair{"use", false})
	case "fudi":
		return object(pair{"type", "FUDI_PASS"})
	case "jinfu":
		return object(pair{"type", "JINFU_CANCEL"})
	case "wanzunpick":
		return object(pair{"type", "WANZUN_CANCEL"})
	case "choujian":
		return object(pair{"type", "CHOUJIAN_CONFIRM"})
	case "ciyou":
		return choose(binary("===", field(vp, "stage"), "choose"), func() V { return object(pair{"type", "CIYOU_CHOOSE"}, pair{"end", nil}) }, func() V { return object(pair{"type", "CIYOU_CONFIRM"}) })
	case "wanzun":
		{
			if truth(field(vp, "selectedId")) {
				return object(pair{"type", "WANZUN_CONFIRM"})
			}
			var vc V = coalesce(method(field(me, "hand"), "find", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return !truth(field(vc, "virtual"))
			})), func() V { return field(method(vObject, "values", field(me, "equips")), float64(0)) })
			return choose(vc, func() V { return object(pair{"type", "WANZUN_SELECT"}, pair{"cardId", field(vc, "id")}) }, func() V { return nil })
		}
	case "buildingpay":
		{
			if truth(binary("===", field(field(vp, "selectedIds"), "length"), field(vp, "x"))) {
				return object(pair{"type", "BUILDING_PAY_CONFIRM"})
			}
			var vc V = method(field(me, "buildings"), "find", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return !truth(method(field(vp, "selectedIds"), "includes", field(vc, "id")))
			}))
			return choose(vc, func() V { return object(pair{"type", "BUILDING_PAY_SELECT"}, pair{"cardId", field(vc, "id")}) }, func() V { return nil })
		}
	case "buildingreward":
		return choose(field(field(vp, "selected"), "length"), func() V { return object(pair{"type", "BUILDING_REWARD_CONFIRM"}) }, func() V { return object(pair{"type", "BUILDING_REWARD_SELECT"}, pair{"option", float64(1)}) })
	case "fenggong":
		return choose(binary("===", field(field(vp, "picks"), "length"), float64(2)), func() V { return object(pair{"type", "FENGGONG_CONFIRM"}) }, func() V {
			return object(pair{"type", "FENGGONG_TOGGLE"}, pair{"pick", choose(method(field(vp, "picks"), "includes", float64(2)), func() V { return float64(3) }, func() V { return float64(2) })})
		})
	case "chongyan":
		{
			if truth(or(!truth(field(field(vp, "keep"), "length")), func() V {
				return binary("===", field(field(vp, "keep"), "length"), binary("-", field(field(me, "hand"), "length"), floodDropCount(me)))
			})) {
				return object(pair{"type", "FLOOD_CONFIRM"})
			}
			var keep V = method(field(me, "hand"), "find", fn(func(args ...V) V {
				var vc V = argument(args, 0)
				return !truth(method(field(vp, "keep"), "includes", field(vc, "id")))
			}))
			return choose(keep, func() V {
				return object(pair{"type", "FLOOD_KEEP"}, pair{"area", "hand"}, pair{"cardId", field(keep, "id")})
			}, func() V { return nil })
		}
	case "guilu":
		return nil
	}
	return undef
}

var play V
var prompts V
var selfActions V

// Runtime schemas are generated from Action by scripts/build-online.mjs, so extra
// fields (including config, player IDs on implicit actions) never reach the reducer.
func allowedAction(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var va V = argument(args, 2)
	if truth(or(binary("!==", decisionOwner(vs), pid), func() V { return !truth(field(field(field(vs, "players"), pid), "isHuman")) })) {
		return false
	}
	if truth(and(binary("===", field(vs, "phase"), "skill"), func() V { return binary("===", field(field(vs, "skillPrompt"), "type"), "bingjian") })) {
		return choose(field(field(vs, "skillPrompt"), "confirm"), func() V { return binary("===", field(va, "type"), "BINGJIAN_CONFIRM") }, func() V {
			return or(binary("===", field(va, "type"), "BINGJIAN_GIVE"), func() V { return binary("===", field(va, "type"), "SELECT_CARD") })
		})
	}
	if truth(binary("===", field(vs, "phase"), "mulligan")) {
		return or(binary("===", field(va, "type"), "MULLIGAN_KEEP"), func() V {
			return and(binary("===", field(va, "type"), "MULLIGAN_REDRAW"), func() V { return binary("<", field(field(vs, "mulligan"), "used"), vMAX_MULLIGANS) })
		})
	}
	if field(va, "type") == "PACKAGE_USE" {
		return field(va, "playerId") == pid && !missing(findPack(packageActions(vs, pid), field(va, "skillId")))
	}
	if field(field(vs, "skillPrompt"), "type") == "package" {
		return field(va, "type") == "PACKAGE_CHOOSE" && field(va, "windowId") == field(field(vs, "skillPrompt"), "windowId")
	}
	var allowed V = choose(binary("===", field(vs, "phase"), "play"), func() V { return play }, func() V {
		return choose(binary("===", field(vs, "phase"), "respond"), func() V { return "SELECT_CARD RESPOND GIVE_UP MIRROR_JUDGE WEIAN INK_TYPE_REVEAL" }, func() V {
			return choose(binary("===", field(vs, "phase"), "discard"), func() V { return "TOGGLE_DISCARD CLEAR_DISCARD CONFIRM_DISCARD" }, func() V {
				return choose(binary("===", field(vs, "phase"), "dying"), func() V { return "SELECT_CARD DYING_SAVE DYING_PASS DYING_JIU INK_DYING INK_TYPE_REVEAL" }, func() V {
					return choose(binary("===", field(vs, "phase"), "pick"), func() V { return "PICK_CARD" }, func() V {
						return choose(binary("===", field(vs, "phase"), "skill"), func() V { return field(prompts, field(field(vs, "skillPrompt"), "type")) }, func() V { return "" })
					})
				})
			})
		})
	})
	if truth(!truth(method(method(allowed, "split", " "), "includes", field(va, "type")))) {
		return false
	}
	if truth(and(method(selfActions, "has", field(va, "type")), func() V {
		return or(!truth(binary("in", "playerId", va)), func() V { return binary("!==", field(va, "playerId"), pid) })
	})) {
		return false
	}
	return true
}

/** Card faces, random state, private selections and continuations stay on the server. */
// Keep card-shaped options and their labels under the same visibility rules.
func projectPackageCardOptions(prompt, allowed, visibleIds V) {
	options := field(prompt, "options")
	if missing(options) {
		return
	}
	projected := array()
	for _, option := range items(options) {
		face := field(option, "card")
		hidden := truth(field(option, "hidden"))
		id := field(option, "id")
		if !missing(face) || hidden {
			if !truth(method(visibleIds, "has", id)) {
				continue
			}
			if hidden || field(face, "id") != id || !truth(method(allowed, "has", id)) {
				option = object(pair{"id", id}, pair{"label", "墨水牌"}, pair{"hidden", true}, pair{"zone", field(option, "zone")})
			}
		}
		projected.values = append(projected.values, option)
	}
	setField(prompt, "options", projected)
}

func playerView(args ...V) V {
	var vs V = argument(args, 0)
	var viewer V = argument(args, 1)
	var sanitize fn
	var vv V = call(vstructuredClone, vs)
	setField(vv, "publicVolleyCharge", publicVolleyCharge(vs))
	setField(vv, "packageActionsForViewer", packageActions(vs, viewer))
	for _, k := range []string{"packSubscriptions", "packQueue", "packCause", "packResume", "packAfter", "packRescue", "packHolds", "handCapDeaths", "punishmentTurn", "drawPhaseOwner",
		"combatStack", "combatChoice", "combatChoiceSerial", "reclaimLosses", "familiarPlayOwner", "familiarPlayUses", "removedCards"} {
		delField(vv, k)
	}
	for _, p := range items(field(vv, "players")) {
		delField(p, "packState")
		delField(p, "packBotAttempts")
		delField(p, "packMarkScopes")
	}
	_ = delField(vv, "aiPublic")
	if truth(field(vv, "mulligan")) {
		_ = delField(field(vv, "mulligan"), "anliu")
	}
	_ = delField(vv, "legacyFenggongDraft")
	_ = delField(vv, "caiGains")
	_ = delField(vv, "caiResume")
	_ = delField(vv, "caiEnd")
	_ = delField(vv, "caiGainSeq")
	var vowner V = decisionOwner(vs)
	var allowed V = call(vSet)
	var visibleIds V = call(vSet)
	var allow V = fn(func(args ...V) V {
		var cards V = argument(args, 0)
		var readInk V = argument(args, 1)
		if missing(readInk) {
			readInk = true
		}
		return method(method(cards, "filter", vBoolean), "forEach", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			_ = method(visibleIds, "add", field(vc, "id"))
			if truth(or(readInk, func() V { return !truth(inkHidden(vs, viewer, vc)) })) {
				_ = method(allowed, "add", field(vc, "id"))
			}
			return undef
		}))
	})
	_ = call(allow, field(field(field(vs, "players"), viewer), "hand"), false)
	_ = call(allow, coalesce(field(field(field(vs, "players"), viewer), "buildings"), func() V { return array() }), false)
	_ = method(field(vs, "players"), "forEach", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return call(allow, method(vObject, "values", field(vp, "equips")))
	}))
	_ = call(allow, method(field(vs, "table"), "map", fn(func(args ...V) V {
		var vt V = argument(args, 0)
		return field(vt, "card")
	})))
	_ = call(allow, field(vs, "discard"))
	_ = call(allow, method(coalesce(field(vs, "inkReveals"), func() V { return array() }), "map", fn(func(args ...V) V {
		var vr V = argument(args, 0)
		return field(vr, "card")
	})))
	var pr V = field(vs, "skillPrompt")
	if truth(binary("===", field(pr, "type"), "ciyou")) {
		_ = call(allow, field(pr, "cards"))
	}
	if truth(and(and(binary("===", field(pr, "type"), "huomo"), func() V { return binary("===", field(pr, "source"), viewer) }), func() V { return binary("!==", field(pr, "target"), nil) })) {
		_ = call(allow, field(field(field(vs, "players"), field(pr, "target")), "hand"))
		if truth(binary("===", field(pr, "when"), "prepare")) {
			_ = call(allow, method(field(vs, "deck"), "slice", float64(0), method(vMath, "max", float64(0), field(field(field(vs, "players"), viewer), "hp"))))
		}
	}
	var aliases V = call(vMap)
	var vmask V = fn(func(args ...V) V {
		var vc V = argument(args, 0)
		var vid V = argument(args, 1)
		return object(pair{"id", vid}, pair{"kind", "sha"}, pair{"suit", "spade"}, pair{"rank", float64(0)}, spread{choose(field(vc, "virtual"), func() V { return object(pair{"virtual", true}) }, func() V { return object() })}, spread{choose(and(method(visibleIds, "has", field(vc, "id")), func() V { return field(vc, "ink") }), func() V { return object(pair{"ink", true}) }, func() V { return object() })})
	})
	sanitize = func(args ...V) V {
		var vx V = argument(args, 0)
		if truth(method(vArray, "isArray", vx)) {
			return method(vx, "map", sanitize)
		}
		if truth(and(vx, func() V { return binary("===", kind(vx), "object") })) {
			var vo V = vx
			// Only the response prediction amount is public, never a continuation
			// receipt, even when wrapped in a counterspell, skill or rescue frame.
			for _, key := range []string{"punishmentTargets", "punishmentHit", "cardPending"} {
				delField(vo, key)
			}
			if truth(and(and(binary("===", kind(field(vo, "id")), "string"), func() V { return binary("===", kind(field(vo, "kind")), "string") }), func() V { return binary("in", "suit", vo) })) {
				var vc V = vo
				if truth(!truth(method(allowed, "has", field(vc, "id")))) {
					if truth(and(!truth(method(visibleIds, "has", field(vc, "id"))), func() V { return !truth(method(aliases, "has", field(vc, "id"))) })) {
						_ = method(aliases, "set", field(vc, "id"), concat("hidden-", field(aliases, "size"), ""))
					}
					return call(vmask, vc, choose(method(visibleIds, "has", field(vc, "id")), func() V { return field(vc, "id") }, func() V { return method(aliases, "get", field(vc, "id")) }))
				}
			}
			return method(vObject, "fromEntries", method(method(vObject, "entries", vo), "map", fn(func(args ...V) V {
				var tmp96 V = argument(args, 0)
				var vk V = field(tmp96, 0)
				var val V = field(tmp96, 1)

				return array(vk, call(sanitize, val))
			})))
		}
		return vx
	}
	if truth(binary("!==", field(vs, "phase"), "over")) {
		_ = delField(vv, "eightMetrics")
	}
	setField(vv, "publicResponse", responseProgress(vs))
	setField(vv, "publicTurnStage", interruptedTurnStage(vs))
	setField(vv, "juntongAvailable", choose(ownsMechanic(field(field(vs, "players"), viewer), "assassination-stock"), func() V {
		return method(field(vs, "deck"), "some", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return and(binary("===", field(vc, "kind"), "ansha"), func() V { return !truth(field(vc, "virtual")) })
		}))
	}, func() V { return undef }))
	setField(vv, "viewerId", viewer)
	setField(vv, "rng", float64(0))
	setField(vv, "players", method(field(vv, "players"), "map", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return object(spread{vp}, pair{"seat", field(field(vSEATS_BY_COUNT, field(field(vv, "players"), "length")), binary("%", binary("+", binary("-", field(vp, "id"), viewer), field(field(vv, "players"), "length")), field(field(vv, "players"), "length")))}, pair{"isHuman", binary("===", field(vp, "id"), viewer)}, pair{"role", choose(or(or(binary("===", field(vp, "id"), viewer), func() V { return field(vp, "roleOpen") }), func() V { return binary("===", field(vs, "phase"), "over") }), func() V { return field(vp, "role") }, func() V { return nil })})
	})))
	_ = method(field(vv, "players"), "forEach", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return method(field(vp, "jian"), "forEach", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			_ = method(allowed, "delete", field(vc, "id"))
			_ = method(visibleIds, "delete", field(vc, "id"))
			return undef
		}))
	}))
	setField(vv, "cardMoves", method(field(vv, "cardMoves"), "filter", fn(func(args ...V) V {
		var vm V = argument(args, 0)
		return method(allowed, "has", field(field(vm, "card"), "id"))
	})))
	setField(vv, "cardUse", nil)
	setField(vv, "effectQueue", array())
	setField(vv, "rescueReturn", nil)
	setField(vv, "dyingStack", array())
	setField(vv, "damageContext", nil)
	setField(vv, "shuluReturn", nil)
	setField(vv, "xuEndReturn", nil)
	if truth(field(vv, "dying")) {
		_ = delField(field(vv, "dying"), "inkTried")
	}
	if truth(or(binary("!==", field(vs, "phase"), "pick"), func() V { return binary("!==", field(field(vv, "takeRequest"), "source"), viewer) })) {
		setField(vv, "takeRequest", nil)
	}
	if truth(and(binary("===", field(pr, "type"), "ciyou"), func() V { return binary("===", field(field(vv, "skillPrompt"), "type"), "ciyou") })) {
		setField(field(vv, "skillPrompt"), "resume", object(pair{"phase", "play"}, pair{"skillPrompt", nil}))
	}
	if truth(binary("!==", vowner, viewer)) {
		setField(vv, "skillPrompt", nil)
		setField(vv, "ask", nil)
		setField(vv, "takeRequest", nil)
		setField(vv, "selectedCardId", nil)
		setField(vv, "selectedTargets", array())
		setField(vv, "discardSel", array())
		setField(vv, "wyq", nil)
		setField(vv, "inkCommit", nil)
		setField(vv, "huomoFree", nil)
		setField(vv, "inkDeclare", nil)
		setField(vv, "juntongMode", false)
		setField(vv, "xuView", false)
	} else if field(pr, "type") == "package" {
		projectPackageCardOptions(field(vv, "skillPrompt"), allowed, visibleIds)
	}
	if field(vs, "phase") == "respond" && vowner == viewer && field(field(vs, "ask"), "playerId") == viewer {
		pd := field(vs, "pending")
		source := field(pd, "source")
		if field(pd, "type") == "duel" {
			source = duelOpponent(pd, viewer)
		}
		if hit := punishmentHit(vs, pd, source, viewer); truth(hit) {
			setField(field(vv, "pending"), "publicPunishmentHitLayers", field(hit, "layers"))
		}
	}
	var vout V = call(sanitize, vv)
	if truth(and(and(field(vout, "takeRequest"), func() V { return binary("!==", field(field(vout, "takeRequest"), "context"), "ansha") }), func() V {
		return binary("!==", field(field(vout, "takeRequest"), "source"), field(field(vout, "takeRequest"), "target"))
	})) {
		setField(field(vout, "takeRequest"), "handIds", method(method(field(field(field(vout, "players"), field(field(vout, "takeRequest"), "target")), "hand"), "filter", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return !truth(field(vc, "virtual"))
		})), "map", fn(func(args ...V) V {
			var vc V = argument(args, 0)
			return field(vc, "id")
		})))
	}
	return resolveViewAliases(vout, aliases.(*collection))
}

// A reference can precede its hidden card, so resolve aliases after sanitize
// has built the full map. Only walk its fresh per-seat tree, never the match.
func resolveViewAliases(value V, aliases *collection) V {
	switch x := value.(type) {
	case string:
		if mapped, ok := aliases.values[x]; ok {
			return mapped
		}
	case *record:
		for _, key := range x.keys {
			x.data[key] = resolveViewAliases(x.data[key], aliases)
		}
	case *list:
		for i, item := range x.values {
			x.values[i] = resolveViewAliases(item, aliases)
		}
	}
	return value
}
