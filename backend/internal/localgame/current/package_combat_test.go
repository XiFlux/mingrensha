package current

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"mingrensha/backend/internal/content"
	"os"
	"testing"
)

func TestPackArmorInkDonorAndPublicConditionalDamage(t *testing.T) {
	t.Run("armor threshold and recipient", func(t *testing.T) {
		ch := officialSheet(t, "tokugawa_gashuin")
		ch.ID = "guest_armorer"
		m := frozenTestMatch(t, ch)
		var s V = packagePlayer(m.state, 0., "armorPoints", 1.)
		if !truth(canReadInk(field(field(s, "players"), 0.))) {
			t.Fatal("armor no longer grants sight")
		}
		s = settlePackages(enforceSnow(packagePlayer(s, 0., "armorPoints", 0.), s))
		p := field(field(s, "players"), 0.)
		if truth(canReadInk(p)) || len(items(field(p, "hand"))) == 0 {
			t.Fatal("wrong sight")
		}
		for _, c := range items(field(p, "hand")) {
			if field(c, "ink") != true {
				t.Fatal("hand not inked")
			}
		}
		s = packagePlayer(s, 0., "hp", 2.)
		m.state = settlePackages(queuePackage(s, "damage.received", 0., object(pair{"target", 0.}, pair{"source", 1.}, pair{"amount", 1.}))).(*record)
		pr := field(m.state, "skillPrompt")
		if field(pr, "skill") != "yuxue" || len(items(field(pr, "options"))) != 3 {
			t.Fatalf("missing donation %+v", plain(pr))
		}
		if e := m.Act(0, packageAnswer(t, m, "1")); e != nil {
			t.Fatal(e)
		}
		if m.Player(1, "armorPoints") != number(field(p, "maxHp"))-2 {
			t.Fatal("armor used wrong damage amount")
		}
	})
	t.Run("damage source must satisfy both conditions", func(t *testing.T) {
		ch := officialSheet(t, "zhangxl")
		ch.ID = "guest_target"
		m := frozenTestMatch(t, ch)
		var s V = packagePlayer(m.state, 0., "hp", 2.)
		s = packagePlayer(s, 0., "hand", array())
		if field(predictDamage(s, 0., 1., 1., false), "amount") != 2. {
			t.Fatal("damage not increased")
		}
		s = packagePlayer(s, 1., "hand", array())
		if field(predictDamage(s, 0., 1., 1., false), "amount") != 1. {
			t.Fatal("damage increased on tied hands")
		}
	})
	t.Run("highest health including tie", func(t *testing.T) {
		ch := officialSheet(t, "huang")
		ch.ID = "guest_leader"
		m := frozenTestMatch(t, ch)
		s := packagePlayer(m.state, 0., "hp", 4.)
		if !truth(wangweiBlocked(s, 1., 0., 1.)) {
			t.Fatal("tied leader must block")
		}
		s = packagePlayer(s, 0., "hp", 3.)
		if truth(wangweiBlocked(s, 1., 0., 1.)) {
			t.Fatal("not highest")
		}
	})
}
func TestPackageInkLossRescuesNestedVictims(t *testing.T) {
	ch := officialSheet(t, "shinji")
	ch.ID = "guest_ink"
	m := frozenTestMatch(t, ch)
	var s V = m.state
	black := privateTestCard("black", "club", "shan")
	setField(black, "ink", true)
	s = packagePlayer(s, 1., "hand", array(black))
	s = packagePlayer(s, 1., "hp", 1.)
	s = packagePlayer(s, 2., "hp", 0.)
	s = packagePlayer(s, 0., "hand", array(privateTestCard("save", "heart", "tao")))
	parent := object(pair{"victim", 2.}, pair{"source", 0.}, pair{"queue", array(0.)}, pair{"packChecked", true})
	s = object(spread{s}, pair{"phase", "dying"}, pair{"dying", parent})
	after := packagePlayer(s, 1., "hand", array())
	after = object(spread{after}, pair{"discard", array(black)})
	m.state = settlePackages(dafen(s, after)).(*record)
	cur := field(m.state, "dying")
	if field(cur, "victim") != 1. {
		t.Fatalf("nested victim %+v", plain(cur))
	}
	stack := items(field(m.state, "dyingStack"))
	if len(stack) != 1 || field(stack[0], "victim") != 2. {
		t.Fatal("lost original rescue")
	}
	r := persistedMatch(t, m)
	if r.Phase() != "dying" || field(field(r.state, "dying"), "victim") != 1. {
		t.Fatal("wrong restored window")
	}
}
func TestPackageDeckAdditionsAndZeroCatalog(t *testing.T) {
	ch := officialSheet(t, "daili")
	ch.ID = "guest_dealer"
	m := frozenTestMatch(t, ch)
	owner := field(field(m.state, "players"), 0.)
	if len(items(packOpeningCards(owner))) != 3 || maxTargets(m.state, 0., privateTestCard("shot", "club", "ansha")) != 2. {
		t.Fatal("deck or target overrides missing")
	}
	c, e := NewCatalog(json.RawMessage("[]"))
	if e != nil {
		t.Fatal(e)
	}
	pool, e := c.Call("modePool", []json.RawMessage{json.RawMessage(`"identity5"`)})
	if e != nil || string(pool) != "[]" {
		t.Fatal("empty catalog acquired builtin roles")
	}
}

