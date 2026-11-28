package current

var clamp V

/** Record declared intent even if the target later dodges or counters it. */
func observeAiIntent(args ...V) V {
	var vs V = argument(args, 0)
	var source V = argument(args, 1)
	var targets V = argument(args, 2)
	var pressure V = argument(args, 3)
	if truth(or(or(!truth(isIdentityMode(field(vs, "mode"))), func() V { return !truth(pressure) }), func() V { return !truth(field(field(vs, "players"), source)) })) {
		return vs
	}
	var other V = method(array(spread{call(vSet, targets)}), "filter", fn(func(args ...V) V {
		var vt V = argument(args, 0)
		return and(binary("!==", vt, source), func() V { return field(field(vs, "players"), vt) })
	}))
	if truth(!truth(field(other, "length"))) {
		return vs
	}
	var matrix V = method(field(vs, "players"), "map", fn(func(args ...V) V {
		var v_ V = argument(args, 0)
		_ = v_
		var va V = argument(args, 1)
		return method(field(vs, "players"), "map", fn(func(args ...V) V {
			var v__ V = argument(args, 0)
			_ = v__
			var vb V = argument(args, 1)
			return coalesce(field(field(field(field(vs, "aiPublic"), "pressure"), va), vb), func() V { return float64(0) })
		}))
	}))
	for _, tmp12 := range items(other) {
		var target V = tmp12
		setField(field(matrix, source), target, call(clamp, binary("+", field(field(matrix, source), target), pressure), float64(6)))
	}
	return object(spread{vs}, pair{"aiPublic", object(pair{"pressure", matrix})})
}
func observeAiCard(args ...V) V {
	var vs V = argument(args, 0)
	var source V = argument(args, 1)
	var vkind V = argument(args, 2)
	var targets V = argument(args, 3)
	var pressure V = choose(or(binary("===", vkind, "nanman"), func() V { return binary("===", vkind, "wanjian") }), func() V { return float64(0.15) }, func() V {
		return choose(method(array("sha", "ansha", "juedou", "chai", "shun"), "includes", vkind), func() V { return float64(1) }, func() V {
			return choose(method(array("tao", "jiu", "wuzhong"), "includes", vkind), func() V { return -number(float64(1)) }, func() V { return float64(0) })
		})
	})
	return observeAiIntent(vs, source, targets, pressure)
}

/** A bot knows its own role, public roles, and deductions from the published role counts. */
func aiKnownRole(args ...V) V {
	var vs V = argument(args, 0)
	var observer V = argument(args, 1)
	var target V = argument(args, 2)
	var vp V = field(field(vs, "players"), target)
	if truth(!truth(vp)) {
		return nil
	}
	if truth(or(binary("===", target, observer), func() V { return field(vp, "roleOpen") })) {
		return field(vp, "role")
	}
	if truth(!truth(isIdentityMode(field(vs, "mode")))) {
		return nil
	}
	var remaining V = object(pair{"commander", float64(0)}, pair{"staff", float64(0)}, pair{"rebel", float64(0)}, pair{"agent", float64(0)})
	for _, tmp13 := range items(choose(binary("===", field(vs, "mode"), "identity8"), func() V { return vIDENTITY8_ROLES }, func() V { return vIDENTITY5_ROLES })) {
		var role V = tmp13
		_ = func() V {
			var tmp14 V = field(remaining, role)
			setField(remaining, role, number(tmp14)+1)
			return tmp14
		}()
	}
	for _, tmp15 := range items(field(vs, "players")) {
		var known V = tmp15
		if truth(and(or(binary("===", field(known, "id"), observer), func() V { return field(known, "roleOpen") }), func() V { return field(known, "role") })) {
			_ = func() V {
				var tmp16 V = field(remaining, field(known, "role"))
				setField(remaining, field(known, "role"), number(tmp16)-1)
				return tmp16
			}()
		}
	}
	var possible V = method(method(vObject, "keys", remaining), "filter", fn(func(args ...V) V {
		var role V = argument(args, 0)
		return binary(">", field(remaining, role), float64(0))
	}))
	return choose(binary("===", field(possible, "length"), float64(1)), func() V { return field(possible, float64(0)) }, func() V { return nil })
}

