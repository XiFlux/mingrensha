package current

var vJIANG_SKILLS V
var vDAILI_SKILLS V
var vSONG_SKILLS V
var vLANPING_SKILLS V
var vWANGYQ_SKILLS V
var vLUXUN_SKILLS V
var vZHANGXL_SKILLS V
var vDU_SKILLS V
var vHUANG_SKILLS V
var vTOKUGAWA_SKILLS V
var vXUJIAYIN_SKILLS V
var vJUNPEI_SKILLS V
var vSHINJI_SKILLS V
var vZHANG_SKILLS V
var vCAI_SKILLS V
var vWANGJW_SKILLS V
var vKATSURAGI_OPTIONS V
var vKATSURAGI_SKILLS V

/** 某名角色当前实际拥有的技能（觉醒、失去技能后会变化） */
func currentSkills(args ...V) V {
	var vp V = argument(args, 0)
	if truth(field(vp, "skillsDisabled")) {
		return array()
	}
	if sheet := field(vp, "packSheet"); !missing(sheet) && sheet != nil {
		out := array()
		for _, sk := range items(field(sheet, "skills")) {
			if packSkillActive(vp, sk) {
				v := sk
				if n := field(field(vp, "packLevels"), field(sk, "id")); number(n) > 1 {
					v = object(spread{sk}, pair{"name", str(field(sk, "name")) + "·" + str(n)})
				}
				if truth(field(vp, "duDouble")) {
					v = duSpecializedSkill(vp, v)
				}
				out.values = append(out.values, v)
			}
		}
		return out
	}
	if truth(binary("===", field(vp, "charId"), "du")) {
		return method(method(vDU_SKILLS, "filter", fn(func(args ...V) V {
			var vs V = argument(args, 0)
			return !truth(or(or(and(binary("===", field(vs, "id"), "jiuhu"), func() V { return field(vp, "duJiuhuLost") }), func() V {
				return and(binary("===", field(vs, "id"), "yanli"), func() V { return field(vp, "duYanliLost") })
			}), func() V {
				return and(binary("===", field(vs, "id"), "zetu"), func() V { return field(vp, "duDouble") })
			}))
		})), "map", fn(func(args ...V) V {
			var vs V = argument(args, 0)
			return choose(binary("===", field(vs, "id"), field(vp, "duDouble")), func() V {
				return object(spread{vs}, pair{"name", binary("+", field(vs, "name"), "·二")}, pair{"text", binary("+", field(vs, "text"), " 每次可独立发动两次。")})
			}, func() V { return vs })
		}))
	}
	if truth(and(binary("===", field(vp, "charId"), "huang"), func() V { return binary("!==", field(vp, "role"), "commander") })) {
		return method(vHUANG_SKILLS, "filter", fn(func(args ...V) V {
			var vs V = argument(args, 0)
			return binary("!==", field(vs, "id"), "shulu")
		}))
	}
	if truth(and(binary("===", field(vp, "charId"), "wangjw"), func() V { return field(vp, "wjw") })) {
		var w V = field(vp, "wjw")
		var vout V = choose(binary("===", field(w, "mission"), "fail"), func() V { return array() }, func() V { return array(field(vWANGJW_SKILLS, float64(0))) })
		if truth(binary("===", field(w, "mission"), "pending")) {
			_ = method(vout, "push", object(spread{field(vWANGJW_SKILLS, float64(1))}, pair{"name", concat("朝措 ", field(w, "hitStreak"), "/2")}))
		}
		if truth(binary("===", field(w, "mission"), "success")) {
			_ = method(vout, "push", field(vWANGJW_SKILLS, float64(2)))
		}
		return vout
	}
	if truth(or(binary("!==", field(vp, "charId"), "lanping"), func() V { return !truth(field(vp, "lp")) })) {
		return method(call(skillsOf, field(vp, "charId")), "filter", fn(func(args ...V) V {
			var vs V = argument(args, 0)
			return !truth(field(vs, "derived"))
		}))
	}
	var lp V = field(vp, "lp")
	var vout V = array()
	if xiguActive(vp) {
		_ = method(vout, "push", field(vLANPING_SKILLS, float64(0)))
	}
	if truth(!truth(field(lp, "weianLost"))) {
		_ = method(vout, "push", object(spread{field(vLANPING_SKILLS, float64(1))}, pair{"name", choose(binary("===", field(lp, "weian"), float64(2)), func() V { return "危安·二" }, func() V { return "危安" })}))
	}
	if truth(!truth(field(lp, "awakened"))) {
		_ = method(vout, "push", field(vLANPING_SKILLS, float64(2)))
	}
	if truth(field(lp, "luanquan")) {
		_ = method(vout, "push", field(vLANPING_SKILLS, float64(3)))
	}
	return vout
}

var skillsOf V
