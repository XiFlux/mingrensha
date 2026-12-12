package current

import (
	"encoding/json"
	"fmt"
	"os"
	"reflect"
	"strings"
	"testing"
)

func combatFixture(t *testing.T, character string) *Match {
	t.Helper()
	m := frozenTestMatch(t, officialSheet(t, character))
	for i, p := range items(field(m.state, "players")) {
		setField(p, "hand", array())
		setField(p, "equips", object())
		setField(p, "armorPoints", 0.)
		if i != 0 {
			setField(p, "hp", 20.)
			setField(p, "maxHp", 20.)
		}
	}
	setField(m.state, "table", array())
	setField(m.state, "discard", array())
	return m
}

func combatPlayer(m *Match, seat int) V {
	return field(field(m.state, "players"), float64(seat))
}

func combatCard(id, kind string) V { return privateTestCard(id, "heart", kind) }

func combatHealth(m *Match, hp, capacity float64) {
	p := combatPlayer(m, 0)
	setField(p, "hp", hp)
	setField(p, "maxHp", capacity)
}

func combatAdvance(t *testing.T, m *Match) {
	t.Helper()
	for i := 0; m.Phase() == "resolving"; i++ {
		if i > 60 {
			t.Fatalf("resolution loop: %s", m.Phase())
		}
		changed, err := m.Advance(false, nil)
		if !changed || err != nil {
			t.Fatalf("resolving: changed=%v, error=%v", changed, err)
		}
	}
}

func combatAct(t *testing.T, m *Match, seat int, raw []byte) {
	t.Helper()
	if err := m.Act(seat, raw); err != nil {
		t.Fatalf("seat %d %s while %s (owner %d): %v", seat, raw, m.Phase(), m.Owner(), err)
	}
	combatAdvance(t, m)
}

func chooseCombat(t *testing.T, m *Match, choices ...string) {
	t.Helper()
	prompt := field(m.state, "skillPrompt")
	if m.Phase() != "skill" || field(prompt, "type") != "package" || m.Owner() != 0 {
		t.Fatalf("not a host choice: phase=%s owner=%d prompt=%v", m.Phase(), m.Owner(), plain(prompt))
	}
	combatAct(t, m, 0, packageAnswer(t, m, choices...))
}

func combatOptions(m *Match) []V {
	var ids []V
	for _, c := range items(field(field(m.state, "skillPrompt"), "options")) {
		ids = append(ids, field(c, "id"))
	}
	return ids
}

func assertCombatPrivate(t *testing.T, m *Match, other int, secrets ...string) {
	t.Helper()
	view := m.PlayerView(other).(map[string]any)
	for _, key := range []string{"combatStack", "removedCards", "combatChoice", "combatChoiceSerial", "reclaimLosses", "familiarPlayUses", "familiarPlayOwner"} {
		if _, ok := view[key]; ok {
			t.Fatalf("seat %d saw %s", other, key)
		}
	}
	if m.Owner() != other && view["skillPrompt"] != nil {
		t.Fatalf("seat %d saw another player's prompt", other)
	}
	blob, err := json.Marshal(view)
	if err != nil {
		t.Fatal(err)
	}
	for _, secret := range secrets {
		if strings.Contains(string(blob), secret) {
			t.Fatalf("seat %d saw private card %s", other, secret)
		}
	}
}

func setCombatFamiliar(m *Match, level int) {
	p := combatPlayer(m, 0)
	skill := combatSkill(p, phaseUseAwakening)
	setField(p, "packMarks", setFamiliarMark(p, skill, level, true))
}

func putLostCard(m *Match, card V, area string) {
	p := combatPlayer(m, 0)
	setField(p, "hand", array(spread{field(p, "hand")}, card))
	m.state = removePlayable(m.state, 0., field(card, "id")).(*record)
	switch area {
	case "table":
		setField(m.state, "table", array(spread{field(m.state, "table")}, object(pair{"from", 0.}, pair{"card", card})))
	case "otherHand":
		other := combatPlayer(m, 1)
		setField(other, "hand", array(spread{field(other, "hand")}, card))
	case "removedCards":
		m.state = retirePhysicalCard(m.state, card).(*record)
	default:
		setField(m.state, area, array(spread{field(m.state, area)}, card))
	}
}

