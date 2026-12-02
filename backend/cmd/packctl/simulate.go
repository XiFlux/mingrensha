package main

import (
	"encoding/json"
	"fmt"
	"os"
	"sort"

	"mingrensha/backend/internal/characterpkg"
	"mingrensha/backend/internal/content"
	"mingrensha/backend/internal/localgame/current"
)

// Seat zero is the package under test. Other seats are inert fixtures so another
// character cannot accidentally satisfy the scenario's expected activation.
func simulate(raw []byte, pack *characterpkg.DecodedV2) error {
	if pack.Character == nil {
		return fmt.Errorf("皮肤没有可模拟的规则")
	}
	scenarios, err := characterpkg.V2Scenarios(raw)
	if err != nil {
		return err
	}
	playToEnd := len(scenarios) == 0
	if playToEnd {
		scenarios = map[string]characterpkg.Scenario{"sample": {Mode: "team4", Seed: 1931, Steps: 1500}}
	}
	names := make([]string, 0, len(scenarios))
	for n := range scenarios {
		names = append(names, n)
	}
	sort.Strings(names)
	for _, name := range names {
		s := scenarios[name]
		rows := []content.Character{*pack.Character}
		ids := []string{pack.Character.ID}
		for i := 1; i < current.Capacity(s.Mode); i++ {
			id := fmt.Sprintf("packfixture%d", i)
			if id == ids[0] {
				id += "seat"
			}
			rows = append(rows, content.Character{ID: id, Name: id, FormatVersion: 2, HP: 4, MaxHP: 4})
			ids = append(ids, id)
		}
		var roles []string
		switch s.Mode {
		case "identity5":
			roles = []string{"commander", "staff", "agent", "rebel", "rebel"}
		case "identity8":
			roles = []string{"commander", "staff", "staff", "rebel", "rebel", "rebel", "rebel", "agent"}
		}
		roster, err := json.Marshal(rows)
		if err != nil {
			return err
		}
		m, err := current.NewMatchWithCatalog(s.Mode, s.Seed, ids, roles, []int{}, roster, nil)
		if err != nil {
			return fmt.Errorf("%s: %w", name, err)
		}
		activated := false
		steps := 0
		for {
			if s.Expect.Skill != "" && !activated {
				view := m.PlayerView(0).(map[string]any)
				cues, _ := view["skillCues"].([]any)
				for _, entry := range cues {
					c, _ := entry.(map[string]any)
					if c["skill"] == s.Expect.Skill && fmt.Sprint(c["pid"]) == "0" {
						activated = true
					}
				}
			}
			if m.Phase() == "over" || steps >= s.Steps {
				break
			}
			changed, err := m.Advance(true, nil)
			if err != nil {
				return fmt.Errorf("%s 第 %d 步: %w", name, steps+1, err)
			}
			if !changed {
				return fmt.Errorf("%s 第 %d 步未能继续", name, steps+1)
			}
			steps++
		}
		if playToEnd && m.Phase() != "over" {
			return fmt.Errorf("%s: 达到 %d 步模拟上限，牌局尚未结束", name, steps)
		}
		if s.Expect.Skill != "" && !activated {
			return fmt.Errorf("%s: 未观察到角色发动 %s", name, s.Expect.Skill)
		}
		turns := 0
		for i := range ids {
			if n, ok := m.Player(i, "turns").(float64); ok {
				turns += int(n)
			}
		}
		if turns < s.Expect.MinTurns {
			return fmt.Errorf("%s: 完成 %d 回合，预期至少 %d", name, turns, s.Expect.MinTurns)
		}
		winner := ""
		if m.Phase() == "over" {
			winner = m.ResultTitle()
		}
		if s.Expect.Winner != "" && winner != s.Expect.Winner {
			return fmt.Errorf("%s: 胜负 %q 与预期 %q 不符", name, winner, s.Expect.Winner)
		}
		if err = json.NewEncoder(os.Stdout).Encode(map[string]any{"scenario": name, "mode": s.Mode, "seed": s.Seed, "steps": steps, "turns": turns, "winner": winner, "skillObserved": activated}); err != nil {
			return err
		}
	}
	return nil
}
