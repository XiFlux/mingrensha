package current

func skillVoiceCue(state V, pid V, key string) V {
	return boardCue(state, object(pair{"kind", "skill-voice"}, pair{"pid", pid}, pair{"key", key}))
}

// Selecting a take must not advance the deck or AI random stream.
func jiangTake(skill string, ordinal int) string {
	if ordinal%2 != 0 {
		return "jiang/" + skill + "-1"
	}
	return "jiang/" + skill + "-2"
}

func aftermathVoice(state, source V) V {
	for _, p := range items(field(state, "players")) {
		if truth(field(p, "alive")) && truth(field(p, "yuhuo")) {
			return skillVoiceCue(state, source, "jiang/yuhuo")
		}
	}
	return state
}

func healthLossFx(state, pid, amount V, cause string, event V) V {
	id := field(state, "seq")
	if missing(event) || event == nil {
		event = id
	}
	history := items(field(state, "healthLossCues"))
	if len(history) > 31 {
		history = history[len(history)-31:]
	}
	cue := object(pair{"id", id}, pair{"event", event}, pair{"pid", pid}, pair{"amount", amount}, pair{"cause", cause})
	return object(spread{state}, pair{"seq", number(id) + 1},
		pair{"hurt", object(pair{"playerId", pid}, pair{"key", id}, pair{"amount", amount})},
		pair{"healthLossCues", array(spread{array(history...)}, cue)})
}
