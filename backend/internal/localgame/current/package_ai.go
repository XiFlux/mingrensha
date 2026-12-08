package current

import "sort"

// Rank only options the decision owner actually sees. Scoring never consults
// another seat's hand, a hidden role or the order of cards in the deck.
func rankPackageOptions(s, f, step, pr V) V {
	options := append([]V(nil), items(field(pr, "options"))...)
	owner := field(pr, "source")
	p := field(field(s, "players"), owner)
	policy := field(step, "ai")
	strategy := field(policy, "strategy")
	score := func(o V) float64 {
		id := field(o, "id")
		switch strategy {
		case "own-suit":
			var count float64
			for _, zone := range []V{realHand(p), equipList(p)} {
				for _, c := range items(zone) {
					if field(c, "suit") == id && (!truth(field(c, "ink")) || !truth(inkHidden(s, owner, c))) {
						count++
					}
				}
			}
			return count
		case "low-cost", "discard-cost":
			for _, c := range items(realHand(p)) {
				if field(c, "id") == id {
					if truth(inkHidden(s, owner, c)) {
						return 0
					}
					return number(cheapness(p, c, s))
				}
			}
			return 0
		case "ally", "opponent":
			target := seatValue(id)
			other := field(field(s, "players"), target)
			ally := false
			if truth(field(p, "team")) {
				ally = field(other, "team") == field(p, "team")
			} else if truth(field(other, "roleOpen")) {
				ally = truth(isAlly(field(p, "role"), field(other, "role")))
			}
			x := 0.
			if ally {
				x = 10
			}
			if strategy == "opponent" {
				x = 10 - x
			}
			return x + 1/(1+number(field(other, "hp")))
		case "preference":
			for i, v := range items(field(policy, "order")) {
				if id == v {
					return float64(32 - i)
				}
			}
		}
		return 0
	}
	sort.SliceStable(options, func(i, j int) bool { return score(options[i]) > score(options[j]) })
	if truth(field(pr, "optional")) {
		pass := strategy == nil || missing(strategy)
		if strategy == "own-suit" || strategy == "ally" {
			pass = len(options) == 0 || score(options[0]) < 1
		}
		if strategy == "low-cost" {
			pass = true
			for _, other := range items(field(s, "players")) {
				if !truth(field(other, "alive")) || field(other, "id") == owner {
					continue
				}
				if (truth(field(p, "team")) && field(other, "team") == field(p, "team")) || (truth(field(other, "roleOpen")) && truth(isAlly(field(p, "role"), field(other, "role")))) {
					pass = false
					break
				}
			}
		}
		if pass {
			return packageDefault(pr)
		}
	}
	ids := array()
	n := idx(field(pr, "min"))
	for i, o := range options {
		if i >= n {
			break
		}
		ids.values = append(ids.values, field(o, "id"))
	}
	return object(pair{"type", "PACKAGE_CHOOSE"}, pair{"windowId", field(pr, "windowId")}, pair{"choices", ids})
}
