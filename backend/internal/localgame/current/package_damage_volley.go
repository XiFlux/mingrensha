package current

// These fields belong to the interrupted card or phase. The new volley owns
// an independent set of native response windows until it returns.
var volleyContinuationFields = []string{
	"phase", "pending", "effectQueue", "skillPrompt", "ask", "takeRequest", "wuxie",
	"cardUse", "rescueReturn", "turnEnd", "xuEndReturn", "caiEnd", "caiResume",
	"prepareAfterDying", "shuluReturn", "packAfter",
}

func volleyMissingHP(p V) float64 { return number(field(p, "maxHp")) - number(field(p, "hp")) }

// Only the topmost volley is visible. Its targets, hit history and continuation
// belong to the authority and never enter the public presentation record.
func publicVolleyCharge(s V) V {
	frame := combatFrame(s)
	if field(frame, "kind") != damageRetaliationVolley {
		return nil
	}
	id := field(frame, "owner")
	owner := field(field(s, "players"), id)
	if !truth(field(owner, "alive")) {
		return nil
	}
	switch field(frame, "stage") {
	case "offer":
		if x := volleyMissingHP(owner); x > 0 {
			return object(pair{"pid", id}, pair{"count", x}, pair{"damage", x}, pair{"random", number(field(owner, "hp")) < x}, pair{"stage", "offer"})
		}
	case "fire":
		if remaining := number(field(frame, "remaining")); remaining > 0 {
			return object(pair{"pid", id}, pair{"count", remaining}, pair{"damage", field(frame, "damage")}, pair{"random", !truth(field(frame, "controlled"))}, pair{"stage", "aim"})
		}
	}
	return nil
}

func offerDamageVolley(s, target V) V {
	p := field(field(s, "players"), target)
	skill := combatSkill(p, damageRetaliationVolley)
	if missing(skill) || !truth(field(p, "alive")) || volleyMissingHP(p) <= 0 || field(s, "phase") == "over" {
		return s
	}
	s, back := object(spread{s}), object()
	for _, key := range volleyContinuationFields {
		setField(back, key, field(s, key))
		delField(s, key)
	}
	setField(s, "effectQueue", array())
	frame := object(pair{"kind", damageRetaliationVolley}, pair{"stage", "offer"},
		pair{"owner", target}, pair{"skill", skill}, pair{"return", back})
	return pushCombatFrame(s, frame)
}

func restoreVolley(s, frame V) V {
	back := field(frame, "return")
	restored := object(spread{popCombatFrame(s)})
	for _, key := range volleyContinuationFields {
		setField(restored, key, field(back, key))
	}
	s = restored
	if field(s, "phase") == "play" && truth(field(s, "pending")) {
		s = object(spread{s}, pair{"phase", "resolving"})
	}
	return reduceAllAfter(s)
}

// A death discards the dead owner's firing records immediately. The remaining
// return frames only unwind native work, including another owner's volley.
func cancelDeadVolleys(s, dead V) V {
	for i, frame := range items(field(s, "combatStack")) {
		if field(frame, "kind") != damageRetaliationVolley || field(frame, "owner") != dead {
			continue
		}
		stack := array(spread{field(s, "combatStack")})
		stack.values[i] = object(pair{"kind", "combat-return"}, pair{"return", field(frame, "return")})
		s = object(spread{s}, pair{"combatStack", stack})
	}
	return s
}

func volleyTargets(s, frame V) []V {
	alive, fresh := []V{}, []V{}
	hits := field(frame, "hits")
	for _, p := range items(field(s, "players")) {
		if !truth(field(p, "alive")) {
			continue
		}
		id := field(p, "id")
		alive = append(alive, id)
		if !truth(method(hits, "includes", id)) {
			fresh = append(fresh, id)
		}
	}
	if len(fresh) > 0 {
		return fresh
	}
	return alive
}

func stepVolley(s, frame V) V {
	p := field(field(s, "players"), field(frame, "owner"))
	if !truth(field(p, "alive")) {
		return restoreVolley(s, frame)
	}
	if field(frame, "stage") == "offer" {
		x := volleyMissingHP(p)
		if x <= 0 || missing(combatSkill(p, damageRetaliationVolley)) {
			return restoreVolley(s, frame)
		}
		label := "自选目标"
		if number(field(p, "hp")) < x {
			label = "随机命中"
		}
		options := array(object(pair{"id", "launch"}, pair{"label", concat("发射 ", x, " 枚火球 · 每枚 ", x, " 点伤害 · ", label)}))
		return openCombatChoice(s, frame, "option", "是否发动火球连发", options, true)
	}
	targets := volleyTargets(s, frame)
	if number(field(frame, "remaining")) <= 0 || len(targets) == 0 {
		return restoreVolley(s, frame)
	}
	if truth(field(frame, "controlled")) {
		options := array()
		for _, id := range targets {
			options.values = append(options.values, object(pair{"id", str(id)}, pair{"label", nameOf(s, id)}))
		}
		return openCombatChoice(s, frame, "target", "选择下一枚火球的目标", options, false)
	}
	s, target := randomVolleyTarget(s, targets)
	return launchFireball(s, frame, target)
}

func answerVolley(s, frame, option V) V {
	owner := field(frame, "owner")
	if field(frame, "stage") == "offer" {
		if missing(option) {
			return restoreVolley(s, frame)
		}
		p := field(field(s, "players"), owner)
		x := volleyMissingHP(p)
		frame = object(spread{frame}, pair{"stage", "fire"}, pair{"damage", x}, pair{"remaining", x},
			pair{"controlled", number(field(p, "hp")) >= x}, pair{"hits", array()})
		return skillActivationCue(updateCombatFrame(s, frame), owner, str(field(frame, "skill")))
	}
	return launchFireball(s, frame, seatValue(option))
}

func randomVolleyTarget(s V, targets []V) (V, V) {
	// Reject the short tail of the 32-bit range so that each candidate is equiprobable.
	const rangeSize = uint64(1) << 32
	n := uint64(len(targets))
	limit := rangeSize - rangeSize%n
	for {
		rng := nextRng(field(s, "rng"))
		s = object(spread{s}, pair{"rng", field(rng, "seed")})
		draw := uint64(number(field(rng, "value")) * float64(rangeSize))
		if draw < limit {
			return s, targets[draw%n]
		}
	}
}

func launchFireball(s, frame, target V) V {
	owner := field(frame, "owner")
	damageAmount := field(frame, "damage")
	hits := field(frame, "hits")
	if !truth(method(hits, "includes", target)) {
		hits = array(spread{hits}, target)
	}
	frame = object(spread{frame}, pair{"hits", hits}, pair{"remaining", number(field(frame, "remaining")) - 1})
	s = updateCombatFrame(s, frame)
	s = boardCue(s, object(pair{"kind", "volley-projectile"}, pair{"pid", owner}, pair{"target", target}, pair{"amount", damageAmount}))
	s = pushLog(s, concat(nameOf(s, owner), " 的火球命中 ", nameOf(s, target), "。"), "hurt")
	s = object(spread{s}, pair{"phase", "play"})
	return damage(s, target, damageAmount, owner, false, field(frame, "skill"))
}