func TestFamiliarPhaseUseAwakening(t *testing.T) {
	m := combatFixture(t, "xixi")
	ch := officialSheet(t, "xixi")
	if ch.HP != 3 || ch.MaxHP != 7 || ch.InitialHP == nil || *ch.InitialHP != 3 || ch.Faction != "9-313" {
		t.Fatalf("wrong opening sheet: %+v", ch)
	}
	p := combatPlayer(m, 0)
	mark := packageMarkKey(p, combatSkill(p, phaseUseAwakening), familiarDormant)
	if level, awake := familiarLevel(p); awake || level != 1 || field(field(p, "packMarks"), mark) != 1. {
		t.Fatal("initial mark must be dormant level one")
	}
	// These are outside the play phase, ordinary responses or read-only previews.
	combatHealth(m, 3, 6)
	setField(p, "hand", array(combatCard("ordinary-response", "shan"), combatCard("wine", "jiu"),
		combatCard("gear", "mirror"), combatCard("weapon", "mauser")))
	m.state = countCommittedUse(m.state, 0.).(*record)
	m.state = beginFamiliarPlay(m.state).(*record)
	m.state = respondCard(m.state, 0., "ordinary-response", "ordinary").(*record)
	_ = cardUsability(m.state, 0., combatCard("wine", "jiu"))
	_ = legalTargets(m.state, 0., combatCard("preview", "sha"))
	m.state = countCommittedUse(m.state, 1.).(*record)
	if field(m.state, "familiarPlayUses") != 0. {
		t.Fatal("out-of-phase use, response, preview or another actor counted")
	}
	for _, id := range []string{"gear", "weapon", "wine"} {
		if err := m.ActWithSelection(0, []byte(`{"type":"PLAY"}`), &LocalSelection{id, []int{}}); err != nil {
			t.Fatal(err)
		}
		combatAdvance(t, m)
	}
	if field(m.state, "familiarPlayUses") != 3. {
		t.Fatal("committed equipment and basic use should count once each")
	}
	setField(combatPlayer(m, 0), "hand", array(combatCard("a", "shan"), combatCard("b", "shan"), combatCard("c", "shan"),
		combatCard("d", "shan"), combatCard("e", "shan")))
	combatAct(t, m, 0, []byte(`{"type":"END_TURN"}`))
	if level, awake := familiarLevel(combatPlayer(m, 0)); !awake || level != 1 || m.Player(0, "hp") != 4. || m.Phase() != "discard" {
		t.Fatal("first awakening must heal to four before normal discard")
	}
	for _, tc := range []struct{ uses, hp, wantLevel, wantHP int }{{2, 3, 1, 3}, {3, 3, 2, 4}, {4, 4, 3, 5}, {6, 5, 3, 5}} {
		setField(m.state, "phase", "play")
		combatHealth(m, float64(tc.hp), 6)
		m.state = beginFamiliarPlay(m.state).(*record)
		for range tc.uses {
			m.state = countCommittedUse(m.state, 0.).(*record)
		}
		m.state = finishFamiliarPlay(m.state).(*record)
		level, _ := familiarLevel(combatPlayer(m, 0))
		if level != tc.wantLevel || m.Player(0, "hp") != float64(tc.wantHP) {
			t.Fatalf("%+v gave level %d and HP %v", tc, level, m.Player(0, "hp"))
		}
	}
}

func TestFamiliarVirtualAndConvertedUseCountsOnce(t *testing.T) {
	m := combatFixture(t, "xixi")
	m.state = beginFamiliarPlay(m.state).(*record)
	setField(combatPlayer(m, 0), "hand", array(object(spread{combatCard("virtual-tao", "tao")}, pair{"virtual", true}), combatCard("real", "shan")))
	m.state = playCard(m.state, 0., "virtual-tao", object(pair{"type", "tao"}, pair{"source", 0.}), "").(*record)
	combatAdvance(t, m)
	original := combatCard("real", "shan")
	converted := object(spread{original}, pair{"kind", "ansha"})
	m.state = playCard(m.state, 0., "real", object(pair{"type", "ansha"}, pair{"source", 0.}, pair{"target", 1.}), "", converted).(*record)
	if field(m.state, "familiarPlayUses") != 2. {
		t.Fatal("virtual and transformed cards must count at commit")
	}
	if lost := items(field(field(m.state, "reclaimLosses"), 0.)); !reflect.DeepEqual(lost, []V{"real"}) {
		t.Fatalf("recorded nonphysical loss: %v", lost)
	}
}

