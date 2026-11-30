package current

// Emit only from committed rule branches. The activating seat may differ from
// the printed skill's owner, the recipient of its effect, and the current turn.
func skillActivationCue(state, actor V, skill string) V {
	return boardCue(state, object(pair{"kind", "skill-activation"}, pair{"pid", actor}, pair{"skill", skill}))
}
