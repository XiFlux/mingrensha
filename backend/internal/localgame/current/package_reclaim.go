package current

const (
	familiarDormant = "familiarDormant"
	familiarActive  = "familiarLevel"
)

// The two mutually exclusive marks share a counter. A dormant familiar starts
// at level one, and awakening changes the mark without incrementing its level.
func familiarLevel(p V) (int, bool) {
	marks := field(p, "packMarks")
	skill := field(field(field(p, "packSheet"), "capabilities"), phaseUseAwakening)
	level := number(packField(marks, packageMarkKey(p, skill, familiarActive), 0.))
	return max(1, int(level)), level > 0
}

func setFamiliarMark(p, skill V, level int, awake bool) V {
	marks := object(spread{field(p, "packMarks")})
	dormant, active := packageMarkKey(p, skill, familiarDormant), packageMarkKey(p, skill, familiarActive)
	delField(marks, dormant)
	delField(marks, active)
	if awake {
		setField(marks, active, float64(level))
	} else {
		setField(marks, dormant, float64(level))
	}
	return marks
}

func beginFamiliarPlay(s V) V {
	pid := field(s, "turn")
	if missing(combatSkill(field(field(s, "players"), pid), phaseUseAwakening)) {
		return s
	}
	return object(spread{s}, pair{"familiarPlayOwner", pid}, pair{"familiarPlayUses", 0.})
}

// Call at committed use sites only. Ordinary responses and legality previews
// use other paths even when the UI is showing the same card.
func countCommittedUse(s, actor V) V {
	s = recordPunishmentUse(s, actor)
	if field(s, "familiarPlayOwner") == actor {
		n := number(packField(s, "familiarPlayUses", 0.))
		s = object(spread{s}, pair{"familiarPlayUses", n + 1})
	}
	return s
}

func finishFamiliarPlay(s V) V {
	pid := field(s, "familiarPlayOwner")
	if missing(pid) {
		return s
	}
	uses := number(field(s, "familiarPlayUses"))
	s = object(spread{s}, pair{"familiarPlayOwner", undef}, pair{"familiarPlayUses", undef})
	p := field(field(s, "players"), pid)
	skill := combatSkill(p, phaseUseAwakening)
	level, awake := familiarLevel(p)
	if missing(skill) || !truth(field(p, "alive")) || uses < number(field(p, "hp")) || level >= 3 {
		return s
	}
	switch {
	case awake:
		level++
		s = pushLog(s, concat(nameOf(s, pid), " 的灵猫升至 ", level, " 级！"), "system")
	default:
		s = pushLog(s, concat(nameOf(s, pid), " 唤醒了灵猫！"), "system")
	}
	s = packagePlayer(s, pid, "packMarks", setFamiliarMark(p, skill, level, true))
	s = packagePlayer(s, pid, "hp", min(number(field(p, "maxHp")), number(field(p, "hp"))+1))
	return skillActivationCue(s, pid, str(skill))
}

func heldPhysicalCards(p V) []V {
	return items(array(spread{realHand(p)}, spread{equipList(p)}, spread{field(p, "buildings")}, spread{field(p, "jian")}))
}

func recordReclaimLosses(s, before, after V) V {
	if missing(combatSkill(before, turnLossReclaim)) || !truth(field(after, "alive")) ||
		(field(before, "hand") == field(after, "hand") && field(before, "equips") == field(after, "equips") &&
			field(before, "buildings") == field(after, "buildings") && field(before, "jian") == field(after, "jian")) {
		return s
	}
	all := field(s, "reclaimLosses")
	id := field(before, "id")
	old := field(all, id)
	kept := map[V]bool{}
	for _, c := range heldPhysicalCards(after) {
		kept[field(c, "id")] = true
	}
	lost := array(spread{old})
	for _, c := range heldPhysicalCards(before) {
		cid := field(c, "id")
		if !missing(cid) && !truth(field(c, "virtual")) && !kept[cid] && !truth(method(lost, "includes", cid)) {
			lost.values = append(lost.values, cid)
		}
	}
	if len(lost.values) == len(items(old)) {
		return s
	}
	return object(spread{s}, pair{"reclaimLosses", object(spread{all}, pair{id, lost})})
}