func TestReclaimTurnScopeCategoriesCostsAndVisibility(t *testing.T) {
	m := combatFixture(t, "xixi")
	combatHealth(m, 5, 6)
	setCombatFamiliar(m, 3)
	putLostCard(m, combatCard("previous-round", "shan"), "discard")
	m.state = advanceTurn(m.state).(*record)
	if m.Turn() != 1 || hasReclaimLosses(m.state) {
		t.Fatal("actual turn transition must clear the previous loss ledger")
	}
	for _, tc := range []struct{ id, kind, zone string }{
		{"from-table", "shan", "table"}, {"basic-again", "tao", "discard"}, {"trick", "shun", "discard"},
		{"equip", "mirror", "discard"}, {"in-deck", "shan", "deck"}, {"now-other-private", "tao", "otherHand"},
		{"banished", "sha", "removedCards"},
	} {
		putLostCard(m, combatCard(tc.id, tc.kind), tc.zone)
	}
	putLostCard(m, object(spread{combatCard("virtual", "sha")}, pair{"virtual", true}), "table")
	// One ID appearing in two public views must be removed from both.
	setField(m.state, "discard", array(spread{field(m.state, "discard")}, combatCard("from-table", "shan"), combatCard("unowned", "wuzhong")))
	p := combatPlayer(m, 0)
	ink := object(spread{privateTestCard("private-ink", "club", "ansha")}, pair{"ink", true})
	setField(p, "hand", array(combatCard("private-contribution", "shan"), ink))
	setField(p, "equips", object(pair{"weapon", combatCard("pay-weapon", "mauser")}))
	combatAct(t, m, 1, []byte(`{"type":"END_TURN"}`))
	if got := combatOptions(m); !reflect.DeepEqual(got, []V{"from-table", "basic-again", "trick", "equip"}) {
		t.Fatalf("wrong reclaimable IDs: %v", got)
	}
	prompt := field(playerView(m.state, 0.), "skillPrompt")
	first := field(field(prompt, "options"), 0)
	if field(prompt, "distinctCategory") != true || field(prompt, "min") != 1. || field(prompt, "max") != 3. ||
		field(first, "category") != "基本牌" || field(field(first, "card"), "kind") != "shan" {
		t.Fatal("owner is missing the real card face or multiselect constraints")
	}
	stale := packageAnswer(t, m, "equip", "from-table", "trick")
	if m.Act(2, stale) == nil {
		t.Fatal("accepted a choice from another seat")
	}
	for _, ids := range [][]string{nil, {"in-deck"}, {"unowned"}, {"equip", "equip"}, {"from-table", "basic-again"},
		{"from-table", "basic-again", "trick", "equip"}} {
		if m.Act(0, packageAnswer(t, m, ids...)) == nil {
			t.Fatalf("accepted invalid choices %v", ids)
		}
	}
	// An ID originally offered by this window can have left the public zone.
	deck, discard := field(m.state, "deck"), field(m.state, "discard")
	setField(m.state, "discard", withoutCard(discard, "trick"))
	setField(m.state, "deck", array(spread{deck}, combatCard("trick", "shun")))
	if m.Act(0, stale) == nil || m.Phase() != "skill" {
		t.Fatal("accepted an offered card that moved to the deck")
	}
	setField(m.state, "deck", deck)
	setField(m.state, "discard", discard)
	assertCombatPrivate(t, m, 2, "private-contribution", "now-other-private", "banished")
	firstWindow := field(field(m.state, "skillPrompt"), "windowId")
	m = persistedMatch(t, m)
	if field(field(m.state, "skillPrompt"), "windowId") != firstWindow {
		t.Fatal("selection window changed after reload")
	}
	chooseCombat(t, m, "equip", "from-table", "trick")
	if m.Act(0, stale) == nil {
		t.Fatal("old selection was accepted in the cost window")
	}
	if !reflect.DeepEqual(items(field(combatFrame(m.state), "selectedCards")), []V{"equip", "from-table", "trick"}) ||
		!missing(findPack(field(combatPlayer(m, 0), "hand"), "from-table")) || m.Player(0, "hp") != 5. {
		t.Fatal("card was gained before payment")
	}
	chooseCombat(t, m, "card")
	m = persistedMatch(t, m)
	if got := combatOptions(m); !reflect.DeepEqual(got, []V{"private-contribution", "private-ink", "pay-weapon"}) {
		t.Fatalf("hand and equipment not both offered: %v", got)
	}
	assertCombatPrivate(t, m, 1, "private-contribution", "private-ink")
	for _, view := range []V{m.state, playerView(m.state, 0.)} {
		options := field(field(view, "skillPrompt"), "options")
		hand := findPack(options, "private-contribution")
		gear := findPack(options, "pay-weapon")
		back := findPack(options, "private-ink")
		if field(hand, "zone") != "手牌" || field(field(hand, "card"), "kind") != "shan" ||
			field(gear, "zone") != "装备区" || field(field(gear, "card"), "kind") != "mauser" ||
			field(back, "zone") != "手牌" || field(back, "hidden") != true || !missing(field(back, "card")) || !missing(field(back, "category")) ||
			strings.Contains(str(field(back, "label")), "暗杀") {
			t.Fatalf("wrong contribution card visibility: %v", plain(options))
		}
	}
	chooseCombat(t, m, "pay-weapon")
	hand := field(combatPlayer(m, 0), "hand")
	for _, id := range []string{"from-table", "trick", "equip"} {
		if missing(findPack(hand, id)) || !missing(publicPhysicalCard(m.state, id)) {
			t.Fatalf("%s not uniquely moved to hand", id)
		}
	}
	if m.Player(0, "hp") != 5. || m.Player(0, "maxHp") != 6. || !missing(combatFrame(m.state)) || m.Turn() != 2 {
		t.Fatal("only one contribution is due; the no-damage batch must continue the turn without losing HP or max HP")
	}
	if missing(findPack(hand, "private-contribution")) || !missing(findPack(field(m.state, "removedCards"), "private-contribution")) {
		t.Fatal("the unchosen contribution must remain in hand")
	}
	if missing(findPack(field(m.state, "removedCards"), "pay-weapon")) || !missing(publicPhysicalCard(m.state, "pay-weapon")) {
		t.Fatal("the contributed equipment did not leave play")
	}
	setField(m.state, "deck", array())
	m.state = draw(m.state, 2., 10.).(*record)
	if !missing(findPack(field(combatPlayer(m, 2), "hand"), "pay-weapon")) {
		t.Fatal("the contribution was recycled")
	}
}

