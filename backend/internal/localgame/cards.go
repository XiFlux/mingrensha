package localgame

import "fmt"

type EquipDef struct {
	Slot  string
	Range int
}
type CardDef struct {
	Kind, Name, Type, Text string
	NeedsTarget            bool
	Equip                  *EquipDef
}

var cardDefs = map[string]CardDef{
	"sha": {Kind: "sha", Name: "杀", Type: "基本牌", NeedsTarget: true}, "shan": {Kind: "shan", Name: "闪", Type: "基本牌"}, "tao": {Kind: "tao", Name: "桃", Type: "基本牌"}, "jiu": {Kind: "jiu", Name: "酒", Type: "基本牌"},
	"wuzhong": {Kind: "wuzhong", Name: "无中生有", Type: "锦囊牌"}, "juedou": {Kind: "juedou", Name: "决斗", Type: "锦囊牌", NeedsTarget: true}, "nanman": {Kind: "nanman", Name: "帮派火并", Type: "锦囊牌"}, "wanjian": {Kind: "wanjian", Name: "枪林弹雨", Type: "锦囊牌"}, "ansha": {Kind: "ansha", Name: "暗杀", Type: "锦囊牌", NeedsTarget: true}, "chai": {Kind: "chai", Name: "过河拆桥", Type: "锦囊牌", NeedsTarget: true}, "shun": {Kind: "shun", Name: "顺手牵羊", Type: "锦囊牌", NeedsTarget: true},
	"tommy": {Kind: "tommy", Name: "汤普森", Type: "装备牌", Equip: &EquipDef{"weapon", 1}}, "browning": {Kind: "browning", Name: "勃朗宁", Type: "装备牌", Equip: &EquipDef{"weapon", 2}}, "mauser": {Kind: "mauser", Name: "毛瑟枪", Type: "装备牌", Equip: &EquipDef{"weapon", 3}}, "sniper": {Kind: "sniper", Name: "狙击枪", Type: "装备牌", Equip: &EquipDef{"weapon", 5}}, "vest": {Kind: "vest", Name: "防弹衣", Type: "装备牌", Equip: &EquipDef{Slot: "armor"}}, "mirror": {Kind: "mirror", Name: "护心镜", Type: "装备牌", Equip: &EquipDef{Slot: "armor"}}, "car": {Kind: "car", Name: "轿车", Type: "装备牌", Equip: &EquipDef{Slot: "plus"}}, "moto": {Kind: "moto", Name: "摩托", Type: "装备牌", Equip: &EquipDef{Slot: "minus"}}, "shinjibag": {Kind: "shinjibag", Name: "伸治背包", Type: "装备牌", Equip: &EquipDef{Slot: "armor"}},
}
var suitSymbol = map[string]string{"spade": "♠", "heart": "♥", "club": "♣", "diamond": "♦"}
var rankText = []string{"", "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"}

func isRed(s string) bool { return s == "heart" || s == "diamond" }
func cardLabel(c *Card) string {
	if c == nil {
		return ""
	}
	return "【" + cardDefs[c.Kind].Name + "】"
}
func nextRng(seed int64) (int64, float64) {
	ns := uint32(seed) + 0x6d2b79f5
	t := ns
	t = (t ^ (t >> 15)) * (t | 1)
	t ^= t + (t^(t>>7))*(t|61)
	return int64(int32(ns)), float64(t^(t>>14)) / 4294967296
}
func shuffle[T any](a []T, seed int64) ([]T, int64) {
	out := append([]T{}, a...)
	for i := len(out) - 1; i > 0; i-- {
		var v float64
		seed, v = nextRng(seed)
		j := int(v * float64(i+1))
		out[i], out[j] = out[j], out[i]
	}
	return out, seed
}
func buildDeck(kind string) []*Card {
	type plan struct {
		k string
		n int
		s []string
	}
	p := []plan{{"sha", 30, []string{"spade", "club", "spade", "club", "heart", "diamond"}}, {"shan", 15, []string{"diamond", "heart", "diamond"}}, {"tao", 8, []string{"heart", "heart", "diamond"}}, {"wuzhong", 4, []string{"heart", "spade", "club", "diamond"}}}
	if kind == "junzheng" {
		p = append(p, []plan{{"jiu", 5, []string{"spade", "club", "diamond"}}, {"shan", 3, []string{"heart", "diamond"}}, {"tommy", 2, []string{"club", "diamond"}}, {"browning", 2, []string{"spade", "heart"}}, {"mauser", 2, []string{"club", "spade"}}, {"sniper", 1, []string{"heart"}}, {"vest", 1, []string{"club"}}, {"mirror", 2, []string{"spade", "club"}}, {"car", 2, []string{"spade", "heart"}}, {"moto", 3, []string{"diamond", "heart", "spade"}}, {"juedou", 3, []string{"spade", "club", "diamond"}}, {"nanman", 3, []string{"spade", "club", "spade"}}, {"wanjian", 1, []string{"heart"}}, {"ansha", 3, []string{"spade", "club", "spade"}}, {"chai", 5, []string{"spade", "club", "heart", "spade", "club"}}, {"shun", 4, []string{"diamond", "spade", "diamond", "club"}}, {"shinjibag", 2, []string{"club", "diamond"}}}...)
	}
	out := []*Card{}
	n := 0
	for _, g := range p {
		for i := 0; i < g.n; i++ {
			out = append(out, &Card{ID: fmt.Sprint("c", n), Kind: g.k, Suit: g.s[i%len(g.s)], Rank: (i*5+len(g.k)*3+n)%13 + 1})
			n++
		}
	}
	return out
}
func realHand(p *Player) []*Card { return filter(p.Hand, func(c *Card) bool { return !c.Virtual }) }
func equipList(p *Player) []*Card {
	out := []*Card{}
	for _, k := range []string{"weapon", "armor", "plus", "minus"} {
		if c := p.Equips.Get(k); c != nil {
			out = append(out, c)
		}
	}
	return out
}
func cardCount(p *Player) int { return len(realHand(p)) + len(equipList(p)) }
func findCard(cards []*Card, id string) *Card {
	return find(cards, func(c *Card) bool { return c.ID == id })
}
func removeCard(cards []*Card, id string) []*Card {
	return filter(cards, func(c *Card) bool { return c.ID != id })
}
func hasWeapon(s *State, pid int, kind string) bool {
	w := s.Players[pid].Equips.Weapon
	return w != nil && w.Kind == kind
}
func usesDistance(s *State) bool { return s.Mode != "demo6" }