func publicPhysicalCard(s, id V) V {
	c := findPack(field(s, "discard"), id)
	if missing(c) || truth(field(c, "virtual")) {
		c = undef
		for _, entry := range items(field(s, "table")) {
			if face := field(entry, "card"); field(face, "id") == id && !truth(field(face, "virtual")) {
				c = face
				break
			}
		}
	}
	if missing(c) {
		return undef
	}
	if !missing(findPack(field(s, "deck"), id)) || !missing(findPack(field(s, "removedCards"), id)) {
		return undef
	}
	for _, p := range items(field(s, "players")) {
		for _, held := range heldPhysicalCards(p) {
			if field(held, "id") == id {
				return undef
			}
		}
	}
	return c
}

func withoutCard(cards, cid V) V {
	return method(cards, "filter", fn(func(args ...V) V { return field(argument(args, 0), "id") != cid }))
}

func takePublicCard(s, cid V) V {
	table := method(field(s, "table"), "filter", fn(func(args ...V) V {
		return field(field(argument(args, 0), "card"), "id") != cid
	}))
	return object(spread{s}, pair{"table", table}, pair{"discard", withoutCard(field(s, "discard"), cid)})
}

func retirePhysicalCard(s, card V) V {
	return object(spread{s}, pair{"removedCards", array(spread{field(s, "removedCards")}, card)})
}

func reclaimCanRetire(s V) bool {
	drawSupply := len(items(field(s, "deck"))) + len(items(field(s, "discard")))
	circulating, alive := drawSupply, 0
	for _, entry := range items(field(s, "table")) {
		if !truth(field(field(entry, "card"), "virtual")) {
			circulating++
		}
	}
	for _, p := range items(field(s, "players")) {
		if truth(field(p, "alive")) {
			alive++
			circulating += len(heldPhysicalCards(p))
		}
	}
	// Allow roughly two rounds of normal draws in the supply and keep enough
	// physical cards for a further cycle even when several seats hold full hands.
	return drawSupply >= 4*alive+4 && circulating > 10*alive+12
}

func botReclaimContributionValue(s, p, card V) float64 {
	if ownsMechanic(p, "hand-health-cap") && handHealthLimit(p) == 1 &&
		truth(findPack(realHand(p), field(card, "id"))) {
		return -1
	}
	return number(cheapness(p, card, s))
}

func botReclaimPrefersCard(s, p V) bool {
	if !reclaimCanRetire(s) {
		return false
	}
	minimum := 5.
	if number(field(p, "hp")) <= 2 {
		minimum = 3.
	}
	for _, c := range contributionCards(p) {
		if botReclaimContributionValue(s, p, c) >= minimum {
			return true
		}
	}
	return false
}

func botMayStartReclaim(s, frame, p V, options *list) bool {
	if number(field(p, "hp")) <= 1 && !botReclaimPrefersCard(s, p) {
		return false
	}
	if field(frame, "level") != 3. || reclaimCanRetire(s) {
		return true
	}
	for _, option := range options.values {
		if !cardDealsDamage(s, field(field(option, "card"), "kind")) {
			return true
		}
	}
	return false
}

func reclaimCardLabel(s, card V) V {
	suit := field(vSUIT_SYMBOL, field(card, "suit"))
	rank := field(card, "rank")
	return concat(cardLabel(card, s), " ", suit, packField(vRANK_TEXT, str(rank), rank))
}

func beginReclaimEnd(s V) V {
	if !hasReclaimLosses(s) {
		return finishPackageEnd(s)
	}
	owners := array()
	for _, id := range items(clockwise(s, field(s, "turn"))) {
		p := field(field(s, "players"), id)
		if _, awake := familiarLevel(p); awake && !missing(combatSkill(p, turnLossReclaim)) &&
			len(items(field(field(s, "reclaimLosses"), id))) > 0 {
			owners.values = append(owners.values, id)
		}
	}
	if len(owners.values) == 0 {
		return finishPackageEnd(s)
	}
	s = object(spread{s}, pair{"turnEnd", nil}, pair{"xuEndReturn", nil})
	return settlePackages(pushCombatFrame(s, object(pair{"kind", turnLossReclaim}, pair{"stage", "next"}, pair{"owners", owners})))
}

func reclaimCategory(s, c V) V {
	category := field(field(cardDefinitions(s), field(c, "kind")), "type")
	switch category {
	case "基本牌", "锦囊牌", "装备牌":
		return category
	}
	return undef
}

func packageCardFace(c V) V {
	return object(pair{"id", field(c, "id")}, pair{"kind", field(c, "kind")},
		pair{"suit", field(c, "suit")}, pair{"rank", field(c, "rank")})
}

