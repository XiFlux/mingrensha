// Package game contains the server-authoritative identity engines and private projections.
package game

import (
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"mingrensha/backend/internal/localgame/current"
	"time"

	"mingrensha/backend/internal/basepack"
	"mingrensha/backend/internal/content"
)

const Engine = "identity5-basic-v1"
const Grace = 60 * time.Second
const ResponseTime = 20 * time.Second
const TurnTime = 90 * time.Second

var ErrRule = errors.New("illegal game command")

func invalid(message string) error { return fmt.Errorf("%w: %s", ErrRule, message) }

type Card struct {
	ID        string `json:"id"`
	Kind      string `json:"kind"`
	Suit      string `json:"suit"`
	Rank      int    `json:"rank"`
	Virtual   bool   `json:"virtual,omitempty"`
	Ink       bool   `json:"ink,omitempty"`
	Hidden    bool   `json:"hidden,omitempty"`
	Converted bool   `json:"converted,omitempty"`
}
type CardFace struct {
	Name    string          `json:"name"`
	Type    string          `json:"type"`
	Artwork content.Artwork `json:"artwork"`
}
type Character struct {
	ID               string                  `json:"id"`
	Name             string                  `json:"name"`
	Faction          string                  `json:"faction,omitempty"`
	Brief            string                  `json:"brief,omitempty"`
	Portrait         string                  `json:"portrait"`
	Focus            string                  `json:"focus"`
	HP               int                     `json:"hp"`
	MaxHP            int                     `json:"maxHp"`
	Skills           []content.Skill         `json:"skills,omitempty"`
	Forms            map[string]content.Form `json:"forms,omitempty"`
	AwakenedName     string                  `json:"awakenedName,omitempty"`
	AwakenedPortrait string                  `json:"awakenedPortrait,omitempty"`
	PackageRef       *content.PackageRef     `json:"packageRef,omitempty"`
	Presentation     *content.Presentation   `json:"presentation,omitempty"`
}
type Member struct {
	SkinID    string          `json:"skinId,omitempty"`
	Bot       bool            `json:"bot,omitempty"`
	UserID    string          `json:"userId"`
	UID       string          `json:"uid"`
	Nickname  string          `json:"nickname"`
	Seat      int             `json:"seat"`
	CharID    string          `json:"charId"`
	Ready     bool            `json:"ready"`
	Confirmed bool            `json:"confirmed"`
	OfflineAt int64           `json:"offlineAt"`
	Role      string          `json:"role"`
	HP        int             `json:"hp"`
	MaxHP     int             `json:"maxHp"`
	Alive     bool            `json:"alive"`
	Hand      []Card          `json:"hand"`
	Departed  bool            `json:"departed"`
	Skills    SkillState      `json:"skills"`
	Equips    map[string]Card `json:"equips,omitempty"`
}
type Prompt struct {
	ID        string `json:"id"`
	Kind      string `json:"kind"`
	Responder int    `json:"responder"`
	Source    int    `json:"source"`
	Victim    int    `json:"victim"`
	Asked     int    `json:"asked"`
	Passed    []int  `json:"passed,omitempty"`
	Deadline  int64  `json:"deadline"`
}
type Room struct {
	SalonCharacters  []content.Character `json:"salonCharacters,omitempty"`
	SalonBaseRules   json.RawMessage     `json:"salonBaseRules,omitempty"`
	SalonRulesDigest string              `json:"salonRulesDigest,omitempty"`
	Mode             string              `json:"mode,omitempty"`
	Draft            *SalonDraft         `json:"draft,omitempty"`
	SurrenderVotes   map[int]bool        `json:"surrenderVotes,omitempty"`
	Salon            *current.Match      `json:"salon,omitempty"`
	SalonWindow      string              `json:"salonWindow,omitempty"`
	ID               string              `json:"id"`
	Code             string              `json:"code"`
	Engine           string              `json:"engine"`
	CatalogID        string              `json:"catalogId"`
	Host             int                 `json:"host"`
	Version          int64               `json:"version"`
	MatchID          string              `json:"matchId"`
	Status           string              `json:"status"`
	Preparation      string              `json:"preparation"`
	PreparationFlow  int                 `json:"preparationFlow"`
	Members          []*Member           `json:"members"`
	Characters       []Character         `json:"characters"`
	CardFaces        map[string]CardFace `json:"cardFaces"`
	Template         []Card              `json:"template"`
	Deck             []Card              `json:"deck"`
	Discard          []Card              `json:"discard"`
	Turn             int                 `json:"turn"`
	Round            int                 `json:"round"`
	Turns            int                 `json:"turns"`
	ShaUsed          bool                `json:"shaUsed"`
	Discarding       bool                `json:"discarding"`
	Deadline         int64               `json:"deadline"`
	Prompt           *Prompt             `json:"prompt"`
	Result           string              `json:"result"`
	Log              []string            `json:"log"`
	Rules            *RulesState         `json:"rules,omitempty"`
}
type Command struct {
	SkinID   string          `json:"skinId,omitempty"`
	Vote     *bool           `json:"vote,omitempty"`
	Action   json.RawMessage `json:"action,omitempty"`
	ID       string          `json:"commandId"`
	Version  int64           `json:"expectedVersion"`
	MatchID  string          `json:"matchId"`
	Kind     string          `json:"kind"`
	CharID   string          `json:"charId,omitempty"`
	CardID   string          `json:"cardId,omitempty"`
	Target   int             `json:"target,omitempty"`
	PromptID string          `json:"promptId,omitempty"`
	Skill    string          `json:"skill,omitempty"`
	Choice   string          `json:"choice,omitempty"`
	CardIDs  []string        `json:"cardIds,omitempty"`
	Targets  []int           `json:"targets,omitempty"`
	Order    []string        `json:"order,omitempty"`
	Number   int             `json:"number,omitempty"`

	Selection         *current.LocalSelection    `json:"selection,omitempty"`
	DecisionSelection *current.DecisionSelection `json:"decisionSelection,omitempty"`
}