func TestReclaimDyingCostResumesAndRevalidates(t *testing.T) {
	for _, tc := range []string{"no rescue", "rescue", "moved during rescue"} {
		t.Run(tc, func(t *testing.T) {
			m := combatFixture(t, "xixi")
			setCombatFamiliar(m, 1)
			combatHealth(m, 1, 6)
			putLostCard(m, combatCard("wanted", "shan"), "discard")
			if tc != "no rescue" {
				setField(combatPlayer(m, 1), "hand", array(combatCard("rescue", "tao")))
			}
			choices := []string{"wanted"}
			if tc != "no rescue" {
				setCombatFamiliar(m, 2)
				putLostCard(m, combatCard("extra", "vest"), "table")
				choices = append(choices, "extra")
			}
			combatAct(t, m, 0, []byte(`{"type":"END_TURN"}`))
			chooseCombat(t, m, choices...)
			if !reflect.DeepEqual(combatOptions(m), []V{"hp"}) {
				t.Fatal("empty hand and equipment must leave only HP payment")
			}
			chooseCombat(t, m, "hp")
			if tc == "no rescue" {
				if m.Player(0, "alive") != false || !missing(combatFrame(m.state)) || missing(publicPhysicalCard(m.state, "wanted")) {
					t.Fatal("death did not abort the paid selection")
				}
				return
			}
			if m.Phase() != "dying" || m.Owner() != 1 || !truth(field(field(m.state, "dying"), "hpLossOnly")) {
				t.Fatal("HP payment must wait for an ordinary rescue")
			}
			m = persistedMatch(t, m)
			if tc == "moved during rescue" {
				setField(m.state, "deck", array())
				m.state = draw(m.state, 2., 1.).(*record)
			}
			combatAct(t, m, 1, []byte(`{"type":"DYING_SAVE","cardId":"rescue"}`))
			got := !missing(findPack(field(combatPlayer(m, 0), "hand"), "wanted"))
			if missing(findPack(field(combatPlayer(m, 0), "hand"), "extra")) {
				t.Fatal("rescue must continue the paid batch with the card that is still public")
			}
			if m.Player(0, "hp") != 1. || got != (tc == "rescue") || !missing(combatFrame(m.state)) {
				t.Fatal("recovery must resume once and recheck the selected physical card")
			}
		})
	}
}

func TestPackageCardOptionProjectionChecksCurrentVisibility(t *testing.T) {
	m := combatFixture(t, "xixi")
	ink := object(spread{privateTestCard("own-masked", "club", "ansha")}, pair{"ink", true})
	other := combatCard("other-hand", "tao")
	setField(combatPlayer(m, 0), "hand", array(ink))
	setField(combatPlayer(m, 1), "hand", array(other))
	// A restored option may still hold a face which is no longer visible.
	options := array(
		object(pair{"id", "own-masked"}, pair{"label", "暗杀 ♣A"}, pair{"card", packageCardFace(ink)}, pair{"zone", "手牌"}, pair{"category", "锦囊牌"}),
		object(pair{"id", "other-hand"}, pair{"label", "桃 ♥A"}, pair{"card", packageCardFace(other)}, pair{"zone", "手牌"}),
	)
	frame := object(pair{"owner", 0.}, pair{"skill", "lingji"})
	m.state = openCombatChoice(m.state, frame, "option", "选择牌", options, false).(*record)
	view := playerView(m.state, 0.)
	projected := items(field(field(view, "skillPrompt"), "options"))
	if len(projected) != 1 || !reflect.DeepEqual(plain(projected[0]), map[string]any{"id": "own-masked", "hidden": true, "label": "墨水牌", "zone": "手牌"}) {
		t.Fatalf("projected stale private faces: %v", plain(array(projected...)))
	}
	assertCombatPrivate(t, m, 1, "own-masked")
}

