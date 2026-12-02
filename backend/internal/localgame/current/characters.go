package current

import (
	"bytes"
	_ "embed"
	"encoding/json"
)

//go:embed characters.json
var characterCatalog []byte

var catalogSkills = make(map[string]V)

func loadCharacterCatalog() V {
	value, err := readValue(json.NewDecoder(bytes.NewReader(characterCatalog)))
	if err != nil {
		panic(err)
	}
	for _, character := range items(value) {
		catalogSkills[str(field(character, "id"))] = field(character, "skills")
		delField(character, "skills")
	}
	return value
}

var vCHARACTER_RECORDS V

// 退场人物仅用于读取历史对局。
var vCHARACTERS V

/** 自由练习的六名登场角色 */
var vDEMO_CHARS V
var vSEAT_ORDER V
var vSEAT_LABEL V

func charOf(args ...V) V {
	var vid V = argument(args, 0)
	return method(vCHARACTER_RECORDS, "find", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return binary("===", field(vc, "id"), vid)
	}))
}

/** 角色当前显示的名字与立绘 */
func displayOf(args ...V) V {
	var charId V = argument(args, 0)
	var form V = argument(args, 1)
	if missing(form) {
		form = false
	}
	var vc V = charOf(charId)
	if truth(and(binary("===", form, true), func() V { return field(vc, "awakenedName") })) {
		return object(pair{"name", field(vc, "awakenedName")}, pair{"portrait", coalesce(field(vc, "awakenedPortrait"), func() V { return field(vc, "portrait") })})
	}
	if truth(and(or(binary("===", form, "success"), func() V { return binary("===", form, "fail") }), func() V { return field(vc, "forms") })) {
		return object(pair{"name", coalesce(field(field(field(vc, "forms"), form), "name"), func() V { return field(vc, "name") })}, pair{"portrait", field(field(field(vc, "forms"), form), "portrait")})
	}
	return object(pair{"name", field(vc, "name")}, pair{"portrait", field(vc, "portrait")})
}

/** 某名角色当前的立绘形态 */
func formOf(args ...V) V {
	var vp V = argument(args, 0)
	if form := field(vp, "packForm"); !missing(form) {
		return form
	}
	if truth(field(field(vp, "lp"), "awakened")) {
		return true
	}
	if truth(and(field(vp, "wjw"), func() V { return binary("!==", field(field(vp, "wjw"), "mission"), "pending") })) {
		return field(field(vp, "wjw"), "mission")
	}
	return false
}
func startingHealth(args ...V) V {
	var vid V = argument(args, 0)
	var commander V = argument(args, 1)
	if missing(commander) {
		commander = false
	}
	var ch V = charOf(vid)
	var bonus V = choose(commander, func() V { return float64(1) }, func() V { return float64(0) })
	return object(pair{"armor", coalesce(field(ch, "initialArmor"), func() V { return float64(0) })}, pair{"hp", binary("+", coalesce(coalesce(field(ch, "initialHp"), func() V { return field(ch, "maxHp") }), func() V { return float64(4) }), bonus)}, pair{"maxHp", binary("+", coalesce(field(ch, "maxHp"), func() V { return float64(4) }), bonus)})
}
