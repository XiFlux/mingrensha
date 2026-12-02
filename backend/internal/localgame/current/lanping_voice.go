package current

// Emit one activation, then reuse the last voice cue to alternate performances without advancing game RNG.
func lanpingVoice(state, pid V, skill, first, second string) V {
	state = skillActivationCue(state, pid, skill)
	if !missing(field(field(field(state, "players"), pid), "packSheet")) {
		return state
	}
	first, second = "lanping/"+first, "lanping/"+second
	history := items(field(state, "boardCues"))
	for i := len(history) - 1; i >= 0; i-- {
		cue := history[i]
		if field(cue, "kind") != "skill-voice" || field(cue, "pid") != pid {
			continue
		}
		switch field(cue, "key") {
		case first:
			return skillVoiceCue(state, pid, second)
		case second:
			return skillVoiceCue(state, pid, first)
		}
	}
	// A once-per-game awakening can still use either take across different games.
	if int(number(field(state, "seq")))%2 != 0 {
		return skillVoiceCue(state, pid, second)
	}
	return skillVoiceCue(state, pid, first)
}

func xiguActive(player V) bool {
	lp := field(player, "lp")
	if !missing(field(player, "packSheet")) {
		return !missing(packageExclusion(player, "nanman"))
	}
	return truth(field(lp, "xigu")) && !truth(field(lp, "awakened")) && !truth(field(player, "skillsDisabled"))
}

func xiguVoices(state, source, kind V) V {
	if kind != "nanman" && kind != "wanjian" {
		return state
	}
	for _, player := range items(field(state, "players")) {
		pid := field(player, "id")
		if pid == source || !truth(field(player, "alive")) || !excludesCard(player, kind) {
			continue
		}
		if !truth(fudiBlocked(state, source, pid, kind)) {
			if sk := packageExclusion(player, kind); !missing(sk) {
				state = skillActivationCue(state, pid, str(field(sk, "id")))
			} else {
				state = lanpingVoice(state, pid, "xigu", "xigu-1", "xigu-2")
			}
		}
	}
	return state
}
