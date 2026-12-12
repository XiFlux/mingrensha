package current

import (
	"fmt"
	"math"
	"strconv"
	"strings"

	"mingrensha/backend/internal/ruleprogram"
)

// The subscription index, frames, choices and scoped state are snapshot data. Nothing
// here depends on a process-level active catalog, clock, map iteration order or UI.
func buildSubscriptions(players V) V {
	ix := object()
	for _, p := range items(players) {
		for _, sk := range items(field(field(p, "packSheet"), "skills")) {
			for i, t := range items(field(field(sk, "program"), "triggers")) {
				name := str(field(t, "event"))
				list, ok := field(ix, name).(*list)
				if !ok {
					list = array()
					setField(ix, name, list)
				}
				list.values = append(list.values, object(pair{"owner", field(p, "id")}, pair{"skill", field(sk, "id")}, pair{"index", float64(i)}))
			}
		}
	}
	if len(ix.keys) == 0 {
		return undef
	}
	return ix
}
func packProgram(s, f V) (V, V) {
	owner := field(field(s, "players"), field(f, "owner"))
	sk := findPack(field(field(owner, "packSheet"), "skills"), field(f, "skill"))
	return sk, field(field(field(sk, "program"), "triggers"), field(f, "index"))
}
func packageScope(s V, scope V) V {
	switch scope {
	case "turn":
		return packField(s, "turnSerial", 0.)
	case "round":
		return packField(s, "round", 0.)
	default:
		return true
	}
}
func packageValue(s, f, x V) V {
	text, ok := x.(string)
	if !ok || !strings.HasPrefix(text, "$") {
		return x
	}
	parts := strings.Split(text[1:], ".")
	owner := packField(f, "ownerView", field(field(s, "players"), field(f, "owner")))
	var v V
	switch parts[0] {
	case "owner", "other":
		if parts[0] == "other" {
			owner = field(f, "otherView")
			if missing(owner) || owner == nil {
				return nil
			}
		}
		if len(parts) == 1 {
			return field(owner, "id")
		}
		switch parts[1] {
		case "lostHp":
			return math.Max(0, number(field(owner, "maxHp"))-number(field(owner, "hp")))
		case "handCount":
			return handHealthLimit(owner)
		case "excessHand":
			return math.Max(0, handHealthLimit(owner)-number(field(owner, "hp")))
		case "form":
			return formOf(owner)
		}
		v = owner
	case "event":
		v = field(f, "event")
	case "var":
		v = field(f, "vars")
	case "mark":
		if len(parts) != 2 {
			return undef
		}
		return packField(field(owner, "packMarks"), packageMarkKey(owner, field(f, "skill"), parts[1]), 0.)
	case "state":
		if len(parts) != 2 {
			return undef
		}
		entry := field(field(field(owner, "packState"), field(f, "skill")), parts[1])
		if missing(entry) || field(entry, "stamp") != packageScope(s, field(entry, "scope")) {
			return undef
		}
		return field(entry, "value")
	case "game":
		if len(parts) == 2 && parts[1] == "highestHp" {
			var high float64
			for _, p := range items(field(s, "players")) {
				if truth(field(p, "alive")) {
					high = math.Max(high, number(field(p, "hp")))
				}
			}
			return high
		}
		v = object(pair{"turn", field(s, "turn")}, pair{"round", field(s, "round")}, pair{"turnSerial", field(s, "turnSerial")})
	default:
		return undef
	}
	for _, p := range parts[1:] {
		v = field(v, p)
	}
	return v
}
func packageWhen(s, f, conditions V) bool {
	for _, c := range items(conditions) {
		a := packageValue(s, f, field(c, "left"))
		b := packageValue(s, f, field(c, "right"))
		ok := false
		switch field(c, "compare") {
		case "eq":
			ok = truth(binary("===", a, b))
		case "ne":
			ok = !truth(binary("===", a, b))
		case "lt":
			ok = number(a) < number(b)
		case "lte":
			ok = number(a) <= number(b)
		case "gt":
			ok = number(a) > number(b)
		case "gte":
			ok = number(a) >= number(b)
		case "contains", "excludes":
			for _, v := range items(a) {
				if v == b {
					ok = true
					break
				}
			}
			if field(c, "compare") == "excludes" {
				ok = !ok
			}
		}
		if !ok {
			return false
		}
	}
	return true
}
func queuePackage(s V, event string, actor V, details ...V) V {
	specs := items(field(field(s, "packSubscriptions"), event))
	if len(specs) == 0 {
		return s
	}
	n := number(packField(s, "packSequence", 0.)) + 1
	data := object(pair{"actor", actor}, pair{"source", nil}, pair{"id", n}, pair{"round", field(s, "round")}, pair{"turn", field(s, "turn")})
	for _, extra := range details {
		data = object(spread{data}, spread{extra})
	}
	queue := array(spread{packField(s, "packQueue", array())})
	for _, spec := range specs {
		if event == "active" && (field(data, "skill") != field(spec, "skill") || actor != field(spec, "owner")) {
			continue
		}
		pid := field(spec, "owner")
		p := field(field(s, "players"), pid)
		sk, t := packProgram(s, spec)
		if (!truth(field(p, "alive")) && event != "player.died") || truth(field(p, "skillsDisabled")) || !packSkillActive(p, sk) {
			continue
		}
		if event != "game.start" && field(t, "actor") != "any" && actor != pid {
			continue
		}
		f := object(spread{spec}, pair{"event", data}, pair{"vars", object()}, pair{"pc", 0.}, pair{"identity", fmt.Sprintf("%.0f/%v/%v/%v", n, pid, field(spec, "skill"), field(spec, "index"))})
		// The queue may resume a draw-phase effect (and its descendants) after the UI enters play.
		if id := field(s, "drawPhaseOwner"); !missing(id) {
			setField(f, "drawPhaseOwner", id)
		}
		// A skill cannot retrigger itself recursively within its own effect chain.
		chain := packField(s, "packCause", array())
		key := field(spec, "owner")
		origin := fmt.Sprintf("%v/%s", key, str(field(spec, "skill")))
		// Retain guards on in-flight saves made with the old owner/skill key.
		if truth(method(chain, "includes", origin)) {
			continue
		}
		origin = fmt.Sprintf("%s/%v", origin, field(spec, "index"))
		if truth(method(chain, "includes", origin)) || len(items(chain)) >= 16 || len(queue.values) >= 256 || !packageWhen(s, f, field(t, "when")) {
			continue
		}
		setField(f, "cause", array(spread{chain}, origin))
		queue.values = append(queue.values, f)
	}
	if len(queue.values) == len(items(field(s, "packQueue"))) {
		return s
	}
	return object(spread{s}, pair{"packQueue", queue}, pair{"packSequence", n})
}
func packSkillActive(p, sk V) bool {
	if missing(sk) {
		return false
	}
	id := field(sk, "id")
	if truth(field(field(p, "packSuspended"), id)) {
		return false
	}
	if v := field(field(p, "packEnabled"), id); !missing(v) {
		return v == true
	}
	for _, cap := range items(field(field(sk, "program"), "capabilities")) {
		switch cap {
		case "out-of-turn-dodge":
			if truth(field(field(p, "lp"), "awakened")) {
				return false
			}
		case "damage-choice":
			if truth(field(field(p, "lp"), "weianLost")) {
				return false
			}
		case "awakening-choice":
			if truth(field(field(p, "lp"), "awakened")) {
				return false
			}
		case "healing-to-attack":
			return truth(field(field(p, "lp"), "luanquan"))
		case "red-heal":
			return !truth(field(p, "duJiuhuLost"))
		case "loot-unharmed":
			return !truth(field(p, "duYanliLost"))
		case "skill-path-choice":
			return !truth(field(p, "duDouble"))
		case "lord-assist":
			return field(p, "role") == "commander"
		case "collector-mode":
			return field(field(p, "wjw"), "mission") != "fail"
		case "conversion-mission":
			return field(field(p, "wjw"), "mission") == "pending"
		case "mission-assault":
			return field(field(p, "wjw"), "mission") == "success"
		}
	}
	return !truth(field(sk, "derived"))
}
func packagePlayer(s, pid V, k string, value V) V {
	return updatePlayer(s, pid, fn(func(a ...V) V { return object(spread{a[0]}, pair{k, value}) }))
}
func packSetState(s, f, step, value V) V {
	p := field(field(s, "players"), field(f, "owner"))
	skill := field(f, "skill")
	scope := packField(step, "scope", "game")
	old := field(p, "packState")
	values := object(spread{field(old, skill)}, pair{field(step, "key"), object(pair{"value", value}, pair{"scope", scope}, pair{"stamp", packageScope(s, scope)})})
	return packagePlayer(s, field(f, "owner"), "packState", object(spread{old}, pair{skill, values}))
}
func bounded(v V, def, upper int) int {
	if missing(v) || v == nil {
		return def
	}
	n := number(v)
	if math.IsNaN(n) {
		return def
	}
	return max(0, min(upper, int(n)))
}
func seatValue(v V) V {
	if t, ok := v.(string); ok {
		n, err := strconv.Atoi(t)
		if err != nil {
			return undef
		}
		return float64(n)
	}
	return v
}
func packTarget(s, f, step V, key string) V {
	return seatValue(packageValue(s, f, packField(step, key, "$owner")))
}
func packageDecider(s, f, step V) V {
	return seatValue(packageValue(s, f, packField(step, "decider", "$owner")))
}
func packOptions(s, f, step V) V {
	opts := array()
	own := packageDecider(s, f, step)
	switch field(step, "kind") {
	case "option":
		return field(step, "options")
	case "suit":
		for _, x := range []string{"spade", "heart", "club", "diamond"} {
			opts.values = append(opts.values, object(pair{"id", x}, pair{"label", field(vSUIT_NAME, x)}))
		}
	case "target":
		for _, p := range items(field(s, "players")) {
			id := field(p, "id")
			if !truth(field(p, "alive")) || field(step, "from") != "all" && id == own {
				continue
			}
			opts.values = append(opts.values, object(pair{"id", str(id)}, pair{"label", nameOf(s, id)}))
		}
	case "cards":
		p := field(field(s, "players"), own)
		for _, c := range items(realHand(p)) {
			label := cardLabel(c, s)
			if truth(inkHidden(s, own, c)) {
				label = "墨水牌"
			}
			opts.values = append(opts.values, object(pair{"id", field(c, "id")}, pair{"label", label}))
		}
	}
	return opts
}
func packPrompt(s, f, sk, step V) V {
	opts := packOptions(s, f, step)
	minCount := bounded(packageValue(s, f, field(step, "min")), 1, 128)
	maxCount := bounded(packageValue(s, f, field(step, "max")), minCount, 128)
	return object(pair{"type", "package"}, pair{"skill", field(sk, "id")}, pair{"source", packageDecider(s, f, step)}, pair{"title", packField(step, "title", field(sk, "name"))}, pair{"kind", field(step, "kind")}, pair{"windowId", fmt.Sprintf("%s/%v/%v", field(f, "identity"), packField(f, "spent", 0.), field(f, "pc"))}, pair{"options", opts}, pair{"min", float64(minCount)}, pair{"max", float64(min(maxCount, len(items(opts))))}, pair{"optional", field(step, "optional") == true})
}
func packageDefault(pr V) V {
	values := array()
	if !truth(field(pr, "optional")) {
		for i, x := range items(field(pr, "options")) {
			if i >= idx(field(pr, "min")) {
				break
			}
			values.values = append(values.values, field(x, "id"))
		}
	}
	return object(pair{"type", "PACKAGE_CHOOSE"}, pair{"windowId", field(pr, "windowId")}, pair{"choices", values})
}
func popPackage(s V) V {
	return object(spread{s}, pair{"packQueue", method(field(s, "packQueue"), "slice", 1.)})
}
func replacePackage(s, f V) V {
	return object(spread{s}, pair{"packQueue", array(f, spread{method(field(s, "packQueue"), "slice", 1.)})})
}
func answerPackage(s, a V) V {
	pr := field(s, "skillPrompt")
	if field(a, "type") != "PACKAGE_CHOOSE" || field(pr, "windowId") != field(a, "windowId") {
		return s
	}
	ids, ok := field(a, "choices").(*list)
	if !ok {
		return s
	}
	pass := len(ids.values) == 0 && field(pr, "optional") == true
	if !pass && (len(ids.values) < idx(field(pr, "min")) || len(ids.values) > idx(field(pr, "max"))) {
		return s
	}
	seen := map[string]bool{}
	for _, id := range ids.values {
		x, ok := id.(string)
		if !ok || seen[x] || missing(findPack(field(pr, "options"), x)) {
			return s
		}
		seen[x] = true
	}
	if field(s, "combatChoice") == true {
		return answerCombatChoice(s, ids)
	}
	q := field(s, "packQueue")
	f := field(q, 0.)
	if missing(f) {
		return s
	}
	sk, trigger := packProgram(s, f)
	step := frameStep(sk, trigger, f)
	back := field(s, "packResume")
	s = object(spread{s}, pair{"phase", field(back, "phase")}, pair{"skillPrompt", field(back, "prompt")}, pair{"packResume", undef})
	if pass {
		return settlePackages(skipPackageChoice(s, f, step))
	}
	var value V = ids
	if field(pr, "kind") != "cards" && idx(field(pr, "max")) == 1 {
		value = field(ids, 0.)
	}
	next := advanceFrame(f)
	setField(next, "vars", object(spread{field(f, "vars")}, pair{field(step, "save"), value}))
	return settlePackages(replacePackage(s, next))
}
func settlePackages(s V) V {
	s = settleHandCapDeaths(s)
	if field(field(s, "skillPrompt"), "type") == "package" {
		return s
	}
	for budget := 0; budget <= ruleprogram.MaxProgramSteps*256; budget++ {
		if field(field(s, "skillPrompt"), "type") == "package" {
			return s
		}
		if !missing(field(s, "handCapDeaths")) {
			s = settleHandCapDeaths(s)
		}
		queue := items(field(s, "packQueue"))
		if field(s, "phase") == "over" {
			if len(queue) > 0 || !missing(field(s, "packAfter")) {
				s = object(spread{s}, pair{"packQueue", undef}, pair{"packAfter", undef})
			}
			return clearCombat(s)
		}
		if len(queue) == 0 && truth(field(s, "packRescue")) {
			holds := array(spread{packField(s, "packHolds", array())}, object(pair{"after", field(s, "packAfter")}))
			return processDying(object(spread{s}, pair{"packAfter", undef}, pair{"packRescue", undef}, pair{"packHolds", holds}))
		}
		if len(queue) == 0 {
			if next := stepHostCombat(s); next != s {
				s = next
				continue
			}
			switch field(s, "packAfter") {
			case "prepare":
				return beginModePrepare(object(spread{s}, pair{"packAfter", undef}))
			case "playEnd":
				return finishPlayPhase(object(spread{s}, pair{"packAfter", undef}))
			case "discarded":
				v := object(spread{s}, pair{"packAfter", undef})
				return finishDiscardBatch(v, v)
			case "modeDraw":
				return finishBeginTurn(object(spread{s}, pair{"packAfter", undef}))
			case "end":
				return beginReclaimEnd(object(spread{s}, pair{"packAfter", undef}))
			case "dying":
				return processDying(object(spread{s}, pair{"packAfter", undef}))
			case "opening":
				return beginPackageOpening(object(spread{s}, pair{"packAfter", undef}))
			case "play":
				return startChoujian(object(spread{s}, pair{"packAfter", undef}), field(s, "turn"))
			}
			return s
		}
		f := queue[0]
		sk, t := packProgram(s, f)
		step := frameStep(sk, t, f)
		if missing(step) {
			s = leaveCall(s, f, nil)
			if field(field(s, "skillPrompt"), "type") == "package" {
				return s
			}
			continue
		}
		if idx(packField(f, "spent", 0.)) >= ruleprogram.MaxProgramSteps {
			s = finishPackageFrame(s, f)
			continue
		}
		next := advanceFrame(f)
		if !packageWhen(s, f, field(step, "when")) {
			s = replacePackage(s, next)
			continue
		}
		switch field(step, "op") {
		case "call", "forEach":
			s = enterCall(s, next, step)
			continue
		case "return":
			s = leaveCall(s, f, packageValue(s, f, field(step, "value")))
			continue
		case "choose":
			pr := packPrompt(s, f, sk, step)
			p := field(field(s, "players"), field(pr, "source"))
			if !truth(field(p, "alive")) || len(items(field(pr, "options"))) < idx(field(pr, "min")) {
				s = skipPackageChoice(s, f, step)
				continue
			}
			s = object(spread{s}, pair{"packResume", object(pair{"phase", field(s, "phase")}, pair{"prompt", field(s, "skillPrompt")})}, pair{"phase", "skill"}, pair{"skillPrompt", pr})
			if truth(field(p, "isHuman")) {
				return s
			}
			// Bots and humans use the same options and validator.
			return answerPackage(s, rankPackageOptions(s, f, step, pr))
		}
		if field(t, "event") == "active" && !truth(field(f, "charged")) {
			s = chargePackageUse(s, f, t)
			setField(next, "charged", true)
		}
		if (field(step, "op") == "discard" || field(step, "op") == "discardSuit") && missing(field(f, "discardOrigin")) {
			setField(next, "discardOrigin", object(pair{"players", field(s, "players")}, pair{"discard", field(s, "discard")}))
		}
		s = replacePackage(s, next)
		drawOwner := field(s, "drawPhaseOwner")
		s = object(spread{s}, pair{"packCause", field(f, "cause")}, pair{"drawPhaseOwner", field(f, "drawPhaseOwner")})
		var result V
		s, result = doPackageEffect(s, f, step)
		s = object(spread{s}, pair{"packCause", undef}, pair{"drawPhaseOwner", drawOwner})
		if save := field(step, "save"); !missing(save) {
			next = object(spread{next}, pair{"vars", object(spread{field(f, "vars")}, pair{save, result})})
			s = replacePackage(s, next)
		}
	}
	// Valid packages are finite. Discard an excessive chain without losing the interrupted turn.
	return settlePackages(object(spread{s}, pair{"packQueue", array()}))
}
