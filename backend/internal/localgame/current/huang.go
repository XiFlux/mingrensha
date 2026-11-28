package current

/** 每次响应前重判存活角色当前体力，并列最高也生效。 */
func wangweiBlocked(args ...V) V {
	var vs V = argument(args, 0)
	var responder V = argument(args, 1)
	var user V = argument(args, 2)
	var effectTarget V = argument(args, 3)
	var highest V = fn(func(args ...V) V {
		var vid V = argument(args, 0)
		var vp V = field(field(vs, "players"), vid)
		return and(and(and(!truth(!truth(field(vp, "alive"))), func() V { return !truth(field(vp, "skillsDisabled")) }), func() V { return binary("===", field(vp, "charId"), "huang") }), func() V {
			return method(method(field(vs, "players"), "filter", fn(func(args ...V) V {
				var q V = argument(args, 0)
				return field(q, "alive")
			})), "every", fn(func(args ...V) V {
				var q V = argument(args, 0)
				return binary("<=", field(q, "hp"), field(vp, "hp"))
			}))
		})
	})
	return and(binary("!==", responder, user), func() V {
		return or(call(highest, user), func() V {
			return and(binary("===", responder, effectTarget), func() V { return call(highest, responder) })
		})
	})
}
