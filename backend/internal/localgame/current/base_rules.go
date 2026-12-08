package current

import (
	"bytes"
	"encoding/json"
	"reflect"
	"strings"

	"mingrensha/backend/internal/basepack"
)

func FreezeBaseRules(raw json.RawMessage) json.RawMessage { return basepack.Freeze(raw) }
func ValidateBaseRules(raw json.RawMessage) error         { return basepack.Validate(raw) }

var standardBase = func() V {
	raw := FreezeBaseRules(nil)
	if err := ValidateBaseRules(raw); err != nil {
		panic(err)
	}
	value, err := readValue(json.NewDecoder(bytes.NewReader(raw)))
	if err != nil {
		panic(err)
	}
	return value
}()

func baseForConfig(config V) V {
	if base := field(config, "baseRules"); truth(base) {
		return base
	}
	return standardBase
}

func modeProfile(base, mode V) V { return field(field(base, "profiles"), mode) }

// Card images and guide text belong to the release. Save only the fields used
// for names, equipment checks and legal choices in a nonstandard ruleset.
func gameplayCards(base V) V {
	cards := field(base, "cards").(*record)
	out := object()
	for _, kind := range cards.keys {
		def := cards.data[kind]
		info := object(pair{"name", field(def, "name")}, pair{"type", field(def, "type")},
			pair{"needsTarget", truth(field(field(field(base, "effects"), kind), "needsTarget"))})
		if equip := field(def, "equip"); truth(equip) {
			setField(info, "equip", equip)
		}
		setField(out, kind, info)
	}
	return out
}

var standardGameplayCards = gameplayCards(standardBase)

func cardDefinitions(state V) V {
	if defs := field(field(state, "baseMode"), "cards"); truth(defs) {
		return defs
	}
	return standardGameplayCards
}

// Only the active mode's small runtime fields go in the match. The ordered deck
// recipe belongs to the release; the live match already owns its shuffled cards.
func frozenMode(base, mode V) V {
	profile := modeProfile(base, mode)
	out := object(pair{"family", field(profile, "family")}, pair{"balance", field(field(base, "balance"), mode)},
		pair{"teams", field(base, "teams")}, pair{"effects", field(base, "effects")}, pair{"victories", field(field(base, "victories"), field(profile, "victory"))})
	if base != standardBase {
		cards := gameplayCards(base)
		if !reflect.DeepEqual(plain(cards), plain(standardGameplayCards)) {
			setField(out, "cards", cards)
		}
	}
	return out
}

// Store public counts only: even a reconnecting client must not learn seat assignments.
// Earlier versions always dealt the standard distribution and did not save counts.
func identityCounts(roles V) map[string]int {
	counts := make(map[string]int)
	for _, role := range items(roles) {
		counts[str(role)]++
	}
	return counts
}

func publicRoleCounts(state V) map[string]int {
	if saved, ok := field(field(state, "baseMode"), "roleCounts").(*record); ok {
		counts := make(map[string]int, len(saved.keys))
		for _, role := range saved.keys {
			counts[role] = idx(saved.data[role])
		}
		return counts
	}
	return identityCounts(field(modeProfile(standardBase, field(state, "mode")), "roles"))
}

func modeSetting(state V, key string) V {
	if actual := field(state, "baseMode"); truth(actual) {
		return field(actual, key)
	}
	return field(frozenMode(standardBase, field(state, "mode")), key)
}
func cardEffect(state, kind V) V {
	effects := modeSetting(state, "effects")
	if !truth(effects) {
		effects = field(standardBase, "effects")
	}
	return field(effects, kind)
}
func effectAmount(state, pending V, defaultKind V) V {
	return field(cardEffect(state, coalesce(field(pending, "cardKind"), func() V { return defaultKind })), "amount")
}

func cardDealsDamage(state, kind V) bool {
	switch field(cardEffect(state, kind), "use") {
	case "attack", "duel", "assassination", "areaResponse":
		return true
	}
	return false
}
func pendingEffect(state, pending V) V {
	return cardEffect(state, coalesce(field(pending, "cardKind"), func() V { return field(pending, "type") }))
}
func profileTeam(profile, seat V) V {
	return field(field(profile, "seatTeams"), idx(seat)-1)
}
func openingHandSize(profile, seat V) V {
	return coalesce(field(field(profile, "seatHands"), seat), func() V { return field(profile, "hand") })
}
func healthBonus(profile, role, team V) V {
	for _, bonus := range []V{field(field(profile, "healthByRole"), role), field(field(profile, "healthByTeam"), team)} {
		if !missing(bonus) {
			return bonus
		}
	}
	return float64(0)
}
func openingDeck(base, profile, config V) V {
	deck := field(profile, "deck")
	if truth(field(config, "skillDemo")) && truth(field(profile, "skillDeck")) {
		deck = field(profile, "skillDeck")
	}
	return buildDeck(deck, base)
}

func victoryCondition(rule, state V, alive []V) bool {
	switch str(field(rule, "when")) {
	case "noneAlive":
		return len(alive) == 0
	case "oneAlive":
		return len(alive) == 1
	case "viewerDead":
		return !truth(field(field(field(state, "players"), call(humanId, state)), "alive"))
	case "oneTeam":
		if len(alive) == 0 {
			return false
		}
		for _, p := range alive[1:] {
			if field(p, "team") != field(alive[0], "team") {
				return false
			}
		}
		return true
	case "onlyRolesAlive":
		allowed := field(rule, "roles")
		for _, p := range alive {
			if !truth(method(allowed, "includes", field(p, "role"))) {
				return false
			}
		}
		return true
	case "roleEliminated":
		for _, p := range alive {
			if field(p, "role") == field(rule, "role") {
				return false
			}
		}
		only := field(rule, "onlySurvivorRole")
		return missing(only) || (len(alive) == 1 && field(alive[0], "role") == only)
	}
	return false
}
func baseVictory(state V) V {
	players := items(field(state, "players"))
	var alive []V
	for _, p := range players {
		if truth(field(p, "alive")) {
			alive = append(alive, p)
		}
	}
	for _, rule := range items(modeSetting(state, "victories")) {
		if !victoryCondition(rule, state, alive) {
			continue
		}
		winners := array()
		add := func(p V) { winners.values = append(winners.values, field(p, "id")) }
		switch str(field(rule, "winners")) {
		case "alive":
			for _, p := range alive {
				add(p)
			}
		case "survivingTeam":
			if len(alive) > 0 {
				for _, p := range players {
					if field(p, "team") == field(alive[0], "team") {
						add(p)
					}
				}
			}
		case "roles":
			for _, role := range items(field(rule, "roles")) {
				for _, p := range players {
					if role == field(p, "role") {
						add(p)
					}
				}
			}
		}
		title := str(field(rule, "title"))
		if len(alive) > 0 && strings.Contains(title, "{team}") {
			title = strings.ReplaceAll(title, "{team}", str(field(modeSetting(state, "teams"), field(alive[0], "team"))))
		}
		if len(alive) > 0 && strings.Contains(title, "{survivor}") {
			title = strings.ReplaceAll(title, "{survivor}", str(nameOf(state, field(alive[0], "id"))))
		}
		return object(pair{"winners", winners}, pair{"title", title}, pair{"detail", field(rule, "detail")})
	}
	return nil
}