// PublicMember deliberately has no internal account ID or other players' cards.
type PublicMember struct {
	SkinID         string          `json:"skinId,omitempty"`
	Bot            bool            `json:"bot,omitempty"`
	UID            string          `json:"uid"`
	Nickname       string          `json:"nickname"`
	Seat           int             `json:"seat"`
	CharID         string          `json:"charId"`
	Ready          bool            `json:"ready"`
	Confirmed      bool            `json:"confirmed"`
	Online         bool            `json:"online"`
	ReconnectUntil int64           `json:"reconnectUntil"`
	Role           string          `json:"role,omitempty"`
	HP             int             `json:"hp"`
	MaxHP          int             `json:"maxHp"`
	Alive          bool            `json:"alive"`
	HandCount      int             `json:"handCount"`
	Skills         SkillPublic     `json:"skills"`
	Equips         map[string]Card `json:"equips,omitempty"`
	ActiveSkills   []content.Skill `json:"activeSkills"`
	CurrentForm    *CurrentForm    `json:"currentForm,omitempty"`
}
type SalonClock struct {
	ID         int64  `json:"id"`
	Actor      int    `json:"actor"`
	Kind       string `json:"kind"`
	Shared     bool   `json:"shared"`
	StartedAt  int64  `json:"startedAt"`
	DurationMs int64  `json:"durationMs"`
}

type View struct {
	SalonCharacters  []content.Character              `json:"salonCharacters,omitempty"`
	SalonBaseRules   json.RawMessage                  `json:"salonBaseRules,omitempty"`
	SalonRulesDigest string                           `json:"salonRulesDigest,omitempty"`
	Mode             string                           `json:"mode"`
	Capacity         int                              `json:"capacity"`
	Draft            *SalonDraftView                  `json:"draft,omitempty"`
	Surrender        *SurrenderView                   `json:"surrender,omitempty"`
	SalonClock       *SalonClock                      `json:"salonClock,omitempty"`
	Salon            any                              `json:"salon,omitempty"`
	SalonActor       *int                             `json:"salonActor,omitempty"`
	Code             string                           `json:"code"`
	Engine           string                           `json:"engine"`
	CatalogID        string                           `json:"catalogId"`
	Host             int                              `json:"host"`
	Version          int64                            `json:"version"`
	MatchID          string                           `json:"matchId"`
	Status           string                           `json:"status"`
	Preparation      string                           `json:"preparation"`
	Self             int                              `json:"self"`
	Members          []PublicMember                   `json:"members"`
	Characters       []Character                      `json:"characters"`
	CardFaces        map[string]CardFace              `json:"cardFaces"`
	Hand             []Card                           `json:"hand"`
	DeckCount        int                              `json:"deckCount"`
	DiscardCount     int                              `json:"discardCount"`
	Turn             int                              `json:"turn"`
	Round            int                              `json:"round"`
	ShaUsed          bool                             `json:"shaUsed"`
	Discarding       bool                             `json:"discarding"`
	Deadline         int64                            `json:"deadline"`
	Prompt           *Prompt                          `json:"prompt"`
	Result           string                           `json:"result"`
	Log              []string                         `json:"log"`
	ServerTime       int64                            `json:"serverTime"`
	Decision         *DecisionView                    `json:"decision,omitempty"`
	Events           []VisualEvent                    `json:"events"`
	EventSeq         int64                            `json:"eventSeq"`
	Table            []TablePlay                      `json:"table"`
	Phase            string                           `json:"phase"`
	PlayOptions      map[string]map[string]PlayOption `json:"playOptions,omitempty"`
	Combat           *CombatView                      `json:"combat,omitempty"`
	SkillActions     []SkillAction                    `json:"skillActions,omitempty"`

	LocalSelection  bool                  `json:"localSelection,omitempty"`
	Prediction      *PredictionCapability `json:"prediction,omitempty"`
	PredictionFacts *PredictionFacts      `json:"predictionFacts,omitempty"`
	Receipt         *CommandReceipt       `json:"receipt,omitempty"`
}

