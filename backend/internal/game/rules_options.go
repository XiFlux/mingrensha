package game

// PlayOption is computed from the acting player's projection only. Unknown ink
// cards are checked by declaration, never by their concealed face.
type PlayOption struct {
	OK         bool   `json:"ok"`
	Reason     string `json:"reason,omitempty"`
	Targets    []int  `json:"targets"`
	MaxTargets int    `json:"maxTargets"`
}

var cardKinds = []string{"sha", "shan", "tao", "jiu", "wuzhong", "juedou", "nanman", "wanjian", "ansha", "chai", "shun", "tommy", "browning", "mauser", "sniper", "vest", "mirror", "car", "moto", "shinjibag"}

func (r *Room) declaredPlay(actor int, real Card, c Command, forcedFree bool) (card Card, free, converted, anliu bool, err error) {
	p := r.Members[actor]
	card, free = real, forcedFree || r.free(actor, real)
	converted = r.has(actor, "guilu") && p.Skills.Converted < p.Skills.Lost
	anliu = r.commandSkillKey(actor, c.Skill) == "anliu"
	if anliu {
		if !r.has(actor, "anliu") || p.Skills.Used["anliu"] {
			err = invalid("暗流本回合不可用")
			return
		}
		card.Kind, free = "ansha", true
	} else if converted {
		if c.Choice != "ansha" && c.Choice != "juedou" {
			err = invalid("归路期间请选择暗杀或决斗")
			return
		}
		card.Kind, card.Converted, free = c.Choice, true, true
	} else if real.Ink && !r.has(actor, "dafen") {
		if !validKind(c.Choice) {
			err = invalid("请选择墨水牌尝试使用的牌名")
			return
		}
		card.Kind = c.Choice
	}
	return
}

func (r *Room) cardPlayOption(actor int, card Card, free bool) PlayOption {
	p := r.Members[actor]
	x := PlayOption{OK: true, Targets: r.legalTargets(actor, card, free), MaxTargets: 1}
	if card.Kind == "ansha" && r.has(actor, "anliu") {
		x.MaxTargets = 2
	}
	if card.Kind == "nanman" || card.Kind == "wanjian" {
		x.MaxTargets = 5
	}
	switch {
	case card.Kind == "shan":
		x.Reason = "闪只能用于响应"
	case card.Kind == "sha" && !free && p.Equips["weapon"].Kind != "tommy" && p.Skills.ShaCount >= 1+boolInt(r.has(actor, "luanquan")):
		x.Reason = "本回合杀次数已用完"
	case card.Kind == "jiu" && !free && p.Skills.Used["jiu"]:
		x.Reason = "本回合已使用酒"
	case card.Kind == "tao" && p.HP >= p.MaxHP:
		x.Reason = "体力已满，不能使用桃"
	case equipSlot(card.Kind) != "":
		x.Targets = []int{actor}
	case card.Kind != "nanman" && card.Kind != "wanjian" && len(x.Targets) == 0:
		x.Reason = "没有合法目标，或距离不足"
	}
	x.OK = x.Reason == ""
	return x
}

func boolInt(b bool) int {
	if b {
		return 1
	}
	return 0
}

func (r *Room) playOptions(actor int) map[string]map[string]PlayOption {
	if r.Status != "playing" || r.Turn != actor || !r.living(actor) || r.Discarding || r.Rules.Decision != nil {
		return nil
	}
	out := map[string]map[string]PlayOption{}
	p := r.Members[actor]
	for _, real := range p.Hand {
		commands := map[string]Command{"play": {}}
		if r.has(actor, "guilu") && p.Skills.Converted < p.Skills.Lost {
			commands = map[string]Command{"ansha": {Choice: "ansha"}, "juedou": {Choice: "juedou"}}
		} else if real.Ink && !r.has(actor, "dafen") {
			commands = map[string]Command{}
			for _, kind := range cardKinds {
				if kind != "shan" {
					commands[kind] = Command{Choice: kind}
				}
			}
		}
		if r.has(actor, "anliu") {
			commands["anliu"] = Command{Skill: "anliu"}
		}
		options := map[string]PlayOption{}
		for key, cmd := range commands {
			card, free, _, _, err := r.declaredPlay(actor, real, cmd, false)
			if err != nil {
				options[key] = PlayOption{Reason: err.Error(), Targets: []int{}}
			} else {
				options[key] = r.cardPlayOption(actor, card, free)
			}
		}
		out[real.ID] = options
	}
	return out
}
