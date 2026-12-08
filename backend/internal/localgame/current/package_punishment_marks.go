package current

import "strconv"

const punishmentRecord = "punishment-record"

// The physical seat is part of the public mark key: two copies of the same
// character never spend each other's marks.
func punishmentSkill(p V) V {
	return field(field(field(p, "packSheet"), "capabilities"), punishmentRecord)
}

func punishmentKey(p V, kind int) string {
	return str(field(p, "charId")) + "/" + str(field(p, "id")) + "/" + str(punishmentSkill(p)) + "/penalty" + strconv.Itoa(kind)
}

func punishmentLevel(s, owner, target V, kind int) int {
	p := field(field(s, "players"), owner)
	if kind < 1 || kind > 3 || owner == target || missing(punishmentSkill(p)) {
		return 0
	}
	marks := field(field(field(s, "players"), target), "packMarks")
	return int(number(packField(marks, punishmentKey(p, kind), 0.)))
}

func setPunishmentLevel(s, owner, target V, kind, layers int) V {
	p, t := field(field(s, "players"), owner), field(field(s, "players"), target)
	if kind < 1 || kind > 3 || owner == target || missing(t) || missing(punishmentSkill(p)) {
		return s
	}
	layers = max(0, min(layers, int(number(field(p, "hp")))))
	key, old := punishmentKey(p, kind), field(t, "packMarks")
	if number(packField(old, key, 0.)) == float64(layers) {
		return s
	}
	marks := object(spread{old})
	if layers == 0 {
		delField(marks, key)
	} else {
		setField(marks, key, float64(layers))
	}
	return packagePlayer(s, target, "packMarks", marks)
}

func clearPunishment(s, owner, target V, kind int) V {
	return setPunishmentLevel(s, owner, target, kind, 0)
}

// Clamp stored layers, not just the displayed count: healing must not resurrect them.
func clampPunishment(s, owner V) V {
	p := field(field(s, "players"), owner)
	if missing(punishmentSkill(p)) {
		return s
	}
	cap := max(0, int(number(field(p, "hp"))))
	for _, target := range items(field(s, "players")) {
		id := field(target, "id")
		for kind := 1; kind <= 3; kind++ {
			if punishmentLevel(s, owner, id, kind) > cap {
				s = setPunishmentLevel(s, owner, id, kind, cap)
			}
		}
	}
	return s
}

func addPunishment(s, actor V, kind int) V {
	if !truth(field(field(field(s, "players"), actor), "alive")) {
		return s
	}
	for _, owner := range items(field(s, "players")) {
		id, skill := field(owner, "id"), punishmentSkill(owner)
		if actor == id || missing(skill) || !truth(field(owner, "alive")) || !ownsMechanic(owner, punishmentRecord) || truth(field(field(owner, "packSuspended"), skill)) {
			continue
		}
		s = setPunishmentLevel(s, id, actor, kind, punishmentLevel(s, id, actor, kind)+1)
	}
	return s
}

func hasPunishmentRecorder(s V) bool {
	for _, p := range items(field(s, "players")) {
		if !missing(punishmentSkill(p)) {
			return true
		}
	}
	return false
}

// Every real turn gets an independent use counter for each actor. Extra uses
// count for the actor, but a temporary legality view (e.g. 慨歌) starts no turn.
func beginPunishmentTurn(s V) V {
	if !hasPunishmentRecorder(s) {
		return s
	}
	return object(spread{s}, pair{"punishmentTurn", object()})
}

func recordPunishmentUse(s, actor V) V {
	turn := field(s, "punishmentTurn")
	if missing(turn) {
		s = beginPunishmentTurn(s)
		turn = field(s, "punishmentTurn")
	}
	if missing(turn) {
		return s
	}
	uses := number(packField(turn, str(actor), 0.)) + 1
	s = object(spread{s}, pair{"punishmentTurn", object(spread{turn}, pair{actor, uses})})
	if uses > number(field(field(field(s, "players"), actor), "hp")) {
		s = addPunishment(s, actor, 3)
	}
	return s
}