func RandomID() string {
	var b [16]byte
	if _, err := rand.Read(b[:]); err != nil {
		panic(err)
	}
	return fmt.Sprintf("%x-%x-%x-%x-%x", b[:4], b[4:6], b[6:8], b[8:10], b[10:])
}
func random(n int) int {
	x, err := rand.Int(rand.Reader, big.NewInt(int64(n)))
	if err != nil {
		panic(err)
	}
	return int(x.Int64())
}
func shuffle[T any](xs []T) {
	for i := len(xs) - 1; i > 0; i-- {
		j := random(i + 1)
		xs[i], xs[j] = xs[j], xs[i]
	}
}
func (r *Room) Seat(user string) int {
	for i, p := range r.Members {
		if p != nil && !p.Bot && !p.Departed && p.UserID == user {
			return i
		}
	}
	return -1
}
func (r *Room) note(s string) {
	r.Log = append(r.Log, s)
	if len(r.Log) > 40 {
		r.Log = r.Log[len(r.Log)-40:]
	}
}
func newLobby(id, code, catalogID string, host Member, now time.Time) *Room {
	r := &Room{ID: id, Code: code, Engine: Engine, CatalogID: catalogID, Status: "waiting", Version: 1, Members: make([]*Member, 5), Turn: -1, Log: []string{}, CardFaces: map[string]CardFace{}}
	host.Seat = 0
	host.OfflineAt = now.UnixMilli()
	host.Alive = true
	r.Preparation = "gathering"
	r.PreparationFlow = 2
	r.Members[0] = &host
	r.note(host.Nickname + " 创建了房间")
	return r
}

