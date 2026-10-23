package localgame

import (
	"encoding/json"
	"fmt"
	"sort"
	"strings"
)

func (e *Engine) nameOf(s *State, pid int) string {
	return e.displayName(s, pid)
}
func roleName(role string) string { return roleNames[role] }
func (e *Engine) pushLog(s *State, text string, tone ...string) *State {
	t := "normal"
	if len(tone) > 0 {
		t = tone[0]
	}
	s.Log = append(s.Log, LogEntry{s.LogSeq, s.Round, text, t})
	s.LogSeq++
	if len(s.Log) > 160 {
		s.Log = s.Log[len(s.Log)-160:]
	}
	return s
}
func (e *Engine) updatePlayer(s *State, pid int, fn func(*Player) *Player) *State {
	b, _ := json.Marshal(s.Players[pid])
	var p Player
	_ = json.Unmarshal(b, &p)
	s.Players[pid] = fn(&p)
	return s
}
func (e *Engine) recordMove(s *State, event CardMove) *State {
	s.CardMoveSeq++
	event.ID = s.CardMoveSeq
	s.CardMoves = append(s.CardMoves, event)
	if len(s.CardMoves) > 128 {
		s.CardMoves = s.CardMoves[len(s.CardMoves)-128:]
	}
	return s
}
func (e *Engine) draw(s *State, pid, n int) *State {
	got := []*Card{}
	for i := 0; i < n; i++ {
		if len(s.Deck) == 0 {
			s.Deck, s.RNG = shuffle(s.Discard, s.RNG)
			s.Discard = []*Card{}
		}
		if len(s.Deck) == 0 {
			break
		}
		got = append(got, s.Deck[0])
		s.Deck = s.Deck[1:]
	}
	if len(got) > 0 {
		s.LastDraw = &DrawEvent{pid, len(got), s.Seq}
	}
	s.Seq++
	s = e.updatePlayer(s, pid, func(p *Player) *Player { p.Hand = append(p.Hand, got...); return p })
	for _, c := range got {
		s = e.recordMove(s, CardMove{Reason: "draw", From: MoveLocation{Area: "deck"}, To: MoveLocation{PID: intp(pid), Area: "hand"}, Card: c})
	}
	return s
}
func (e *Engine) createGame(config GameConfig) (*State, error) {
	n := len(config.Chars)
	if n < 3 || n > 6 {
		return nil, fmt.Errorf("模式人数不合法")
	}
	humanSeat := config.HumanSeat
	if humanSeat == 0 {
		humanSeat = 1
	}
	if isTeamMode(config.Mode) {
		seen := map[string]bool{}
		for _, id := range config.Chars {
			seen[id] = true
		}
		if n != modeDefs[config.Mode].Count || len(seen) != n || humanSeat < 1 || humanSeat > n {
			return nil, fmt.Errorf("模式人数、人物或逻辑座次不合法")
		}
	}
	deck0 := buildDeck(choose(config.Mode != "demo6" || config.SkillDemo, "junzheng", "basic"))
	fixed := []*Card{}
	if config.Mode == "demo6" {
		for _, k := range choose(config.SkillDemo, []string{"sha", "wuzhong", "shan", "tao"}, []string{"sha", "sha", "shan", "tao"}) {
			c := find(deck0, func(c *Card) bool { return c.Kind == k && !includes(fixed, c) })
			fixed = append(fixed, c)
		}
	}
	deck, seed := shuffle(filter(deck0, func(c *Card) bool { return !includes(fixed, c) }), config.Seed)
	players := []*Player{}
	for i, id := range config.Chars {
		logicalSeat := i + 1
		if isTeamMode(config.Mode) {
			logicalSeat = (humanSeat-1+i)%n + 1
		}
		team := teamAt(config.Mode, logicalSeat)
		nh := 4
		if config.Mode == "team4" && logicalSeat == 4 {
			nh = 5
		}
		hand := []*Card{}
		if i == 0 && len(fixed) > 0 {
			hand = fixed
		} else {
			nh = min(nh, len(deck))
			hand, deck = deck[:nh], deck[nh:]
		}
		role := ""
		if config.Mode == "identity5" && i < len(config.Roles) {
			role = config.Roles[i]
		}
		c, err := e.resolveCharacter(id, config.Mode)
		if err != nil {
			return nil, err
		}
		initial := c.HP
		if c.InitialHP != nil {
			initial = *c.InitialHP
		}
		maximum := c.MaxHP
		if maximum == 0 {
			maximum = c.HP
		}
		bonus := choose(role == "commander" || team == "landlord", 1, 0)
		p := &Player{ID: i, CharID: id, HP: initial + bonus, MaxHP: maximum + bonus, Hand: hand, Alive: true, Seat: seatsByCount[n][i], IsHuman: i == 0, Role: role, RoleOpen: role == "commander"}
		if isTeamMode(config.Mode) {
			p.LogicalSeat = logicalSeat
			p.Team = team
			p.mark("normalDraws")
		}
		players = append(players, p)
	}
	if config.Tutorial {
		for _, p := range players {
			deck = append(deck, p.Hand...)
		}
		take := func(kinds []string) []*Card {
			out := []*Card{}
			for _, k := range kinds {
				for i, c := range deck {
					if c.Kind == k {
						out = append(out, c)
						deck = append(deck[:i:i], deck[i+1:]...)
						break
					}
				}
			}
			return out
		}
		players[0].Hand = take([]string{"sha", "shan", "tao", "sha", "jiu", "shan", "sha"})
		players[1].Hand = take([]string{"sha", "sha", "tao", "jiu"})
		for _, p := range players[2:] {
			p.Hand = take([]string{"shan", "tao", "jiu", "shan"})
		}
		top := take([]string{"tao", "shan"})
		deck = append(top, deck...)
	}
	if config.HandDemo > 0 {
		n := min(config.HandDemo, len(deck))
		players[0].Hand = append(players[0].Hand, deck[:n]...)
		deck = deck[n:]
	}
	if config.InkDemo {
		for i, c := range players[0].Hand {
			if i < 2 {
				c.Ink = true
			}
		}
	}
	if config.EquipDemo {
		for _, p := range players {
			for _, slot := range []string{"weapon", "armor", "plus", "minus"} {
				for i, c := range deck {
					eq := cardDefs[c.Kind].Equip
					if eq != nil && eq.Slot == slot {
						if (p.ID+len(slot))%3 != 0 {
							p.Equips.Set(slot, c)
							deck = append(deck[:i:i], deck[i+1:]...)
						}
						break
					}
				}
			}
		}
	}
	first := 0
	for _, p := range players {
		if (config.Mode == "identity5" && p.Role == "commander") || (isTeamMode(config.Mode) && p.LogicalSeat == 1) {
			first = p.ID
			break
		}
	}
	s := &State{Mode: config.Mode, Players: players, Deck: deck, Discard: []*Card{}, Turn: first, FirstTurn: first, Round: 1, Phase: "play", EffectQueue: []*Pending{}, Table: []TableCard{}, SelectedTargets: []int{}, DiscardSel: []string{}, Log: []LogEntry{}, CardMoves: []CardMove{}, RNG: seed}
	for _, p := range players {
		e.initialisePlayerSkills(s, p.ID)
		if p.LP != nil && config.LPTurns > 0 {
			p.Turns = config.LPTurns
		}
	}
	if isTeamMode(s.Mode) {
		for i := 1; i <= n; i++ {
			for _, p := range players {
				if p.LogicalSeat == i {
					s.RoundQueue = append(s.RoundQueue, p.ID)
				}
			}
		}
	}
	if s.Mode == "identity5" {
		e.pushLog(s, fmt.Sprintf("身份场开局：司令 %s（体力 %d/%d）。你的身份是【%s】。", e.nameOf(s, first), players[first].HP, players[first].MaxHP, roleName(players[0].Role)), "system")
		if config.SkillDemo {
			e.pushLog(s, "盟友技能试演：你为参谋，蒋介石为司令；技能和身份规则均使用正式对局结算。", "system")
		}
	} else if isTeamMode(s.Mode) {
		e.pushLog(s, fmt.Sprintf("%s开局：%s 你为%d号%s。", modeDefs[s.Mode].Name, modeDefs[s.Mode].Order, players[0].LogicalSeat, teamNames[players[0].Team]), "system")
	} else {
		msg := "演示对局开始：六人均为 4/4 白板，无角色技能。"
		if config.SkillDemo {
			msg = e.nameOf(s, 0) + "技能试演：六人，无身份与距离；属性与技能规则使用正式对局结算。"
		}
		e.pushLog(s, msg, "system")
	}
	for _, p := range players {
		if e.has(s, p.ID, "lizhi") {
			before := len(s.Players[p.ID].Hand)
			s = e.draw(s, p.ID, 2)
			e.pushLog(s, fmt.Sprintf("%s 发动【丽质】，游戏开始时额外摸 %d 张牌，手牌上限始终+2。", e.nameOf(s, p.ID), len(s.Players[p.ID].Hand)-before), "system")
		}
		if skill := e.declaredSkill(s, p.ID, "start_draw"); skill != nil {
			before := len(s.Players[p.ID].Hand)
			s = e.draw(s, p.ID, e.templateAmount(s, p.ID, "start_draw"))
			e.pushLog(s, fmt.Sprintf("%s 发动【%s】，游戏开始时额外摸 %d 张牌。", e.nameOf(s, p.ID), skill.Name, len(s.Players[p.ID].Hand)-before), "system")
		}
	}
	return e.beginTurn(s), nil
}
func (e *Engine) distance(s *State, a, b int) int {
	if a == b {
		return 0
	}
	n := len(s.Players)
	walk := func(dir int) int {
		d := 0
		for i := (a + dir + n) % n; ; i = (i + dir + n) % n {
			if s.Players[i].Alive {
				d++
			}
			if i == b {
				return d
			}
		}
	}
	base := min(walk(1), walk(-1))
	return max(1, base-choose(s.Players[a].Equips.Minus != nil, 1, 0)+choose(s.Players[b].Equips.Plus != nil, 1, 0))
}
func (e *Engine) attackRange(s *State, pid int) int {
	w := s.Players[pid].Equips.Weapon
	if w != nil {
		eq := cardDefs[w.Kind].Equip
		if eq != nil && eq.Range > 0 {
			return eq.Range
		}
	}
	return 1
}
func (e *Engine) hasWeapon(s *State, pid int, k string) bool { return hasWeapon(s, pid, k) }
func (e *Engine) usesDistance(s *State) bool                 { return usesDistance(s) }
func (e *Engine) shaLimit(s *State, ids ...int) int {
	pid := s.Turn
	if len(ids) > 0 {
		pid = ids[0]
	}
	p := s.Players[pid]
	return 1 + choose(p.LP != nil && p.LP.Luanquan, 1, 0) + choose(s.Mode == "landlord3" && p.Team == "landlord", 1, 0)
}
func (e *Engine) handLimit(s *State, ids ...int) int {
	pid := s.Turn
	if len(ids) > 0 {
		pid = ids[0]
	}
	p := s.Players[pid]
	return max(0, max(0, p.HP)+choose(e.has(s, pid, "lizhi"), 2, 0)+choose(p.Equips.Armor != nil && p.Equips.Armor.Kind == "shinjibag", 2, 0)-choose(p.Yuhuo, 1, 0)+e.templateAmount(s, pid, "hand_limit"))
}
func (e *Engine) discardNeed(s *State, ids ...int) int {
	pid := s.Turn
	if len(ids) > 0 {
		pid = ids[0]
	}
	p := s.Players[pid]
	if !p.Alive || (p.LP != nil && p.LP.Luanquan) {
		return 0
	}
	h := realHand(p)
	if e.has(s, pid, "dafen") {
		h = filter(h, func(c *Card) bool { return !c.Ink })
	}
	return max(0, len(h)-e.handLimit(s, pid))
}
func (e *Engine) legalTargets(s *State, pid int, c *Card) []int {
	out := []int{}
	if c == nil || !cardDefs[c.Kind].NeedsTarget {
		return out
	}
	for _, p := range s.Players {
		if !p.Alive || p.ID == pid || e.fudiBlocked(s, pid, p.ID, c.Kind) {
			continue
		}
		hm := e.hengmei(s, pid, c)
		ok := true
		switch c.Kind {
		case "sha":
			ok = hm || !usesDistance(s) || e.distance(s, pid, p.ID) <= e.attackRange(s, pid)
		case "chai":
			ok = cardCount(p) > 0
		case "shun":
			ok = cardCount(p) > 0 && (hm || !usesDistance(s) || e.distance(s, pid, p.ID) <= 1)
		case "ansha":
			ok = e.has(s, pid, "anliu") || (c.Converted && e.has(s, pid, "guilu")) || ((hm || e.distance(s, pid, p.ID) <= 1) && (e.has(s, pid, "chujian") || p.HP >= s.Players[pid].HP))
		}
		if ok {
			out = append(out, p.ID)
		}
	}
	return out
}
func (e *Engine) maxTargets(s *State, pid int, c *Card) int {
	return choose(c.Kind == "ansha" && e.has(s, pid, "anliu"), 2, 1)
}
func (e *Engine) aoeTargets(s *State, pid int, kind string) []int {
	o := []int{}
	n := len(s.Players)
	for j := 1; j < n; j++ {
		i := (pid + j) % n
		p := s.Players[i]
		if p.Alive && !(p.LP != nil && p.LP.Xigu) && !e.fudiBlocked(s, pid, i, kind) {
			o = append(o, i)
		}
	}
	return o
}