/** Signed estimate of loyalty to the commander, built separately for each observer. */
func loyalties(args ...V) V {
	var vs V = argument(args, 0)
	var observer V = argument(args, 1)
	var vroles V = method(field(vs, "players"), "map", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return aiKnownRole(vs, observer, field(vp, "id"))
	}))
	var known V = fn(func(args ...V) V {
		var vr V = argument(args, 0)
		return choose(or(binary("===", vr, "commander"), func() V { return binary("===", vr, "staff") }), func() V { return float64(1) }, func() V {
			return choose(binary("===", vr, "rebel"), func() V { return -number(float64(1)) }, func() V { return float64(0) })
		})
	})
	var vvalues V = method(vroles, "map", known)
	{
		var pass V = float64(0)
		for ; truth(binary("<", pass, float64(2))); _ = func() V { var tmp17 V = pass; pass = number(tmp17) + 1; return tmp17 }() {
			var previous V = vvalues
			vvalues = method(field(vs, "players"), "map", fn(func(args ...V) V {
				var vp V = argument(args, 0)
				if truth(field(vroles, field(vp, "id"))) {
					return call(known, field(vroles, field(vp, "id")))
				}
				var evidence V = method(field(vs, "players"), "reduce", fn(func(args ...V) V {
					var sum V = argument(args, 0)
					var vt V = argument(args, 1)
					return binary("-", sum, binary("*", binary("*", coalesce(field(field(field(field(vs, "aiPublic"), "pressure"), field(vp, "id")), field(vt, "id")), func() V { return float64(0) }), field(previous, field(vt, "id"))), choose(field(vroles, field(vt, "id")), func() V { return float64(1) }, func() V { return float64(0.35) })))
				}), float64(0))
				return method(vMath, "tanh", binary("/", evidence, float64(1.5)))
			}))
		}
	}
	return vvalues
}

/** Positive = trusted ally; zero = uncertain; negative = likely enemy. */
func aiAttitude(args ...V) V {
	var vs V = argument(args, 0)
	var observer V = argument(args, 1)
	var target V = argument(args, 2)
	if truth(binary("===", observer, target)) {
		return float64(1)
	}
	var me V = field(field(vs, "players"), observer)
	var other V = field(field(vs, "players"), target)
	if truth(or(!truth(me), func() V { return !truth(other) })) {
		return float64(0)
	}
	if truth(isTeamMode(field(vs, "mode"))) {
		return choose(and(field(me, "team"), func() V { return binary("===", field(me, "team"), field(other, "team")) }), func() V { return float64(1) }, func() V { return -number(float64(1)) })
	}
	if truth(or(!truth(isIdentityMode(field(vs, "mode"))), func() V { return !truth(field(me, "role")) })) {
		return -number(float64(0.5))
	}
	var role V = aiKnownRole(vs, observer, target)
	if truth(binary("===", field(me, "role"), "agent")) {
		if truth(binary("===", role, "commander")) {
			return choose(binary(">", field(method(field(vs, "players"), "filter", fn(func(args ...V) V {
				var vp V = argument(args, 0)
				return field(vp, "alive")
			})), "length"), float64(2)), func() V { return float64(0.65) }, func() V { return -number(float64(1)) })
		}
		var loyalty V = loyalties(vs, observer)
		var balance V = method(method(field(vs, "players"), "filter", fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return and(field(vp, "alive"), func() V { return binary("!==", field(vp, "id"), observer) })
		})), "reduce", fn(func(args ...V) V {
			var sum V = argument(args, 0)
			var vp V = argument(args, 1)
			return binary("+", sum, binary("*", field(loyalty, field(vp, "id")), method(vMath, "max", float64(1), binary("+", field(vp, "hp"), coalesce(field(vp, "armorPoints"), func() V { return float64(0) })))))
		}), float64(0))
		return call(clamp, binary("-", -number(float64(0.45)), binary("*", binary("*", field(loyalty, target), method(vMath, "sign", balance)), float64(0.25))))
	}
	if truth(role) {
		if truth(binary("===", field(me, "role"), "rebel")) {
			return choose(binary("===", role, "rebel"), func() V { return float64(1) }, func() V {
				return choose(binary("===", role, "agent"), func() V { return -number(float64(0.4)) }, func() V { return -number(float64(1)) })
			})
		}
		return choose(or(binary("===", role, "commander"), func() V { return binary("===", role, "staff") }), func() V { return float64(1) }, func() V { return -number(float64(1)) })
	}
	var loyalty V = field(loyalties(vs, observer), target)
	var retaliation V = binary("*", method(vMath, "max", float64(0), coalesce(field(field(field(field(vs, "aiPublic"), "pressure"), target), observer), func() V { return float64(0) })), float64(0.12))
	return call(clamp, binary("-", choose(binary("===", field(me, "role"), "rebel"), func() V { return -number(loyalty) }, func() V { return loyalty }), retaliation))
}

