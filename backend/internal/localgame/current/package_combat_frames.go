package current

import "fmt"

const (
	phaseUseAwakening       = "phase-use-awakening"
	turnLossReclaim         = "turn-loss-reclaim"
	damageRetaliationVolley = "damage-retaliation-volley"
)

func combatSkill(p V, capability string) V {
	id := field(field(field(p, "packSheet"), "capabilities"), capability)
	if missing(id) || !ownsMechanic(p, capability) || truth(field(field(p, "packSuspended"), id)) {
		return undef
	}
	return id
}

// These fields belong to the interrupted card or phase. A nested skill owns
// an independent set of native response windows until it returns.
var combatContinuationFields = []string{
	"phase", "pending", "effectQueue", "skillPrompt", "ask", "takeRequest", "wuxie",
	"cardUse", "rescueReturn", "turnEnd", "xuEndReturn", "caiEnd", "caiResume",
	"prepareAfterDying", "shuluReturn", "packAfter",
}

func suspendCombatEffect(s V) (V, V) {
	s, back := object(spread{s}), object()
	for _, key := range combatContinuationFields {
		setField(back, key, field(s, key))
		delField(s, key)
	}
	setField(s, "effectQueue", array())
	return s, back
}

func restoreCombatEffect(s, frame V) V {
	back := field(frame, "return")
	restored := object(spread{popCombatFrame(s)})
	for _, key := range combatContinuationFields {
		setField(restored, key, field(back, key))
	}
	s = restored
	if field(s, "phase") == "play" && truth(field(s, "pending")) {
		s = object(spread{s}, pair{"phase", "resolving"})
	}
	return s
}

func combatFrame(s V) V {
	stack := items(field(s, "combatStack"))
	if len(stack) == 0 {
		return undef
	}
	return stack[len(stack)-1]
}

func pushCombatFrame(s, frame V) V {
	return object(spread{s}, pair{"combatStack", array(spread{field(s, "combatStack")}, frame)}, pair{"phase", "resolving"})
}

func updateCombatFrame(s, frame V) V {
	stack := array(spread{field(s, "combatStack")})
	stack.values[len(stack.values)-1] = frame
	return object(spread{s}, pair{"combatStack", stack})
}

func popCombatFrame(s V) V {
	stack := items(field(s, "combatStack"))
	if len(stack) == 1 {
		return object(spread{s}, pair{"combatStack", undef})
	}
	return object(spread{s}, pair{"combatStack", array(stack[:len(stack)-1]...)})
}

func openCombatChoice(s, frame V, kind, title string, options V, optional bool) V {
	return openCombatPrompt(s, frame, object(pair{"title", title}, pair{"kind", kind},
		pair{"options", options}, pair{"optional", optional}))
}

// A host choice reuses the package action, clock and projection. Its frame and
// intermediate selections stay authoritative. IDs never repeat within a match.
func openCombatPrompt(s, frame, details V) V {
	serial := number(packField(s, "combatChoiceSerial", 0.)) + 1
	owner := field(frame, "owner")
	prompt := object(pair{"type", "package"}, pair{"skill", field(frame, "skill")}, pair{"source", owner},
		pair{"windowId", fmt.Sprintf("combat/%.0f", serial)}, pair{"min", 1.}, pair{"max", 1.}, pair{"optional", false}, spread{details})
	s = object(spread{s}, pair{"combatChoiceSerial", serial}, pair{"combatChoice", true}, pair{"phase", "skill"}, pair{"skillPrompt", prompt})
	if !truth(field(field(field(s, "players"), owner), "isHuman")) {
		return answerPackage(s, botCombatChoice(s, frame, prompt))
	}
	return s
}

func answerCombatChoice(s, choices V) V {
	frame := combatFrame(s)
	if field(frame, "kind") == turnLossReclaim && !validReclaimAnswer(s, frame, choices) {
		return s
	}
	s = object(spread{s}, pair{"combatChoice", undef}, pair{"phase", "resolving"}, pair{"skillPrompt", nil})
	switch field(frame, "kind") {
	case turnLossReclaim:
		return answerReclaim(s, frame, choices)
	case damageRetaliationVolley:
		return answerVolley(s, frame, field(choices, 0))
	case prepareMarkPrey:
		return answerBianjian(s, frame, choices)
	case allianceRetaliation:
		return answerAlliance(s, frame, field(choices, 0))
	}
	return s
}

// A native card effect may open its own response, damage or rescue window.
// The host can advance only once the whole effect and its follow-ups return.
func stepHostCombat(s V) V {
	frame := combatFrame(s)
	if missing(frame) || (field(s, "phase") != "play" && field(s, "phase") != "resolving") ||
		truth(field(s, "pending")) || len(items(field(s, "effectQueue"))) > 0 ||
		truth(field(s, "dying")) || truth(field(s, "wuxie")) {
		return s
	}
	switch field(frame, "kind") {
	case turnLossReclaim:
		return stepReclaim(s, frame)
	case damageRetaliationVolley:
		return stepVolley(s, frame)
	case allianceRetaliation:
		return stepAlliance(s, frame)
	case "combat-return":
		return restoreVolley(s, frame)
	}
	return s
}

func clearCombat(s V) V {
	if missing(combatFrame(s)) {
		return s
	}
	return object(spread{s}, pair{"combatStack", undef}, pair{"combatChoice", undef})
}