var ANSHA_PROBE = &Card{ID: "__ansha", Kind: "ansha", Suit: "spade", Rank: 1}

func (e *Engine) anliuUsability(s *State, pid int) Usability {
	p := s.Players[pid]
	if !e.has(s, pid, "anliu") {
		return Usability{false, "没有此技能"}
	}
	if p.AnliuUsed {
		return Usability{false, "本回合已发动过【暗流】"}
	}
	if s.Turn != pid || s.Phase != "play" {
		return Usability{false, "只能在出牌阶段发动"}
	}
	if len(p.Hand) == 0 {
		return Usability{false, "没有手牌"}
	}
	if len(e.legalTargets(s, pid, ANSHA_PROBE)) == 0 {
		return Usability{false, "没有可指定的角色"}
	}
	return Usability{OK: true}
}
func (e *Engine) cardUsability(s *State, pid int, c *Card) Usability {
	p := s.Players[pid]
	if pid == 0 && s.AnliuMode && s.Phase == "play" && s.Turn == pid && c.ID != ANSHA_PROBE.ID && c.Kind != "ansha" {
		return e.anliuUsability(s, pid)
	}
	if s.Phase == "discard" && pid == 0 {
		if c.Ink && e.has(s, pid, "dafen") {
			return Usability{false, "【达奋】墨水牌不占手牌上限，无需弃置"}
		}
		return Usability{OK: true}
	}
	if e.inkHidden(s, pid, c) && (s.Phase == "respond" || (s.Phase == "play" && s.Turn == pid)) {
		return Usability{OK: true}
	}
	if s.Phase == "respond" && pid == 0 {
		need := "shan"
		if s.Ask != nil {
			need = s.Ask.Need
		}
		if c.Kind != need {
			return Usability{false, "此时需要打出【" + cardDefs[need].Name + "】"}
		}
		against := e.respondAgainst(s)
		if against != nil && e.fudiBlocked(s, pid, *against, c.Kind) {
			return Usability{false, "【附敌】：不能用" + cardDefs[c.Kind].Type + "响应" + e.nameOf(s, *against)}
		}
		return Usability{OK: true}
	}
	if s.Phase == "dying" {
		if c.Kind == "tao" || (c.Kind == "jiu" && s.Dying != nil && s.Dying.Victim == pid) {
			return Usability{OK: true}
		}
		return Usability{false, "濒死求援时只能使用【桃】（自救也可用【酒】）"}
	}
	if s.Turn != pid || s.Phase != "play" {
		return Usability{false, "不是你的出牌阶段"}
	}
	switch c.Kind {
	case "sha":
		times := s.ShaTimes
		if times == 0 && s.ShaUsed {
			times = 1
		}
		if s.ShaUsed && !hasWeapon(s, pid, "tommy") && !e.hengmei(s, pid, c) && times >= e.shaLimit(s, pid) {
			return Usability{false, fmt.Sprintf("本回合【杀】次数已用尽（上限 %d）", e.shaLimit(s, pid))}
		}
		if len(e.legalTargets(s, pid, c)) == 0 {
			return Usability{false, "攻击范围内没有可指定的角色"}
		}
	case "shan":
		return Usability{false, "【闪】只能在成为【杀】的目标时打出"}
	case "tao":
		if p.HP >= p.MaxHP {
			return Usability{false, "体力已满，不能使用【桃】"}
		}
	case "jiu":
		if p.JiuUsed && !e.hengmei(s, pid, c) {
			return Usability{false, "本回合已使用过【酒】"}
		}
	case "juedou", "chai", "shun", "ansha":
		if len(e.legalTargets(s, pid, c)) == 0 {
			msg := "没有可指定的角色"
			if c.Kind == "shun" {
				msg = "距离 1 以内没有区域内有牌的角色"
			}
			if c.Kind == "ansha" {
				msg = "距离 1 以内没有体力值不小于你的角色"
			}
			return Usability{false, msg}
		}
	}
	return Usability{OK: true}
}
func (e *Engine) selectedCard(s *State) *Card {
	c := findCard(s.Players[0].Hand, s.SelectedCardID)
	if c == nil {
		return nil
	}
	x := *c
	if e.guiluActive(s, 0) {
		x.Kind = s.GuiluAs
		if x.Kind == "" {
			x.Kind = "ansha"
		}
		x.Converted = true
		return &x
	}
	if s.AnliuMode && s.Phase == "play" {
		x.Kind = "ansha"
		return &x
	}
	return c
}
func (e *Engine) playButtonState(s *State) Usability {
	if s.Phase != "play" || s.Turn != 0 {
		return Usability{false, "等待其他角色行动"}
	}
	c := e.selectedCard(s)
	if c == nil {
		return Usability{false, "请先选择一张手牌"}
	}
	if e.inkHidden(s, 0, c) {
		return Usability{false, "墨水牌看不清：请点“揭示使用”"}
	}
	u := e.cardUsability(s, 0, c)
	if !u.OK {
		return u
	}
	if s.AnliuMode {
		u = e.anliuUsability(s, 0)
		if !u.OK {
			return u
		}
	}
	if cardDefs[c.Kind].NeedsTarget && len(s.SelectedTargets) == 0 {
		return Usability{false, "请选择一名目标角色"}
	}
	return Usability{OK: true}
}
func (e *Engine) taoNeeded(s *State) int {
	if s.Dying == nil {
		return 0
	}
	return max(0, 1-s.Players[s.Dying.Victim].HP)
}
func (e *Engine) dyingAsker(s *State) *int {
	if s.Phase != "dying" || s.Dying == nil || len(s.Dying.Queue) == 0 {
		return nil
	}
	return intp(s.Dying.Queue[0])
}
func (e *Engine) playCard(s *State, pid int, cardID string, pending *Pending, note string) *State {
	c := findCard(s.Players[pid].Hand, cardID)
	if c == nil {
		return s
	}
	s = e.updatePlayer(s, pid, func(p *Player) *Player { p.Hand = removeCard(p.Hand, cardID); return p })
	if note != "响应" {
		s = e.huobi(s, pid, c)
	}
	s.Table = append(s.Table, TableCard{c, pid, s.Seq, note})
	s.Seq++
	s.Phase = "resolving"
	s.Pending = pending
	s.SelectedCardID = ""
	s.SelectedTargets = []int{}
	return s
}
func (e *Engine) checkResult(s *State) *GameResult {
	alive := filter(s.Players, func(p *Player) bool { return p.Alive })
	ids := func(ps []*Player) []int {
		o := []int{}
		for _, p := range ps {
			o = append(o, p.ID)
		}
		return o
	}
	if isTeamMode(s.Mode) {
		if len(alive) == 0 {
			return &GameResult{[]int{}, "平局", "双方均无存活角色。"}
		}
		team := alive[0].Team
		if len(filter(alive, func(p *Player) bool { return p.Team != team })) == 0 {
			return &GameResult{ids(filter(s.Players, func(p *Player) bool { return p.Team == team })), teamNames[team] + "获胜", "敌方已全部阵亡，队伍全体成员共享胜利。"}
		}
		return nil
	}
	if s.Mode == "demo6" {
		if !s.Players[0].Alive {
			return &GameResult{ids(alive), "你已阵亡", "演示对局结束。"}
		}
		if len(alive) == 1 {
			return &GameResult{ids(alive), e.nameOf(s, alive[0].ID) + " 存活到最后", "演示对局结束。"}
		}
		return nil
	}
	commander := find(s.Players, func(p *Player) bool { return p.Role == "commander" })
	if commander == nil {
		return nil
	}
	of := func(role string) []*Player { return filter(s.Players, func(p *Player) bool { return p.Role == role }) }
	if !commander.Alive {
		if len(alive) == 1 && alive[0].Role == "agent" {
			return &GameResult{ids(alive), "特务获胜", "特务清除了所有对手，最后击败了司令。"}
		}
		return &GameResult{ids(of("rebel")), "叛徒获胜", "司令阵亡，叛徒阵营获胜。"}
	}
	if len(filter(alive, func(p *Player) bool { return p.Role != "commander" && p.Role != "staff" })) == 0 {
		return &GameResult{ids(append(of("commander"), of("staff")...)), "司令获胜", "叛徒与特务已全部肃清，司令与参谋获胜。"}
	}
	return nil
}
func (e *Engine) kill(s *State, victim, source int) *State {
	if !s.Players[victim].Alive {
		return s
	}
	dead := s.Players[victim]
	s = e.updatePlayer(s, victim, func(p *Player) *Player {
		p.Alive = false
		p.Hand = []*Card{}
		p.Equips = Equips{}
		p.Jian = []*Card{}
		p.mark("jian")
		p.HP = 0
		p.RoleOpen = true
		return p
	})
	s.Discard = append(s.Discard, dead.Hand...)
	s.Discard = append(s.Discard, equipList(dead)...)
	s.Discard = append(s.Discard, dead.Jian...)
	s.Dying = nil
	rt := ""
	if dead.Role != "" {
		rt = "，身份是【" + roleName(dead.Role) + "】"
	}
	e.pushLog(s, e.nameOf(s, victim)+" 阵亡"+rt+"。", "hurt")
	killer := s.Players[source]
	if s.Mode == "identity5" && killer.Alive && source != victim {
		if dead.Role == "rebel" {
			s = e.draw(s, source, 3)
			e.pushLog(s, e.nameOf(s, source)+" 击杀叛徒，摸三张牌。", "system")
		} else if dead.Role == "staff" && killer.Role == "commander" {
			lost := s.Players[source].Hand
			s = e.updatePlayer(s, source, func(p *Player) *Player { p.Hand = []*Card{}; return p })
			s.Discard = append(s.Discard, lost...)
			e.pushLog(s, fmt.Sprintf("司令 %s 误杀参谋，弃置全部 %d 张手牌。", e.nameOf(s, source), len(lost)), "system")
		}
	}
	if r := e.checkResult(s); r != nil {
		s.Phase = "over"
		s.Result = r
		s.Pending = nil
		s.EffectQueue = []*Pending{}
		s.SkillPrompt = nil
		s.Ask = nil
		s.Dying = nil
		for _, p := range s.Players {
			p.RoleOpen = true
		}
		return e.pushLog(s, "对局结束："+r.Title+"。", "system")
	}
	if isTeamMode(s.Mode) {
		if p := find(s.Players, func(p *Player) bool { return p.Alive && p.Team == dead.Team }); p != nil {
			s = e.draw(s, p.ID, 1)
			e.pushLog(s, e.nameOf(s, p.ID)+" 因队友阵亡获得模式补偿，摸一张牌。", "system")
		}
	}
	s.Phase = "play"
	return s
}
func (e *Engine) processDying(s *State) *State {
	if s.Phase == "skill" || s.Phase == "resolving" {
		return s
	}
	for s.Dying != nil {
		d := s.Dying
		victim := s.Players[d.Victim]
		if victim.HP >= 1 {
			s.Dying = nil
			s.Phase = "play"
			e.pushLog(s, fmt.Sprintf("%s 脱离濒死，体力 %d/%d。", e.nameOf(s, d.Victim), victim.HP, victim.MaxHP), "heal")
			return e.resume(s)
		}
		if len(d.Queue) == 0 {
			s = e.kill(s, d.Victim, d.Source)
			if s.Phase == "over" {
				return s
			}
			return e.resume(s)
		}
		asker := d.Queue[0]
		ap := s.Players[asker]
		if !ap.Alive {
			d.Queue = d.Queue[1:]
			continue
		}
		if ap.IsHuman {
			can := find(ap.Hand, func(c *Card) bool {
				return e.inkHidden(s, asker, c) || c.Kind == "tao" || (c.Kind == "jiu" && asker == d.Victim)
			})
			if can != nil {
				s.Phase = "dying"
				s.SelectedCardID = ""
				s.SelectedTargets = []int{}
				return s
			}
			d.Queue = d.Queue[1:]
			continue
		}
		kn := e.knownHand(s, asker)
		tao := find(kn, func(c *Card) bool { return c.Kind == "tao" })
		if tao == nil && asker == d.Victim {
			tao = find(kn, func(c *Card) bool { return c.Kind == "jiu" })
		}
		if tao != nil && e.aiWantsSave(s, asker, d.Victim) {
			s = e.useTaoOnDying(s, asker, tao.ID)
			if s.Phase == "skill" || s.Phase == "resolving" {
				return s
			}
		} else {
			d.Queue = d.Queue[1:]
		}
	}
	return s
}
func (e *Engine) useTaoOnDying(s *State, saver int, cardID string) *State {
	d := s.Dying
	if d == nil {
		return s
	}
	card := findCard(s.Players[saver].Hand, cardID)
	if card == nil {
		return s
	}
	if e.has(s, saver, "lianmou") && find(s.Players, func(p *Player) bool { return p.Alive && p.Meng }) != nil {
		pending := s.Pending
		queue := s.EffectQueue
		s = e.respondCard(s, saver, cardID, "濒死救援")
		s.EffectQueue = []*Pending{}
		s.RescueReturn = &RescueReturn{pending, queue}
		return e.startAllyTargets(s, saver, card, []int{d.Victim}, &Pending{Type: "rescue", Source: saver, Target: d.Victim})
	}
	s = e.updatePlayer(s, saver, func(p *Player) *Player { p.Hand = removeCard(p.Hand, cardID); return p })
	s = e.huobi(s, saver, card)
	s = e.updatePlayer(s, d.Victim, func(p *Player) *Player { p.HP++; return p })
	s.Discard = append(s.Discard, card)
	s.Hurt = nil
	text := e.nameOf(s, saver) + " 使用" + cardLabel(card) + "自救，回复 1 点体力。"
	if saver != d.Victim {
		text = e.nameOf(s, saver) + " 对 " + e.nameOf(s, d.Victim) + " 使用" + cardLabel(card) + "，回复 1 点体力。"
	}
	return e.pushLog(s, text, "heal")
}
func (e *Engine) damage(s *State, target, amount, source int, sha ...bool) *State {
	bySha := len(sha) > 0 && sha[0]
	if bySha && hasWeapon(s, source, "mauser") && len(realHand(s.Players[target])) == 0 {
		amount++
		e.pushLog(s, e.nameOf(s, source)+" 的【毛瑟枪】生效："+e.nameOf(s, target)+" 没有手牌，伤害 +1。")
	}
	tl := s.Players[target].LP
	if tl != nil && tl.Luanquan && tl.WeianLost {
		amount++
		e.pushLog(s, e.nameOf(s, target)+" 的【乱权】：没有【危安】，受到的伤害 +1。")
	}
	juq, src := s.Players[target], s.Players[source]
	if e.has(s, target, "juqiang") && source != target && src.Alive && src.HP > juq.HP && len(realHand(src)) > len(realHand(juq)) {
		amount++
		e.pushLog(s, e.nameOf(s, target)+" 的【惧强】："+e.nameOf(s, source)+" 的体力与手牌都多于他，伤害 +1。")
	}
	tp := s.Players[target]
	if e.has(s, target, "shouxi") && tp.Alive {
		if tp.IsHuman {
			s.Phase = "skill"
			s.SkillPrompt = &SkillPrompt{Type: "shouxi", Target: intp(target), Source: source, Amount: amount, BySha: bySha}
			s.SelectedCardID = ""
			s.SelectedTargets = []int{}
			return s
		}
		if amount >= tp.HP {
			return e.startShouxi(s, target, source, amount, bySha)
		}
	}
	return e.applyDamage(s, target, amount, source, bySha)
}

