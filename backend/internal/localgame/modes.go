package localgame

import (
	"errors"
	"fmt"
)

type ModeDef struct {
	ID, Name, Order string
	Count           int
}

var modeDefs = map[string]ModeDef{"identity5": {"identity5", "身份暗局", "司令先手，按座次依次行动。", 5}, "team4": {"team4", "双人协作", "一 → 二 → 三 → 四；一四甲队，二三乙队。", 4}, "landlord3": {"landlord3", "斗地主", "地主一号先手，按一 → 二 → 三行动。", 3}}
var teamNames = map[string]string{"alpha": "甲队", "beta": "乙队", "landlord": "地主", "farmers": "农民"}
var roleNames = map[string]string{"commander": "司令", "staff": "参谋", "agent": "特务", "rebel": "叛徒"}
var seatsByCount = map[int][]string{3: {"self", "topRight", "topLeft"}, 4: {"self", "right", "top", "left"}, 5: {"self", "right", "topRight", "topLeft", "left"}, 6: {"self", "right", "topRight", "top", "topLeft", "left"}}

func isTeamMode(mode string) bool { return mode == "team4" || mode == "landlord3" }
func teamAt(mode string, seat int) string {
	if mode == "team4" {
		return choose(seat == 1 || seat == 4, "alpha", "beta")
	}
	if mode == "landlord3" {
		return choose(seat == 1, "landlord", "farmers")
	}
	return ""
}
func isAlly(a, b string) bool {
	if a == "" || b == "" {
		return false
	}
	return (a == b && a != "agent") || (a == "commander" && b == "staff") || (a == "staff" && b == "commander")
}
func allied(s *State, a, b int) bool {
	if a == b {
		return true
	}
	p, q := s.Players[a], s.Players[b]
	if isTeamMode(s.Mode) {
		return p.Team != "" && p.Team == q.Team
	}
	return isAlly(p.Role, q.Role)
}
func allegiance(p *Player) string {
	if p.Team == "" {
		return ""
	}
	return fmt.Sprintf("%d号 · %s", p.LogicalSeat, teamNames[p.Team])
}
func modeGoal(s *State) string {
	p := s.Players[0]
	if s.Mode == "team4" {
		return teamNames[p.Team] + " · 消灭敌队两人"
	}
	if s.Mode == "landlord3" {
		return choose(p.Team == "landlord", "地主 · 消灭两名农民", "农民 · 击败地主")
	}
	return ""
}
func (e *Engine) modePool(mode string) []string {
	out := []string{}
	for _, c := range e.Catalog {
		if e.eligibleCharacter(c, mode) {
			out = append(out, c.ID)
		}
	}
	return out
}

type DraftPlan struct {
	Mode      string   `json:"mode"`
	Seed      int64    `json:"seed"`
	HumanSeat int      `json:"humanSeat"`
	Pool      []string `json:"pool"`
	Order     []int    `json:"order"`
}

func (e *Engine) createDraft(mode string, seed int64, practice string, pool []string) (*DraftPlan, error) {
	if !isTeamMode(mode) {
		return nil, errors.New("模式不合法")
	}
	if pool == nil {
		pool = e.modePool(mode)
	}
	count := modeDefs[mode].Count
	if len(pool) < count {
		return nil, fmt.Errorf("可用技能人物不足 %d 位，无法组局。", count)
	}
	mixed, _ := shuffle(pool, seed)
	seat := int(seed%3) + 1
	if mode == "team4" {
		seat = int(seed%4) + 1
	} else if practice == "landlord" {
		seat = 1
	} else if practice == "farmer" {
		seat = int(seed%2) + 2
	}
	if mode == "team4" {
		mixed = mixed[:min(len(mixed), 8)]
	}
	return &DraftPlan{mode, seed, seat, mixed, choose(mode == "team4", []int{2, 1, 4, 3}, []int{1, 2, 3})}, nil
}
func draftCandidates(plan *DraftPlan, picks map[int]string, seat int) []string {
	used := []string{}
	for _, v := range picks {
		used = append(used, v)
	}
	remaining := filter(plan.Pool, func(id string) bool { return !includes(used, id) })
	if plan.Mode == "team4" {
		return remaining
	}
	if seat == 1 {
		return plan.Pool[:min(5, len(plan.Pool))]
	}
	rest, _ := shuffle(filter(plan.Pool, func(id string) bool { return id != picks[1] }), plan.Seed+31)
	n := min(3, len(rest)/2)
	return rest[(seat-2)*n : (seat-1)*n]
}
func draftConfig(plan *DraftPlan, picks map[int]string) (*GameConfig, error) {
	for _, seat := range plan.Order {
		if picks[seat] == "" {
			return nil, errors.New("尚未完成选将")
		}
	}
	n := modeDefs[plan.Mode].Count
	chars := []string{}
	for i := 0; i < n; i++ {
		id := picks[(plan.HumanSeat-1+i)%n+1]
		if includes(chars, id) || !includes(plan.Pool, id) {
			return nil, errors.New("人物配置不合法")
		}
		chars = append(chars, id)
	}
	return &GameConfig{Mode: plan.Mode, Seed: plan.Seed, Chars: chars, HumanSeat: plan.HumanSeat}, nil
}
func rollIdentity(seed int64) ([]string, int64) {
	return shuffle([]string{"commander", "staff", "agent", "rebel", "rebel"}, seed)
}
func candidates(pool, exclude []string, k int, seed int64) []string {
	out, _ := shuffle(filter(pool, func(c string) bool { return !includes(exclude, c) }), seed)
	return out[:min(k, len(out))]
}

