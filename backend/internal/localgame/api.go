package localgame

import (
	"encoding/json"
	"fmt"
	"mingrensha/backend/internal/basepack"
	"mingrensha/backend/internal/content"
	"mingrensha/backend/internal/localgame/current"
	"strings"
)

// Call is the same JSON boundary in the browser and the parity test runner.
// It has no HTTP, database, clock or filesystem access.
func (e *Engine) Call(method string, args []json.RawMessage) (result any, err error) {
	defer func() {
		if p := recover(); p != nil {
			err = fmt.Errorf("本地引擎 %s: %v", method, p)
		}
	}()
	if name, ok := strings.CutPrefix(method, "salon/"); ok {
		if name == "restoreBaseRules" {
			if len(args) != 1 {
				return nil, fmt.Errorf("需要一份存档基础玩法")
			}
			return basepack.RestoreSaved(args[0])
		}
		if name == "installCatalog" {
			if len(args) != 1 {
				return nil, fmt.Errorf("需要一个完整目录")
			}
			catalog, e2 := current.NewCatalog(args[0])
			if e2 != nil {
				return nil, e2
			}
			e.salonCatalog = catalog
			return true, nil
		}
		if e.salonCatalog != nil {
			return e.salonCatalog.Call(name, args)
		}
		return current.Call(name, args)
	}
	read := func(i int, v any) {
		if i < len(args) && string(args[i]) != "null" {
			if er := json.Unmarshal(args[i], v); er != nil {
				panic(er)
			}
		}
	}
	str := func(i int) string { var v string; read(i, &v); return v }
	num := func(i int) int { var v int; read(i, &v); return v }
	seed := func(i int) int64 { var v int64; read(i, &v); return v }
	boolean := func(i int) bool { var v bool; read(i, &v); return v }
	switch method {
	case "presets":
		return PresetConfigs, nil
	case "isRed":
		return isRed(str(0)), nil
	case "startingHealth":
		mode := str(2)
		if mode == "" {
			mode = "identity5"
		}
		c, er := e.resolveCharacter(str(0), mode)
		if er != nil {
			return nil, er
		}
		hp := c.HP
		if c.InitialHP != nil {
			hp = *c.InitialHP
		}
		bonus := 0
		if boolean(1) {
			bonus = 1
		}
		return map[string]int{"hp": hp + bonus, "maxHp": c.MaxHP + bonus}, nil
	case "buildDeck":
		kind := str(0)
		if kind == "" {
			kind = "basic"
		}
		return buildDeck(kind), nil
	case "nextRng":
		s, v := nextRng(seed(0))
		return map[string]any{"seed": s, "value": v}, nil
	case "shuffle":
		var values []any
		read(0, &values)
		out, s := shuffle(values, seed(1))
		return map[string]any{"out": out, "seed": s}, nil
	case "rollIdentity":
		roles, rng := rollIdentity(seed(0))
		return map[string]any{"roles": roles, "rng": rng}, nil
	case "candidates":
		var pool, exclude []string
		read(0, &pool)
		read(1, &exclude)
		return candidates(pool, exclude, num(2), seed(3)), nil
	case "modePool":
		mode := str(0)
		if mode == "" {
			mode = "identity5"
		}
		return e.modePool(mode), nil
	case "resolveCharacter":
		return e.resolveCharacter(str(0), str(1))
	case "identityPickPlan":
		return e.identityPickPlan(seed(0))
	case "identityPickConfig":
		return e.identityPickConfig(seed(0), str(1))
	case "createDraft":
		var pool []string
		read(3, &pool)
		return e.createDraft(str(0), seed(1), str(2), pool)
	case "draftCandidates":
		var p DraftPlan
		var picks map[int]string
		read(0, &p)
		read(1, &picks)
		return draftCandidates(&p, picks, num(2)), nil
	case "draftConfig":
		var p DraftPlan
		var picks map[int]string
		read(0, &p)
		read(1, &picks)
		return draftConfig(&p, picks)
	case "draftAIChoice":
		var p DraftPlan
		var picks map[int]string
		read(0, &p)
		read(1, &picks)
		seat := num(2)
		options := draftCandidates(&p, picks, seat)
		suggest := str(3)
		if teamAt(p.Mode, seat) == teamAt(p.Mode, p.HumanSeat) && suggest != "" && includes(options, suggest) {
			return suggest, nil
		}
		if len(options) > 0 {
			return options[0], nil
		}
		return "", nil
	case "teamAt":
		return teamAt(str(0), num(1)), nil
	case "isTeamMode":
		return isTeamMode(str(0)), nil
	case "realHand", "equipList", "cardCount", "allegiance":
		var p Player
		read(0, &p)
		switch method {
		case "realHand":
			return realHand(&p), nil
		case "equipList":
			return equipList(&p), nil
		case "cardCount":
			return cardCount(&p), nil
		default:
			return allegiance(&p), nil
		}
	case "createGame":
		config := PresetConfigs["DEMO6_CONFIG"]
		if len(args) > 0 {
			read(0, &config)
		}
		return e.createGame(config)
	}
	var state State
	read(0, &state)
	s := &state
	if len(s.Players) == 0 {
		return nil, fmt.Errorf("本地对局状态缺少角色")
	}
	pid := s.Turn
	if len(args) > 1 && string(args[1]) != "null" && method != "reducer" && method != "putCardsIntoDeck" {
		pid = num(1)
	}
	card := func(i int) *Card { var c *Card; read(i, &c); return c }
	switch method {
	case "reducer":
		var a Action
		read(1, &a)
		return e.reducer(s, a), nil
	case "aiDecide":
		return e.aiDecide(s), nil
	case "nameOf":
		return e.nameOf(s, pid), nil
	case "distance":
		return e.distance(s, num(1), num(2)), nil
	case "attackRange":
		return e.attackRange(s, pid), nil
	case "shaLimit":
		return e.shaLimit(s, pid), nil
	case "handLimit":
		return e.handLimit(s, pid), nil
	case "discardNeed":
		return e.discardNeed(s, pid), nil
	case "legalTargets":
		return e.legalTargets(s, pid, card(2)), nil
	case "maxTargets":
		return e.maxTargets(s, pid, card(2)), nil
	case "aoeTargets":
		return e.aoeTargets(s, pid, str(2)), nil
	case "anliuUsability":
		return e.anliuUsability(s, pid), nil
	case "cardUsability":
		return e.cardUsability(s, pid, card(2)), nil
	case "selectedCard":
		return e.selectedCard(s), nil
	case "playButtonState":
		return e.playButtonState(s), nil
	case "taoNeeded":
		return e.taoNeeded(s), nil
	case "dyingAsker":
		return e.dyingAsker(s), nil
	case "predictDamage":
		return e.predictDamage(s, num(1), num(2), num(3), boolean(4)), nil
	case "takeView":
		return e.takeView(s), nil
	case "putCardsIntoDeck":
		var entries []DeckTransfer
		read(1, &entries)
		end := str(2)
		if end == "" {
			end = "bottom"
		}
		return e.putCardsIntoDeck(s, entries, end), nil
	case "ciyouRecipients":
		return e.ciyouRecipients(s, pid), nil
	case "wanzunUsability":
		return e.wanzunUsability(s, pid), nil
	case "weianLevel":
		return e.weianLevel(s, pid, num(2)), nil
	case "huidiUsability":
		return e.huidiUsability(s, pid), nil
	case "skillTargetOptions":
		return e.skillTargetOptions(s), nil
	case "guiluActive":
		return e.guiluActive(s, pid), nil
	case "inkHidden":
		return e.inkHidden(s, pid, card(2)), nil
	case "huomoUsability":
		return e.huomoUsability(s, pid), nil
	case "huomoTakeable":
		return e.huomoTakeable(s, pid, num(2)), nil
	case "huomoPool":
		return e.huomoPool(s, pid, num(2)), nil
	case "bangzhuUsability":
		return e.bangzhuUsability(s, pid), nil
	case "fudiTargets":
		return e.fudiTargets(s, pid), nil
	case "zhijianUsability":
		return e.zhijianUsability(s, pid), nil
	case "zhijianTargets":
		return e.zhijianTargets(s, pid), nil
	case "chujianFroms":
		return e.chujianFroms(s), nil
	case "chujianTargets":
		return e.chujianTargets(s, pid, num(2)), nil
	case "chujianUsability":
		return e.chujianUsability(s, pid), nil
	case "modeGoal":
		return modeGoal(s), nil
	case "allied":
		return allied(s, pid, num(2)), nil
	case "currentSkills":
		return e.currentSkills(s, pid), nil
	case "seatPresentation":
		own := e.currentSkills(s, pid)
		if s.Players[pid].Team == "landlord" {
			own = append(own, content.Skill{ID: "bahu", Name: "跋扈", Tag: "模式技能", Text: "准备阶段先摸一张；本回合普通杀的次数上限 +1。先结算此模式摸牌，再处理人物准备技能。"})
		}
		derived := []content.Skill{}
		for _, key := range []string{"chongyan", "yuhuo"} {
			if !e.has(s, pid, key) {
				continue
			}
			found := false
			for _, ch := range e.Catalog {
				for _, sk := range ch.Skills {
					if content.SkillKey(sk) == key {
						derived = append(derived, sk)
						found = true
						break
					}
				}
				if found {
					break
				}
			}
		}
		var form any = false
		switch e.currentForm(s, pid) {
		case "awakened":
			form = true
		case "mission_success":
			form = "success"
		case "mission_fail":
			form = "fail"
		}
		return map[string]any{"own": own, "derived": derived, "form": form}, nil
	case "currentForm":
		return e.currentForm(s, pid), nil
	case "hasSkill":
		return e.has(s, pid, str(2)), nil
	case "effectPresentation":
		c := e.character(s, pid)
		if c == nil || c.Presentation == nil {
			return nil, nil
		}
		kind := str(2)
		key := kind
		condition := "awakened"
		suffix := ""
		switch kind {
		case "chaocuo-success":
			key = "chaocuo"
			condition = "mission_success"
			suffix = "-success"
		case "chaocuo-fail":
			key = "chaocuo"
			condition = "mission_fail"
			suffix = "-fail"
		}
		sk := e.declaredSkill(s, pid, key)
		event := kind
		if sk != nil {
			event = sk.ID + suffix
		}
		fx, ok := c.Presentation.Effects[event]
		if !ok {
			fx, ok = c.Presentation.Effects[kind]
		}
		if !ok {
			return nil, nil
		}
		before := map[string]string{"name": c.Name, "portrait": c.Portrait}
		after := map[string]string{"name": c.Name, "portrait": c.Portrait}
		for _, form := range c.Presentation.Forms {
			if form.Condition == condition {
				after["portrait"] = form.Portrait
				if form.Name != "" {
					after["name"] = form.Name
				}
			}
		}
		if after["portrait"] == c.Portrait && condition == "awakened" && c.AwakenedName != "" {
			after["name"] = c.AwakenedName
			after["portrait"] = c.AwakenedPortrait
		}
		if condition == "mission_success" || condition == "mission_fail" {
			formKey := "success"
			if condition == "mission_fail" {
				formKey = "fail"
			}
			if f, exists := c.Forms[formKey]; exists && after["portrait"] == c.Portrait {
				after["portrait"] = f.Portrait
				if f.Name != "" {
					after["name"] = f.Name
				}
			}
		}
		title, tag := kind, "角色技能"
		if sk != nil {
			title = sk.Name
			tag = sk.Tag
		}
		if suffix == "-success" {
			tag = "任务成功"
		}
		if suffix == "-fail" {
			tag = "任务失败"
		}
		out := map[string]any{"preset": fx.Preset, "title": title, "tag": tag, "before": before, "after": after, "focus": c.Focus}
		if fx.Asset != "" {
			out["asset"] = fx.Asset
		}
		if fx.DurationMS > 0 {
			out["durationMs"] = fx.DurationMS
		}
		return out, nil
	}
	return nil, fmt.Errorf("未知本地引擎命令 %s", method)
}
