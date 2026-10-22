package game

import (
	"fmt"
	"mingrensha/backend/internal/content"
	"strings"
)

func roleName(role string) string {
	switch role {
	case "commander":
		return "司令"
	case "staff":
		return "参谋"
	case "agent":
		return "特务"
	case "rebel":
		return "叛徒"
	}
	return "身份未知"
}
func resultName(result string) string {
	switch result {
	case "commander":
		return "司令与参谋获胜"
	case "agent":
		return "特务获胜"
	case "rebel":
		return "叛徒获胜"
	case "draw":
		return "平局"
	}
	return "对局结束"
}

// Only already-public visual events can enter the shared battle history. Draws,
// hidden transfers and deck placement intentionally record counts, not faces.
func (r *Room) publicEventNote(e VisualEvent) string {
	actor := "系统"
	if e.Actor >= 0 && e.Actor < len(r.Members) && r.Members[e.Actor] != nil {
		actor = r.Members[e.Actor].Nickname
	}
	targets := []string{}
	for _, seat := range e.Targets {
		if seat >= 0 && seat < len(r.Members) && r.Members[seat] != nil {
			targets = append(targets, r.Members[seat].Nickname)
		}
	}
	target := strings.Join(targets, "、")
	cardName := func(kind string) string {
		if c, ok := r.CardFaces[kind]; ok && c.Name != "" {
			return c.Name
		}
		return "牌"
	}
	skillName := func(id string) string {
		if validKind(id) {
			return cardName(id)
		}
		if id == "chaocuo-success" {
			return "朝措·成功"
		}
		if id == "chaocuo-fail" {
			return "朝措·失败"
		}
		for _, ch := range r.Characters {
			if e.Actor >= 0 && e.Actor < len(r.Members) && r.Members[e.Actor] != nil && ch.ID != r.Members[e.Actor].CharID {
				continue
			}
			for _, s := range ch.Skills {
				if s.ID == id || content.SkillKey(s) == id {
					return s.Name
				}
			}
		}
		return "技能"
	}
	switch e.Kind {
	case "play":
		if e.Card != nil {
			return fmt.Sprintf("%s 展示【%s】（%s）", actor, cardName(e.Card.Kind), e.Skill)
		}
	case "equip":
		if e.Card != nil {
			return actor + " 装备【" + cardName(e.Card.Kind) + "】"
		}
	case "aim":
		if validKind(e.Skill) {
			if target == "" {
				return actor + " 使用【" + cardName(e.Skill) + "】"
			}
			return actor + " 对 " + target + " 使用【" + cardName(e.Skill) + "】"
		}
	case "draw":
		return fmt.Sprintf("%s 摸了%d张牌", actor, e.Count)
	case "discard":
		if e.Card != nil {
			return actor + " 弃置【" + cardName(e.Card.Kind) + "】"
		}
	case "hurt":
		return fmt.Sprintf("%s 体力减少%d点", target, e.Count)
	case "heal":
		return fmt.Sprintf("%s 为 %s 回复%d点体力", actor, target, e.Count)
	case "transfer":
		return fmt.Sprintf("%s 向 %s 移交%d张牌", actor, target, e.Count)
	case "put-deck":
		return fmt.Sprintf("%s 将%d张牌背面朝上置于牌堆底", actor, e.Count)
	case "reveal":
		if e.Card != nil {
			return actor + " 展示【" + cardName(e.Card.Kind) + "】"
		}
	case "public-transfer":
		if e.Card != nil {
			return actor + " 将【" + cardName(e.Card.Kind) + "】交给 " + target
		}
	case "skill":
		return actor + " 发动【" + skillName(e.Skill) + "】"
	}
	return ""
}