func New(id, code, catalogID string, doc content.Document, host Member, now time.Time) (*Room, error) {
	r := newLobby(id, code, catalogID, host, now)
	for _, ch := range doc.Characters {
		if err := content.ValidateCharacter(ch); err != nil {
			return nil, invalid(err.Error())
		}
		if resolved, ok := content.ResolveMode(ch, "online.identity5"); ok {
			ch = resolved
			hp := ch.HP
			if ch.InitialHP != nil {
				hp = *ch.InitialHP
			}
			r.Characters = append(r.Characters, Character{ID: ch.ID, Name: ch.Name, Faction: ch.Faction, Brief: ch.Brief, Portrait: ch.Portrait, Focus: ch.Focus, HP: hp, MaxHP: ch.MaxHP, Skills: ch.Skills, Forms: ch.Forms, AwakenedName: ch.AwakenedName, AwakenedPortrait: ch.AwakenedPortrait, PackageRef: ch.PackageRef, Presentation: ch.Presentation})
		}
	}
	enabled := map[string]bool{}
	for _, c := range doc.Cards {
		if c.Enabled && c.ID == c.BehaviorKey {
			enabled[c.ID] = true
			r.CardFaces[c.ID] = CardFace{c.Name, c.Type, c.Artwork}
		}
	}
	for _, c := range doc.Decks["junzheng"] {
		switch c.Kind {
		case "sha", "shan", "tao", "wuzhong", "juedou":
			if enabled[c.Kind] {
				r.Template = append(r.Template, Card{Kind: c.Kind, Suit: c.Suit, Rank: c.Rank})
			}
		}
	}
	if len(r.Characters) < 5 || len(r.Template) < 40 || !enabled["sha"] || !enabled["shan"] || !enabled["tao"] {
		return nil, invalid("已发布目录缺少基础联网局需要的角色或牌堆")
	}
	return r, nil
}
func (r *Room) closeRoom() {
	r.Status, r.Preparation, r.SalonWindow = "closed", "", ""
	r.Draft, r.SurrenderVotes, r.Deadline = nil, nil, 0
}
func (r *Room) View(user string, now time.Time) View {
	// Closed rooms have no active seat or decision. This also handles older closed snapshots.
	if r.Status == "closed" {
		return View{
			Code: r.Code, Version: r.Version, MatchID: r.MatchID, Status: r.Status,
			Mode: r.mode(), Capacity: len(r.Members), Engine: r.Engine, Self: -1, Host: -1, Turn: -1,
			Members: []PublicMember{}, Characters: []Character{}, CardFaces: map[string]CardFace{},
			Hand: []Card{}, Log: []string{}, ServerTime: now.UnixMilli(),
		}
	}

	self := r.Seat(user)
	v := View{Code: r.Code, Engine: r.Engine, CatalogID: r.CatalogID, Host: r.Host, Version: r.Version, MatchID: r.MatchID, Status: r.Status, Self: self, Characters: r.Characters, CardFaces: r.CardFaces, Hand: []Card{}, Members: []PublicMember{}, DeckCount: len(r.Deck), DiscardCount: len(r.Discard), Turn: r.Turn, Round: r.Round, ShaUsed: r.ShaUsed, Discarding: r.Discarding, Deadline: r.Deadline, Prompt: r.Prompt, Result: r.Result, Log: r.Log, ServerTime: now.UnixMilli()}
	v.SalonCharacters, v.SalonRulesDigest, v.SalonBaseRules = r.SalonCharacters, r.SalonRulesDigest, r.SalonBaseRules
	if r.Engine == SalonEngine && len(v.SalonBaseRules) == 0 {
		v.SalonBaseRules = current.FreezeBaseRules(nil)
	}
	v.Preparation = r.Preparation
	v.Mode, v.Capacity = r.mode(), len(r.Members)
	if r.Draft != nil {
		v.Draft = r.draftView(self)
		v.SalonClock = &SalonClock{ID: r.Deadline, Actor: v.Draft.Seat, Kind: "draft", StartedAt: r.Deadline - draftTime.Milliseconds(), DurationMs: draftTime.Milliseconds()}
	}
	for i, p := range r.Members {
		if p == nil {
			continue
		}
		role := ""
		if i == self || p.Role == "commander" || !p.Alive || r.Status == "finished" {
			role = p.Role
		}
		until := int64(0)
		if p.OfflineAt != 0 {
			until = p.OfflineAt + Grace.Milliseconds()
		}
		v.Members = append(v.Members, PublicMember{Bot: p.Bot || p.Departed && r.orderedDraft(), UID: p.UID, Nickname: p.Nickname, Seat: i, CharID: p.CharID, SkinID: p.SkinID, Ready: p.Ready, Confirmed: p.Confirmed, Online: p.OfflineAt == 0, ReconnectUntil: until, Role: role, HP: p.HP, MaxHP: p.MaxHP, Alive: p.Alive, HandCount: r.realCount(i), Skills: r.skillPublic(i), Equips: p.Equips, ActiveSkills: []content.Skill{}})
	}
	if self >= 0 {
		v.Hand = append(v.Hand, r.Members[self].Hand...)
	}
	if r.Salon != nil && self >= 0 {
		if r.orderedDraft() && r.Status == "playing" {
			vote := r.surrenderView(self)
			v.Surrender = &vote
		}
		v.Salon = r.Salon.PlayerView(self)
		v.LocalSelection = r.Engine == SalonEngine && r.Status == "playing" && now.UnixMilli() < r.Deadline && r.Salon.CanSelectLocally(self)
		v.SalonClock = r.salonClock()
		v.Prediction = r.predictionCapability(self, now)
		if v.Prediction != nil && v.Prediction.Equipment {
			v.PredictionFacts = &PredictionFacts{AttackRange: r.Salon.AttackRange(self)}
		}
		owner := r.Salon.Owner()
		if owner >= 0 {
			v.SalonActor = &owner
		}
	}
	r.projectRules(&v, self)
	return v
}
func (r *Room) Apply(actor int, c Command, now time.Time) error {
	if (c.Selection != nil || c.DecisionSelection != nil) && (c.Kind != "action" || r.Engine != SalonEngine || r.Status != "playing" || c.Selection != nil && c.DecisionSelection != nil) {
		return invalid("当前指令不能携带本地选牌")
	}
	r.normalizeRescue()
	if !SupportedEngine(r.Engine) {
		return invalid("房间规则版本不兼容")
	}
	if actor < 0 || actor >= len(r.Members) || r.Members[actor] == nil {
		return invalid("你不在该房间")
	}
	p := r.Members[actor]
	if r.orderedDraft() {
		switch c.Kind {
		case "bots", "removeBot":
			return r.changeBots(actor, c.Kind == "bots")
		case "rematch":
			return r.rematch(actor)
		case "surrender":
			return r.voteSurrender(actor, c.Vote, now)
		case "escape", "leave":
			if r.Status == "playing" || c.Kind == "escape" {
				return r.escapeSalon(actor, now)
			}
		}
	}
	if c.Kind == "leave" {
		if r.Status == "playing" {
			p.OfflineAt = now.UnixMilli()
			return nil
		}
		r.Members[actor] = nil
		r.electHost()
		r.note(p.Nickname + " 离开了房间")
		r.Prepare()
		return nil
	}
	if r.Status == "waiting" {
		if c.Kind == "skin" && r.Engine == SalonEngine {
			if p.CharID == "" || !r.validSalonSkin(p.CharID, c.SkinID) {
				return invalid("该角色没有这款皮肤")
			}
			p.SkinID = c.SkinID
			return nil
		}
		if c.Kind == "ready" {
			if r.Preparation != "gathering" {
				return invalid("已进入选角，请确认选角")
			}
			p.Ready = !p.Ready
			r.Prepare()
			return nil
		}
		if r.Preparation != "choosing" {
			return invalid("等待全桌在线玩家准备后再选角")
		}
		if r.orderedDraft() {
			return r.pickSalon(actor, c, now)
		}
		switch c.Kind {
		case "choose":
			for _, ch := range r.Characters {
				if ch.ID == c.CharID {
					for i, m := range r.Members {
						if i != actor && m != nil && m.CharID == ch.ID {
							return invalid("该角色已被选择")
						}
					}
					if r.Engine == SalonEngine && !r.validSalonSkin(ch.ID, c.SkinID) {
						return invalid("该角色没有这款皮肤")
					}
					p.SkinID = c.SkinID
					p.CharID = ch.ID
					p.Confirmed = false
					return nil
				}
			}
			return invalid("角色不可用")
		case "confirm":
			if p.CharID == "" {
				return invalid("请先选择角色")
			}
			p.Confirmed = true
			r.MaybeStart(now)
			return nil
		case "start":
			if actor != r.Host {
				return invalid("只有房主可以开局")
			}
			if !r.MaybeStart(now) {
				return invalid("需要五名在线玩家全部确认选角")
			}
			return nil
		}
		return invalid("请先选择角色并准备")
	}
	if r.Engine == SalonEngine && r.Status == "playing" {
		if c.Kind != "action" || r.Salon == nil {
			return invalid("对局操作无效")
		}
		if now.UnixMilli() >= r.Deadline {
			return invalid("操作时限已到")
		}
		var err error
		if draft := c.DecisionSelection; draft != nil {
			cap := r.predictionCapability(actor, now)
			if cap == nil || cap.Draft == "" || draft.WindowID != cap.WindowID {
				return invalid("决策窗口已变更，请重新选择")
			}
			err = r.Salon.ActWithDecision(actor, c.Action, draft)
		} else {
			err = r.Salon.ActWithSelection(actor, c.Action, c.Selection)
		}
		if err != nil {
			return invalid(err.Error())
		}
		r.syncSalon(now)
		return nil
	}
	if r.Status != "playing" || !p.Alive {
		return invalid("当前无法操作")
	}
	if IsRulesEngine(r.Engine) {
		return r.applyRules(actor, c, now)
	}
	if r.Prompt != nil {
		q := r.Prompt
		if q.Responder != actor || c.PromptID != q.ID {
			return invalid("响应已过期或尚未轮到你")
		}
		if c.Kind == "pass" {
			r.pass(now)
			return nil
		}
		if c.Kind != "respond" {
			return invalid("请响应或放弃")
		}
		index := r.cardIndex(actor, c.CardID)
		if index < 0 {
			return invalid("手牌不存在")
		}
		need := "shan"
		if q.Kind == "duel" {
			need = "sha"
		}
		if q.Kind == "rescue" {
			need = "tao"
		}
		if p.Hand[index].Kind != need {
			return invalid("响应牌不符合要求")
		}
		card := r.take(actor, index)
		r.Discard = append(r.Discard, card)
		r.note(p.Nickname + " 打出了 " + card.Kind)
		switch q.Kind {
		case "attack":
			r.Prompt = nil
		case "duel":
			q.Responder, q.Source = q.Source, q.Responder
			q.ID = RandomID()
			q.Deadline = now.Add(ResponseTime).UnixMilli()
		case "rescue":
			r.Members[q.Victim].HP++
			if r.Members[q.Victim].HP > 0 {
				r.Prompt = nil
			} else {
				q.ID = RandomID()
				q.Deadline = now.Add(ResponseTime).UnixMilli()
			}
		}
		r.continueTurn(now)
		return nil
	}
	if r.Turn != actor {
		return invalid("尚未轮到你")
	}
	switch c.Kind {
	case "end":
		if len(p.Hand) > p.HP {
			return invalid("请先弃牌至体力上限")
		}
		r.nextTurn(now)
		return nil
	case "discard":
		if len(p.Hand) <= p.HP {
			return invalid("当前无需弃牌")
		}
		i := r.cardIndex(actor, c.CardID)
		if i < 0 {
			return invalid("手牌不存在")
		}
		r.Discard = append(r.Discard, r.take(actor, i))
		r.Discarding = true
		return nil
	case "play":
		if r.Discarding {
			return invalid("弃牌阶段只能弃牌或结束回合")
		}
		i := r.cardIndex(actor, c.CardID)
		if i < 0 {
			return invalid("手牌不存在")
		}
		card := p.Hand[i]
		switch card.Kind {
		case "sha", "juedou":
			if c.Target < 0 || c.Target >= 5 || c.Target == actor || r.Members[c.Target] == nil || !r.Members[c.Target].Alive {
				return invalid("目标不可用")
			}
			if card.Kind == "sha" && (r.ShaUsed || r.distance(actor, c.Target) > 1) {
				return invalid("本回合已出杀或目标超出距离 1")
			}
		case "tao":
			if p.HP >= p.MaxHP {
				return invalid("体力已满")
			}
		case "wuzhong":
		default:
			return invalid("此牌不能在出牌阶段使用")
		}
		r.Discard = append(r.Discard, r.take(actor, i))
		r.note(p.Nickname + " 使用了 " + card.Kind)
		switch card.Kind {
		case "tao":
			p.HP++
		case "wuzhong":
			r.draw(actor, 2)
		case "sha", "juedou":
			kind := "attack"
			if card.Kind == "sha" {
				r.ShaUsed = true
			} else {
				kind = "duel"
			}
			r.Prompt = &Prompt{ID: RandomID(), Kind: kind, Responder: c.Target, Source: actor, Victim: c.Target, Deadline: now.Add(ResponseTime).UnixMilli()}
		}
		return nil
	}
	return invalid("不支持的操作")
}
func (r *Room) start(now time.Time) error {
	if r.Engine == SalonEngine {
		return r.startSalon(now)
	}
	if IsRulesEngine(r.Engine) {
		return r.startRules(now)
	}
	r.Status = "playing"
	r.Deck = append([]Card(nil), r.Template...)
	for i := range r.Deck {
		r.Deck[i].ID = RandomID()
	}
	shuffle(r.Deck)
	for i, p := range r.Members {
		p.Hand = []Card{}
		p.Alive = true
		for _, ch := range r.Characters {
			if ch.ID == p.CharID {
				p.HP = ch.HP
				p.MaxHP = ch.MaxHP
			}
		}
		if p.Role == "commander" {
			p.HP++
			p.MaxHP++
			r.Turn = i
		}
		r.draw(i, 4)
	}
	r.Round = 1
	r.Turns = 1
	r.Deadline = now.Add(TurnTime).UnixMilli()
	r.draw(r.Turn, 2)
	r.note("五人身份局开始 · 基础规则，无人物技能")
	return nil
}

