package current

import (
	"bytes"
	"encoding/json"
	"errors"
	"slices"
)

// These selectors only inspect their first argument. Commands and decisions that
// need a masked AI view continue to receive independently decoded inputs.
var stateQueryNames = []string{
	"packageActions", "humanId", "nameOf", "distance", "attackRange", "bingjianReady", "bingjianSha",
	"shaLimit", "handLimitBreakdown", "handLimit", "discardNeed", "legalTargets",
	"maxTargets", "aoeTargets", "juntongUsability", "cardUsability", "playableCards",
	"playableCard", "cardSource", "selectedCard", "playButtonState", "taoNeeded",
	"dyingAsker", "predictDamage", "takeView", "interruptedTurnStage", "katsuragiTargets",
	"katsuragiChoices", "buildingThreshold", "choujianUsability", "choujianRecoverableDebt",
	"wanzunUsability", "wanzunCandidates", "ciyouRecipients", "weianLevel", "huidiUsability",
	"skillTargetOptions", "guiluActive", "inkHidden", "inkRevealInfo", "inkRevealed",
	"ordinaryInkOptions", "inkDeclareOptions", "xuewangReady", "jinfuUsability",
	"xiongboUsability", "huomoUsability", "huomoTakeable", "huomoPool", "wuxieCard",
	"turnKey", "hengmeiUnlimited", "duBangzhuUsability", "duJiuhuCard", "bangzhuUsability",
	"bangzhuTargets", "huangBangzhuUsability", "huangPairSelectable", "shuluTargets",
	"fudiTargets", "zhijianUsability", "zhijianTargets", "chujianFroms", "chujianTargets",
	"chujianUsability", "wangweiBlocked", "decisionOwner", "timedDecision",
	"previewDiscard", "previewEquipment", "canDraftResponse", "publicVolleyCharge",
}

// StateQueries is owned by one synchronous Wasm bridge. Keep only its most recent
// projection. Server rooms never share a retained state between players.
type StateQueries struct {
	version uint64
	state   *record
}

func (q *StateQueries) Call(name string, version uint64, snapshot json.RawMessage, args []json.RawMessage) (json.RawMessage, error) {
	if version == 0 || !slices.Contains(stateQueryNames, name) {
		return nil, errors.New("无效的牌桌查询")
	}
	if snapshot != nil {
		v, err := readValue(json.NewDecoder(bytes.NewReader(snapshot)))
		if err != nil {
			return nil, err
		}
		rec, ok := v.(*record)
		if !ok {
			return nil, errors.New("无效的牌桌快照")
		}
		q.state, q.version = rec, version
	}
	if q.state == nil || version != q.version {
		return nil, errors.New("牌桌快照已过期")
	}
	return callWithPrefix(name, []V{q.state}, args)
}
