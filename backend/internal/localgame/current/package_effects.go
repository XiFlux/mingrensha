package current

import (
	"fmt"
	"math"
	"sort"
)

func packMissingList(v V) V {
	if _, ok := v.(*list); ok {
		return v
	}
	return array()
}

func doPackageEffect(s, f, step V) (V, V) {
	op := field(step, "op")
	id := packTarget(s, f, step, "target")
	owner := field(f, "owner")
	p := field(field(s, "players"), id)
	value := packageValue(s, f, field(step, "value"))
	amount := packageValue(s, f, field(step, "amount"))
	n := bounded(amount, 1, 128)
	key := str(field(step, "key"))
	if !truth(field(p, "alive")) && op != "cue" {
		return s, 0.
	}
	switch op {
	case "draw", "drawTo":
		if op == "drawTo" {
			n = max(0, n-len(items(realHand(p))))
		}
		before := len(items(realHand(p)))
		s = draw(s, id, float64(n))
		return s, float64(len(items(realHand(field(field(s, "players"), id)))) - before)
	case "virtualCopy":
		if missing(value) || missing(field(value, "kind")) {
			return s, 0.
		}
		seq := number(packField(s, "seq", 0.)) + 1
		card := object(pair{"id", fmt.Sprintf("virtual-%v-%v", id, seq)}, pair{"virtual", true}, pair{"kind", field(value, "kind")}, pair{"suit", field(value, "suit")}, pair{"rank", field(value, "rank")})
		return receiveCards(object(spread{s}, pair{"seq", seq}), id, array(card)), true
	case "remember":
		old := packageValue(s, f, "$state."+key)
		values := array(spread{packMissingList(old)})
		if !truth(method(values, "includes", value)) && len(values.values) < 128 {
			values.values = append(values.values, value)
		}
		return packSetState(s, f, step, values), true
	case "unlimitType":
		old := field(p, "packFreeTypes")
		stamp := packageScope(s, "turn")
		types := array()
		if field(old, "turn") == stamp {
			types = array(spread{field(old, "types")})
		}
		if !truth(method(types, "includes", value)) {
			types.values = append(types.values, value)
		}
		return packagePlayer(s, id, "packFreeTypes", object(pair{"turn", stamp}, pair{"types", types})), true
	case "inkCards":
		hand := array()
		for _, card := range items(field(p, "hand")) {
			if truth(method(value, "includes", field(card, "id"))) {
				card = object(spread{card}, pair{"ink", true})
			}
			hand.values = append(hand.values, card)
		}
		return packagePlayer(s, id, "hand", hand), true
	case "recover":
		hp, maxhp := number(field(p, "hp")), number(field(p, "maxHp"))
		v := math.Min(maxhp, hp+float64(n))
		return packagePlayer(s, id, "hp", v), v - hp
	case "gainArmor":
		return gainArmor(s, owner, id, float64(n)), float64(n)
	case "loseHP", "changeHP", "changeMaxHP":
		delta := max(-128., min(128., number(amount)))
		if op == "loseHP" {
			delta = -float64(n)
		}
		if math.IsNaN(delta) {
			return s, 0.
		}
		if op == "changeMaxHP" {
			if ownsMechanic(p, "hand-health-cap") {
				return s, 0.
			}
			cap := max(1., min(128., number(field(p, "maxHp"))+delta))
			s = packagePlayer(s, id, "maxHp", cap)
			if hp := number(field(p, "hp")); hp > cap {
				s = packagePlayer(s, id, "hp", cap)
			}
			return s, cap - number(field(p, "maxHp"))
		}
		hp := math.Min(number(field(p, "maxHp")), number(field(p, "hp"))+delta)
		s = packagePlayer(s, id, "hp", hp)
		if hp < number(field(p, "hp")) {
			s = healthLossFx(s, id, number(field(p, "hp"))-hp, "cost", field(field(f, "event"), "id"))
		}
		if hp <= 0 {
			parent := field(s, "dying")
			if !truth(parent) || field(parent, "victim") != id {
				stack := array(spread{packField(s, "dyingStack", array())})
				if truth(parent) {
					stack.values = append(stack.values, parent)
				}
				s = object(spread{s}, pair{"dyingStack", stack}, pair{"dying", object(pair{"victim", id}, pair{"source", nil}, pair{"hpLossOnly", true}, pair{"queue", clockwise(s, field(s, "turn"))})}, pair{"phase", "dying"}, pair{"packRescue", true})
			}
		}
		return s, hp - number(field(p, "hp"))
	case "set":
		return packSetState(s, f, step, value), value
	case "mark":
		marks := field(p, "packMarks")
		source := field(field(s, "players"), owner)
		k := packageMarkKey(source, field(f, "skill"), key)
		delta := number(packageValue(s, f, packField(step, "amount", 1.)))
		if math.IsNaN(delta) {
			return s, 0.
		}
		count := max(0., number(packField(marks, k, 0.))+delta)
		s = packagePlayer(s, id, "packMarks", object(spread{marks}, pair{k, count}))
		scope := packField(step, "scope", "game")
		if scope != "game" || !missing(field(field(p, "packMarkScopes"), k)) {
			scopes := object(spread{field(p, "packMarkScopes")})
			if scope == "game" || count == 0 {
				delField(scopes, k)
			} else {
				setField(scopes, k, object(pair{"scope", scope}, pair{"stamp", packageScope(s, scope)}))
			}
			s = packagePlayer(s, id, "packMarkScopes", scopes)
		}
		return s, count
	case "form":
		s = packagePlayer(s, id, "packForm", value)
		if lp := field(p, "lp"); truth(lp) {
			s = packagePlayer(s, id, "lp", object(spread{lp}, pair{"awakened", value == true}))
		}
		return s, value
	case "grantSkill", "loseSkill", "levelSkill":
		def := findPack(field(field(p, "packSheet"), "skills"), key)
		if missing(def) {
			return s, 0.
		}
		if op == "levelSkill" {
			s = packagePlayer(s, id, "packLevels", object(spread{field(p, "packLevels")}, pair{key, float64(n)}))
		} else {
			s = packagePlayer(s, id, "packEnabled", object(spread{field(p, "packEnabled")}, pair{key, op == "grantSkill"}))
		}
		if lp := field(p, "lp"); truth(lp) {
			lp = object(spread{lp})
			for _, cap := range items(field(field(def, "program"), "capabilities")) {
				switch cap {
				case "out-of-turn-dodge":
					setField(lp, "xigu", op == "grantSkill")
				case "damage-choice":
					if op == "levelSkill" {
						setField(lp, "weian", float64(n))
					} else {
						setField(lp, "weianLost", op == "loseSkill")
					}
				case "healing-to-attack":
					setField(lp, "luanquan", op == "grantSkill")
				}
			}
			s = packagePlayer(s, id, "lp", lp)
		}
		return s, true
	case "give", "discard", "discardSuit":
		return movePackageCards(s, f, step)
	case "cue":
		s = skillActivationCue(s, owner, str(field(f, "skill")))
		if field(step, "kind") == "discardContest" {
			entry := field(step, "contest")
			l := packageValue(s, f, field(entry, "left"))
			r := packageValue(s, f, field(entry, "right"))
			suit := packageValue(s, f, field(entry, "suit"))
			s = boardCue(s, object(pair{"kind", "yince"}, pair{"pid", id}, pair{"suit", suit}, pair{"own", field(l, "count")}, pair{"opposing", field(r, "count")}, pair{"contest", object(pair{"cai", field(l, "seat")}, pair{"opponent", field(r, "seat")}, pair{"ownCards", field(l, "faces")}, pair{"opponentCards", field(r, "faces")})}))
		}
		return s, true
	}
	return s, 0.
}
func movePackageCards(s, f, step V) (V, V) {
	op := field(step, "op")
	id := packTarget(s, f, step, "target")
	from := id
	if op == "give" {
		from = packTarget(s, f, step, "from")
	}
	p := field(field(s, "players"), from)
	if !truth(field(p, "alive")) {
		return s, 0.
	}
	value := packageValue(s, f, field(step, "value"))
	sel := map[string]bool{}
	for _, v := range items(value) {
		sel[str(v)] = true
	}
	take := func(c V) bool {
		if truth(field(c, "virtual")) {
			return false
		}
		if op == "discardSuit" {
			return field(c, "suit") == value
		}
		return sel[str(field(c, "id"))]
	}
	return moveSelectedPackageCards(s, from, id, op, op == "discardSuit", take)
}

