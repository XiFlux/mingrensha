package current

import "math"

// Count the committed hand, including ink but excluding virtual copies. Moving
// a batch of cards is one change, even if several cards get separate move cues.
func handHealthLimit(player V) float64 {
	return float64(len(items(realHand(player))))
}

// Setting an initial hand establishes health without emitting a loss event.
func initializeHandHealth(p V) {
	if ownsMechanic(p, "hand-health-cap") {
		limit := handHealthLimit(p)
		setField(p, "maxHp", limit)
		setField(p, "hp", min(number(field(p, "hp")), limit))
	}
}

func constrainHandHealth(before, after V) (V, float64) {
	if !truth(field(after, "alive")) {
		return after, 0
	}
	limit := handHealthLimit(after)
	hp := number(field(after, "hp"))
	if field(after, "maxHp") == limit && hp <= limit {
		return after, 0
	}
	actual := math.Min(hp, limit)
	lost := 0.
	if limit < number(field(before, "maxHp")) {
		lost = math.Max(0, math.Min(hp, number(field(before, "hp")))-actual)
	}
	return object(spread{after}, pair{"maxHp", limit}, pair{"hp", actual}), lost
}

// Finish moving the spent cards before settling death and mode compensation.
// A last card that would draw or heal cannot cancel the zero-maximum death.
func recordHandHealth(s, before, after V, lost float64) V {
	pid := field(after, "id")
	if lost > 0 {
		s = healthLossFx(s, pid, lost, "cost", undef)
	}
	if field(after, "maxHp") == 0. && number(field(before, "maxHp")) > 0 && truth(field(after, "alive")) {
		waiting := packField(s, "handCapDeaths", array())
		if !truth(method(waiting, "includes", pid)) {
			s = object(spread{s}, pair{"handCapDeaths", array(spread{waiting}, pid)})
		}
		return s
	}
	if lost > 0 {
		return queuePackage(s, "health.capLoss", pid, object(pair{"amount", lost}))
	}
	return s
}

func handCapDeathPending(s, pid V) bool {
	waiting := field(s, "handCapDeaths")
	return !missing(waiting) && truth(method(waiting, "includes", pid))
}

func settleHandCapDeaths(s V) V {
	waiting := items(field(s, "handCapDeaths"))
	if len(waiting) == 0 {
		return s
	}
	s = object(spread{s}, pair{"handCapDeaths", undef})
	for _, pid := range waiting {
		p := field(field(s, "players"), pid)
		if !truth(field(p, "alive")) {
			continue
		}
		skill := field(field(field(p, "packSheet"), "capabilities"), "hand-health-cap")
		s = skillActivationCue(s, pid, str(skill))
		phase, dying := field(s, "phase"), field(s, "dying")
		s = kill(s, pid, nil)
		if field(s, "phase") == "over" {
			return s
		}
		if field(dying, "victim") == pid {
			s = resumeDyingParent(s)
		} else {
			s = object(spread{s}, pair{"phase", phase}, pair{"dying", dying})
			if next := cancelInterruptedDuel(s); next != s {
				s = reduceAllAfter(next)
				continue
			}
			switch phase {
			case "dying":
				s = processDying(s)
			case "pick":
				if !truth(canTakeFrom(s, field(s, "pending"))) {
					s = object(spread{s}, pair{"phase", "play"}, pair{"takeRequest", nil}, pair{"pending", nil})
				}
			}
		}
	}
	if field(s, "phase") == "play" && missing(combatFrame(s)) && !truth(field(field(field(s, "players"), field(s, "turn")), "alive")) {
		return endTurn(s)
	}
	return s
}

func packageMarkKey(player, skill, key V) string {
	return str(field(player, "charId")) + "/" + str(skill) + "/" + str(key)
}

func damageGuard(p V) (skill V, key string, count float64) {
	if !ownsMechanic(p, "single-damage-guard") {
		return undef, "", 0
	}
	skill = field(field(field(p, "packSheet"), "capabilities"), "single-damage-guard")
	key = packageMarkKey(p, skill, "guard")
	return skill, key, number(packField(field(p, "packMarks"), key, 0.))
}
