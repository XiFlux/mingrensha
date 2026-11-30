package current

// Each active skill can be used once per turn by default. Set a limit in its
// trigger to choose another window. Counting occurs at confirmation, after any
// optional selections, so abandoning a choice leaves the skill available.
func packageActions(s, pid V) V {
	if view := field(s, "packageActionsForViewer"); !missing(view) && field(s, "viewerId") == pid {
		return view
	}
	out := array()
	if field(s, "phase") != "play" || field(s, "turn") != pid || truth(field(s, "skillPrompt")) {
		return out
	}
	p := field(field(s, "players"), pid)
	if !truth(field(p, "alive")) || truth(field(p, "skillsDisabled")) {
		return out
	}
	for _, sk := range items(field(field(p, "packSheet"), "skills")) {
		if !packSkillActive(p, sk) {
			continue
		}
		for i, t := range items(field(field(sk, "program"), "triggers")) {
			if field(t, "event") != "active" {
				continue
			}
			f := object(pair{"owner", pid}, pair{"skill", field(sk, "id")}, pair{"event", object(pair{"actor", pid})}, pair{"index", float64(i)})
			limit := field(t, "limit")
			scope := packField(limit, "scope", "turn")
			entry := field(field(p, "packUses"), field(sk, "id"))
			if field(entry, "stamp") == packageScope(s, scope) && number(field(entry, "count")) >= number(packField(limit, "count", 1.)) {
				continue
			}
			if packageWhen(s, f, field(t, "when")) {
				out.values = append(out.values, object(pair{"id", field(sk, "id")}, pair{"name", field(sk, "name")}, pair{"text", field(sk, "text")}))
				break
			}
		}
	}
	return out
}

// Without a preference the AI may decline an optional action. Retry only
// after another confirmed use or a new turn, so a pass cannot stall play.
func botAttemptStamp(s, p, id V) string {
	entry := field(field(p, "packUses"), id)
	return str(packageScope(s, "turn")) + "/" + str(field(entry, "stamp")) + "/" + str(field(entry, "count"))
}
func nextBotPackageAction(s, p V) V {
	for _, act := range items(packageActions(s, field(p, "id"))) {
		id := field(act, "id")
		if field(field(p, "packBotAttempts"), id) != botAttemptStamp(s, p, id) {
			return act
		}
	}
	return undef
}
func startPackageAction(s, a V) V {
	pid := field(a, "playerId")
	id := field(a, "skillId")
	if missing(findPack(packageActions(s, pid), id)) {
		return s
	}
	p := field(field(s, "players"), pid)
	if !truth(field(p, "isHuman")) {
		attempts := object(spread{field(p, "packBotAttempts")}, pair{id, botAttemptStamp(s, p, id)})
		s = packagePlayer(s, pid, "packBotAttempts", attempts)
	}
	return settlePackages(queuePackage(s, "active", pid, object(pair{"skill", id})))
}
func chargePackageUse(s, f, t V) V {
	owner := field(f, "owner")
	p := field(field(s, "players"), owner)
	uses := field(p, "packUses")
	scope := packField(field(t, "limit"), "scope", "turn")
	stamp := packageScope(s, scope)
	id := field(f, "skill")
	entry := field(uses, id)
	count := 0.
	if field(entry, "stamp") == stamp {
		count = number(field(entry, "count"))
	}
	return packagePlayer(s, owner, "packUses", object(spread{uses}, pair{id, object(pair{"stamp", stamp}, pair{"count", count + 1})}))
}
func packModifier(p V, kind string) float64 { return contextualModifier(nil, p, nil, kind) }
func packageAdjustment(s, p, other, sk V, kind string) float64 {
	if !packSkillActive(p, sk) {
		return 0
	}
	prog := field(sk, "program")
	n := number(packField(field(prog, "modifiers"), kind, 0.))
	for _, a := range items(field(prog, "adjustments")) {
		if field(a, "stat") != kind {
			continue
		}
		if required := field(a, "unlessSkill"); !missing(required) && packSkillActive(p, findPack(field(field(p, "packSheet"), "skills"), required)) {
			continue
		}
		if packageWhen(s, object(pair{"ownerView", p}, pair{"otherView", other}), field(a, "when")) {
			n += number(field(a, "amount"))
		}
	}
	return n
}
func contextualModifier(s, p, other V, kind string) float64 {
	if truth(field(p, "skillsDisabled")) {
		return 0
	}
	var n float64
	for _, sk := range items(field(field(p, "packSheet"), "skills")) {
		n += packageAdjustment(s, p, other, sk, kind)
	}
	return n
}
func modifierCue(s, pid, other V, kind, old string) V {
	p := field(field(s, "players"), pid)
	if missing(field(p, "packSheet")) {
		return skillActivationCue(s, pid, old)
	}
	for _, sk := range items(field(field(p, "packSheet"), "skills")) {
		if packageAdjustment(s, p, other, sk, kind) != 0 {
			s = skillActivationCue(s, pid, str(field(sk, "id")))
		}
	}
	return s
}