// Prepare starts the mode-specific draft when all seats are ready. A roster change
// resets preparation while reconnecting preserves existing picks.
// It also upgrades waiting snapshots created before the preparation workflow.
func (r *Room) Prepare() bool {
	if r.Status != "waiting" {
		return false
	}
	changed := false
	if r.PreparationFlow != 2 {
		r.resetPreparation()
		changed = true
	}
	full := true
	ready := true
	for _, p := range r.Members {
		if p == nil {
			full = false
			ready = false
		} else if !p.Ready || p.OfflineAt != 0 {
			ready = false
		}
	}
	if r.Preparation == "choosing" && full {
		return changed
	}
	if r.Preparation == "choosing" {
		r.resetPreparation()
		return true
	}
	if full && ready {
		if r.orderedDraft() {
			r.beginDraft(time.Now())
			return true
		}
		roles, err := basepack.IdentityRoles(r.SalonBaseRules, r.mode())
		if err != nil || len(roles) != len(r.Members) {
			return changed
		}
		shuffle(roles)
		for i, p := range r.Members {
			p.Role = roles[i]
			p.CharID, p.Confirmed = "", false
		}
		r.Preparation, r.MatchID = "choosing", RandomID()
		r.note("五人全部准备，身份已分配；请选择并确认角色")
		return true
	}
	return changed
}
func (r *Room) resetPreparation() {
	r.Draft, r.Deadline = nil, 0
	r.PreparationFlow = 2
	r.Preparation, r.MatchID = "gathering", ""
	for _, p := range r.Members {
		if p != nil {
			p.Role, p.CharID, p.Ready, p.Confirmed = "", "", p.Bot, false
		}
	}
}

