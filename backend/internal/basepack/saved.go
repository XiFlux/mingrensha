package basepack

import "encoding/json"

// RestoreSaved keeps the mechanics of a frozen match. Older versions let the
// range in a weapon's display data differ from the range used by the engine.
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
	var effects map[string]effect
	if json.Unmarshal(raw, &root) != nil || json.Unmarshal(root["cards"], &cards) != nil ||
		json.Unmarshal(root["effects"], &effects) != nil {
		return nil, validation
	}
	changed := false
	for kind, rawCard := range cards {
		var card cardPresentation
		if err := json.Unmarshal(rawCard, &card); err != nil {
			return nil, validation
		}
		e := effects[kind]
		if card.Type != "装备牌" || card.Equip == nil || card.Equip.Slot != "weapon" ||
			e.Use != "equip" || e.Slot != "weapon" || e.Range == card.Equip.Range {
			continue
		}
		var fields map[string]json.RawMessage
		if err := json.Unmarshal(rawCard, &fields); err != nil {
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
		changed = true
	}
	if !changed {
		return nil, validation
	}
	var err error
	root["cards"], err = json.Marshal(cards)
	if err != nil {
		return nil, err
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
