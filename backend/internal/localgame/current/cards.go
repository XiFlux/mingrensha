package current

var vCARD_DEFS V
var vSUIT_SYMBOL V
var vSUIT_NAME V
var vRANK_TEXT V

func isRed(args ...V) V {
	var vs V = argument(args, 0)
	return or(binary("===", vs, "heart"), func() V { return binary("===", vs, "diamond") })
}

// Each match owns independent physical cards, even when two rooms share a release.
func buildDeck(args ...V) V {
	deck := argument(args, 0)
	if missing(deck) {
		deck = "basic"
	}
	base := argument(args, 1)
	if !truth(base) {
		base = standardBase
	}
	return clone(field(field(base, "decks"), deck))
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