func TestReclaimBotChoosesHighValueCardsAcrossCategories(t *testing.T) {
	m := combatFixture(t, "xixi")
	setCombatFamiliar(m, 3)
	for _, c := range []V{combatCard("wine", "jiu"), combatCard("duel", "juedou"), combatCard("vest", "vest"), combatCard("peach", "tao")} {
		putLostCard(m, c, "discard")
	}
	combatAct(t, m, 0, []byte(`{"type":"END_TURN"}`))
	prompt := field(m.state, "skillPrompt")
	if field(prompt, "max") != 3. {
		t.Fatal("three available categories must permit three choices")
	}
	answer := botCombatChoice(m.state, combatFrame(m.state), prompt)
	if got := items(field(answer, "choices")); !reflect.DeepEqual(got, []V{"peach", "vest"}) {
		t.Fatalf("expected best basic card and equipment, avoiding optional area damage: %v", got)
	}
	if !validReclaimAnswer(m.state, combatFrame(m.state), field(answer, "choices")) {
		t.Fatal("AI produced an illegal answer")
	}
}

func TestReclaimBotPaymentBalancesSupplyAndSurvival(t *testing.T) {
	m := combatFixture(t, "xixi")
	setCombatFamiliar(m, 2)
	setField(combatPlayer(m, 0), "hand", array(combatCard("wine-fee", "jiu")))
	combatHealth(m, 2, 6)
	if !botReclaimPrefersCard(m.state, combatPlayer(m, 0)) {
		t.Fatal("a low-HP bot with a full deck should pay with a spare card")
	}
	setField(m.state, "deck", array())
	if botReclaimPrefersCard(m.state, combatPlayer(m, 0)) {
		t.Fatal("a bot that can survive paying HP should conserve scarce physical cards")
	}
	combatHealth(m, 1, 6)
	setField(combatPlayer(m, 0), "hand", array(combatCard("expensive-dodge", "shan")))
	if !botReclaimPrefersCard(m.state, combatPlayer(m, 0)) {
		t.Fatal("a bot must choose an available safe contribution before a lethal HP payment")
	}
}

func TestReclaimMandatoryPaymentAfterLastDodge(t *testing.T) {
	for _, human := range []bool{true, false} {
		t.Run(fmt.Sprintf("human=%t", human), func(t *testing.T) {
			m := combatFixture(t, "xixi")
			setCombatFamiliar(m, 2)
			combatHealth(m, 1, 6)
			setField(m.state, "turn", 1.)
			setField(combatPlayer(m, 0), "hand", array(combatCard("last-dodge", "shan")))
			setField(combatPlayer(m, 1), "hand", array(combatCard("opposing-slash", "sha")))
			if err := m.ActWithSelection(1, []byte(`{"type":"PLAY"}`), &LocalSelection{"opposing-slash", []int{0}}); err != nil {
				t.Fatal(err)
			}
			combatAdvance(t, m)
			combatAct(t, m, 0, []byte(`{"type":"RESPOND","cardId":"last-dodge"}`))
			setField(combatPlayer(m, 0), "isHuman", human)
			m = persistedMatch(t, m)
			combatAct(t, m, 1, []byte(`{"type":"END_TURN"}`))
			if human {
				chooseCombat(t, m, "last-dodge")
				if got := combatOptions(m); !reflect.DeepEqual(got, []V{"hp"}) {
					t.Fatalf("without a contribution, only HP can pay: %v", got)
				}
				chooseCombat(t, m, "hp")
			}
			if m.Player(0, "alive") != false || m.Player(0, "hp") != 0. {
				t.Fatal("the locked skill must cost the last HP even under AI control")
			}
		})
	}
}

func TestReclaimAutoplaySeed847PreservesCirculationAndFinishes(t *testing.T) {
	report := runReclaimAutoplay(t, officialReclaimRoster(t), 847, []string{"yuge", "xixi", "majin", "lanping"})
	if !report.usedReclaim || report.minimumSupply == 0 {
		t.Fatal("the seed must still exercise the familiar's reclaim")
	}
	t.Logf("seed 847: %s after %d steps / %d rounds, %d permanently removed, minimum draw supply %d",
		report.winner, report.steps, report.round, report.removed, report.minimumSupply)
}