type DamagePrediction struct {
	Amount    int  `json:"amount"`
	Uncertain bool `json:"uncertain"`
}

func (e *Engine) predictDamage(s *State, target, source, base int, bySha bool) DamagePrediction {
	t, src := s.Players[target], s.Players[source]
	if bySha && hasWeapon(s, source, "mauser") && len(realHand(t)) == 0 {
		base++
	}
	if t.LP != nil && t.LP.Luanquan && t.LP.WeianLost {
		base++
	}
	if e.has(s, target, "juqiang") && source != target && src.Alive && src.HP > t.HP && len(realHand(src)) > len(realHand(t)) {
		base++
	}
	return DamagePrediction{base, e.has(s, target, "shouxi")}
}
func (e *Engine) startShouxi(s *State, target, source, amount int, bySha bool) *State {
	s, c := e.judge(s, target, "受袭")
	if c == nil {
		return e.applyDamage(s, target, amount, source, bySha)
	}
	e.pushLog(s, e.nameOf(s, target)+" 发动【受袭】，判定牌为"+cardLabel(c)+"（"+choose(isRed(c.Suit), "红", "黑")+"色）。")
	queue := []int{}
	n := len(s.Players)
	for i := 1; i < n; i++ {
		j := (target + i) % n
		if s.Players[j].Alive && len(s.Players[j].Jian) > 0 {
			queue = append(queue, j)
		}
	}
	return e.stepSwap(s, &SkillPrompt{Type: "jianswap", Target: intp(target), Source: source, Amount: amount, BySha: bySha, Card: c, Queue: queue})
}
func (e *Engine) stepSwap(s *State, pr *SkillPrompt) *State {
	for len(pr.Queue) > 0 {
		p := s.Players[pr.Queue[0]]
		if !p.Alive || len(p.Jian) == 0 {
			pr.Queue = pr.Queue[1:]
			continue
		}
		if p.IsHuman {
			s.Phase = "skill"
			s.SkillPrompt = pr
			s.SelectedCardID = ""
			s.SelectedTargets = []int{}
			return s
		}
		enemy := find(e.aiEnemies(s, p), func(p *Player) bool { return p.ID == *pr.Target }) != nil
		red := isRed(pr.Card.Suit)
		pr.Queue = pr.Queue[1:]
		if enemy == red {
			s, pr = e.swapJudge(s, pr, p.ID)
		}
	}
	red := isRed(pr.Card.Suit)
	s.SkillPrompt = nil
	if s.Phase == "skill" {
		s.Phase = "play"
	}
	e.pushLog(s, "【受袭】最终判定为"+choose(red, "红色，伤害 −1", "黑色，伤害 +1")+"。")
	return e.applyDamage(s, *pr.Target, max(0, pr.Amount+choose(red, -1, 1)), pr.Source, pr.BySha)
}
func (e *Engine) swapJudge(s *State, pr *SkillPrompt, pid int) (*State, *SkillPrompt) {
	if len(s.Players[pid].Jian) == 0 {
		return s, pr
	}
	c := s.Players[pid].Jian[0]
	s = e.updatePlayer(s, pid, func(p *Player) *Player { p.Jian = p.Jian[1:]; p.mark("jian"); return p })
	for i := range s.Table {
		if s.Table[i].Card.ID == pr.Card.ID {
			s.Table[i].Card = c
		}
	}
	s.Discard = append(s.Discard, pr.Card)
	e.pushLog(s, e.nameOf(s, pid)+" 用一张“奸”替换判定牌，新判定牌为"+cardLabel(c)+"（"+choose(isRed(c.Suit), "红", "黑")+"色）。", "system")
	pr.Card = c
	return s, pr
}
func (e *Engine) applyDamage(s *State, target, amount, source int, bySha bool) *State {
	if amount <= 0 {
		return e.pushLog(s, e.nameOf(s, target)+" 没有受到伤害。")
	}
	s = e.updatePlayer(s, target, func(p *Player) *Player { p.HP -= amount; return p })
	if source != target && s.Players[source].WJW != nil {
		s = e.updatePlayer(s, source, func(p *Player) *Player { p.WJW.Dealt += amount; return p })
		s = e.chaocuoHit(s, source)
	}
	s = e.revealInk(s, target)
	tp := s.Players[target]
	if tp.Equips.Armor != nil && tp.Equips.Armor.Kind == "shinjibag" && source != target && s.Players[source].Alive && !(bySha && hasWeapon(s, source, "browning")) {
		pool := filter(realHand(s.Players[source]), func(c *Card) bool { return !c.Ink })
		if len(pool) > 0 {
			seed, v := nextRng(s.RNG + int64(s.Seq*7))
			s.RNG = seed
			pick := pool[int(v*float64(len(pool)))]
			s = e.updatePlayer(s, source, func(p *Player) *Player {
				for i, c := range p.Hand {
					if c.ID == pick.ID {
						x := *c
						x.Ink = true
						p.Hand[i] = &x
					}
				}
				return p
			})
			e.pushLog(s, e.nameOf(s, target)+" 的【伸治背包】："+e.nameOf(s, source)+" 的一张手牌被墨水污染。", "system")
		}
	}
	if bySha && hasWeapon(s, source, "sniper") {
		eq := s.Players[target].Equips
		slot := ""
		if eq.Plus != nil {
			slot = "plus"
		} else if eq.Minus != nil {
			slot = "minus"
		}
		if slot != "" {
			lost := eq.Get(slot)
			s = e.updatePlayer(s, target, func(p *Player) *Player { p.Equips.Set(slot, nil); return p })
			s.Discard = append(s.Discard, lost)
			e.pushLog(s, e.nameOf(s, source)+" 的【狙击枪】弃置了 "+e.nameOf(s, target)+" 的"+cardLabel(lost)+"。")
		}
	}
	hp := s.Players[target].HP
	s.Hurt = &FxHurt{target, s.Seq, amount}
	s.Seq++
	e.pushLog(s, fmt.Sprintf("%s 受到 %s 造成的 %d 点伤害，体力 %d/%d。", e.nameOf(s, target), e.nameOf(s, source), amount, max(0, hp), s.Players[target].MaxHP), "hurt")
	if hp > 0 {
		return e.fudiTrigger(s, target)
	}
	if s.Mode == "demo6" && s.Players[target].WJW != nil && s.Players[target].WJW.Mission == "pending" {
		return e.chaocuoEnd(s, target, "fail", "进入濒死状态")
	}
	if s.Mode == "demo6" {
		return e.kill(s, target, source)
	}
	queue := []int{}
	for i := 0; i < len(s.Players); i++ {
		j := (s.Turn + i) % len(s.Players)
		if s.Players[j].Alive {
			queue = append(queue, j)
		}
	}
	s.Dying = &Dying{target, source, queue}
	s.Phase = "dying"
	e.pushLog(s, fmt.Sprintf("%s 进入濒死状态，需要 %d 个【桃】。", e.nameOf(s, target), 1-hp), "hurt")
	if s.Players[target].WJW != nil && s.Players[target].WJW.Mission == "pending" {
		s = e.chaocuoEnd(s, target, "fail", "进入濒死状态")
	}
	return e.processDying(s)
}
func (e *Engine) resolve(s *State) *State {
	pd := s.Pending
	if pd == nil {
		return s
	}
	s.Pending = nil
	s.Phase = "play"
	// Source-only self cards retain their omitted target in the public state.
	// Explicit target zero is meaningful when a skill redirects the card.
	target := pd.Target
	if includes([]string{"tao", "jiu", "wuzhong"}, pd.Type) && !pd.Present["target"] && pd.Target == 0 {
		target = pd.Source
	}
	if includes([]string{"sha", "ansha", "duel"}, pd.Type) {
		kind := choose(pd.Type == "duel", "juedou", pd.Type)
		if e.templateImmune(s, pd.Target, kind) {
			return e.templateBlock(s, pd.Target, kind)
		}
	}
	switch pd.Type {
	case "tao":
		s = e.updatePlayer(s, target, func(p *Player) *Player { p.HP = min(p.MaxHP, p.HP+1); return p })
		p := s.Players[target]
		return e.pushLog(s, fmt.Sprintf("%s 因 %s 的【桃】回复 1 点体力，体力 %d/%d。", e.nameOf(s, target), e.nameOf(s, pd.Source), p.HP, p.MaxHP), "heal")
	case "jiu":
		s = e.updatePlayer(s, target, func(p *Player) *Player { p.Drunk++; return p })
		nd := s.Players[target].Drunk
		return e.pushLog(s, fmt.Sprintf("%s 饮下 %s 的【酒】，下一张【杀】伤害 +%d%s。", e.nameOf(s, target), e.nameOf(s, pd.Source), nd, choose(nd > 1, "（已叠加）", "")))
	case "wuzhong":
		s = e.draw(s, target, 2)
		return e.pushLog(s, e.nameOf(s, target)+" 因 "+e.nameOf(s, pd.Source)+" 的【无中生有】摸两张牌。")
	case "ansha":
		if !s.Players[pd.Target].Alive {
			return s
		}
		if len(s.Players[pd.Target].Jian) > 0 && s.Players[pd.Source].Alive {
			if s.Players[pd.Source].IsHuman {
				s.Phase = "skill"
				s.SkillPrompt = &SkillPrompt{Type: "jianbonus", Source: pd.Source, Target: intp(pd.Target)}
				return s
			}
			return e.anshaHit(e.removeJian(s, pd.Target, pd.Source), pd.Source, pd.Target, 2)
		}
		return e.anshaHit(s, pd.Source, pd.Target, 1)
	case "rescue":
		if !s.Players[pd.Target].Alive {
			return s
		}
		s = e.updatePlayer(s, pd.Target, func(p *Player) *Player { p.HP = min(p.MaxHP, p.HP+1); return p })
		return e.pushLog(s, e.nameOf(s, pd.Target)+" 因 "+e.nameOf(s, pd.Source)+" 的救援回复 1 点体力。", "heal")
	case "shan":
		return e.pushLog(s, e.nameOf(s, pd.Target)+" 打出【闪】，抵消了 "+e.nameOf(s, pd.Source)+" 的【杀】。")
	case "sha":
		target := s.Players[pd.Target]
		if !target.Alive {
			return s
		}
		armor := target.Equips.Armor
		if hasWeapon(s, pd.Source, "browning") {
			armor = nil
		}
		if armor != nil && armor.Kind == "vest" && pd.Black {
			return e.pushLog(s, e.nameOf(s, pd.Target)+" 的【防弹衣】令黑色【杀】无效。")
		}
		wa := e.weianLevel(s, pd.Target, pd.Source)
		if target.IsHuman {
			text := e.nameOf(s, pd.Source) + " 对你使用【杀】"
			if pd.Dmg > 1 {
				text += fmt.Sprintf("（酒，伤害 %d）", pd.Dmg)
			}
			text += "："
			if wa > 0 {
				text += "可发动【危安】（" + choose(wa == 1, "弃置你所有手牌", "弃置来源一张牌") + "）令此杀无效，或"
			}
			if armor != nil && armor.Kind == "mirror" {
				text += "可发动【护心镜】判定，或"
			}
			text += "选择一张【闪】响应，或放弃"
			s = e.askHuman(s, pd, "shan", text)
			s.Ask.Mirror = armor != nil && armor.Kind == "mirror"
			s.Ask.Weian = wa
			return s
		}
		if wa > 0 && e.aiWantsWeian(s, pd.Target, pd) {
			return e.useWeian(s, pd.Target, pd.Source)
		}
		if armor != nil && armor.Kind == "mirror" {
			var c *Card
			s, c = e.judge(s, pd.Target, "护心镜")
			if c != nil && isRed(c.Suit) {
				return e.pushLog(s, "【护心镜】判定为红色，视为 "+e.nameOf(s, pd.Target)+" 打出了【闪】。")
			}
			e.pushLog(s, "【护心镜】判定为黑色，未能生效。")
		}
		var shan *Card
		if !e.fudiBlocked(s, pd.Target, pd.Source, "shan") {
			shan = find(e.knownHand(s, pd.Target), func(c *Card) bool { return c.Kind == "shan" })
			if shan == nil {
				s, shan = e.aiInkGamble(s, pd.Target, "shan")
			}
		}
		if shan != nil {
			return e.playCard(s, pd.Target, shan.ID, &Pending{Type: "shan", Source: pd.Source, Target: pd.Target}, "响应")
		}
		e.pushLog(s, e.nameOf(s, pd.Target)+" 没有打出【闪】。")
		return e.damage(s, pd.Target, pd.Dmg, pd.Source, true)
	case "aoe":
		return e.stepAoe(s, pd)
	case "duel":
		return e.stepDuel(s, pd)
	case "take":
		return e.stepTake(s, pd)
	}
	return s
}
func (e *Engine) askHuman(s *State, pd *Pending, need, text string) *State {
	s.Phase = "respond"
	s.Pending = pd
	s.Ask = &Ask{Need: need, Text: text}
	s.SelectedCardID = ""
	s.SelectedTargets = []int{}
	return s
}
func (e *Engine) respondCard(s *State, pid int, cardID, note string) *State {
	card := findCard(s.Players[pid].Hand, cardID)
	if card == nil {
		return s
	}
	s = e.updatePlayer(s, pid, func(p *Player) *Player { p.Hand = removeCard(p.Hand, cardID); return p })
	s.Table = append(s.Table, TableCard{card, pid, s.Seq, note})
	s.Seq++
	return e.pushLog(s, e.nameOf(s, pid)+" 打出"+cardLabel(card)+"（"+note+"）。")
}
func (e *Engine) resume(s *State) *State {
	if s.PrepareAfterDying {
		s.PrepareAfterDying = false
		s.Pending = nil
		if s.Players[s.Turn].Alive {
			s.Phase = "play"
			return e.finishPrepare(s)
		}
		return s
	}
	if s.Pending != nil && s.Pending.Type == "aoe" {
		return e.stepAoe(s, s.Pending)
	}
	s.Pending = nil
	return s
}
func (e *Engine) stepAoe(s *State, pd *Pending) *State {
	s.Phase = "play"
	queue := append([]int{}, pd.Queue...)
	need := choose(pd.Kind == "nanman", "sha", "shan")
	cn := cardDefs[pd.Kind].Name
	for len(queue) > 0 {
		t := queue[0]
		queue = queue[1:]
		rest := *pd
		rest.Queue = append([]int{}, queue...)
		tp := s.Players[t]
		if !tp.Alive {
			continue
		}
		if e.templateImmune(s, t, pd.Kind) {
			s = e.templateBlock(s, t, pd.Kind)
			continue
		}
		if tp.IsHuman {
			mirror := need == "shan" && tp.Equips.Armor != nil && tp.Equips.Armor.Kind == "mirror"
			text := e.nameOf(s, pd.Source) + " 使用【" + cn + "】：" + choose(mirror, "可发动【护心镜】判定，或", "") + "打出一张【" + cardDefs[need].Name + "】，否则受到 1 点伤害"
			s = e.askHuman(s, &rest, need, text)
			s.Ask.Mirror = mirror
			return s
		}
		if need == "shan" && tp.Equips.Armor != nil && tp.Equips.Armor.Kind == "mirror" {
			var c *Card
			s, c = e.judge(s, t, "护心镜")
			if c != nil && isRed(c.Suit) {
				e.pushLog(s, "【护心镜】判定为红色，视为 "+e.nameOf(s, t)+" 打出了【闪】。")
				continue
			}
		}
		var card *Card
		if !e.fudiBlocked(s, t, pd.Source, need) {
			card = find(e.knownHand(s, t), func(c *Card) bool { return c.Kind == need })
			if card == nil {
				s, card = e.aiInkGamble(s, t, need)
			}
		}
		if card != nil {
			s = e.respondCard(s, t, card.ID, cn)
			continue
		}
		e.pushLog(s, e.nameOf(s, t)+" 没有打出【"+cardDefs[need].Name+"】。")
		enters := s.Mode != "demo6" && tp.HP-1 <= 0
		s.Pending = &rest
		s = e.damage(s, t, 1, pd.Source)
		if enters || s.Phase != "play" {
			return s
		}
	}
	s.Pending = nil
	s.Phase = "play"
	return s
}
func (e *Engine) stepDuel(s *State, pd *Pending) *State {
	s.Phase = "play"
	cur := pd.Cur
	other := func(x int) int { return choose(x == pd.Source, pd.Target, pd.Source) }
	for guard := 0; guard < 60; guard++ {
		p := s.Players[cur]
		if !p.Alive || !s.Players[other(cur)].Alive {
			break
		}
		if p.IsHuman {
			rest := *pd
			rest.Cur = cur
			return e.askHuman(s, &rest, "sha", e.nameOf(s, other(cur))+" 与你【决斗】：打出一张【杀】，否则受到 1 点伤害")
		}
		var card *Card
		if !e.fudiBlocked(s, cur, other(cur), "sha") {
			card = find(e.knownHand(s, cur), func(c *Card) bool { return c.Kind == "sha" })
			if card == nil {
				s, card = e.aiInkGamble(s, cur, "sha")
			}
		}
		if card != nil {
			s = e.respondCard(s, cur, card.ID, "决斗")
			cur = other(cur)
			continue
		}
		e.pushLog(s, e.nameOf(s, cur)+" 没有打出【杀】，决斗落败。")
		s.Pending = nil
		return e.damage(s, cur, 1, other(cur))
	}
	s.Pending = nil
	return s
}
func equipmentIDs(p *Player) map[string]string {
	o := map[string]string{}
	for _, k := range []string{"weapon", "armor", "plus", "minus"} {
		if c := p.Equips.Get(k); c != nil {
			o[k] = c.ID
		}
	}
	return o
}
func (e *Engine) stepTake(s *State, pd *Pending) *State {
	tp := s.Players[pd.Target]
	if !tp.Alive || !s.Players[pd.Source].Alive || cardCount(tp) == 0 {
		s.Pending = nil
		s.Phase = "play"
		s.TakeRequest = nil
		return e.pushLog(s, "当前目标已无可处理的牌，继续结算。")
	}
	ids := []string{}
	for _, c := range realHand(tp) {
		ids = append(ids, c.ID)
	}
	ids, s.RNG = shuffle(ids, s.RNG)
	s.TakeSeq++
	s.TakeRequest = &TakeRequest{ID: s.TakeSeq, Revision: 0, Source: pd.Source, Target: pd.Target, Mode: pd.Mode, Context: pd.Context, HandIDs: ids, Equipment: equipmentIDs(tp)}
	s.Pending = pd
	if s.Players[pd.Source].IsHuman {
		s.Phase = "pick"
		return s
	}
	eq := tp.Equips
	area := "plus"
	if eq.Armor != nil {
		area = "armor"
	} else if eq.Weapon != nil {
		area = "weapon"
	} else if len(realHand(tp)) > 0 {
		area = "hand"
	} else if eq.Minus != nil {
		area = "minus"
	}
	var slot *int
	if area == "hand" {
		slot = intp(0)
	}
	return e.takeCard(s, pd, area, slot)
}
func (e *Engine) takeCard(s *State, pd *Pending, area string, slot *int) *State {
	tp := s.Players[pd.Target]
	req := s.TakeRequest
	if req == nil || req.Source != pd.Source || req.Target != pd.Target || req.Mode != pd.Mode {
		return s
	}
	if !includes([]string{"hand", "weapon", "armor", "plus", "minus"}, area) {
		return s
	}
	if area != "hand" && req.Equipment[area] == "" {
		return s
	}
	if !tp.Alive || !s.Players[pd.Source].Alive || cardCount(tp) == 0 {
		s.TakeRequest = nil
		s.Pending = nil
		s.Phase = "play"
		return e.pushLog(s, "当前目标已无可处理的牌，继续结算。")
	}
	var card *Card
	if area == "hand" {
		if slot == nil || *slot < 0 || *slot >= len(req.HandIDs) {
			return s
		}
		card = findCard(realHand(tp), req.HandIDs[*slot])
	} else {
		current := tp.Equips.Get(area)
		if current != nil && current.ID == req.Equipment[area] {
			card = current
		}
	}
	if card == nil {
		extra := []string{}
		for _, c := range realHand(tp) {
			if !includes(req.HandIDs, c.ID) {
				extra = append(extra, c.ID)
			}
		}
		extra, s.RNG = shuffle(extra, s.RNG)
		req.Revision++
		req.HandIDs = append(req.HandIDs, extra...)
		req.Equipment = equipmentIDs(tp)
		return s
	}
	s = e.updatePlayer(s, pd.Target, func(p *Player) *Player {
		p.Hand = removeCard(p.Hand, card.ID)
		if area != "hand" {
			p.Equips.Set(area, nil)
		}
		return p
	})
	what := cardLabel(card)
	if area == "hand" {
		what = "一张手牌"
	}
	if pd.Mode == "chai" {
		s.Discard = append(s.Discard, card)
		e.pushLog(s, e.nameOf(s, pd.Source)+" 弃置了 "+e.nameOf(s, pd.Target)+" 的"+what+choose(area == "hand", cardLabel(card), "")+"。")
	} else {
		s = e.updatePlayer(s, pd.Source, func(p *Player) *Player { p.Hand = append(p.Hand, card); return p })
		e.pushLog(s, e.nameOf(s, pd.Source)+" 获得了 "+e.nameOf(s, pd.Target)+" 的"+what+"。")
	}
	to := MoveLocation{Area: "discard"}
	if pd.Mode != "chai" {
		to = MoveLocation{PID: intp(pd.Source), Area: "hand"}
	}
	e.recordMove(s, CardMove{RequestID: req.ID, Reason: choose(pd.Mode == "chai", "discard", "gain"), From: MoveLocation{PID: intp(pd.Target), Area: area}, To: to, Card: card})
	s.Pending = nil
	s.Phase = "play"
	s.TakeRequest = nil
	return s
}
func (e *Engine) takeView(s *State) any {
	pr, pd := s.TakeRequest, s.Pending
	if s.Phase != "pick" || pd == nil || pd.Type != "take" || pr == nil || pr.Source != 0 {
		return nil
	}
	target := s.Players[pr.Target]
	slots := []int{}
	for i, id := range pr.HandIDs {
		if findCard(realHand(target), id) != nil {
			slots = append(slots, i)
		}
	}
	eq := []map[string]any{}
	for _, area := range []string{"weapon", "armor", "plus", "minus"} {
		eq = append(eq, map[string]any{"area": area, "card": target.Equips.Get(area)})
	}
	o := map[string]any{"id": pr.ID, "revision": pr.Revision, "source": pr.Source, "target": pr.Target, "mode": pr.Mode, "name": e.nameOf(s, pr.Target), "charId": target.CharID, "slots": slots, "equipment": eq}
	if pr.Context != "" {
		o["context"] = pr.Context
	}
	return o
}
func (e *Engine) discardCards(s *State, pid int, ids []string) *State {
	dropped := filter(s.Players[pid].Hand, func(c *Card) bool { return includes(ids, c.ID) })
	s = e.updatePlayer(s, pid, func(p *Player) *Player {
		p.Hand = filter(p.Hand, func(c *Card) bool { return !includes(ids, c.ID) })
		return p
	})
	s.Discard = append(s.Discard, dropped...)
	s.DiscardFx = &DiscardEvent{pid, dropped, s.Seq}
	s.Seq++
	labels := []string{}
	for _, c := range dropped {
		labels = append(labels, cardLabel(c))
	}
	return e.pushLog(s, fmt.Sprintf("%s 弃牌阶段弃置 %d 张：%s。", e.nameOf(s, pid), len(dropped), strings.Join(labels, "")))
}
func (e *Engine) aiDiscardPick(s *State, p *Player, need int) []string {
	count := map[string]int{}
	type scored struct {
		c *Card
		v int
	}
	scores := []scored{}
	for _, c := range realHand(p) {
		if c.Ink && e.has(s, p.ID, "dafen") {
			continue
		}
		v := 20
		if !c.Ink {
			count[c.Kind]++
			if eq := cardDefs[c.Kind].Equip; eq != nil {
				v = choose(p.Equips.Get(eq.Slot) != nil, 0, 3)
			} else {
				switch c.Kind {
				case "tao":
					v = 9
				case "sha", "shan":
					v = choose(count[c.Kind] <= 2, 6, 2)
				case "jiu":
					v = 4
				default:
					v = 5
				}
			}
		}
		scores = append(scores, scored{c, v})
	}
	sort.SliceStable(scores, func(i, j int) bool { return scores[i].v < scores[j].v })
	out := []string{}
	for _, x := range scores[:min(need, len(scores))] {
		out = append(out, x.c.ID)
	}
	return out
}
func (e *Engine) endTurn(s *State) *State {
	oldRound := s.Round
	cur := s.Players[s.Turn]
	need := e.discardNeed(s, cur.ID)
	if need > 0 && !cur.IsHuman {
		s = e.discardCards(s, cur.ID, e.aiDiscardPick(s, cur, need))
	}
	if cur.Yuhuo && s.Players[cur.ID].Meng {
		s = e.updatePlayer(s, cur.ID, func(p *Player) *Player { p.Yuhuo = false; return p })
		e.pushLog(s, e.nameOf(s, cur.ID)+" 因拥有“盟”失去【余祸】。", "system")
	}
	for _, t := range s.Table {
		if !t.Card.Virtual {
			s.Discard = append(s.Discard, t.Card)
		}
	}
	s.Table = []TableCard{}
	for _, p := range s.Players {
		p.Hand = realHand(p)
	}
	if len(s.Players[cur.ID].Fudi) > 0 {
		s.Players[cur.ID].Fudi = []FudiEffect{}
		s.Players[cur.ID].mark("fudi")
		e.pushLog(s, e.nameOf(s, cur.ID)+" 的【附敌】效果结束。", "system")
	}
	if w := s.Players[cur.ID].WJW; w != nil && w.Mission == "pending" && s.Players[cur.ID].Alive {
		s = e.chaocuoTurn(s, cur.ID)
	}
	for _, p := range s.Players {
		if p.WJW != nil {
			p.WJW.KaigeUsed = false
		}
		p.Drunk = 0
	}
	s.GuiluAs = "ansha"
	p := s.Players[cur.ID]
	p.JiuUsed = false
	p.AnliuUsed = false
	p.WanzunUsed = false
	p.ChujianUsed = false
	p.ZhijianDone = []int{}
	p.BangzhuUsed = false
	p.HuomoPrep = false
	p.HuomoPlay = false
	p.mark("chujianUsed", "zhijianDone", "bangzhuUsed", "huomoPrep", "huomoPlay")
	n := len(s.Players)
	t := s.Turn
	if isTeamMode(s.Mode) {
		q := s.RoundQueue
		if q == nil {
			ps := append([]*Player{}, s.Players...)
			sort.SliceStable(ps, func(i, j int) bool { return ps[i].LogicalSeat < ps[j].LogicalSeat })
			q = []int{}
			for _, p := range ps {
				q = append(q, p.ID)
			}
		}
		q = filter(q, func(id int) bool { return id != s.Turn && s.Players[id].Alive })
		if len(q) == 0 {
			s.Round++
			ps := filter(s.Players, func(p *Player) bool { return p.Alive })
			sort.SliceStable(ps, func(i, j int) bool { return ps[i].LogicalSeat < ps[j].LogicalSeat })
			for _, p := range ps {
				q = append(q, p.ID)
			}
		}
		if len(q) > 0 {
			t = q[0]
		}
		s.RoundQueue = q
	} else {
		for i := 0; i < n; i++ {
			t = (t + 1) % n
			if t == s.FirstTurn {
				s.Round++
			}
			if s.Players[t].Alive {
				break
			}
		}
	}
	s.Turn = t
	s.ShaUsed = false
	s.ShaTimes = 0
	s.Phase = "play"
	s.Pending = nil
	s.SelectedCardID = ""
	s.SelectedTargets = []int{}
	s.DiscardSel = []string{}
	s.AnliuMode = false
	s.Wyq = nil
	s.InkCommit = ""
	s.HuomoFree = ""
	s.mark("shaTimes", "wyq", "inkCommit", "huomoFree")
	s.Aim = nil
	s.EffectQueue = []*Pending{}
	s.SkillPrompt = nil
	s.RescueReturn = nil
	if oldRound != s.Round {
		s = e.roundSkills(s)
	}
	return e.beginTurn(s)
}

func (e *Engine) templateBlock(s *State, pid int, kind string) *State {
	skill := e.declaredSkill(s, pid, "immune_"+kind)
	if skill == nil {
		return s
	}
	return e.pushLog(s, fmt.Sprintf("%s 的【%s】令【%s】对其无效。", e.nameOf(s, pid), skill.Name, cardDefs[kind].Name), "system")
}