// MaybeStart is called both after readiness changes and after reconnecting.
func (r *Room) MaybeStart(now time.Time) bool {
	if r.orderedDraft() || r.Status != "waiting" || r.Preparation != "choosing" {
		return false
	}
	for _, p := range r.Members {
		if p == nil || !p.Ready || !p.Confirmed || p.CharID == "" || p.Role == "" || p.OfflineAt != 0 {
			return false
		}
	}
	return r.start(now) == nil
}
func (r *Room) cardIndex(seat int, id string) int {
	for i, c := range r.Members[seat].Hand {
		if c.ID == id {
			return i
		}
	}
	return -1
}
func (r *Room) take(seat, index int) Card {
	p := r.Members[seat]
	c := p.Hand[index]
	p.Hand = append(p.Hand[:index], p.Hand[index+1:]...)
	return c
}
func (r *Room) draw(seat, n int) {
	if IsRulesEngine(r.Engine) {
		r.drawRules(seat, n)
		return
	}
	for range n {
		if len(r.Deck) == 0 {
			r.Deck = r.Discard
			r.Discard = []Card{}
			shuffle(r.Deck)
		}
		if len(r.Deck) == 0 {
			return
		}
		r.Members[seat].Hand = append(r.Members[seat].Hand, r.Deck[len(r.Deck)-1])
		r.Deck = r.Deck[:len(r.Deck)-1]
	}
}
func (r *Room) distance(a, b int) int {
	xs := []int{}
	for i, p := range r.Members {
		if p != nil && p.Alive {
			xs = append(xs, i)
		}
	}
	ai, bi := 0, 0
	for i, s := range xs {
		if s == a {
			ai = i
		}
		if s == b {
			bi = i
		}
	}
	d := ai - bi
	if d < 0 {
		d = -d
	}
	if d > len(xs)-d {
		d = len(xs) - d
	}
	return d
}
func (r *Room) nextAlive(from int) int {
	for n := 1; n <= 5; n++ {
		i := (from + n) % 5
		if r.Members[i] != nil && r.Members[i].Alive {
			return i
		}
	}
	return from
}
func (r *Room) nextTurn(now time.Time) {
	r.Turn = r.nextAlive(r.Turn)
	r.Turns++
	if r.Members[r.Turn].Role == "commander" {
		r.Round++
	}
	r.ShaUsed = false
	r.Discarding = false
	r.draw(r.Turn, 2)
	r.Deadline = now.Add(TurnTime).UnixMilli()
	if r.Turns >= 500 {
		r.finish("draw")
	}
}
func (r *Room) continueTurn(now time.Time) {
	if r.Status == "playing" && r.Prompt == nil {
		if !r.Members[r.Turn].Alive {
			r.nextTurn(now)
		} else {
			r.Deadline = now.Add(TurnTime).UnixMilli()
		}
	}
}
func (r *Room) pass(now time.Time) {
	q := r.Prompt
	if q == nil {
		return
	}
	r.note(r.Members[q.Responder].Nickname + " 放弃响应")
	if q.Kind == "rescue" {
		q.Asked++
		q.Passed = append(q.Passed, q.Responder)
		r.advanceRescue(now)
		r.continueTurn(now)
		return
	}
	victim := q.Responder
	r.Members[victim].HP--
	r.Prompt = nil
	if r.Members[victim].HP <= 0 {
		r.Prompt = &Prompt{ID: RandomID(), Kind: "rescue", Responder: victim, Victim: victim, Source: q.Source, Deadline: now.Add(ResponseTime).UnixMilli()}
	}
	r.continueTurn(now)
}

