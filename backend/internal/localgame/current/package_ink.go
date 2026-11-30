package current

// Discard observers receive the actual number of ink cards in each seat's
// discarded batch. Previously discarded cards, normal uses and responses are excluded.
func packageInkDiscards(before, after V) V {
	if len(items(field(field(after, "packSubscriptions"), "ink.discarded"))) == 0 || field(before, "discard") == field(after, "discard") {
		return after
	}
	old := map[string]bool{}
	for _, card := range items(field(before, "discard")) {
		old[str(field(card, "id"))] = true
	}
	owners := map[string]int{}
	players := items(field(before, "players"))
	for i, p := range players {
		for _, zone := range []string{"hand", "buildings"} {
			for _, card := range items(field(p, zone)) {
				if truth(field(card, "ink")) {
					owners[str(field(card, "id"))] = i
				}
			}
		}
	}
	counts := make([]int, len(players))
	for _, card := range items(field(after, "discard")) {
		k := str(field(card, "id"))
		if i, ok := owners[k]; ok && !old[k] && truth(field(card, "ink")) {
			counts[i]++
		}
	}
	for i, n := range counts {
		if n > 0 {
			after = queuePackage(after, "ink.discarded", float64(i), object(pair{"count", float64(n)}))
		}
	}
	return after
}
