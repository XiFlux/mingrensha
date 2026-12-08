package basepack

import "encoding/json"

// RestoreSaved prepares an older published release or match for play. Older
// versions allowed missing or stale display data and defaulted omitted weapon ranges to 1.
func RestoreSaved(raw json.RawMessage) (json.RawMessage, error) {
	validation := Validate(raw)
	if validation == nil {
		return raw, nil
	}
	if len(raw) > maxBaseBytes {
		return nil, validation
	}

	var root map[string]json.RawMessage
	var cards map[string]json.RawMessage
	var effects map[string]json.RawMessage
	if json.Unmarshal(raw, &root) != nil || json.Unmarshal(root["cards"], &cards) != nil ||
		json.Unmarshal(root["effects"], &effects) != nil {
		return nil, validation
	}
	cardsChanged, effectsChanged := false, false
	for kind, rawCard := range cards {
		var card cardPresentation
		if err := json.Unmarshal(rawCard, &card); err != nil {
			return nil, validation
		}
		if card.Type != "装备牌" || (card.Equip != nil && card.Equip.Slot != "weapon") {
			continue
		}
		rawEffect := effects[kind]
		var e effect
		if err := json.Unmarshal(rawEffect, &e); err != nil {
			return nil, validation
		}
		if e.Use != "equip" || e.Slot != "weapon" {
			continue
		}
		if e.Range == 0 {
			var fields map[string]json.RawMessage
			if err := json.Unmarshal(rawEffect, &fields); err != nil {
				return nil, validation
			}
			if _, present := fields["range"]; present {
				return nil, validation
			}
			e.Range = DefaultWeaponRange
			rangeJSON, err := json.Marshal(e.Range)
			if err != nil {
				return nil, err
			}
			fields["range"] = rangeJSON
			effects[kind], err = json.Marshal(fields)
			if err != nil {
				return nil, err
			}
			effectsChanged = true
		}
		if card.Equip != nil && e.Range == card.Equip.Range {
			continue
		}
		var fields map[string]json.RawMessage
		if err := json.Unmarshal(rawCard, &fields); err != nil {
			return nil, validation
		}
		if card.Equip == nil && fields["equip"] != nil {
			return nil, validation
		}
		gear, err := json.Marshal(e.equipment)
		if err != nil {
			return nil, err
		}
		fields["equip"] = gear
		cards[kind], err = json.Marshal(fields)
		if err != nil {
			return nil, err
		}
		cardsChanged = true
	}
	if !cardsChanged && !effectsChanged {
		return nil, validation
	}
	if cardsChanged {
		encoded, err := json.Marshal(cards)
		if err != nil {
			return nil, err
		}
		root["cards"] = encoded
	}
	if effectsChanged {
		encoded, err := json.Marshal(effects)
		if err != nil {
			return nil, err
		}
		root["effects"] = encoded
	}
	restored, err := json.Marshal(root)
	if err != nil {
		return nil, err
	}
	if err := Validate(restored); err != nil {
		return nil, err
	}
	return restored, nil
}