func reclaimCardOptions(s, frame V) (*list, int) {
	out := array()
	categories := map[V]bool{}
	for _, id := range items(field(frame, "candidates")) {
		c := publicPhysicalCard(s, id)
		category := reclaimCategory(s, c)
		if missing(category) || truth(method(field(frame, "categories"), "includes", category)) {
			continue
		}
		categories[category] = true
		out.values = append(out.values, object(pair{"id", id}, pair{"label", reclaimCardLabel(s, c)},
			pair{"card", packageCardFace(c)}, pair{"category", category}))
	}
	return out, len(categories)
}

func contributionCards(p V) []V {
	return items(array(spread{realHand(p)}, spread{equipList(p)}))
}

func findContribution(p, id V) V {
	for _, c := range contributionCards(p) {
		if field(c, "id") == id {
			return c
		}
	}
	return undef
}

func contributionOptions(s, p V) V {
	out := array()
	for i, c := range items(realHand(p)) {
		id := field(c, "id")
		if truth(inkHidden(s, field(p, "id"), c)) {
			out.values = append(out.values, object(pair{"id", id}, pair{"label", concat("墨水牌 · 手牌第 ", i+1, " 张")},
				pair{"hidden", true}, pair{"zone", "手牌"}))
			continue
		}
		out.values = append(out.values, object(pair{"id", id}, pair{"label", reclaimCardLabel(s, c)},
			pair{"card", packageCardFace(c)}, pair{"zone", "手牌"}))
	}
	for _, c := range items(equipList(p)) {
		out.values = append(out.values, object(pair{"id", field(c, "id")}, pair{"label", reclaimCardLabel(s, c)},
			pair{"card", packageCardFace(c)}, pair{"zone", "装备区"}))
	}
	return out
}

func stepReclaim(s, frame V) V {
	stage, owner := field(frame, "stage"), field(frame, "owner")
	p := field(field(s, "players"), owner)
	if stage != "batch" && !truth(field(p, "alive")) {
		stage = "next"
	}
	switch stage {
	case "next":
		owners := items(field(frame, "owners"))
		if len(owners) == 0 {
			return finishPackageEnd(popCombatFrame(s))
		}
		owner = owners[0]
		p = field(field(s, "players"), owner)
		level, awake := familiarLevel(p)
		skill := combatSkill(p, turnLossReclaim)
		frame = object(pair{"kind", turnLossReclaim}, pair{"stage", "pick"}, pair{"owners", array(owners[1:]...)},
			pair{"owner", owner}, pair{"skill", skill}, pair{"level", float64(level)},
			pair{"candidates", field(field(s, "reclaimLosses"), owner)}, pair{"selectedCards", array()}, pair{"batch", array()})
		options, categories := reclaimCardOptions(s, frame)
		if !truth(field(p, "alive")) || !awake || missing(skill) || categories == 0 ||
			(!truth(field(p, "isHuman")) && !botMayStartReclaim(s, frame, p, options)) {
			setField(frame, "stage", "next")
		} else {
			s = skillActivationCue(s, owner, str(skill))
		}
		return updateCombatFrame(s, frame)
	case "pick":
		options, categories := reclaimCardOptions(s, frame)
		level := idx(field(frame, "level"))
		selected := len(items(field(frame, "categories")))
		if categories == 0 || selected >= level {
			return updateCombatFrame(s, object(spread{frame}, pair{"stage", "batch"}))
		}
		if !missing(field(frame, "selectedCards")) {
			return openCombatPrompt(s, frame, object(pair{"title", "灵猫展示了本回合失去的牌"}, pair{"kind", "option"},
				pair{"options", options}, pair{"max", float64(min(level, categories))}, pair{"distinctCategory", true}))
		}
		// A saved game may already be in the middle of the older sequential choice.
		title := "灵猫展示了本回合失去的牌"
		if selected > 0 {
			title = "灵猫示意可再择不同类型"
		}
		return openCombatChoice(s, frame, "option", title, options, selected > 0)
	case "cost", "contribute":
		if legacyReclaimPaid(frame) {
			return collectReclaim(s, frame)
		}
		if stage == "contribute" {
			if len(contributionCards(p)) > 0 {
				return openCombatChoice(s, frame, "option", "挑选一张牌献给灵猫", contributionOptions(s, p), false)
			}
			frame = object(spread{frame}, pair{"stage", "cost"})
			s = updateCombatFrame(s, frame)
		}
		options := array(object(pair{"id", "hp"}, pair{"label", "失去 1 点体力"}))
		if len(contributionCards(p)) > 0 {
			options.values = append(options.values, object(pair{"id", "card"}, pair{"label", "向灵猫贡献一张手牌或装备"}))
		}
		return openCombatChoice(s, frame, "option", "灵猫伸爪索要报酬", options, false)
	case "paid":
		return collectReclaim(s, frame)
	case "batch":
		if cards := items(field(frame, "batch")); len(cards) != 0 {
			frame = object(spread{frame}, pair{"batch", array(cards[1:]...)}, pair{"usedDamage", true})
			return playPublicDamageCard(updateCombatFrame(s, frame), owner, cards[0], field(frame, "skill"))
		}
		s = updateCombatFrame(s, object(spread{frame}, pair{"stage", "next"}))
		if truth(field(frame, "usedDamage")) && truth(field(p, "alive")) {
			s = reduceReclaimMaxHP(s, owner, p)
		}
		return s
	}
	return s
}