/** Unknown players are not automatically allies for saves, donations or target edits. */
func aiAllied(args ...V) V {
	var vs V = argument(args, 0)
	var observer V = argument(args, 1)
	var target V = argument(args, 2)
	return binary(">=", aiAttitude(vs, observer, target), float64(0.45))
}

/** Seeded tie ordering avoids the old permanent preference for seat 0. No human flags. */
func tieValue(args ...V) V {
	var vs V = argument(args, 0)
	var observer V = argument(args, 1)
	var target V = argument(args, 2)
	var vx V = binary(">>>", binary("^", binary("^", binary("^", field(vs, "rng"), method(vMath, "imul", binary("+", observer, float64(1)), float64(2654435761))), method(vMath, "imul", binary("+", target, float64(1)), float64(2246822507))), method(vMath, "imul", coalesce(field(vs, "turnSerial"), func() V { return field(vs, "round") }), float64(3266489909))), float64(0))
	vx = method(vMath, "imul", binary("^", vx, binary(">>>", vx, float64(16))), float64(2146121005))
	vx = method(vMath, "imul", binary("^", vx, binary(">>>", vx, float64(15))), float64(2221713035))
	return binary(">>>", binary("^", vx, binary(">>>", vx, float64(16))), float64(0))
}
func aiTieBreak(args ...V) V {
	var vs V = argument(args, 0)
	var observer V = argument(args, 1)
	var va V = argument(args, 2)
	var vb V = argument(args, 3)
	return or(binary("-", tieValue(vs, observer, va), tieValue(vs, observer, vb)), func() V { return binary("-", va, vb) })
}
func aiCompareTargets(args ...V) V {
	var vs V = argument(args, 0)
	var observer V = argument(args, 1)
	var va V = argument(args, 2)
	var vb V = argument(args, 3)
	var commanderPriority V = fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return choose(and(and(binary("===", field(field(field(vs, "players"), observer), "role"), "rebel"), func() V { return isIdentityMode(field(vs, "mode")) }), func() V { return binary("===", aiKnownRole(vs, observer, field(vp, "id")), "commander") }), func() V { return -number(float64(2)) }, func() V { return aiAttitude(vs, observer, field(vp, "id")) })
	})
	return or(or(binary("-", call(commanderPriority, va), call(commanderPriority, vb)), func() V {
		return binary("-", binary("-", binary("+", field(va, "hp"), coalesce(field(va, "armorPoints"), func() V { return float64(0) })), field(vb, "hp")), coalesce(field(vb, "armorPoints"), func() V { return float64(0) }))
	}), func() V { return aiTieBreak(vs, observer, field(va, "id"), field(vb, "id")) })
}

/** Suspected enemies first; neutral players may be probed when no stronger target is legal. */
func aiEnemies(args ...V) V {
	var vs V = argument(args, 0)
	var me V = argument(args, 1)
	return method(method(field(vs, "players"), "filter", fn(func(args ...V) V {
		var vp V = argument(args, 0)
		return and(and(field(vp, "alive"), func() V { return binary("!==", field(vp, "id"), field(me, "id")) }), func() V { return binary("<=", aiAttitude(vs, field(me, "id"), field(vp, "id")), float64(0.2)) })
	})), "sort", fn(func(args ...V) V {
		var va V = argument(args, 0)
		var vb V = argument(args, 1)
		return aiCompareTargets(vs, field(me, "id"), va, vb)
	}))
}
func aiWantsSave(args ...V) V {
	var vs V = argument(args, 0)
	var saver V = argument(args, 1)
	var victim V = argument(args, 2)
	return or(binary("===", saver, victim), func() V {
		return and(binary("!==", field(vs, "mode"), "demo6"), func() V { return aiAllied(vs, saver, victim) })
	})
}
