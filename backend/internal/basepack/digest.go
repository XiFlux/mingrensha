package basepack

import "encoding/json"

// GameplayData retains fields used by rules and excludes localized names, media
// and descriptions. Unknown fields remain in the digest for forward compatibility.
func GameplayData(raw json.RawMessage) (map[string]any, error) {
	var pack map[string]any
	if err := json.Unmarshal(Freeze(raw), &pack); err != nil {
		return nil, err
	}
	delete(pack, "version")
	delete(pack, "ranks")
	removeFields := func(row map[string]any, names ...string) {
		for _, name := range names {
			delete(row, name)
		}
	}
	for section, fields := range map[string][]string{
		"cards": {"name", "text", "artwork", "voices", "rules"},
		"modes": {"name", "caption", "hook", "goal", "order", "keyRule", "cast", "rules"},
		"roles": {"name", "classic", "goal"},
	} {
		rows, _ := pack[section].(map[string]any)
		for _, v := range rows {
			row, _ := v.(map[string]any)
			removeFields(row, fields...)
		}
	}
	// Team and suit keys participate in eligibility checks; their labels do not.
	for _, k := range []string{"teams", "suitSymbols", "suitNames"} {
		labels, _ := pack[k].(map[string]any)
		for id := range labels {
			labels[id] = true
		}
	}
	victories, _ := pack["victories"].(map[string]any)
	for _, block := range victories {
		results, _ := block.([]any)
		for _, v := range results {
			row, _ := v.(map[string]any)
			removeFields(row, "title", "detail")
		}
	}
	return pack, nil
}