func validReclaimAnswer(s, frame, choices V) bool {
	if field(frame, "stage") != "pick" {
		return true
	}
	categories := map[V]bool{}
	for _, category := range items(field(frame, "categories")) {
		categories[category] = true
	}
	ids := items(choices)
	for _, id := range ids {
		if !truth(method(field(frame, "candidates"), "includes", id)) {
			return false
		}
		category := reclaimCategory(s, publicPhysicalCard(s, id))
		if missing(category) || categories[category] {
			return false
		}
		categories[category] = true
	}
	return len(categories) <= idx(field(frame, "level"))
}

func legacyReclaimPaid(frame V) bool {
	return missing(field(frame, "selectedCards")) && len(items(field(frame, "categories"))) > 1
}

func answerReclaim(s, frame, choices V) V {
	owner := field(frame, "owner")
	stage := field(frame, "stage")
	option := field(choices, 0)
	// An old snapshot can already have a later payment prompt open.
	if (stage == "cost" || stage == "contribute") && legacyReclaimPaid(frame) {
		return updateCombatFrame(s, object(spread{frame}, pair{"stage", "paid"}))
	}
	switch stage {
	case "pick":
		if missing(option) {
			return updateCombatFrame(s, object(spread{frame}, pair{"stage", "batch"}))
		}
		if !missing(field(frame, "selectedCards")) {
			return updateCombatFrame(s, object(spread{frame}, pair{"stage", "cost"}, pair{"selectedCards", choices}))
		}
		category := reclaimCategory(s, publicPhysicalCard(s, option))
		return updateCombatFrame(s, object(spread{frame}, pair{"stage", "cost"}, pair{"selected", option},
			pair{"categories", array(spread{field(frame, "categories")}, category)}))
	case "cost":
		if option == "card" {
			return updateCombatFrame(s, object(spread{frame}, pair{"stage", "contribute"}))
		}
		s = updateCombatFrame(s, object(spread{frame}, pair{"stage", "paid"}))
		p := field(field(s, "players"), owner)
		hp := number(field(p, "hp")) - 1
		s = packagePlayer(s, owner, "hp", hp)
		s = healthLossFx(s, owner, 1., "cost", undef)
		s = pushLog(s, concat(nameOf(s, owner), " 以 1 点体力回应了灵猫。"), "hurt")
		if hp <= 0 {
			return processDying(object(spread{s}, pair{"dying", object(pair{"victim", owner}, pair{"source", nil},
				pair{"hpLossOnly", true}, pair{"queue", clockwise(s, owner)})}, pair{"phase", "dying"}))
		}
	case "contribute":
		p := field(field(s, "players"), owner)
		card := findContribution(p, option)
		if missing(card) {
			return updateCombatFrame(s, object(spread{frame}, pair{"stage", "cost"}))
		}
		area := "hand"
		for _, slot := range items(vEQUIP_AREAS) {
			if field(field(field(p, "equips"), slot), "id") == option {
				area = str(slot)
				break
			}
		}
		if area == "hand" {
			s = packagePlayer(s, owner, "hand", withoutCard(field(p, "hand"), option))
		} else {
			s = packagePlayer(s, owner, "equips", object(spread{field(p, "equips")}, pair{area, undef}))
		}
		s = retirePhysicalCard(s, card)
		s = queuePackage(s, "cards.lost", owner, object(pair{"count", 1.}, pair{"area", area}))
		s = pushLog(s, concat(nameOf(s, owner), " 向灵猫贡献了一张牌，被灵猫叼入灵界。"), "system")
		return updateCombatFrame(s, object(spread{frame}, pair{"stage", "paid"}))
	}
	return s
}

