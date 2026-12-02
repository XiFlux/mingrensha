package current

import "fmt"

func packCardRule(p, card V, key string) float64 {
	var result float64
	for _, sk := range items(field(field(p, "packSheet"), "skills")) {
		if !packSkillActive(p, sk) {
			continue
		}
		for _, r := range items(field(field(sk, "program"), "targetRules")) {
			if field(r, "card") != card {
				continue
			}
			v := field(r, key)
			if v == true {
				result++
			} else if !missing(v) {
				result += number(v)
			}
		}
	}
	return result
}
func packOpeningCards(p V) V {
	out := array()
	if truth(field(p, "skillsDisabled")) {
		return out
	}
	for _, sk := range items(field(field(p, "packSheet"), "skills")) {
		if !packSkillActive(p, sk) {
			continue
		}
		for i, c := range items(field(field(sk, "program"), "deckAdditions")) {
			out.values = append(out.values, object(pair{"id", fmt.Sprintf("%s-%s-%d", field(sk, "id"), str(field(p, "id")), i)}, pair{"kind", field(c, "kind")}, pair{"suit", field(c, "suit")}, pair{"rank", field(c, "rank")}))
		}
	}
	return out
}
func noteOpeningAdditions(s, p V, count int) V {
	owner := field(p, "id")
	announce := func(id, name string, n int) {
		s = skillActivationCue(s, owner, id)
		s = pushLog(s, concat(nameOf(s, owner), " 发动【", name, "】，将 ", float64(n), " 张牌洗入牌堆。"), "system")
	}
	if missing(field(p, "packSheet")) {
		announce("anliu", "暗流", count)
		return s
	}
	for _, sk := range items(field(field(p, "packSheet"), "skills")) {
		n := len(items(field(field(sk, "program"), "deckAdditions")))
		if n > 0 && packSkillActive(p, sk) {
			announce(str(field(sk, "id")), str(field(sk, "name")), n)
		}
	}
	return s
}

func canUseZone(p V, zone string) bool {
	if zone == "buildings" && ownsMechanic(p, "use-buildings") {
		return true
	}
	for _, sk := range items(field(field(p, "packSheet"), "skills")) {
		if packSkillActive(p, sk) && truth(method(packField(field(sk, "program"), "usableZones", array()), "includes", zone)) {
			return true
		}
	}
	return false
}
