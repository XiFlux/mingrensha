package current

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"strings"
	"testing"
)

// These hashes were recorded from the v0.1.5.17 Wasm using its public buildDeck method.
// They include each physical ID and unshuffled position, not just card counts.
func TestStandardDeckMatchesPublishedGame(t *testing.T) {
	for name, want := range map[string]string{"basic": "e78a7f8840c4f01aeed857633d50259b3665176aafccae23a4f4dfccf735270c", "junzheng": "4e905c09ed18d0d9becce5d882e3d3774457746836ccd73c8747f8ac5e5c0f0e"} {
		var rows []string
		cards := items(buildDeck(name))
		for _, c := range cards {
			rows = append(rows, strings.Join([]string{str(field(c, "id")), str(field(c, "kind")), str(field(c, "suit")), str(field(c, "rank"))}, "/"))
		}
		if got := fmt.Sprintf("%x", sha256.Sum256([]byte(strings.Join(rows, "\n")))); got != want {
			t.Fatal(name, got)
		}
		setField(cards[0], "id", "edited")
		if field(items(buildDeck(name))[0], "id") == "edited" {
			t.Fatal("physical cards shared between games")
		}
	}
}

func TestCustomDeckAndVictorySurviveSave(t *testing.T) {
	base := clone(standardBase)
	deck := field(field(base, "decks"), "junzheng").(*list)
	deck.values = deck.values[:30]
	profile := modeProfile(base, "team4")
	setField(profile, "seatHands", object())
	setField(profile, "hand", 2.)
	setField(field(field(field(base, "victories"), "teams"), 1), "title", "{team}胜出")
	setField(field(field(base, "effects"), "wuzhong"), "amount", 3.)
	setField(field(field(base, "cards"), "sha"), "name", "试演杀")
	setField(field(base, "effects"), "sha", object(pair{"use", "heal"}, pair{"amount", 1.}))
	raw, err := encodeValue(base)
	if err != nil {
		t.Fatal(err)
	}
	match, err := NewMatchWithCatalog("team4", 123, []string{"du", "huang", "zhang", "wangjw"}, nil, []int{0}, nil, raw)
	if err != nil {
		t.Fatal(err)
	}
	if got := len(items(field(match.state, "deck"))); got != 22 {
		t.Fatalf("custom opening deck %d, want 22", got)
	}
	for _, player := range items(field(match.state, "players")) {
		if got := len(items(field(player, "hand"))); got != 2 {
			t.Fatal("custom starting hand", got)
		}
	}
	saved, err := json.Marshal(match)
	if err != nil {
		t.Fatal(err)
	}
	var restored Match
	if err = json.Unmarshal(saved, &restored); err != nil {
		t.Fatal(err)
	}
	if info := field(cardDefinitions(restored.state), "sha"); field(info, "needsTarget") != false || cardLabel(object(pair{"kind", "sha"}), restored.state) != "【试演杀】" || !missing(field(info, "artwork")) {
		t.Fatal("saved card names and targeting must follow this room without copying presentation assets")
	}
	if field(cardEffect(restored.state, "wuzhong"), "amount") != 3. {
		t.Fatal("custom card effect changed after restore")
	}
	for _, p := range items(field(restored.state, "players")) {
		setField(p, "alive", field(p, "team") == "alpha")
	}
	if r := checkResult(restored.state); field(r, "title") != "甲队胜出" || len(items(field(r, "winners"))) != 2 {
		t.Fatal("custom result", plain(r))
	}
	delField(restored.state, "baseMode")
	if r := checkResult(restored.state); field(r, "title") != "甲队获胜" {
		t.Fatal("historical snapshot", plain(r))
	}
}

