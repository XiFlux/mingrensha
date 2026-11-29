package current

var vCARD_DEFS V
var vSUIT_SYMBOL V
var vSUIT_NAME V
var vRANK_TEXT V

func isRed(args ...V) V {
	var vs V = argument(args, 0)
	return or(binary("===", vs, "heart"), func() V { return binary("===", vs, "diamond") })
}

/** 演示牌堆：杀 30、闪 15、桃 8、无中生有 4；军争第一批另加酒、武器、防具与座驾 */
func buildDeck(args ...V) V {
	var deck V = argument(args, 0)
	if missing(deck) {
		deck = "basic"
	}
	var suits V = array("spade", "heart", "club", "diamond")
	var vplan V = array(array("sha", float64(30), array("spade", "club", "spade", "club", "heart", "diamond")), array("shan", float64(15), array("diamond", "heart", "diamond")), array("tao", float64(8), array("heart", "heart", "diamond")), array("wuzhong", float64(4), array("heart", "spade", "club", "diamond")))
	if truth(binary("===", deck, "junzheng")) {
		_ = method(vplan, "push", array("jiu", float64(5), array("spade", "club", "diamond")), array("shan", float64(3), array("heart", "diamond")), array("tommy", float64(2), array("club", "diamond")), array("browning", float64(2), array("spade", "heart")), array("mauser", float64(2), array("club", "spade")), array("sniper", float64(1), array("heart")), array("vest", float64(1), array("club")), array("mirror", float64(2), array("spade", "club")), array("car", float64(2), array("spade", "heart")), array("moto", float64(3), array("diamond", "heart", "spade")), array("juedou", float64(3), array("spade", "club", "diamond")), array("nanman", float64(3), array("spade", "club", "spade")), array("wanjian", float64(1), array("heart")), array("chai", float64(5), array("spade", "club", "heart", "spade", "club")), array("shun", float64(4), array("diamond", "spade", "diamond", "club")), array("shinjibag", float64(2), array("club", "diamond")))
	}
	var vout V = array()
	var vn V = float64(0)
	var fixed V = choose(binary("===", deck, "junzheng"), func() V {
		return array(array("wuxie", "spade", float64(11)), array("wuxie", "club", float64(12)), array("wuxie", "diamond", float64(12)), array("wuxie", "heart", float64(13)), array("ansha", "spade", float64(1)), array("ansha", "club", float64(9)))
	}, func() V { return array() })
	for _, tmp1 := range items(vplan) {
		var tmp2 V = tmp1
		var vkind V = field(tmp2, 0)
		var count V = field(tmp2, 1)
		var pref V = field(tmp2, 2)

		if truth(and(binary("===", deck, "junzheng"), func() V { return binary("===", vkind, "chai") })) {
			_ = func() V { var tmp3 V = binary("+", vn, float64(3)); vn = tmp3; return tmp3 }()
		}
		{
			var vi V = float64(0)
			for ; truth(binary("<", vi, count)); _ = func() V { var tmp4 V = vi; vi = number(tmp4) + 1; return tmp4 }() {
				var suit V = coalesce(field(pref, binary("%", vi, field(pref, "length"))), func() V { return field(suits, binary("%", vi, float64(4))) })
				var rank V = binary("+", binary("%", binary("+", binary("+", binary("*", vi, float64(5)), binary("*", field(vkind, "length"), float64(3))), vn), float64(13)), float64(1))
				_ = method(vout, "push", object(pair{"id", concat("c", func() V { var tmp5 V = vn; vn = number(tmp5) + 1; return tmp5 }(), "")}, pair{"kind", vkind}, pair{"suit", suit}, pair{"rank", rank}))
			}
		}
	}
	for _, tmp6 := range items(fixed) {
		var tmp7 V = tmp6
		var vkind V = field(tmp7, 0)
		var suit V = field(tmp7, 1)
		var rank V = field(tmp7, 2)

		_ = method(vout, "push", object(pair{"id", concat("c", func() V { var tmp8 V = vn; vn = number(tmp8) + 1; return tmp8 }(), "")}, pair{"kind", vkind}, pair{"suit", suit}, pair{"rank", rank}))
	}
	return vout
}

/** 戴笠【暗流】额外洗入的暗杀，使用独立实体编号。 */
func buildAnshaCards(args ...V) V {
	var vowner V = argument(args, 0)
	return method(array("spade", "club", "spade"), "map", fn(func(args ...V) V {
		var suit V = argument(args, 0)
		var vi V = argument(args, 1)
		return object(pair{"id", concat("anliu-", vowner, "-", vi, "")}, pair{"kind", "ansha"}, pair{"suit", suit}, pair{"rank", field(array(float64(12), float64(5), float64(11)), vi)})
	}))
}
func nextRng(args ...V) V {
	var vseed V = argument(args, 0)
	var vt V = binary("|", binary("+", vseed, float64(1831565813)), float64(0))
	vt = method(vMath, "imul", binary("^", vt, binary(">>>", vt, float64(15))), binary("|", vt, float64(1)))
	_ = func() V {
		var tmp9 V = binary("^", vt, binary("+", vt, method(vMath, "imul", binary("^", vt, binary(">>>", vt, float64(7))), binary("|", vt, float64(61)))))
		vt = tmp9
		return tmp9
	}()
	var vv V = binary("/", binary(">>>", binary("^", vt, binary(">>>", vt, float64(14))), float64(0)), float64(4294967296))
	return object(pair{"seed", binary("|", binary("+", vseed, float64(1831565813)), float64(0))}, pair{"value", vv})
}
func shuffle(args ...V) V {
	var varr V = argument(args, 0)
	var vseed V = argument(args, 1)
	var vout V = method(varr, "slice")
	var vs V = vseed
	{
		var vi V = binary("-", field(vout, "length"), float64(1))
		for ; truth(binary(">", vi, float64(0))); _ = func() V { var tmp10 V = vi; vi = number(tmp10) - 1; return tmp10 }() {
			var vr V = nextRng(vs)
			vs = field(vr, "seed")
			var vj V = method(vMath, "floor", binary("*", field(vr, "value"), binary("+", vi, float64(1))))
			var tmp11 V = array(field(vout, vj), field(vout, vi))
			setField(vout, vi, field(tmp11, 0))
			setField(vout, vj, field(tmp11, 1))

		}
	}
	return object(pair{"out", vout}, pair{"seed", vs})
}
