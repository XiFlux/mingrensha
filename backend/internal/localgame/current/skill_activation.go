package current

// Emit only from committed rule branches. The activating seat may differ from
// the printed skill's owner, the recipient of its effect, and the current turn.
func skillActivationCue(state, actor V, skill string) V {
	return boardCue(state, skillActivationEvent(state, actor, skill))
}

func skillActivationEvent(state, actor V, skill string) V {
	p := field(field(state, "players"), actor)
	level := field(field(p, "packLevels"), skill)
	return object(pair{"kind", "skill-activation"}, pair{"pid", actor}, pair{"skill", skill}, pair{"level", level})
}