func TestBaseRejectsUnrecognizedEffectsAndDuplicatePhysicalCards(t *testing.T) {
	for _, change := range []func(V){
		func(b V) { setField(field(field(b, "effects"), "sha"), "use", "unknown") },
		func(b V) {
			setField(modeProfile(b, "identity5"), "roles", array("staff", "staff", "agent", "rebel", "rebel"))
		},
		func(b V) {
			setField(modeProfile(b, "identity5"), "roles", array("commander", "commander", "agent", "staff", "rebel"))
		},
		func(b V) { setField(modeProfile(b, "identity5"), "count", 8.) },
		func(b V) { setField(field(field(field(b, "cards"), "shun"), "artwork"), "scene", "/assets/../remote") },
		func(b V) { setField(field(field(field(b, "cards"), "sha"), "rules"), "effect", "") },
		func(b V) { d := items(field(field(b, "decks"), "junzheng")); setField(d[1], "id", field(d[0], "id")) },
	} {
		b := clone(standardBase)
		change(b)
		raw, _ := encodeValue(b)
		if ValidateBaseRules(raw) == nil {
			t.Fatal("accepted invalid base rules")
		}
	}
}

func TestPublishedBaseRejectsUnsupportedEffectCombinations(t *testing.T) {
	for _, tc := range []struct {
		name, kind string
		effect     V
	}{
		{"attack_without_a_target", "tao", object(pair{"use", "attack"}, pair{"amount", 1.})},
		{"targeted_heal", "tao", object(pair{"use", "heal"}, pair{"amount", 1.}, pair{"needsTarget", true})},
		{"counter_on_an_unrecognized_card", "tao", object(pair{"use", "counter"})},
		{"renaming_assassination_effect", "ansha", object(pair{"use", "draw"}, pair{"amount", 1.})},
		{"missing_response_card", "tao", object(pair{"use", "areaResponse"}, pair{"amount", 1.}, pair{"response", "missing_card"})},
		{"equipment_mismatched_slot", "mauser", object(pair{"use", "equip"}, pair{"slot", "armor"})},
	} {
		t.Run(tc.name, func(t *testing.T) {
			b := clone(standardBase)
			setField(field(b, "effects"), tc.kind, tc.effect)
			raw, _ := encodeValue(b)
			if ValidateBaseRules(raw) == nil {
				t.Fatal("accepted an effect combination outside the engine contract")
			}
		})
	}
}

func TestPinnedIdentityCountsSurviveRestore(t *testing.T) {
	base := clone(standardBase)
	dealt := []string{"commander", "staff", "rebel", "agent", "staff"}
	setField(modeProfile(base, "identity5"), "roles", fromWire(dealt))
	raw, err := encodeValue(base)
	if err != nil {
		t.Fatal(err)
	}
	m, err := NewMatchWithCatalog("identity5", 123, []string{"du", "huang", "zhang", "wangjw", "daili"}, dealt, []int{0}, nil, raw)
	if err != nil {
		t.Fatal(err)
	}
	saved, err := json.Marshal(m)
	if err != nil {
		t.Fatal(err)
	}
	var restored Match
	if err := json.Unmarshal(saved, &restored); err != nil {
		t.Fatal(err)
	}
	for seat, want := range dealt {
		if got := restored.Player(seat, "role"); got != want {
			t.Fatalf("seat %d restored as %v, want %s", seat, got, want)
		}
	}
	counts, _ := encodeValue(modeSetting(restored.state, "roleCounts"))
	if string(counts) != `{"agent":1,"commander":1,"rebel":1,"staff":2}` {
		t.Fatalf("public counts must not encode seat order: %s", counts)
	}
	players := items(field(restored.state, "players"))
	setField(players[2], "roleOpen", true)
	setField(players[3], "roleOpen", true)
	setField(players[4], "role", nil) // A bot only sees the public projection.
	if role := aiKnownRole(restored.state, 1., 4.); role != "staff" {
		t.Fatalf("last hidden role from published counts = %v", role)
	}
	delField(field(restored.state, "baseMode"), "roleCounts")
	if role := aiKnownRole(restored.state, 1., 4.); role != "rebel" {
		t.Fatalf("pre-fix match must keep its original standard distribution: %v", role)
	}
}