// Keep card movement, loss events and discard observers identical for skill
// effects whether the selection is supplied by a decision or by a locked rule.
func moveSelectedPackageCards(s, from, id, op V, includeEquipment bool, take func(V) bool) (V, V) {
	p := field(field(s, "players"), from)
	dropped := array()
	faces := array()
	hand := array()
	equips := object(spread{field(p, "equips")})
	areas := map[string]string{}
	add := func(c V, area string) {
		dropped.values = append(dropped.values, c)
		areas[str(field(c, "id"))] = area
		faces.values = append(faces.values, object(pair{"kind", field(c, "kind")}, pair{"rank", field(c, "rank")}))
	}
	for _, c := range items(field(p, "hand")) {
		if take(c) {
			add(c, "hand")
		} else {
			hand.values = append(hand.values, c)
		}
	}
	if includeEquipment {
		slots := items(method(vObject, "keys", field(p, "equips")))
		if op == "discard" {
			// The locked discard must choose the same slot after JSON restore;
			// equipment insertion order is not part of a saved card table.
			sort.Slice(slots, func(i, j int) bool { return str(slots[i]) < str(slots[j]) })
		}
		for _, slot := range slots {
			c := field(equips, slot)
			if take(c) {
				add(c, str(slot))
				delField(equips, slot)
			}
		}
	}
	if len(dropped.values) > 0 {
		s = updatePlayer(s, from, fn(func(a ...V) V { return object(spread{a[0]}, pair{"hand", hand}, pair{"equips", equips}) }))
		target := object(pair{"area", "discard"})
		reason := "discard"
		if op == "give" {
			s = receiveCards(s, id, dropped)
			target = object(pair{"area", "hand"}, pair{"pid", id})
			reason = "gain"
		} else {
			s = object(spread{s}, pair{"discard", array(spread{field(s, "discard")}, spread{dropped})})
			s = queueKatsuragi(s, from, 3.)
		}
		for _, c := range dropped.values {
			s = recordMove(s, object(pair{"card", c}, pair{"reason", reason}, pair{"from", object(pair{"pid", from}, pair{"area", areas[str(field(c, "id"))]})}, pair{"to", target}))
		}
	}
	if op == "discardSuit" {
		return s, object(pair{"count", float64(len(dropped.values))}, pair{"seat", from}, pair{"faces", faces})
	}
	return s, float64(len(dropped.values))
}

// Only scoped marks need a turn-boundary visit. Permanent medals stay public.
func expirePackageMarks(s V) V {
	for _, p := range items(field(s, "players")) {
		old, ok := field(p, "packMarkScopes").(*record)
		if !ok || len(old.keys) == 0 {
			continue
		}
		var scopes, marks *record
		for _, k := range old.keys {
			entry := field(old, k)
			if field(entry, "stamp") == packageScope(s, field(entry, "scope")) {
				continue
			}
			if scopes == nil {
				scopes = object(spread{old})
				marks = object(spread{field(p, "packMarks")})
			}
			delField(scopes, k)
			delField(marks, k)
		}
		if scopes != nil {
			s = updatePlayer(s, field(p, "id"), fn(func(a ...V) V { return object(spread{a[0]}, pair{"packMarkScopes", scopes}, pair{"packMarks", marks}) }))
		}
	}
	return s
}
func clockwise(s, first V) V {
	all := items(field(s, "players"))
	q := array()
	for i := range all {
		p := all[(idx(first)+i)%len(all)]
		if truth(field(p, "alive")) {
			q.values = append(q.values, field(p, "id"))
		}
	}
	return q
}