// Keep the actual passed seats, since the living-player count can change during rescue.
func (r *Room) advanceRescue(now time.Time) {
	q := r.Prompt
	passed := map[int]bool{}
	for _, seat := range q.Passed {
		passed[seat] = true
	}
	for n := 1; n <= 5; n++ {
		seat := (q.Responder + n) % 5
		if p := r.Members[seat]; p != nil && p.Alive && !passed[seat] {
			q.Responder = seat
			q.ID = RandomID()
			q.Deadline = now.Add(ResponseTime).UnixMilli()
			return
		}
	}
	r.die(q.Victim, q.Source)
	r.Prompt = nil
}

// Older basic-v1 snapshots stored only the count. Recover the prior clockwise passes.
func (r *Room) normalizeRescue() {
	q := r.Prompt
	if q == nil || q.Kind != "rescue" || q.Asked == 0 || len(q.Passed) > 0 {
		return
	}
	seat := q.Victim
	for n := 0; n < 5 && len(q.Passed) < q.Asked; n++ {
		if seat == q.Responder {
			break
		}
		if p := r.Members[seat]; p != nil && p.Alive {
			q.Passed = append(q.Passed, seat)
		}
		seat = (seat + 1) % 5
	}
}
func (r *Room) aliveCount() int {
	n := 0
	for _, p := range r.Members {
		if p != nil && p.Alive {
			n++
		}
	}
	return n
}
func (r *Room) die(victim, source int) {
	p := r.Members[victim]
	p.Alive = false
	r.Discard = append(r.Discard, p.Hand...)
	p.Hand = []Card{}
	r.note(p.Nickname + " 阵亡，身份：" + roleName(p.Role))
	commanderAlive, rebelAlive, agentAlive := false, false, false
	for _, m := range r.Members {
		if m.Alive {
			switch m.Role {
			case "commander":
				commanderAlive = true
			case "rebel":
				rebelAlive = true
			case "agent":
				agentAlive = true
			}
		}
	}
	if !commanderAlive {
		if r.aliveCount() == 1 && agentAlive {
			r.finish("agent")
		} else {
			r.finish("rebel")
		}
		return
	}
	if !rebelAlive && !agentAlive {
		r.finish("commander")
		return
	}
	if source < 0 {
		return
	}
	killer := r.Members[source]
	if killer.Alive {
		if p.Role == "rebel" {
			r.draw(source, 3)
		}
		if killer.Role == "commander" && p.Role == "staff" {
			cards := killer.Hand
			killer.Hand = []Card{}
			if IsRulesEngine(r.Engine) {
				r.dropRules(source, cards, false)
			} else {
				r.Discard = append(r.Discard, cards...)
			}
		}
	}
}
func (r *Room) finish(result string) {
	r.Status = "finished"
	r.Result = result
	r.Prompt = nil
	r.Deadline = 0
	r.note("对局结束：" + resultName(result))
}

