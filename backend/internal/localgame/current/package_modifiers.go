package current

// Card target exclusions and response costs belong to the skill declaring them.
// A package can attach either rule to a new ID without changing combat code.
func packageExclusion(p, kind V) V {
	if truth(field(p, "skillsDisabled")) {
		return undef
	}
	for _, sk := range items(field(field(p, "packSheet"), "skills")) {
		if !packSkillActive(p, sk) {
			continue
		}
		program := field(sk, "program")
		if truth(method(packField(program, "immuneTo", array()), "includes", kind)) {
			return sk
		}
		// Pre-declarative releases pinned this same exclusion as a host capability.
		if (kind == "nanman" || kind == "wanjian") && field(field(p, "lp"), "xigu") != false &&
			truth(method(packField(program, "capabilities", array()), "includes", "out-of-turn-dodge")) {
			return sk
		}
	}
	return undef
}
func excludesCard(p, kind V) bool {
	if !missing(field(p, "packSheet")) {
		return !missing(packageExclusion(p, kind))
	}
	return (kind == "nanman" || kind == "wanjian") && xiguActive(p)
}
func packDefense(p, kind V) (V, V) {
	for _, sk := range items(field(field(p, "packSheet"), "skills")) {
		if !packSkillActive(p, sk) {
			continue
		}
		level := packField(field(p, "packLevels"), str(field(sk, "id")), 1.)
		for _, r := range items(field(field(sk, "program"), "responses")) {
			if field(r, "card") == kind && field(r, "level") == level {
				return sk, r
			}
		}
	}
	return undef, undef
}
func packagedStat(p V, key string, legacy float64) float64 {
	if missing(field(p, "packSheet")) {
		return legacy
	}
	return packModifier(p, key)
}
func historyBonus(p V, key string, old float64) float64 {
	if truth(field(field(p, "lp"), "luanquan")) {
		return packagedStat(p, key, old)
	}
	return packagedStat(p, key, 0)
}
func vulnerability(s, p, other V) float64 {
	if !missing(field(p, "packSheet")) {
		return contextualModifier(s, p, other, "damageTaken")
	}
	lp := field(p, "lp")
	if truth(field(lp, "luanquan")) && truth(field(lp, "weianLost")) {
		return 1
	}
	return 0
}
func responseCue(s, pid V, level int) V {
	p := field(field(s, "players"), pid)
	if !missing(field(p, "packSheet")) {
		sk, _ := packDefense(p, "sha")
		if !missing(sk) {
			return skillActivationCue(s, pid, str(field(sk, "id")))
		}
	}
	if level == 2 {
		return lanpingVoice(s, pid, "weian", "weian-2a", "weian-2b")
	}
	return lanpingVoice(s, pid, "weian", "weian-1a", "weian-1b")
}
