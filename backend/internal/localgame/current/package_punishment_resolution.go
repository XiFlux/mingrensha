package current

const punishmentTargeting = "punishment-targeting"

func activePunishmentMechanic(s, seat V, capability string) bool {
	p := field(field(s, "players"), seat)
	skill := field(field(field(p, "packSheet"), "capabilities"), capability)
	return !missing(skill) && ownsMechanic(p, capability) && !truth(field(field(p, "packSuspended"), skill))
}

func punishmentMarked(s, owner, target V) bool {
	for k := 1; k <= 3; k++ {
		if punishmentLevel(s, owner, target, k) > 0 {
			return true
		}
	}
	return false
}

func punishmentBlocks(s, owner, target, kind V) bool {
	return activePunishmentMechanic(s, owner, punishmentTargeting) && cardDealsDamage(s, kind) && !punishmentMarked(s, owner, target)
}

func punishmentSkipsDistance(s, owner, target V) bool {
	return activePunishmentMechanic(s, owner, punishmentTargeting) && punishmentMarked(s, owner, target)
}

// Settle once, on final designation, before any target gets a negation/response
// window. Only the card's own pending effects retain its target receipts.
func designatePunishment(s, pd, kind, targets V) (V, V) {
	source := field(pd, "source")
	if !activePunishmentMechanic(s, source, punishmentRecord) {
		return s, pd
	}
	receipts := object()
	announced := false
	for _, target := range items(targets) {
		if source == target || !truth(field(field(field(s, "players"), target), "alive")) || !missing(field(receipts, target)) {
			continue
		}
		n := punishmentLevel(s, source, target, 2)
		setField(receipts, target, n > 0)
		if n > 0 {
			if !announced {
				s = skillActivationCue(s, source, str(punishmentSkill(field(field(s, "players"), source))))
				announced = true
			}
			s = clearPunishment(s, source, target, 2)
			var dropped V
			s, dropped = moveSelectedPackageCards(s, target, target, "discard", true, func(card V) bool {
				if n == 0 || !truth(card) || truth(field(card, "virtual")) {
					return false
				}
				n--
				return true
			})
			s = pushLog(s, concat(nameOf(s, source), " 对 ", nameOf(s, target), " 结算罚2，弃置 ", dropped, " 张牌。"), "system")
		}
	}
	if len(receipts.keys) > 0 && cardDealsDamage(s, kind) {
		pd = object(spread{pd}, pair{"punishmentTargets", receipts})
	}
	return s, pd
}

// Resolve the multi-target card locally, not via a shared last-used-card slot:
// effectQueue, dodge, duel reversal, negation and rescue may nest unrelated uses.
func punishmentHit(s, pending, source, target V) V {
	if source != field(pending, "source") || source == target {
		return nil
	}
	settledTwo := field(field(pending, "punishmentTargets"), target)
	if missing(settledTwo) || !activePunishmentMechanic(s, source, punishmentRecord) {
		return nil
	}
	layers := punishmentLevel(s, source, target, 1)
	if layers <= 0 {
		return nil
	}
	return object(pair{"source", source}, pair{"target", target}, pair{"layers", float64(layers)}, pair{"settledTwo", settledTwo})
}

// Called after armor or HP takes damage. A fully prevented hit keeps penalty 1;
// penalty 3 cannot borrow a penalty-2 receipt from another card or target.
func finishPunishmentHit(s, hit V) V {
	if !truth(hit) {
		return s
	}
	source, target := field(hit, "source"), field(hit, "target")
	s = clearPunishment(s, source, target, 1)
	if !truth(field(hit, "settledTwo")) {
		return skillActivationCue(s, source, str(punishmentSkill(field(field(s, "players"), source))))
	}
	layers := punishmentLevel(s, source, target, 3)
	if layers == 0 {
		return s
	}
	s = clearPunishment(s, source, target, 3)
	bonus := object(spread{field(s, "punishmentUseBonus")}, pair{source, punishmentQuota(s, source) + float64(layers)})
	s = object(spread{s}, pair{"punishmentUseBonus", bonus})
	return pushLog(s, concat(nameOf(s, source), " 结算罚3，本回合【酒】和【杀】的使用上限各增加 ", float64(layers), "。"), "system")
}

func punishmentQuota(s, source V) float64 {
	return number(packField(field(s, "punishmentUseBonus"), str(source), 0.))
}

func wineUses(p V) float64 {
	if !truth(field(p, "jiuUsed")) {
		return 0
	}
	return number(packField(p, "jiuTimes", 1.)) // older saved games only have jiuUsed
}