type IdentityPickPlan struct {
	Roles         []string `json:"roles"`
	Commander     int      `json:"commander"`
	CommanderChar string   `json:"commanderChar"`
	Mine          []string `json:"mine"`
}

func (e *Engine) identityPickPlan(seed int64) (*IdentityPickPlan, error) {
	pool := e.modePool("identity5")
	if len(pool) < 5 {
		return nil, errors.New("当前模式可用角色不足五位，请联系管理员检查角色包与模式配置。")
	}
	roles, _ := rollIdentity(seed)
	commander := indexOf(roles, "commander")
	cc := ""
	excluded := []string{}
	if commander != HUMAN {
		cc = candidates(pool, nil, 1, seed+7)[0]
		excluded = append(excluded, cc)
	}
	return &IdentityPickPlan{roles, commander, cc, candidates(pool, excluded, 3, seed+13)}, nil
}
func (e *Engine) identityPickConfig(seed int64, pick string) (*GameConfig, error) {
	plan, err := e.identityPickPlan(seed)
	if err != nil {
		return nil, err
	}
	if !includes(plan.Mine, pick) {
		return nil, errors.New("请选择一位候选人物")
	}
	chars := make([]string, 5)
	chars[0] = pick
	if plan.CommanderChar != "" {
		chars[plan.Commander] = plan.CommanderChar
	}
	rest := candidates(e.modePool("identity5"), filter(chars, func(s string) bool { return s != "" }), 5, seed+29)
	for i := range chars {
		if chars[i] == "" {
			chars[i], rest = rest[0], rest[1:]
		}
	}
	return &GameConfig{Mode: "identity5", Seed: seed, Chars: chars, Roles: plan.Roles}, nil
}

var PresetConfigs = map[string]GameConfig{
	"DEMO6_CONFIG":        {Mode: "demo6", Seed: 19310918, Chars: []string{"du", "huang", "zhang", "hudie", "ruan", "zhou"}},
	"JIANG_DEMO_CONFIG":   {Mode: "demo6", Seed: 20261018, Chars: []string{"jiang", "du", "huang", "zhang", "ruan", "zhou"}, SkillDemo: true},
	"LANPING_DEMO_CONFIG": {Mode: "demo6", Seed: 1938, Chars: []string{"lanping", "du", "huang", "zhang", "ruan", "zhou"}, SkillDemo: true},
	"WANGYQ_DEMO_CONFIG":  {Mode: "demo6", Seed: 1932, Chars: []string{"wangyq", "du", "huang", "zhang", "ruan", "zhou"}, SkillDemo: true},
	"WANGJW_DEMO_CONFIG":  {Mode: "demo6", Seed: 1910, Chars: []string{"wangjw", "du", "huang", "zhang", "ruan", "zhou"}, SkillDemo: true},
	"SHINJI_DEMO_CONFIG":  {Mode: "demo6", Seed: 1145, Chars: []string{"shinji", "du", "huang", "zhang", "ruan", "zhou"}, SkillDemo: true},
	"LUXUN_DEMO_CONFIG":   {Mode: "demo6", Seed: 1936, Chars: []string{"luxun", "du", "huang", "zhangxl", "ruan", "zhou"}, SkillDemo: true},
	"ZHANGXL_DEMO_CONFIG": {Mode: "demo6", Seed: 1940, Chars: []string{"zhangxl", "du", "huang", "luxun", "ruan", "zhou"}, SkillDemo: true},
	"DAILI_DEMO_CONFIG":   {Mode: "demo6", Seed: 1946, Chars: []string{"daili", "du", "huang", "zhang", "ruan", "zhou"}, SkillDemo: true},
	"SONG_DEMO_CONFIG":    {Mode: "demo6", Seed: 20261019, Chars: []string{"songml", "jiang", "daili", "huang", "ruan", "zhou"}, SkillDemo: true},
	"SONG_OTHER_CONFIG":   {Mode: "demo6", Seed: 20261019, Chars: []string{"du", "songml", "daili", "huang", "ruan", "zhou"}, SkillDemo: true},
	"JIANG_ALLY_CONFIG":   {Mode: "identity5", Seed: 20261018, Chars: []string{"du", "jiang", "huang", "zhang", "ruan"}, Roles: []string{"staff", "commander", "rebel", "rebel", "agent"}, SkillDemo: true},
	"TUTORIAL_CONFIG":     {Mode: "identity5", Seed: 1930, Chars: []string{"du", "huang", "zhang", "hudie", "ruan"}, Roles: []string{"commander", "rebel", "staff", "agent", "rebel"}, Tutorial: true},
}