func TestReclaimAutoplayBatchFinishesAndUsesReclaim(t *testing.T) {
	roster := officialReclaimRoster(t)
	used, longest := 0, 0
	for seed := 824; seed <= 871; seed++ {
		ids := []string{"yuge", "xixi", "majin", "lanping"}
		if seed != 847 {
			shift := seed % len(ids)
			ids = append(append([]string(nil), ids[shift:]...), ids[:shift]...)
		}
		report := runReclaimAutoplay(t, roster, seed, ids)
		if report.usedReclaim {
			used++
		}
		longest = max(longest, report.steps)
	}
	if used == 0 {
		t.Fatal("the familiar never reclaimed a card in the batch")
	}
	t.Logf("48 games finished, %d used reclaim, longest game %d steps", used, longest)
}

type reclaimAutoplayReport struct {
	winner                               string
	steps, round, removed, minimumSupply int
	usedReclaim                          bool
}

func officialReclaimRoster(t *testing.T) json.RawMessage {
	t.Helper()
	roster, err := os.ReadFile("../../../../public/assets/packages/index.json")
	if err != nil {
		t.Fatal(err)
	}
	return roster
}

func runReclaimAutoplay(t *testing.T, roster json.RawMessage, seed int, ids []string) reclaimAutoplayReport {
	t.Helper()
	m, err := NewMatchWithCatalog("team4", seed, ids, nil, []int{}, roster, nil)
	if err != nil {
		t.Fatal(err)
	}
	report := reclaimAutoplayReport{minimumSupply: len(items(field(m.state, "deck")))}
	lastLog := 0.
	for m.Phase() != "over" && report.steps < 4000 {
		phase, owner := m.Phase(), m.Owner()
		if changed, err := m.Advance(true, nil); err != nil || !changed {
			t.Fatalf("seed %d stopped in %s, seat %d: %v", seed, phase, owner, err)
		}
		report.steps++
		report.minimumSupply = min(report.minimumSupply, len(items(field(m.state, "deck")))+len(items(field(m.state, "discard"))))
		if !report.usedReclaim {
			for _, line := range items(field(m.state, "log")) {
				if number(field(line, "id")) >= lastLog && strings.Contains(str(field(line, "text")), "衔还给了") {
					report.usedReclaim = true
					break
				}
			}
			lastLog = number(field(m.state, "logSeq"))
		}
	}
	report.round = m.Round()
	report.removed = len(items(field(m.state, "removedCards")))
	report.winner = str(field(field(m.state, "result"), "title"))
	if m.Phase() != "over" || len(items(field(field(m.state, "result"), "winners"))) == 0 {
		t.Fatalf("seed %d did not finish after %d steps / %d rounds, removed %d, minimum supply %d",
			seed, report.steps, report.round, report.removed, report.minimumSupply)
	}
	return report
}

func TestReclaimSelectionLimitAndOptionalStop(t *testing.T) {
	for _, tc := range []struct {
		level, selected int
	}{{1, 1}, {2, 1}, {2, 2}} {
		t.Run(fmt.Sprintf("%d-safe-picks-%d", tc.level, tc.selected), func(t *testing.T) {
			m := combatFixture(t, "xixi")
			setCombatFamiliar(m, tc.level)
			combatHealth(m, 6, 6)
			cards := []V{combatCard("slash", "sha"), combatCard("duel", "juedou"), combatCard("coat", "vest")}
			for _, card := range cards {
				putLostCard(m, card, "discard")
			}
			combatAct(t, m, 0, []byte(`{"type":"END_TURN"}`))
			if m.Act(0, packageAnswer(t, m, "slash", "duel", "coat")) == nil {
				t.Fatal("accepted too many distinct types for the current level")
			}
			choices := make([]string, tc.selected)
			for i, card := range cards[:tc.selected] {
				choices[i] = str(field(card, "id"))
			}
			chooseCombat(t, m, choices...)
			chooseCombat(t, m, "hp")
			if m.Turn() != 1 || m.Player(0, "maxHp") != 6. || m.Player(0, "hp") != 5. {
				t.Fatal("level limit, voluntary stop, or one-time HP payment failed")
			}
			for _, card := range cards[:tc.selected] {
				if missing(findPack(field(combatPlayer(m, 0), "hand"), field(card, "id"))) {
					t.Fatal("damage card must be gained at level one or two")
				}
			}
		})
	}
}