func collectReclaim(s, frame V) V {
	cid := field(frame, "selected")
	if selected := field(frame, "selectedCards"); !missing(selected) {
		ids := items(selected)
		if len(ids) == 0 {
			return updateCombatFrame(s, object(spread{frame}, pair{"stage", "batch"}))
		}
		cid = ids[0]
		frame = object(spread{frame}, pair{"stage", "paid"}, pair{"selectedCards", array(ids[1:]...)})
	} else {
		frame = object(spread{frame}, pair{"stage", "pick"}, pair{"selected", undef}, pair{"candidates",
			method(field(frame, "candidates"), "filter", fn(func(args ...V) V { return argument(args, 0) != cid }))})
	}
	card := publicPhysicalCard(s, cid)
	owner := field(frame, "owner")
	if missing(card) {
		return updateCombatFrame(s, frame)
	}
	s = takePublicCard(s, cid)
	if field(frame, "level") == 3. && cardDealsDamage(s, field(card, "kind")) {
		s = retirePhysicalCard(s, card)
		setField(frame, "batch", array(spread{field(frame, "batch")}, card))
		return updateCombatFrame(s, frame)
	}
	s = receiveCards(updateCombatFrame(s, frame), owner, array(card))
	s = pushLog(s, concat("灵猫将", cardLabel(card, s), "衔还给了 ", nameOf(s, owner), "。"), "system")
	return settleCai(s)
}

func reduceReclaimMaxHP(s, owner, p V) V {
	if ownsMechanic(p, "hand-health-cap") {
		return s
	}
	cap := max(0, number(field(p, "maxHp"))-1)
	s = updatePlayer(s, owner, fn(func(args ...V) V {
		return object(spread{argument(args, 0)}, pair{"maxHp", cap}, pair{"hp", min(cap, number(field(p, "hp")))})
	}))
	s = pushLog(s, concat("灵猫倾力一击，", nameOf(s, owner), " 减 1 点体力上限。"), "hurt")
	if cap == 0 {
		return kill(s, owner, nil)
	}
	return s
}

// The retired physical card stays out of all recycle paths. Its virtual table
// face drives the normal response and animation UI for this one use.
func playPublicDamageCard(s, owner, card, skill V) V {
	kind := field(card, "kind")
	targets := clockwise(s, owner)
	first := field(targets, 0)
	effect := cardEffect(s, kind)
	pending := object(pair{"type", "ansha"}, pair{"source", owner}, pair{"target", first}, pair{"multiTarget", true})
	switch field(effect, "use") {
	case "attack":
		p := field(field(s, "players"), owner)
		drunk := number(packField(p, "drunk", 0.))
		s = packagePlayer(s, owner, "drunk", 0.)
		setField(pending, "type", "sha")
		setField(pending, "dmg", number(field(effect, "amount"))+drunk)
		setField(pending, "black", !truth(isRed(field(card, "suit"))))
	case "duel":
		setField(pending, "type", "duel")
		setField(pending, "cur", first)
	case "areaResponse":
		setField(pending, "type", "aoe")
		setField(pending, "kind", kind)
		setField(pending, "queue", targets)
		delField(pending, "target")
	}
	setField(pending, "cardKind", kind)
	s, receipt := designatePunishment(s, pending, kind, targets)
	tail := array()
	if field(receipt, "type") != "aoe" {
		for _, target := range items(targets)[1:] {
			next := object(spread{receipt}, pair{"target", target})
			if field(receipt, "type") == "duel" {
				setField(next, "cur", target)
			}
			tail.values = append(tail.values, next)
		}
	}
	seq := field(s, "seq")
	face := object(spread{card}, pair{"id", concat("combat-", seq)}, pair{"virtual", true}, pair{"ink", false})
	sk := findPack(field(field(field(field(s, "players"), owner), "packSheet"), "skills"), skill)
	title := packField(sk, "name", "技能")
	s = pushLog(s, concat(nameOf(s, owner), " 发动【", title, "】，灵猫扑向全场挥出", cardLabel(card, s), "！"))
	s = countCommittedUse(s, owner)
	s = recordCardActivity(s, owner, kind, targets)
	s = maybeKaige(object(spread{s},
		pair{"phase", "resolving"}, pair{"pending", receipt}, pair{"effectQueue", tail},
		pair{"table", array(spread{field(s, "table")}, object(pair{"card", face}, pair{"from", owner},
			pair{"seq", seq}, pair{"note", "灵猫 → 全场"}))},
		pair{"aim", object(pair{"source", owner}, pair{"target", first}, pair{"targets", targets}, pair{"key", seq})},
		pair{"seq", number(field(s, "seq")) + 1}))
	return s
}

func hasReclaimLosses(s V) bool {
	losses, ok := field(s, "reclaimLosses").(*record)
	return ok && len(losses.keys) > 0
}