// Tick is replayable against persisted wall-clock deadlines. No client timer resolves rules.
func (r *Room) Tick(now time.Time) bool {
	if r.Status == "closed" {
		return false
	}
	allGone := true
	for _, p := range r.Members {
		if p != nil && !p.Bot && !p.Departed && (p.OfflineAt == 0 || now.UnixMilli() < p.OfflineAt+Grace.Milliseconds()) {
			allGone = false
		}
	}
	if allGone {
		r.closeRoom()
		r.note("所有玩家离线，房间已保存并卸载")
		return true
	}
	// After the grace period a disconnected player is eliminated, preserving other seats.
	if r.Status == "waiting" {
		changed := false
		for i, p := range r.Members {
			if p != nil && p.OfflineAt != 0 && now.UnixMilli() >= p.OfflineAt+Grace.Milliseconds() {
				r.Members[i] = nil
				changed = true
			}
		}
		if changed {
			r.electHost()
		}
		if r.Prepare() {
			return true
		}
		if r.Draft != nil && now.UnixMilli() >= r.Deadline {
			return r.expireDraft(now) || changed
		}
		return changed
	}
	if r.orderedDraft() && r.Status == "finished" {
		changed := false
		for i, p := range r.Members {
			if p != nil && !p.Bot && p.OfflineAt != 0 && now.UnixMilli() >= p.OfflineAt+Grace.Milliseconds() {
				r.Members[i] = nil
				changed = true
			}
		}
		if changed {
			r.electHost()
		}
		return changed
	}
	if r.Status != "playing" {
		return false
	}
	if r.Salon != nil {
		return r.tickSalon(now)
	}
	if IsRulesEngine(r.Engine) {
		return r.tickRules(now)
	}
	r.normalizeRescue()
	for i, p := range r.Members {
		if !p.Departed && p.OfflineAt != 0 && now.UnixMilli() >= p.OfflineAt+Grace.Milliseconds() {
			p.Departed = true
			if p.Alive {
				r.die(i, -1)
			}
			r.note(p.Nickname + " 重连超时，离开对局")
			if q := r.Prompt; q != nil {
				if q.Kind == "rescue" {
					if q.Victim == i {
						r.Prompt = nil
					} else if q.Responder == i {
						r.advanceRescue(now)
					}
				} else if q.Responder == i || (q.Kind == "duel" && q.Source == i) {
					r.Prompt = nil
				}
			}
			r.continueTurn(now)
			return true
		}
	}
	if r.Prompt != nil && now.UnixMilli() >= r.Prompt.Deadline {
		r.pass(now)
		return true
	}
	if r.Prompt == nil && now.UnixMilli() >= r.Deadline {
		p := r.Members[r.Turn]
		for len(p.Hand) > p.HP {
			r.Discard = append(r.Discard, r.take(r.Turn, len(p.Hand)-1))
		}
		r.note(p.Nickname + " 回合超时，自动弃牌并结束")
		r.nextTurn(now)
		return true
	}
	return false
}
