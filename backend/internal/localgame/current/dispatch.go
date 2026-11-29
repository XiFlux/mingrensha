package current

func init() {
	vROLES = object(pair{"commander", object(pair{"id", "commander"}, pair{"name", "司令"}, pair{"classic", "主公"}, pair{"goal", "身份公开，体力上限 +1。消灭所有叛徒与特务即获胜。"})}, pair{"staff", object(pair{"id", "staff"}, pair{"name", "参谋"}, pair{"classic", "忠臣"}, pair{"goal", "保护司令，与司令一同消灭叛徒与特务。"})}, pair{"rebel", object(pair{"id", "rebel"}, pair{"name", "叛徒"}, pair{"classic", "反贼"}, pair{"goal", "击败司令即获胜。"})}, pair{"agent", object(pair{"id", "agent"}, pair{"name", "特务"}, pair{"classic", "内奸"}, pair{"goal", "先清除其他所有角色，最后单独击败司令。"})})
	vIDENTITY5_ROLES = array("commander", "staff", "agent", "rebel", "rebel")
	vIDENTITY8_ROLES = array("commander", "staff", "staff", "rebel", "rebel", "rebel", "rebel", "agent")
	vIDENTITY8_VERSION = "identity8-2026-11-12.A"
	vSEATS_BY_COUNT = object(pair{"3", array("self", "topRight", "topLeft")}, pair{"4", array("self", "right", "top", "left")}, pair{"5", array("self", "right", "topRight", "topLeft", "left")}, pair{"6", array("self", "right", "topRight", "top", "topLeft", "left")}, pair{"8", array("self", "right", "rightUpper", "topRight", "top", "topLeft", "leftUpper", "left")})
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
	vCARD_DEFS = object(pair{"sha", object(pair{"kind", "sha"}, pair{"name", "杀"}, pair{"type", "基本牌"}, pair{"text", "出牌阶段限一次，对攻击范围内一名其他角色使用，对其造成 1 点伤害，除非其打出【闪】。"}, pair{"needsTarget", true})}, pair{"shan", object(pair{"kind", "shan"}, pair{"name", "闪"}, pair{"type", "基本牌"}, pair{"text", "成为【杀】的目标时打出，抵消此【杀】。"}, pair{"needsTarget", false})}, pair{"tao", object(pair{"kind", "tao"}, pair{"name", "桃"}, pair{"type", "基本牌"}, pair{"text", "出牌阶段，若你已受伤，回复 1 点体力；或对濒死角色使用。"}, pair{"needsTarget", false})}, pair{"jiu", object(pair{"kind", "jiu"}, pair{"name", "酒"}, pair{"type", "基本牌"}, pair{"text", "出牌阶段限一次，本回合你使用的下一张【杀】伤害 +1（至本回合结束失效，经技能交给他人时同样以当前回合为限）；濒死时可对自己使用，回复 1 点体力。"}, pair{"needsTarget", false})}, pair{"wuzhong", object(pair{"kind", "wuzhong"}, pair{"name", "无中生有"}, pair{"type", "锦囊牌"}, pair{"text", "出牌阶段，对自己使用：摸两张牌。"}, pair{"needsTarget", false})}, pair{"juedou", object(pair{"kind", "juedou"}, pair{"name", "决斗"}, pair{"type", "锦囊牌"}, pair{"text", "出牌阶段，对一名其他角色使用：由其开始，双方轮流打出【杀】，先不出者受到对方造成的 1 点伤害。"}, pair{"needsTarget", true})}, pair{"nanman", object(pair{"kind", "nanman"}, pair{"name", "帮派火并"}, pair{"type", "锦囊牌"}, pair{"text", "出牌阶段，对所有其他角色使用：每名目标须打出一张【杀】，否则受到 1 点伤害。（即南蛮入侵）"}, pair{"needsTarget", false})}, pair{"wanjian", object(pair{"kind", "wanjian"}, pair{"name", "枪林弹雨"}, pair{"type", "锦囊牌"}, pair{"text", "出牌阶段，对所有其他角色使用：每名目标须打出一张【闪】，否则受到 1 点伤害。（即万箭齐发）"}, pair{"needsTarget", false})}, pair{"ansha", object(pair{"kind", "ansha"}, pair{"name", "暗杀"}, pair{"type", "锦囊牌"}, pair{"text", "出牌阶段，对距离 1 以内的一名体力值不小于你的角色使用：对其造成 1 点伤害。如果目标有装备座驾或防具，则不造成伤害，改为弃置其中一张。"}, pair{"needsTarget", true})}, pair{"chai", object(pair{"kind", "chai"}, pair{"name", "过河拆桥"}, pair{"type", "锦囊牌"}, pair{"text", "出牌阶段，对一名区域内有牌的其他角色使用：弃置其一张牌。"}, pair{"needsTarget", true})}, pair{"shun", object(pair{"kind", "shun"}, pair{"name", "顺手牵羊"}, pair{"type", "锦囊牌"}, pair{"text", "出牌阶段，对距离 1 以内一名区域内有牌的其他角色使用：获得其一张牌。"}, pair{"needsTarget", true})}, pair{"wuxie", object(pair{"kind", "wuxie"}, pair{"name", "无懈可击"}, pair{"type", "锦囊牌"}, pair{"text", "一张锦囊牌对一个目标生效前，对此锦囊使用：抵消它对该目标的效果。【无懈可击】也可以被【无懈可击】抵消。"}, pair{"needsTarget", false})}, pair{"tommy", object(pair{"kind", "tommy"}, pair{"name", "汤普森"}, pair{"type", "装备牌"}, pair{"text", "武器，射程 1。你使用【杀】无次数限制。"}, pair{"needsTarget", false}, pair{"equip", object(pair{"slot", "weapon"}, pair{"range", float64(1)})})}, pair{"browning", object(pair{"kind", "browning"}, pair{"name", "勃朗宁"}, pair{"type", "装备牌"}, pair{"text", "武器，射程 2。你的【杀】无视目标的防具。"}, pair{"needsTarget", false}, pair{"equip", object(pair{"slot", "weapon"}, pair{"range", float64(2)})})}, pair{"mauser", object(pair{"kind", "mauser"}, pair{"name", "毛瑟枪"}, pair{"type", "装备牌"}, pair{"text", "武器，射程 3。你的【杀】对没有手牌的角色造成伤害时，伤害 +1。"}, pair{"needsTarget", false}, pair{"equip", object(pair{"slot", "weapon"}, pair{"range", float64(3)})})}, pair{"sniper", object(pair{"kind", "sniper"}, pair{"name", "狙击枪"}, pair{"type", "装备牌"}, pair{"text", "武器，射程 5。你的【杀】造成伤害后，弃置目标装备区里的一辆座驾。"}, pair{"needsTarget", false}, pair{"equip", object(pair{"slot", "weapon"}, pair{"range", float64(5)})})}, pair{"vest", object(pair{"kind", "vest"}, pair{"name", "防弹衣"}, pair{"type", "装备牌"}, pair{"text", "防具。黑色【杀】对你无效。"}, pair{"needsTarget", false}, pair{"equip", object(pair{"slot", "armor"})})}, pair{"mirror", object(pair{"kind", "mirror"}, pair{"name", "护心镜"}, pair{"type", "装备牌"}, pair{"text", "防具。需要打出【闪】时，你可以进行判定，若为红色，视为你打出了【闪】。"}, pair{"needsTarget", false}, pair{"equip", object(pair{"slot", "armor"})})}, pair{"car", object(pair{"kind", "car"}, pair{"name", "轿车"}, pair{"type", "装备牌"}, pair{"text", "防御座驾。其他角色计算与你的距离时 +1。"}, pair{"needsTarget", false}, pair{"equip", object(pair{"slot", "plus"})})}, pair{"shinjibag", object(pair{"kind", "shinjibag"}, pair{"name", "伸治背包"}, pair{"type", "装备牌"}, pair{"text", "防具。你的手牌上限 +2。你受到伤害时，用墨水污染伤害来源的随机一张手牌。"}, pair{"needsTarget", false}, pair{"equip", object(pair{"slot", "armor"})})}, pair{"moto", object(pair{"kind", "moto"}, pair{"name", "摩托"}, pair{"type", "装备牌"}, pair{"text", "进攻座驾。你计算与其他角色的距离时 −1。"}, pair{"needsTarget", false}, pair{"equip", object(pair{"slot", "minus"})})})
	vSUIT_SYMBOL = object(pair{"spade", "♠"}, pair{"heart", "♥"}, pair{"club", "♣"}, pair{"diamond", "♦"})
	vSUIT_NAME = object(pair{"spade", "黑桃"}, pair{"heart", "红桃"}, pair{"club", "梅花"}, pair{"diamond", "方块"})
	vRANK_TEXT = array("", "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K")
	vMODES = object(pair{"identity8", object(pair{"id", "identity8"}, pair{"name", "八人纷争"}, pair{"caption", "实验 · 1司令 / 2参谋 / 4叛徒 / 1特务"}, pair{"count", float64(8)}, pair{"hook", "八席明暗，各有立场"}, pair{"goal", "八人身份实验场，按身份目标取胜。"}, pair{"order", "司令先手，按存活座次行动。"}, pair{"keyRule", "原规则 A 版 · 无开局保护 · 基础起手四张。"}, pair{"cast", array("huang", "jiang", "luxun")}, pair{"rules", array(concat("实验规则 ", vIDENTITY8_VERSION, "；1司令、2参谋、4叛徒、1特务。未启用开局减伤或模式专属技能限制。"), "司令与参谋消灭所有叛徒、特务获胜；叛徒击败司令获胜；特务最后单独击败司令获胜。司令公开，其余身份仅本人及阵亡后可见。", "司令初始体力与上限各加一。基础起手四张，军争牌堆104张，含2张暗杀。戴笠登场时由暗流额外洗入3张暗杀。司令先手，不削减后位摸牌。", "按存活座次计算距离；击杀叛徒摸三张，司令误杀参谋弃光手牌。", "司令先选，其余依座次选将；每次从未被选走的人物中提供至多三位候选，同局人物不重复。")})}, pair{"identity5", object(pair{"id", "identity5"}, pair{"name", "五人暗局"}, pair{"caption", "五人 · 身份隐藏"}, pair{"count", float64(5)}, pair{"hook", "藏好立场，找对盟友"}, pair{"goal", "按身份目标取胜，观察、伪装与试探。"}, pair{"order", "司令先手，按座次依次行动。"}, pair{"keyRule", "司令体力与上限各 +1；击杀叛徒摸三张。"}, pair{"cast", array("daili", "jiang", "songml")}, pair{"rules", array("司令与参谋消灭所有叛徒、特务获胜；叛徒击败司令获胜；特务最后单独击败司令获胜。", "司令开局公开，其他身份阵亡后公开；司令体力与上限各加一。", "击杀叛徒摸三张；司令误杀参谋弃光手牌。")})}, pair{"team4", object(pair{"id", "team4"}, pair{"name", "多人协作"}, pair{"caption", "四人 · 2v2 · 阵营公开"}, pair{"count", float64(4)}, pair{"hook", "两人并肩，合力破局"}, pair{"goal", "消灭敌队两人，阵亡队友共享最终胜负。"}, pair{"order", "一 → 二 → 三 → 四；一四甲队，二三乙队。"}, pair{"keyRule", "一号首次正常摸牌少一张；四号起手五张；队友阵亡摸一张。"}, pair{"cast", array("songml", "jiang", "daili", "wangyq")}, pair{"rules", array("一、四号为甲队，二、三号为乙队。阵营公开；人物势力与“盟”标记不改变队伍。", "公开将池至多八位，按二 → 一 → 四 → 三选将，人物不重复。", "一号仅首次正常摸牌少一张；四号基础起手五张，其余四张，再结算丽质等开局技能。没有司令体力加成。", "敌队全部阵亡即获胜。队友阵亡后先检查胜负，尚未结束时，存活队友摸一张。没有身份场击杀奖惩。", "手牌不共享；群体牌仍可能伤及队友。距离按存活座次计算，体力归零先进入濒死求桃。")})}, pair{"landlord3", object(pair{"id", "landlord3"}, pair{"name", "斗地主"}, pair{"caption", "三人 · 1v2 · 身份公开"}, pair{"count", float64(3)}, pair{"hook", "一人坐庄，二人合力"}, pair{"goal", "地主消灭两名农民；农民击败地主。"}, pair{"order", "地主一号先手，按一 → 二 → 三行动。"}, pair{"keyRule", "地主体力与上限各 +1、跋扈；农民队友阵亡自动摸一张。"}, pair{"cast", array("zhangxl", "luxun", "lanping")}, pair{"rules", array("一号为地主，二、三号为农民。地主体力与上限各加一，三人各起手四张。", "地主先从随机至多五位中选择；两名农民从其余人物各获至多三位不重叠候选，各选一名。候选不足时等量减少，每人至少一位。", "跋扈：准备阶段先摸一张，本回合普通杀次数上限 +1。先处理模式摸牌，再结算人物准备技能；准备摸牌不受余祸减半。", "农民队友阵亡且对局未结束时，尚存农民自动摸一张。没有额外击杀摸三张或弃牌惩罚。", "地主阵亡农民方获胜；两名农民阵亡地主获胜。已阵亡队友共享胜负；手牌仍隐藏，保留距离与濒死救援。")})})
	vTEAM_NAMES = object(pair{"alpha", "甲队"}, pair{"beta", "乙队"}, pair{"landlord", "地主"}, pair{"farmers", "农民"})
	vMODE_BALANCE = object(pair{"team4", object(pair{"baseHand", float64(4)}, pair{"fourthHand", float64(5)}, pair{"firstDrawPenalty", float64(1)}, pair{"deathDraw", float64(1)})}, pair{"landlord3", object(pair{"baseHand", float64(4)}, pair{"healthBonus", float64(1)}, pair{"prepareDraw", float64(1)}, pair{"shaBonus", float64(1)}, pair{"deathDraw", float64(1)})})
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
			return and(binary("===", field(vp, "charId"), "shinji"), func() V { return field(vp, "alive") })
		}))
	})
	play = "DU_BANGZHU BINGJIAN SELECT_CARD TOGGLE_TARGET CANCEL_TARGET CANCEL PLAY END_TURN TOGGLE_JUNTONG USE_HUIDI USE_WANZUN WYQ_MODE WYQ_CONFIRM BANGZHU HUOMO_START JINFU_START XIONGBO GUILU_AS INK_DECLARE INK_REVEAL INK_TYPE_REVEAL HUANG_BANGZHU SHULU XU_TOGGLE_VIEW"
	prompts = object(pair{"duZetu", "DU_ZETU"}, pair{"duJiuhu", "DU_ACTIVATE DU_CARD DU_TARGET DU_CONFIRM DU_PASS"}, pair{"duYanli", "DU_ACTIVATE DU_TARGET DU_CONFIRM DU_PASS"}, pair{"qianru", "QIANRU_GIVE CAI_PASS"}, pair{"yince", "YINCE CAI_PASS"}, pair{"choujian", "CHOUJIAN_SELECT CHOUJIAN_CONFIRM"}, pair{"buildingpay", "BUILDING_PAY_SELECT BUILDING_PAY_CONFIRM"}, pair{"buildingreward", "BUILDING_REWARD_SELECT BUILDING_REWARD_CONFIRM"}, pair{"yuxue", "YUXUE_TARGET YUXUE_CONFIRM YUXUE_PASS"}, pair{"lianmou", "LIANMOU_OFFER"}, pair{"target", "SKILL_MODE SKILL_SELECT SKILL_CONFIRM SKILL_PASS"}, pair{"chongyan", "FLOOD_KEEP FLOOD_CONFIRM"}, pair{"wanzunpick", "WANZUN_PICK WANZUN_GO WANZUN_CANCEL"}, pair{"fenggong", "FENGGONG_TOGGLE FENGGONG_CONFIRM"}, pair{"shouxi", "SHOUXI"}, pair{"jianbonus", "JIANBONUS"}, pair{"jianswap", "JIANSWAP"}, pair{"guilu", "GUILU"}, pair{"kaige", "KAIGE KAIGE_TARGET"}, pair{"huomo", "HUOMO_TARGET HUOMO_PICK HUOMO_CONFIRM HUOMO_SKIP HUOMO_MOVE HUOMO_REORDER"}, pair{"fudi", "FUDI_CARD FUDI_TARGET FUDI_CONFIRM FUDI_PASS"}, pair{"jinfu", "JINFU_PICK JINFU_GO JINFU_CANCEL"}, pair{"katsuragi", "KATSURAGI_MODE KATSURAGI_SELECT KATSURAGI_TARGET KATSURAGI_CONFIRM KATSURAGI_PASS"}, pair{"wuxie", "WUXIE SELECT_CARD INK_TYPE_REVEAL"}, pair{"wanzun", "WANZUN_SELECT WANZUN_CONFIRM"}, pair{"ciyou", "CIYOU_CHOOSE CIYOU_MOVE CIYOU_REORDER CIYOU_CONFIRM"})
	selfActions = call(vSet, method("DU_BANGZHU BINGJIAN USE_HUIDI USE_WANZUN BANGZHU HUOMO_START JINFU_START XIONGBO INK_REVEAL INK_TYPE_REVEAL HUANG_BANGZHU SHULU", "split", " "))
}
func dispatch(name string, args []V) V {
	switch name {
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
