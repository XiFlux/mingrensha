package current

func init() {
	vROLES = field(standardBase, "roles")
	vIDENTITY5_ROLES = field(modeProfile(standardBase, "identity5"), "roles")
	vIDENTITY8_ROLES = field(modeProfile(standardBase, "identity8"), "roles")
	vIDENTITY8_VERSION = "identity8-2026-11-12.A"
	vSEATS_BY_COUNT = field(standardBase, "seats")
	vCHARACTER_RECORDS = loadCharacterCatalog()
	vCHARACTERS = method(vCHARACTER_RECORDS, "filter", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return and(binary("!==", field(vc, "faction"), "艺苑"), func() V { return binary("!==", field(vc, "id"), "mengxd") })
	}))
	vDEMO_CHARS = array("du", "huang", "zhang", "daili", "jiang", "wangjw")
	vSEAT_ORDER = array("self", "right", "topRight", "top", "topLeft", "left")
	vSEAT_LABEL = array("一号位", "二号位", "三号位", "四号位", "五号位", "六号位", "七号位", "八号位")
	vJIANG_SKILLS = catalogSkills["jiang"]
	vDAILI_SKILLS = catalogSkills["daili"]
	vSONG_SKILLS = catalogSkills["songml"]
	vLANPING_SKILLS = catalogSkills["lanping"]
	vWANGYQ_SKILLS = catalogSkills["wangyq"]
	vLUXUN_SKILLS = catalogSkills["luxun"]
	vZHANGXL_SKILLS = catalogSkills["zhangxl"]
	vDU_SKILLS = catalogSkills["du"]
	vHUANG_SKILLS = catalogSkills["huang"]
	vTOKUGAWA_SKILLS = method(catalogSkills["tokugawa_gashuin"], "slice", float64(0), float64(2))
	vXUJIAYIN_SKILLS = catalogSkills["xujiayin"]
	vJUNPEI_SKILLS = method(catalogSkills["junpei"], "slice", float64(0), float64(3))
	vSHINJI_SKILLS = catalogSkills["shinji"]
	vZHANG_SKILLS = catalogSkills["zhang"]
	vCAI_SKILLS = catalogSkills["caiyp"]
	vWANGJW_SKILLS = catalogSkills["wangjw"]
	vKATSURAGI_OPTIONS = array(object(pair{"id", float64(1)}, pair{"label", "造成伤害"}, pair{"effect", "造成1点伤害"}), object(pair{"id", float64(2)}, pair{"label", "摸牌"}, pair{"effect", "摸1张牌"}), object(pair{"id", float64(3)}, pair{"label", "弃置牌"}, pair{"effect", "弃置1张牌"}))
	vKATSURAGI_SKILLS = catalogSkills["katsuragi_ren"]
	skillsOf = fn(func(args ...V) V {
		if skills, ok := catalogSkills[str(argument(args, 0))]; ok {
			return skills
		}
		return array()
	})
	vCARD_DEFS = field(standardBase, "cards")
	vSUIT_SYMBOL = field(standardBase, "suitSymbols")
	vSUIT_NAME = field(standardBase, "suitNames")
	vRANK_TEXT = field(standardBase, "ranks")
	vMODES = field(standardBase, "modes")
	vTEAM_NAMES = field(standardBase, "teams")
	vMODE_BALANCE = field(standardBase, "balance")
	vMODE_ROSTER_VERSION = "2026-11-28.1"
	vTESTED = array("du", "zhang", "jiang", "songml", "daili", "zhangxl", "luxun", "lanping", "wangyq", "shinji", "wangjw", "huang", "junpei", "tokugawa_gashuin", "xujiayin", "katsuragi_ren", "caiyp")
	clamp = fn(func(args ...V) V {
		var vn V = argument(args, 0)
		var limit V = argument(args, 1)
		if missing(limit) {
			limit = float64(1)
		}
		return method(vMath, "max", -number(limit), method(vMath, "min", limit, vn))
	})
	vHUMAN = float64(0)
	humanId = fn(func(args ...V) V {
		var vs V = argument(args, 0)
		return coalesce(field(vs, "viewerId"), func() V { return vHUMAN })
	})
	vSTART_HAND = float64(4)
	vMAX_MULLIGANS = float64(5)
	vDRAW_PER_TURN = float64(2)
	vDEMO6_CONFIG = object(pair{"mode", "demo6"}, pair{"seed", float64(19310918)}, pair{"chars", vDEMO_CHARS})
	vJIANG_DEMO_CONFIG = object(pair{"mode", "demo6"}, pair{"seed", float64(20261018)}, pair{"chars", array("jiang", "du", "huang", "zhang", "wangjw", "daili")}, pair{"skillDemo", true})
	vLANPING_DEMO_CONFIG = object(pair{"mode", "demo6"}, pair{"seed", float64(1938)}, pair{"chars", array("lanping", "du", "huang", "zhang", "wangjw", "daili")}, pair{"skillDemo", true})
	vWANGYQ_DEMO_CONFIG = object(pair{"mode", "demo6"}, pair{"seed", float64(1932)}, pair{"chars", array("wangyq", "du", "huang", "zhang", "wangjw", "daili")}, pair{"skillDemo", true})
	vWANGJW_DEMO_CONFIG = object(pair{"mode", "demo6"}, pair{"seed", float64(1910)}, pair{"chars", array("wangjw", "du", "huang", "zhang", "daili", "katsuragi_ren")}, pair{"skillDemo", true})
	vTUTORIAL_CONFIG = object(pair{"mode", "identity5"}, pair{"seed", float64(1930)}, pair{"chars", array("du", "huang", "zhang", "wangjw", "daili")}, pair{"roles", array("commander", "rebel", "staff", "agent", "rebel")}, pair{"tutorial", true})
	vJUNPEI_DEMO_CONFIG = object(pair{"mode", "demo6"}, pair{"seed", float64(1919)}, pair{"chars", array("junpei", "shinji", "huang", "zhang", "wangjw", "daili")}, pair{"skillDemo", true})
	vSHINJI_DEMO_CONFIG = object(pair{"mode", "demo6"}, pair{"seed", float64(1145)}, pair{"chars", array("shinji", "du", "huang", "zhang", "wangjw", "daili")}, pair{"skillDemo", true})
	vLUXUN_DEMO_CONFIG = object(pair{"mode", "demo6"}, pair{"seed", float64(1936)}, pair{"chars", array("luxun", "du", "huang", "zhangxl", "wangjw", "daili")}, pair{"skillDemo", true})
	vZHANGXL_DEMO_CONFIG = object(pair{"mode", "demo6"}, pair{"seed", float64(1940)}, pair{"chars", array("zhangxl", "du", "huang", "luxun", "wangjw", "daili")}, pair{"skillDemo", true})
	vDAILI_DEMO_CONFIG = object(pair{"mode", "demo6"}, pair{"seed", float64(1946)}, pair{"chars", array("daili", "du", "huang", "zhang", "wangjw", "katsuragi_ren")}, pair{"skillDemo", true})
	vSONG_DEMO_CONFIG = object(pair{"mode", "demo6"}, pair{"seed", float64(20261019)}, pair{"chars", array("songml", "jiang", "daili", "huang", "wangjw", "katsuragi_ren")}, pair{"skillDemo", true})
	vSONG_OTHER_CONFIG = object(spread{vSONG_DEMO_CONFIG}, pair{"chars", array("du", "songml", "daili", "huang", "wangjw", "katsuragi_ren")})
	vJIANG_ALLY_CONFIG = object(pair{"mode", "identity5"}, pair{"seed", float64(20261018)}, pair{"chars", array("du", "jiang", "huang", "zhang", "wangjw")}, pair{"roles", array("staff", "commander", "rebel", "rebel", "agent")}, pair{"skillDemo", true})
	vANSHA_PROBE = object(pair{"id", "__ansha"}, pair{"kind", "ansha"}, pair{"suit", "spade"}, pair{"rank", float64(1)})
	vANSHA_EQUIP_AREAS = array("armor", "plus", "minus")
	vEQUIP_AREAS = array("weapon", spread{vANSHA_EQUIP_AREAS})
	caiSuits = array("spade", "heart", "club", "diamond")
	vDAMAGE_KINDS = array("sha", "ansha", "juedou", "nanman", "wanjian")
	shinjiAlive = fn(func(args ...V) V {
		var vs V = argument(args, 0)
		return method(field(vs, "players"), "some", fn(func(args ...V) V {
			var vp V = argument(args, 0)
			return and(ownsMechanic(vp, "ink-discard-loss"), func() V { return field(vp, "alive") })
		}))
	})
	play = "DU_BANGZHU BINGJIAN SELECT_CARD TOGGLE_TARGET CANCEL_TARGET CANCEL PLAY END_TURN TOGGLE_JUNTONG USE_HUIDI USE_WANZUN WYQ_MODE WYQ_CONFIRM BANGZHU HUOMO_START JINFU_START XIONGBO GUILU_AS INK_DECLARE INK_REVEAL INK_TYPE_REVEAL HUANG_BANGZHU SHULU XU_TOGGLE_VIEW"
	prompts = object(pair{"duZetu", "DU_ZETU"}, pair{"duJiuhu", "DU_ACTIVATE DU_CARD DU_TARGET DU_CONFIRM DU_PASS"}, pair{"duYanli", "DU_ACTIVATE DU_TARGET DU_CONFIRM DU_PASS"}, pair{"qianru", "QIANRU_GIVE CAI_PASS"}, pair{"yince", "YINCE CAI_PASS"}, pair{"choujian", "CHOUJIAN_SELECT CHOUJIAN_CONFIRM"}, pair{"buildingpay", "BUILDING_PAY_SELECT BUILDING_PAY_CONFIRM"}, pair{"buildingreward", "BUILDING_REWARD_SELECT BUILDING_REWARD_CONFIRM"}, pair{"yuxue", "YUXUE_TARGET YUXUE_CONFIRM YUXUE_PASS"}, pair{"lianmou", "LIANMOU_OFFER"}, pair{"target", "SKILL_MODE SKILL_SELECT SKILL_CONFIRM SKILL_PASS"}, pair{"chongyan", "FLOOD_KEEP FLOOD_CONFIRM"}, pair{"wanzunpick", "WANZUN_PICK WANZUN_GO WANZUN_CANCEL"}, pair{"fenggong", "FENGGONG_TOGGLE FENGGONG_CONFIRM"}, pair{"shouxi", "SHOUXI"}, pair{"jianbonus", "JIANBONUS"}, pair{"jianswap", "JIANSWAP"}, pair{"guilu", "GUILU"}, pair{"kaige", "KAIGE KAIGE_TARGET"}, pair{"huomo", "HUOMO_TARGET HUOMO_PICK HUOMO_CONFIRM HUOMO_SKIP HUOMO_MOVE HUOMO_REORDER"}, pair{"fudi", "FUDI_CARD FUDI_TARGET FUDI_CONFIRM FUDI_PASS"}, pair{"jinfu", "JINFU_PICK JINFU_GO JINFU_CANCEL"}, pair{"katsuragi", "KATSURAGI_MODE KATSURAGI_SELECT KATSURAGI_TARGET KATSURAGI_CONFIRM KATSURAGI_PASS"}, pair{"wuxie", "WUXIE SELECT_CARD INK_TYPE_REVEAL"}, pair{"wanzun", "WANZUN_SELECT WANZUN_CONFIRM"}, pair{"ciyou", "CIYOU_CHOOSE CIYOU_MOVE CIYOU_REORDER CIYOU_CONFIRM"})
	selfActions = call(vSet, method("DU_BANGZHU BINGJIAN USE_HUIDI USE_WANZUN BANGZHU HUOMO_START JINFU_START XIONGBO INK_REVEAL INK_TYPE_REVEAL HUANG_BANGZHU SHULU", "split", " "))
}
func dispatch(name string, args []V) V {
	switch name {
	case "restoreDuelState":
		return invokeExport(restoreDuelState, args)
	case "packageActions":
		return packageActions(argument(args, 0), argument(args, 1))
	case "isIdentityMode":
		return invokeExport(isIdentityMode, args)
	case "ROLES":
		return invokeExport(vROLES, args)
	case "IDENTITY5_ROLES":
		return invokeExport(vIDENTITY5_ROLES, args)
	case "IDENTITY8_ROLES":
		return invokeExport(vIDENTITY8_ROLES, args)
	case "IDENTITY8_VERSION":
		return invokeExport(vIDENTITY8_VERSION, args)
	case "SEATS_BY_COUNT":
		return invokeExport(vSEATS_BY_COUNT, args)
	case "isAlly":
		return invokeExport(isAlly, args)
	case "CHARACTERS":
		return invokeExport(vCHARACTERS, args)
	case "DEMO_CHARS":
		return invokeExport(vDEMO_CHARS, args)
	case "SEAT_ORDER":
		return invokeExport(vSEAT_ORDER, args)
	case "SEAT_LABEL":
		return invokeExport(vSEAT_LABEL, args)
	case "charOf":
		return invokeExport(charOf, args)
	case "displayOf":
		return invokeExport(displayOf, args)
	case "formOf":
		return invokeExport(formOf, args)
	case "startingHealth":
		return invokeExport(startingHealth, args)
	case "JIANG_SKILLS":
		return invokeExport(vJIANG_SKILLS, args)
	case "DAILI_SKILLS":
		return invokeExport(vDAILI_SKILLS, args)
	case "SONG_SKILLS":
		return invokeExport(vSONG_SKILLS, args)
	case "LANPING_SKILLS":
		return invokeExport(vLANPING_SKILLS, args)
	case "WANGYQ_SKILLS":
		return invokeExport(vWANGYQ_SKILLS, args)
	case "LUXUN_SKILLS":
		return invokeExport(vLUXUN_SKILLS, args)
	case "ZHANGXL_SKILLS":
		return invokeExport(vZHANGXL_SKILLS, args)
	case "DU_SKILLS":
		return invokeExport(vDU_SKILLS, args)
	case "HUANG_SKILLS":
		return invokeExport(vHUANG_SKILLS, args)
	case "TOKUGAWA_SKILLS":
		return invokeExport(vTOKUGAWA_SKILLS, args)
	case "XUJIAYIN_SKILLS":
		return invokeExport(vXUJIAYIN_SKILLS, args)
	case "JUNPEI_SKILLS":
		return invokeExport(vJUNPEI_SKILLS, args)
	case "SHINJI_SKILLS":
		return invokeExport(vSHINJI_SKILLS, args)
	case "WANGJW_SKILLS":
		return invokeExport(vWANGJW_SKILLS, args)
	case "KATSURAGI_OPTIONS":
		return invokeExport(vKATSURAGI_OPTIONS, args)
	case "KATSURAGI_SKILLS":
		return invokeExport(vKATSURAGI_SKILLS, args)
	case "currentSkills":
		return invokeExport(currentSkills, args)
	case "skillsOf":
		return invokeExport(skillsOf, args)
	case "CARD_DEFS":
		return invokeExport(vCARD_DEFS, args)
	case "SUIT_SYMBOL":
		return invokeExport(vSUIT_SYMBOL, args)
	case "SUIT_NAME":
		return invokeExport(vSUIT_NAME, args)
	case "RANK_TEXT":
		return invokeExport(vRANK_TEXT, args)
	case "isRed":
		return invokeExport(isRed, args)
	case "buildDeck":
		return invokeExport(buildDeck, args)
	case "buildAnshaCards":
		return invokeExport(buildAnshaCards, args)
	case "nextRng":
		return invokeExport(nextRng, args)
	case "shuffle":
		return invokeExport(shuffle, args)
	case "MODES":
		return invokeExport(vMODES, args)
	case "TEAM_NAMES":
		return invokeExport(vTEAM_NAMES, args)
	case "MODE_BALANCE":
		return invokeExport(vMODE_BALANCE, args)
	case "isTeamMode":
		return invokeExport(isTeamMode, args)
	case "teamAt":
		return invokeExport(teamAt, args)
	case "allied":
		return invokeExport(allied, args)
	case "allegiance":
		return invokeExport(allegiance, args)
	case "modeGoal":
		return invokeExport(modeGoal, args)
	case "MODE_ROSTER_VERSION":
		return invokeExport(vMODE_ROSTER_VERSION, args)
	case "modePool":
		return invokeExport(modePool, args)
	case "createDraft":
		return invokeExport(createDraft, args)
	case "draftCandidates":
		return invokeExport(draftCandidates, args)
	case "draftConfig":
		return invokeExport(draftConfig, args)
	case "wangweiBlocked":
		return invokeExport(wangweiBlocked, args)
	case "canReadInk":
		return invokeExport(canReadInk, args)
	case "receiveCards":
		return invokeExport(receiveCards, args)
	case "enforceSnow":
		return invokeExport(enforceSnow, args)
	case "observeAiIntent":
		return invokeExport(observeAiIntent, args)
	case "observeAiCard":
		return invokeExport(observeAiCard, args)
	case "aiKnownRole":
		return invokeExport(aiKnownRole, args)
	case "aiAttitude":
		return invokeExport(aiAttitude, args)
	case "aiAllied":
		return invokeExport(aiAllied, args)
	case "aiTieBreak":
		return invokeExport(aiTieBreak, args)
	case "aiCompareTargets":
		return invokeExport(aiCompareTargets, args)
	case "aiEnemies":
		return invokeExport(aiEnemies, args)
	case "aiWantsSave":
		return invokeExport(aiWantsSave, args)
	case "initEightMetrics":
		return invokeExport(initEightMetrics, args)
	case "recordEightPlayer":
		return invokeExport(recordEightPlayer, args)
	case "recordEightRemoved":
		return invokeExport(recordEightRemoved, args)
	case "recordEightUse":
		return invokeExport(recordEightUse, args)
	case "observeEight":
		return invokeExport(observeEight, args)
	case "publicVolleyCharge":
		return publicVolleyCharge(argument(args, 0))
	case "responseProgress":
		return invokeExport(responseProgress, args)
	case "HUMAN":
		return invokeExport(vHUMAN, args)
	case "humanId":
		return invokeExport(humanId, args)
	case "MAX_MULLIGANS":
		return invokeExport(vMAX_MULLIGANS, args)
	case "nameOf":
		return invokeExport(nameOf, args)
	case "DEMO6_CONFIG":
		return invokeExport(vDEMO6_CONFIG, args)
	case "JIANG_DEMO_CONFIG":
		return invokeExport(vJIANG_DEMO_CONFIG, args)
	case "LANPING_DEMO_CONFIG":
		return invokeExport(vLANPING_DEMO_CONFIG, args)
	case "WANGYQ_DEMO_CONFIG":
		return invokeExport(vWANGYQ_DEMO_CONFIG, args)
	case "WANGJW_DEMO_CONFIG":
		return invokeExport(vWANGJW_DEMO_CONFIG, args)
	case "TUTORIAL_CONFIG":
		return invokeExport(vTUTORIAL_CONFIG, args)
	case "JUNPEI_DEMO_CONFIG":
		return invokeExport(vJUNPEI_DEMO_CONFIG, args)
	case "SHINJI_DEMO_CONFIG":
		return invokeExport(vSHINJI_DEMO_CONFIG, args)
	case "LUXUN_DEMO_CONFIG":
		return invokeExport(vLUXUN_DEMO_CONFIG, args)
	case "ZHANGXL_DEMO_CONFIG":
		return invokeExport(vZHANGXL_DEMO_CONFIG, args)
	case "DAILI_DEMO_CONFIG":
		return invokeExport(vDAILI_DEMO_CONFIG, args)
	case "SONG_DEMO_CONFIG":
		return invokeExport(vSONG_DEMO_CONFIG, args)
	case "SONG_OTHER_CONFIG":
		return invokeExport(vSONG_OTHER_CONFIG, args)
	case "JIANG_ALLY_CONFIG":
		return invokeExport(vJIANG_ALLY_CONFIG, args)
	case "createGame":
		return invokeExport(createGame, args)
	case "distance":
		return invokeExport(distance, args)
	case "attackRange":
		return invokeExport(attackRange, args)
	case "predictionRevision":
		return PredictionRevision
	case "previewEquipment":
		return invokeExport(previewEquipment, args)
	case "previewDiscard":
		return invokeExport(previewDiscard, args)
	case "canDraftResponse":
		return invokeExport(canDraftResponse, args)
	case "bingjianReady":
		return invokeExport(bingjianReady, args)
	case "bingjianSha":
		return invokeExport(bingjianSha, args)
	case "shaLimit":
		return invokeExport(shaLimit, args)
	case "handLimitBreakdown":
		return invokeExport(handLimitBreakdown, args)
	case "handLimit":
		return invokeExport(handLimit, args)
	case "discardNeed":
		return invokeExport(discardNeed, args)
	case "cardCount":
		return invokeExport(cardCount, args)
	case "realHand":
		return invokeExport(realHand, args)
	case "legalTargets":
		return invokeExport(legalTargets, args)
	case "maxTargets":
		return invokeExport(maxTargets, args)
	case "aoeTargets":
		return invokeExport(aoeTargets, args)
	case "juntongUsability":
		return invokeExport(juntongUsability, args)
	case "cardUsability":
		return invokeExport(cardUsability, args)
	case "playableCards":
		return invokeExport(playableCards, args)
	case "playableCard":
		return invokeExport(playableCard, args)
	case "cardSource":
		return invokeExport(cardSource, args)
	case "selectedCard":
		return invokeExport(selectedCard, args)
	case "playButtonState":
		return invokeExport(playButtonState, args)
	case "taoNeeded":
		return invokeExport(taoNeeded, args)
	case "dyingAsker":
		return invokeExport(dyingAsker, args)
	case "predictDamage":
		return invokeExport(predictDamage, args)
	case "gainArmor":
		return invokeExport(gainArmor, args)
	case "takeView":
		return invokeExport(takeView, args)
	case "interruptedTurnStage":
		return invokeExport(interruptedTurnStage, args)
	case "katsuragiTargets":
		return invokeExport(katsuragiTargets, args)
	case "katsuragiChoices":
		return invokeExport(katsuragiChoices, args)
	case "buildingThreshold":
		return invokeExport(buildingThreshold, args)
	case "choujianUsability":
		return invokeExport(choujianUsability, args)
	case "choujianRecoverableDebt":
		return invokeExport(choujianRecoverableDebt, args)
	case "clearCurrentChoujianDebt":
		return invokeExport(clearCurrentChoujianDebt, args)
	case "wanzunUsability":
		return invokeExport(wanzunUsability, args)
	case "wanzunCandidates":
		return invokeExport(wanzunCandidates, args)
	case "putCardsIntoDeck":
		return invokeExport(putCardsIntoDeck, args)
	case "ciyouRecipients":
		return invokeExport(ciyouRecipients, args)
	case "floodDropCount":
		return invokeExport(floodDropCount, args)
	case "weianLevel":
		return invokeExport(weianLevel, args)
	case "huidiUsability":
		return invokeExport(huidiUsability, args)
	case "skillTargetOptions":
		return invokeExport(skillTargetOptions, args)
	case "normalizeRoleState":
		return invokeExport(normalizeRoleState, args)
	case "reducer":
		return invokeExport(reducer, args)
	case "guiluActive":
		return invokeExport(guiluActive, args)
	case "inkHidden":
		return invokeExport(inkHidden, args)
	case "inkRevealInfo":
		return invokeExport(inkRevealInfo, args)
	case "inkRevealed":
		return invokeExport(inkRevealed, args)
	case "ordinaryInkOptions":
		return invokeExport(ordinaryInkOptions, args)
	case "inkDeclareOptions":
		return invokeExport(inkDeclareOptions, args)
	case "xuewangReady":
		return invokeExport(xuewangReady, args)
	case "jinfuUsability":
		return invokeExport(jinfuUsability, args)
	case "xiongboUsability":
		return invokeExport(xiongboUsability, args)
	case "huomoUsability":
		return invokeExport(huomoUsability, args)
	case "huomoTakeable":
		return invokeExport(huomoTakeable, args)
	case "huomoPool":
		return invokeExport(huomoPool, args)
	case "trickOf":
		return invokeExport(trickOf, args)
	case "wuxieCard":
		return invokeExport(wuxieCard, args)
	case "aiWuxieChoice":
		return invokeExport(aiWuxieChoice, args)
	case "turnKey":
		return invokeExport(turnKey, args)
	case "hengmeiUnlimited":
		return invokeExport(hengmeiUnlimited, args)
	case "duBangzhuUsability":
		return invokeExport(duBangzhuUsability, args)
	case "duJiuhuCard":
		return invokeExport(duJiuhuCard, args)
	case "bangzhuUsability":
		return invokeExport(bangzhuUsability, args)
	case "bangzhuTargets":
		return invokeExport(bangzhuTargets, args)
	case "huangBangzhuUsability":
		return invokeExport(huangBangzhuUsability, args)
	case "huangPairSelectable":
		return invokeExport(huangPairSelectable, args)
	case "shuluTargets":
		return invokeExport(shuluTargets, args)
	case "fudiTargets":
		return invokeExport(fudiTargets, args)
	case "zhijianUsability":
		return invokeExport(zhijianUsability, args)
	case "zhijianTargets":
		return invokeExport(zhijianTargets, args)
	case "chujianFroms":
		return invokeExport(chujianFroms, args)
	case "chujianTargets":
		return invokeExport(chujianTargets, args)
	case "chujianUsability":
		return invokeExport(chujianUsability, args)
	case "equipList":
		return invokeExport(equipList, args)
	case "aiDecide":
		return invokeExport(aiDecide, args)
	case "rollIdentity":
		return invokeExport(rollIdentity, args)
	case "candidates":
		return invokeExport(candidates, args)
	case "decisionOwner":
		return invokeExport(decisionOwner, args)
	case "timedDecision":
		return invokeExport(timedDecision, args)
	case "defaultDecision":
		return invokeExport(defaultDecision, args)
	case "allowedAction":
		return invokeExport(allowedAction, args)
	case "playerView":
		return invokeExport(playerView, args)
	default:
		panic("unknown game operation: " + name)
	}
}
