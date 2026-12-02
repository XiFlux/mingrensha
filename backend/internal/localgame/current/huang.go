package current

/** 每次响应前重判存活角色当前体力，并列最高也生效。 */
func wangweiBlocked(args ...V) V {
	return wangweiBlocker(argument(args, 0), argument(args, 1), argument(args, 2), argument(args, 3)) != nil
}

func wangweiBlocker(vs, responder, user, effectTarget V) V {
	var highest V = fn(func(args ...V) V {
		var vid V = argument(args, 0)
		var vp V = field(field(vs, "players"), vid)
		if !missing(field(vp, "packSheet")) {
			return truth(field(vp, "alive")) && contextualModifier(vs, vp, nil, "responseLock") > 0
		}
		return and(and(and(!truth(!truth(field(vp, "alive"))), func() V { return !truth(field(vp, "skillsDisabled")) }), func() V { return ownsMechanic(vp, "highest-health-response-lock") }), func() V {
			return method(method(field(vs, "players"), "filter", fn(func(args ...V) V {
				var q V = argument(args, 0)
				return field(q, "alive")
			})), "every", fn(func(args ...V) V {
				var q V = argument(args, 0)
				return binary("<=", field(q, "hp"), field(vp, "hp"))
			}))
		})
	})
	if truth(binary("!==", responder, user)) {
		if truth(call(highest, user)) {
			return user
		}
		if truth(binary("===", responder, effectTarget)) && truth(call(highest, responder)) {
			return responder
		}
	}
	return nil
}
