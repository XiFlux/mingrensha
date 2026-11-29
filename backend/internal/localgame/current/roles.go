package current

func isIdentityMode(args ...V) V {
	var vmode V = argument(args, 0)
	return or(binary("===", vmode, "identity5"), func() V { return binary("===", vmode, "identity8") })
}

var vROLES V

/** 五人身份场：司令 1、参谋 1、特务 1、叛徒 2 */
var vIDENTITY5_ROLES V
var vIDENTITY8_ROLES V
var vIDENTITY8_VERSION V

/** 各人数的座位排布（0 号为本人，按出牌顺序逆时针） */
var vSEATS_BY_COUNT V

func isAlly(args ...V) V {
	var va V = argument(args, 0)
	var vb V = argument(args, 1)
	if truth(or(!truth(va), func() V { return !truth(vb) })) {
		return false
	}
	if truth(binary("===", va, vb)) {
		return binary("!==", va, "agent")
	}
	return or(and(binary("===", va, "commander"), func() V { return binary("===", vb, "staff") }), func() V { return and(binary("===", va, "staff"), func() V { return binary("===", vb, "commander") }) })
}
