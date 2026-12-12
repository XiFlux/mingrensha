package current

// A frozen legacy roster has only mark-prey. Marks from the new package stay
// on the board after their owner dies, including during alliance retaliation.
func bianjianOwner(s V) V {
	for _, p := range items(field(s, "players")) {
		if !missing(field(field(field(p, "packSheet"), "capabilities"), prepareMarkPrey)) {
			return p
		}
	}
	return undef
}

func wangIgnoresArmor(s, source V) bool {
	return !missing(combatSkill(field(field(s, "players"), source), markedAssassination))
}

// The first target is pending; the rest occupy the front of effectQueue.
// Reserve the decision on each target before the first negation opens.
func offerBianjianBonus(s V, index, count int) V {
	if count == 0 || field(field(s, "pending"), "type") != "ansha" || missing(bianjianOwner(s)) {
		return s
	}
	source := field(field(s, "pending"), "source")
	user := field(field(s, "players"), source)
	for ; index < count; index++ {
		pd := wangPending(s, index)
		if field(pd, "type") != "ansha" || field(pd, "source") != source {
			break
		}
		target := field(pd, "target")
		p := field(field(s, "players"), target)
		offer := truth(field(p, "alive")) && truth(field(user, "alive")) && len(items(field(p, "jian"))) > 0
		if offer && truth(field(user, "isHuman")) {
			prompt := object(pair{"type", "jianbonus"}, pair{"source", source}, pair{"target", target},
				pair{"bianjianIndex", float64(index)}, pair{"bianjianCount", float64(count)})
			return object(spread{s}, pair{"phase", "skill"}, pair{"skillPrompt", prompt})
		}
		use := offer && !truth(hasAnshaEquipment(p, wangIgnoresArmor(s, source))) && !truth(aiAllied(s, source, target))
		s = commitBianjianBonus(s, pd, index, use)
	}
	return s
}

func wangPending(s V, index int) V {
	if index == 0 {
		return field(s, "pending")
	}
	return field(field(s, "effectQueue"), float64(index-1))
}

func answerBianjianBonus(s, prompt V, use bool) V {
	index := idx(field(prompt, "bianjianIndex"))
	pd := wangPending(s, index)
	s = object(spread{s}, pair{"phase", "resolving"})
	s = commitBianjianBonus(s, pd, index, use)
	return offerBianjianBonus(s, index+1, idx(field(prompt, "bianjianCount")))
}

func commitBianjianBonus(s, pd V, index int, use bool) V {
	target := field(pd, "target")
	bonus := 0.
	if use && len(items(field(field(field(s, "players"), target), "jian"))) > 0 {
		owner := bianjianOwner(s)
		s = skillActivationCue(s, field(owner, "id"), str(field(field(field(owner, "packSheet"), "capabilities"), prepareMarkPrey)))
		s = removeJian(s, target, field(pd, "source"))
		bonus = 1
	}
	pd = object(spread{pd}, pair{"bianjianBonus", bonus})
	if index == 0 {
		return object(spread{s}, pair{"pending", pd})
	}
	queue := array(spread{field(s, "effectQueue")})
	queue.values[index-1] = pd
	return object(spread{s}, pair{"effectQueue", queue})
}