func TestReclaimOlderPendingPaymentIsNotChargedAgain(t *testing.T) {
	for _, tc := range []struct{ stage, option string }{{"cost", "hp"}, {"contribute", "spare"}} {
		t.Run(tc.stage, func(t *testing.T) {
			m := combatFixture(t, "xixi")
			setCombatFamiliar(m, 2)
			combatHealth(m, 5, 6)
			putLostCard(m, combatCard("first", "shan"), "discard")
			putLostCard(m, combatCard("second", "vest"), "discard")
			setField(combatPlayer(m, 0), "hand", array(combatCard("spare", "jiu")))
			combatAct(t, m, 0, []byte(`{"type":"END_TURN"}`))

			first := publicPhysicalCard(m.state, "first")
			m.state = receiveCards(takePublicCard(m.state, "first"), 0., array(first)).(*record)
			combatHealth(m, 4, 6)
			frame := object(spread{combatFrame(m.state)}, pair{"stage", tc.stage}, pair{"selected", "second"},
				pair{"categories", array("基本牌", "装备牌")})
			delField(frame, "selectedCards")
			options := array(object(pair{"id", tc.option}, pair{"label", tc.option}))
			m.state = openCombatChoice(updateCombatFrame(m.state, frame), frame, "option", "支付回收代价", options, false).(*record)
			m = persistedMatch(t, m)
			chooseCombat(t, m, tc.option)

			hand := field(combatPlayer(m, 0), "hand")
			if m.Player(0, "hp") != 4. || missing(findPack(hand, "spare")) || missing(findPack(hand, "second")) || m.Turn() != 1 {
				t.Fatal("the resumed second selection should collect the card without charging again")
			}
		})
	}
}

func TestReclaimDamageBatchNativeResponsesAndMaxHP(t *testing.T) {
	m := combatFixture(t, "xixi")
	setCombatFamiliar(m, 3)
	combatHealth(m, 6, 6)
	putLostCard(m, combatCard("second", "juedou"), "discard")
	putLostCard(m, combatCard("first", "sha"), "table")
	setField(combatPlayer(m, 0), "hand", array(combatCard("self-dodge", "shan"), combatCard("self-answers", "sha"),
		combatCard("payment", "shan")))
	setField(combatPlayer(m, 1), "hand", array(combatCard("opponent-answers", "sha")))
	combatAct(t, m, 0, []byte(`{"type":"END_TURN"}`))
	chooseCombat(t, m, "first", "second")
	chooseCombat(t, m, "card")
	chooseCombat(t, m, "payment")
	if m.Phase() != "respond" || m.Owner() != 0 || field(field(m.state, "pending"), "type") != "sha" {
		t.Fatal("the first card must open a native slash response against its own user")
	}
	m = persistedMatch(t, m)
	combatAct(t, m, 0, []byte(`{"type":"RESPOND","cardId":"self-dodge"}`))
	for seat := 1; seat < 3; seat++ {
		combatAct(t, m, seat, []byte(`{"type":"GIVE_UP"}`))
	}
	if m.Owner() != 0 || field(field(m.state, "pending"), "type") != "duel" {
		t.Fatal("second card must wait for the first card's entire target list")
	}
	combatAct(t, m, 0, []byte(`{"type":"RESPOND","cardId":"self-answers"}`))
	if m.Owner() != 0 || m.Phase() != "respond" {
		t.Fatal("self duel must let the real player play each response")
	}
	combatAct(t, m, 0, []byte(`{"type":"GIVE_UP"}`))
	combatAct(t, m, 1, []byte(`{"type":"RESPOND","cardId":"opponent-answers"}`))
	if m.Owner() != 0 || m.Player(0, "maxHp") != 6. {
		t.Fatal("the real card user must respond to the opponent before the end of the batch")
	}
	combatAct(t, m, 0, []byte(`{"type":"GIVE_UP"}`))
	if field(field(field(statsOf(m.state), "lastHit"), 0.), "source") != 1. {
		t.Fatal("the real user should take duel backfire attributed to the opponent")
	}
	combatAct(t, m, 2, []byte(`{"type":"GIVE_UP"}`))
	if m.Player(0, "maxHp") != 5. || m.Player(0, "hp") != 4. || m.Player(1, "hp") != 19. || m.Player(2, "hp") != 18. || !missing(combatFrame(m.state)) {
		t.Fatalf("wrong batch result: %v/%v, other HP %v/%v", m.Player(0, "hp"), m.Player(0, "maxHp"), m.Player(1, "hp"), m.Player(2, "hp"))
	}
	for _, id := range []string{"first", "second"} {
		if missing(findPack(field(m.state, "removedCards"), id)) || !missing(publicPhysicalCard(m.state, id)) {
			t.Fatalf("damage card %s was not consumed", id)
		}
	}
}