func TestPackageModesCompleteWithOfficialDirectory(t *testing.T) {
	raw, err := os.ReadFile("../../../../public/assets/packages/index.json")
	if err != nil {
		t.Fatal(err)
	}
	var index content.PackageIndex
	if err = json.Unmarshal(raw, &index); err != nil {
		t.Fatal(err)
	}
	modes := []string{"landlord3", "team4", "identity5", "identity8"}
	offset := 0
	for j, mode := range modes {
		t.Run(mode, func(t *testing.T) {
			count := Capacity(mode)
			ids := []string{}
			for i := 0; i < count; i++ {
				ids = append(ids, index.Characters[(i+offset)%len(index.Characters)].ID)
			}
			offset += count
			seed := 121 + 17*j
			roles, _, _ := Draft(mode, seed)
			m, err := NewMatchWithCatalog(mode, seed, ids, roles, []int{}, raw, nil)
			if err != nil {
				t.Fatal(err)
			}
			previous := ""
			repeats := 0
			for i := 0; i < 14000; i++ {
				if m.Phase() == "over" {
					t.Logf("%s %d 步，第 %d 轮结束", mode, i, m.Round())
					return
				}
				key := fmt.Sprintf("%v:%v:%v:%v:%v:%v:%v", m.Phase(), m.Turn(), m.Round(), field(m.state, "logSeq"), field(m.state, "seq"), field(m.state, "packSequence"), field(field(m.state, "skillPrompt"), "type"))
				if key == previous {
					repeats++
				} else {
					repeats = 0
				}
				previous = key
				if repeats > 24 {
					t.Fatalf("不再推进 %s 席位 %d 决策 %+v", key, m.Owner(), plain(aiDecide(m.state)))
				}
				if _, err = m.Advance(true, make([]bool, count)); err != nil {
					t.Fatal(err)
				}
			}
			t.Fatalf("超出步数，阶段 %s，轮 %d", m.Phase(), m.Round())
		})
	}
}

// Hash every private state transition with deterministic entity IDs. Server-side
// opaque ID remapping is covered separately; it deliberately uses secure randomness.
func TestPackageReplayParity(t *testing.T) {
	b, e := os.ReadFile("../../../../public/assets/packages/index.json")
	if e != nil {
		t.Fatal(e)
	}
	catalog, e := NewCatalog(b)
	if e != nil {
		t.Fatal(e)
	}
	var chars []string
	for _, d := range items(catalog.rows) {
		chars = append(chars, str(field(d, "id")))
	}
	offset := 0
	for j, mode := range []string{"landlord3", "team4", "identity5", "identity8"} {
		t.Run(mode, func(t *testing.T) {
			ids := make([]string, Capacity(mode))
			for i := range ids {
				ids[i] = chars[(i+offset)%len(chars)]
			}
			offset += len(ids)
			seed := 713 + int(j)*23
			roles, _, _ := Draft(mode, seed)
			cfg, _ := json.Marshal(map[string]any{"mode": mode, "seed": seed, "chars": ids, "roles": roles, "humanIds": []int{}, "humanSeat": 1})
			initial, e := catalog.Call("createGame", []json.RawMessage{cfg})
			if e != nil {
				t.Fatal(e)
			}
			var m Match
			if e = m.UnmarshalJSON(initial); e != nil {
				t.Fatal(e)
			}
			h := sha256.New()
			for i := 0; i < 8000; i++ {
				// Plain conversion sorts map keys and skips absent fields equally on native and Wasm.
				snapshot := plain(m.state).(map[string]any)
				stripMetricClock(snapshot["eightMetrics"])
				raw, err := json.Marshal(snapshot)
				if err != nil {
					t.Fatal(err)
				}
				h.Write(raw)
				if m.Phase() == "over" {
					t.Logf("REPLAY %s %d %x", mode, i, h.Sum(nil))
					return
				}
				if _, err = m.Advance(true, nil); err != nil {
					t.Fatal(err)
				}
			}
			t.Fatal("replay did not finish")
		})
	}
}

// Real elapsed times belong to the eight-seat diagnostics and are not rules inputs.
func stripMetricClock(metrics any) {
	switch value := metrics.(type) {
	case map[string]any:
		delete(value, "startedAt")
		delete(value, "elapsedMs")
		for _, v := range value {
			stripMetricClock(v)
		}
	case []any:
		for _, v := range value {
			stripMetricClock(v)
		}
	}
}
