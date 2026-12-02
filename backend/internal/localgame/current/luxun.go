package current

/** 本回合的唯一标识：任何角色的一个回合 */
func turnKey(args ...V) V {
	var vs V = argument(args, 0)
	return concat("turn-", coalesce(field(vs, "turnSerial"), func() V {
		return concat("", field(vs, "round"), "-", field(vs, "turn"), "-", coalesce(field(field(field(vs, "players"), field(vs, "turn")), "turns"), func() V { return float64(0) }), "")
	}), "")
}

/** 横眉的距离能力：虚拟牌直接免距离，不提前免使用次数。 */
func hengmeiDistance(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vc V = argument(args, 2)
	return or(and(!truth(!truth(field(vc, "virtual"))), func() V {
		return (ownsMechanic(field(field(vs, "players"), pid), "virtual-use-limit") || packModifier(field(field(vs, "players"), pid), "virtualNoDistance") > 0)
	}), func() V {
		return and(!truth(!truth(field(vs, "huomoFree"))), func() V { return binary("===", field(vs, "huomoFree"), field(vc, "id")) })
	})
}

/** 成功使用过虚拟牌后，该大类的实体/虚拟牌本回合均免次数；活墨原能力保持。 */
func hengmeiUnlimited(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var vc V = argument(args, 2)
	if free := field(field(field(vs, "players"), pid), "packFreeTypes"); field(free, "turn") == packageScope(vs, "turn") && truth(method(packField(free, "types", array()), "includes", field(field(cardDefinitions(vs), field(vc, "kind")), "type"))) {
		return true
	}
	return or(and(!truth(!truth(field(vs, "huomoFree"))), func() V { return binary("===", field(vs, "huomoFree"), field(vc, "id")) }), func() V {
		return and(ownsMechanic(field(field(vs, "players"), pid), "virtual-use-limit"), func() V {
			return method(coalesce(field(field(field(vs, "players"), pid), "hengmeiUnlimitedTypes"), func() V { return array() }), "includes", field(field(cardDefinitions(vs), field(vc, "kind")), "type"))
		})
	})
}

/** 成功使用且真正失去后按实际使用类型复制；装备进入自身区域不算失去。 */
func huobi(args ...V) V {
	var vs V = argument(args, 0)
	var pid V = argument(args, 1)
	var card V = argument(args, 2)
	var vp V = field(field(vs, "players"), pid)
	if len(items(field(field(vs, "packSubscriptions"), "card.spent"))) > 0 {
		equipped := false
		for _, v := range items(equipList(vp)) {
			if field(v, "id") == field(card, "id") {
				equipped = true
				break
			}
		}
		public := object(pair{"kind", field(card, "kind")}, pair{"suit", field(card, "suit")}, pair{"rank", field(card, "rank")})
		vs = queuePackage(vs, "card.spent", pid, object(pair{"card", public}, pair{"cardType", field(field(cardDefinitions(vs), field(card, "kind")), "type")}, pair{"virtual", truth(field(card, "virtual"))}, pair{"equipped", equipped}))
	}
	if truth(or(!ownsMechanic(vp, "copy-lost-kind"), func() V { return !truth(field(vp, "alive")) })) {
		return vs
	}
	var vtype V = field(field(cardDefinitions(vs), field(card, "kind")), "type")
	if truth(field(card, "virtual")) {
		if truth(method(coalesce(field(vp, "hengmeiUnlimitedTypes"), func() V { return array() }), "includes", vtype)) {
			return vs
		}
		var vnext V = updatePlayer(vs, pid, fn(func(args ...V) V {
			var pl V = argument(args, 0)
			return object(spread{pl}, pair{"hengmeiUnlimitedTypes", array(spread{coalesce(field(pl, "hengmeiUnlimitedTypes"), func() V { return array() })}, vtype)})
		}))
		vnext = skillActivationCue(vnext, pid, "hengmei")
		return pushLog(vnext, concat("", nameOf(vs, pid), " 的【横眉】：", vtype, "本回合无次数限制。"), "system")
	}
	if truth(method(method(vObject, "values", field(vp, "equips")), "some", fn(func(args ...V) V {
		var vc V = argument(args, 0)
		return binary("===", field(vc, "id"), field(card, "id"))
	}))) {
		return vs
	}
	if truth(method(coalesce(field(vp, "huobiTriggeredTypes"), func() V { return array() }), "includes", vtype)) {
		return vs
	}
	var vcopy V = object(pair{"id", concat("", field(card, "id"), "v", field(vs, "seq"), "")}, pair{"kind", field(card, "kind")}, pair{"suit", field(card, "suit")}, pair{"rank", field(card, "rank")}, pair{"virtual", true})
	var marked V = updatePlayer(object(spread{vs}, pair{"seq", binary("+", field(vs, "seq"), float64(1))}), pid, fn(func(args ...V) V {
		var pl V = argument(args, 0)
		return object(spread{pl}, pair{"huobiTriggeredTypes", array(spread{coalesce(field(pl, "huobiTriggeredTypes"), func() V { return array() })}, vtype)})
	}))
	var vnext V = receiveCards(marked, pid, array(vcopy))
	vnext = skillActivationCue(vnext, pid, "huobi")
	return pushLog(vnext, concat("", nameOf(vs, pid), " 的【活笔】：", vtype, "首次使用，获得一张虚拟", cardLabel(card, vs), "。"), "system")
}

/** 附敌：user 是否被禁止对张啸林 zhang 使用或用来响应此类型的牌 */
func fudiBlocked(args ...V) V {
	var vs V = argument(args, 0)
	var user V = argument(args, 1)
	var zhang V = argument(args, 2)
	var vkind V = argument(args, 3)
	var vf V = field(field(field(vs, "players"), zhang), "fudi")
	if truth(!truth(field(vf, "length"))) {
		return false
	}
	var vtype V = field(field(cardDefinitions(vs), vkind), "type")
	return method(vf, "some", fn(func(args ...V) V {
		var ve V = argument(args, 0)
		return and(binary("===", field(ve, "pid"), user), func() V { return binary("===", field(ve, "type"), vtype) })
	}))
}

/** 本人此刻在响应谁的牌 */
func respondAgainst(args ...V) V {
	var vs V = argument(args, 0)
	var pd V = field(vs, "pending")
	if truth(!truth(pd)) {
		return nil
	}
	if truth(binary("===", field(pd, "type"), "duel")) {
		return choose(binary("===", field(pd, "cur"), field(pd, "source")), func() V { return field(pd, "target") }, func() V { return field(pd, "source") })
	}
	return choose(binary("in", "source", pd), func() V { return field(pd, "source") }, func() V { return nil })
}