func TestReclaimBatchAreaAndAssassinationUseNormalDefense(t *testing.T) {
	for _, tc := range []struct{ kind, response string }{
		{"nanman", "sha"}, {"wanjian", "shan"}, {"ansha", ""},
	} {
		t.Run(tc.kind, func(t *testing.T) {
			m := combatFixture(t, "xixi")
			setCombatFamiliar(m, 3)
			combatHealth(m, 6, 6)
			putLostCard(m, combatCard("trick", tc.kind), "discard")
			setField(combatPlayer(m, 0), "hand", array(combatCard("payment", "shan"), combatCard("cancel", "wuxie")))
			if tc.response != "" {
				setField(combatPlayer(m, 1), "hand", array(combatCard("defend", tc.response)))
			} else {
				setField(combatPlayer(m, 1), "equips", object(pair{"armor", combatCard("armor", "vest")}, pair{"plus", combatCard("horse", "plus")}))
			}
			combatAct(t, m, 0, []byte(`{"type":"END_TURN"}`))
			chooseCombat(t, m, "trick")
			chooseCombat(t, m, "card")
			chooseCombat(t, m, "payment")
			if field(field(m.state, "wuxie"), "target") != 0. || m.Owner() != 0 {
				t.Fatal("expected the original trick's counterspell for the caster as a target")
			}
			m = persistedMatch(t, m)
			combatAct(t, m, 0, []byte(`{"type":"WUXIE","use":true,"cardId":"cancel"}`))
			if tc.response != "" {
				combatAct(t, m, 1, []byte(`{"type":"RESPOND","cardId":"defend"}`))
				combatAct(t, m, 2, []byte(`{"type":"GIVE_UP"}`))
			} else {
				if m.Phase() != "pick" || m.Owner() != 0 {
					t.Fatal("caster must pick the assassination equipment")
				}
				combatAct(t, m, 0, []byte(fmt.Sprintf(`{"type":"PICK_CARD","area":"armor","requestId":%v,"revision":0}`, field(field(m.state, "takeRequest"), "id"))))
				if truth(field(field(combatPlayer(m, 1), "equips"), "armor")) {
					t.Fatal("assassination did not discard equipment")
				}
			}
			if m.Player(0, "hp") != 5. || m.Player(0, "maxHp") != 5. || m.Player(1, "hp") != 20. || number(m.Player(2, "hp")) >= 20. ||
				!missing(combatFrame(m.state)) {
				t.Fatalf("wrong original card defense, counterspell, or batch penalty: HP %v/%v, others %v %v", m.Player(0, "hp"), m.Player(0, "maxHp"), m.Player(1, "hp"), m.Player(2, "hp"))
			}
		})
	}
}

func TestReclaimMaxHPZeroKillsWithoutRescue(t *testing.T) {
	m := combatFixture(t, "xixi")
	setCombatFamiliar(m, 3)
	combatHealth(m, 1, 1)
	putLostCard(m, combatCard("slash", "sha"), "discard")
	setField(combatPlayer(m, 0), "hand", array(combatCard("pay", "jiu"), combatCard("dodge", "shan"), combatCard("unused-peach", "tao")))
	m.state = completeEndTurn(m.state).(*record)
	chooseCombat(t, m, "slash")
	chooseCombat(t, m, "card")
	chooseCombat(t, m, "pay")
	combatAct(t, m, 0, []byte(`{"type":"RESPOND","cardId":"dodge"}`))
	combatAct(t, m, 1, []byte(`{"type":"GIVE_UP"}`))
	combatAct(t, m, 2, []byte(`{"type":"GIVE_UP"}`))
	if m.Player(0, "maxHp") != 0. || m.Player(0, "alive") != false || m.Phase() == "dying" {
		t.Fatal("zero max HP must cause death without rescue")
	}
}

func TestReclaimOffTurnRescueStartsWithTurnOwner(t *testing.T) {
	m := combatFixture(t, "xixi")
	setCombatFamiliar(m, 1)
	combatHealth(m, 1, 7)
	setField(m.state, "turn", 1.)
	setField(m.state, "roundQueue", array(1., 2.))
	setField(combatPlayer(m, 0), "hand", array(combatCard("kept", "tao")))
	setField(combatPlayer(m, 1), "hand", array(combatCard("rescue", "tao")))
	putLostCard(m, combatCard("wanted", "shan"), "discard")
	combatAct(t, m, 1, []byte(`{"type":"END_TURN"}`))
	chooseCombat(t, m, "wanted")
	chooseCombat(t, m, "hp")
	m = persistedMatch(t, m)
	if m.Phase() != "dying" || m.Owner() != 1 || m.Turn() != 1 {
		t.Fatalf("expected current player to rescue first, phase=%s seat=%d turn=%d", m.Phase(), m.Owner(), m.Turn())
	}
	combatAct(t, m, 1, []byte(`{"type":"DYING_SAVE","cardId":"rescue"}`))
	hand := field(combatPlayer(m, 0), "hand")
	if m.Player(0, "hp") != 1. || missing(findPack(hand, "kept")) || missing(findPack(hand, "wanted")) ||
		m.Turn() != 2 || !missing(combatFrame(m.state)) {
		t.Fatalf("expected retained peach, reclaimed card and next turn: hp=%v hand=%v turn=%d phase=%s frame=%v", m.Player(0, "hp"), plain(hand), m.Turn(), m.Phase(), plain(combatFrame(m.state)))
	}
}
