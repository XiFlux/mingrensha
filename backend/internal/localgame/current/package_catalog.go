package current

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"mingrensha/backend/internal/basepack"
	"mingrensha/backend/internal/content"
	"mingrensha/backend/internal/ruleprogram"
)

// Catalog is immutable after installation. Every engine instance owns its own selection.
const PackageRuntimeVersion = 2

type Catalog struct {
	rows       V
	base       json.RawMessage
	id, digest string
}

func NewCatalog(raw json.RawMessage) (*Catalog, error) {
	return newCatalog(raw, false)
}

// ResolveFrozenRoomCatalog validates an immutable release referenced by a room.
// Its digest is based on the original rule bytes, even when play needs a migration.
func ResolveFrozenRoomCatalog(release, mode json.RawMessage) (json.RawMessage, error) {
	catalog, err := newCatalog(release, true)
	if err != nil {
		return nil, err
	}
	return catalog.Call("roomCatalog", []json.RawMessage{mode})
}

func newCatalog(raw json.RawMessage, frozen bool) (*Catalog, error) {
	var envelope struct {
		Characters json.RawMessage `json:"characters"`
		Base       json.RawMessage `json:"baseRules"`
		ID         string          `json:"id"`
		Digest     string          `json:"rulesDigest"`
	}
	if bytes.HasPrefix(bytes.TrimSpace(raw), []byte("{")) {
		if e := json.Unmarshal(raw, &envelope); e != nil {
			return nil, e
		}
		raw = envelope.Characters
	}
	if err := content.ValidateSalonRosterBytes(len(raw)); err != nil {
		return nil, err
	}
	if len(envelope.Base) > 0 {
		var err error
		if frozen {
			_, err = basepack.RestoreSaved(envelope.Base)
		} else {
			err = ValidateBaseRules(envelope.Base)
		}
		if err != nil {
			return nil, err
		}
	}
	var rows []struct {
		ID     string
		Skills []struct {
			ID      string
			Program json.RawMessage
		}
		ModeProfiles map[string]struct {
			Skills []struct {
				ID      string
				Program json.RawMessage
			}
		}
	}
	if e := json.Unmarshal(raw, &rows); e != nil || rows == nil {
		return nil, errors.New("角色目录格式无效")
	}
	if err := content.ValidateSalonCharacterCount(len(rows)); err != nil {
		return nil, err
	}
	ids := map[string]bool{}
	for _, r := range rows {
		if r.ID == "" || ids[r.ID] {
			return nil, errors.New("角色名无效或重复")
		}
		ids[r.ID] = true
		lists := [][]struct {
			ID      string
			Program json.RawMessage
		}{r.Skills}
		for _, p := range r.ModeProfiles {
			lists = append(lists, p.Skills)
		}
		for _, ss := range lists {
			seen := map[string]bool{}
			for _, s := range ss {
				if s.ID == "" || seen[s.ID] {
					return nil, errors.New("技能名无效或重复")
				}
				seen[s.ID] = true
				if len(s.Program) > 0 {
					if err := ruleprogram.Validate(s.Program); err != nil {
						return nil, fmt.Errorf("角色 %s 技能 %s: %w", r.ID, s.ID, err)
					}
				}
			}
		}
	}
	v, err := readValue(json.NewDecoder(bytes.NewReader(raw)))
	if err != nil {
		return nil, err
	}
	return &Catalog{v, envelope.Base, envelope.ID, envelope.Digest}, nil
}
func packField(v V, key string, fallback V) V {
	a := field(v, key)
	if missing(a) || a == nil {
		return fallback
	}
	return a
}
func findPack(rows, id V) V {
	for _, r := range items(rows) {
		if field(r, "id") == id {
			return r
		}
	}
	return undef
}
func (c *Catalog) resolve(mode, platform string) V {
	rows := array()
	for _, d := range items(c.rows) {
		p := field(field(d, "modeProfiles"), platform+"."+mode)
		if field(d, "enabled") == false || field(p, "enabled") == false {
			continue
		}
		r := d
		if !missing(p) {
			r = object(spread{d})
			for _, k := range []string{"initialHp", "maxHp", "skills"} {
				if x := field(p, k); !missing(x) && x != nil {
					setField(r, k, x)
				}
			}
		}
		rows.values = append(rows.values, r)
	}
	return rows
}
func catalogIDs(rows V) V {
	out := array()
	for _, d := range items(rows) {
		out.values = append(out.values, field(d, "id"))
	}
	return out
}
func characterHealth(d, commander V) V {
	b := 0.
	if truth(commander) {
		b = 1
	}
	return object(pair{"hp", number(packField(d, "initialHp", packField(d, "hp", field(d, "maxHp")))) + b}, pair{"maxHp", number(field(d, "maxHp")) + b}, pair{"armor", packField(d, "initialArmor", 0.)})
}
func definitionDisplay(d, form V) V {
	f := field(field(d, "forms"), form)
	if form == true {
		return object(pair{"name", packField(d, "awakenedName", field(d, "name"))}, pair{"portrait", packField(d, "awakenedPortrait", field(d, "portrait"))})
	}
	return object(pair{"name", packField(f, "name", field(d, "name"))}, pair{"portrait", packField(f, "portrait", field(d, "portrait"))})
}
func packageSheet(d V) V {
	if missing(d) {
		return undef
	}
	out := object()
	for _, k := range []string{"id", "name", "faction", "portrait", "forms", "awakenedName", "awakenedPortrait", "skills", "ai"} {
		if v := field(d, k); !missing(v) {
			setField(out, k, v)
		}
	}
	caps := object()
	for _, s := range items(field(d, "skills")) {
		for _, cap := range items(field(field(s, "program"), "capabilities")) {
			setField(caps, cap, field(s, "id"))
		}
	}
	setField(out, "capabilities", caps)
	return out
}

func ownsMechanic(player V, cap string) bool {
	sheet := field(player, "packSheet")
	if missing(sheet) || sheet == nil {
		return field(player, "charId") == historicMechanics[cap]
	}
	id := field(field(sheet, "capabilities"), cap)
	if missing(id) || truth(field(player, "skillsDisabled")) {
		return false
	}
	if enabled := field(field(player, "packEnabled"), id); !missing(enabled) {
		return enabled == true
	}
	return true
}
func (c *Catalog) Call(operation string, raw []json.RawMessage) (result json.RawMessage, err error) {
	defer guard(&err)
	arg := func(i int) V {
		if i >= len(raw) {
			return undef
		}
		v, e := readValue(json.NewDecoder(bytes.NewReader(raw[i])))
		if e != nil {
			panic(e)
		}
		return v
	}
	var out V
	switch operation {
	case "reducer":
		if len(raw) > 1 {
			var action struct {
				Type   string
				Config json.RawMessage
			}
			if json.Unmarshal(raw[1], &action) == nil && action.Type == "RESTART" {
				if len(action.Config) == 0 {
					return c.Call("createGame", nil)
				}
				return c.Call("createGame", []json.RawMessage{action.Config})
			}
		}
		return Call(operation, raw)

	case "CHARACTERS":
		out = c.rows
	case "roomCatalog":
		rows := c.resolve(str(arg(0)), "online")
		blob, _ := encodeValue(rows)
		var chars []content.Character
		if e := json.Unmarshal(blob, &chars); e != nil {
			return nil, e
		}
		base := c.base
		if len(raw) > 1 {
			base = raw[1]
			if e := ValidateBaseRules(base); e != nil {
				return nil, e
			}
		}
		out = object(pair{"characters", rows}, pair{"rulesDigest", SalonRulesDigest(chars, base)})
	case "modePool":
		out = catalogIDs(c.resolve(str(arg(0)), "local"))
	case "charOf", "skillsOf", "displayOf", "startingHealth":
		d := findPack(c.rows, arg(0))
		if missing(d) {
			if operation == "skillsOf" {
				return json.RawMessage("[]"), nil
			}
			return json.RawMessage(`{"__salonMissing":true}`), nil
		}
		switch operation {
		case "charOf":
			out = d
		case "skillsOf":
			out = field(d, "skills")
		case "displayOf":
			out = definitionDisplay(d, arg(1))
		case "startingHealth":
			out = characterHealth(d, arg(1))
		}
	case "rollIdentity", "IDENTITY5_ROLES", "IDENTITY8_ROLES":
		mode := "identity5"
		if operation == "IDENTITY8_ROLES" {
			mode = "identity8"
		} else if operation == "rollIdentity" && !missing(arg(1)) {
			mode = str(arg(1))
		}
		roles, err := basepack.IdentityRoles(c.base, mode)
		if err != nil {
			// These public constants are queried at startup, even for omitted modes.
			if operation != "rollIdentity" {
				return json.RawMessage("[]"), nil
			}
			return nil, err
		}
		out = fromWire(roles)
		if operation == "rollIdentity" {
			out = shuffleIdentityRoles(out, arg(0))
		}
	case "createDraft":
		rows := c.resolve(str(arg(0)), "local")
		pool := catalogIDs(rows)
		if requested := arg(3); !missing(requested) {
			allowed := array()
			for _, id := range items(requested) {
				if truth(method(pool, "includes", id)) {
					allowed.values = append(allowed.values, id)
				}
			}
			pool = allowed
		}
		out = createDraft(arg(0), arg(1), arg(2), pool)
	case "createGame":
		cfg := arg(0)
		if missing(cfg) {
			cfg = vDEMO6_CONFIG
		}
		rows := c.resolve(str(field(cfg, "mode")), "local")
		ids := items(field(cfg, "chars"))
		capacity := Capacity(str(field(cfg, "mode")))
		if capacity > 0 && len(ids) != capacity {
			return nil, errors.New("人数与模式不符")
		}
		seen := map[string]bool{}
		for _, id := range ids {
			if capacity > 0 && seen[str(id)] {
				return nil, errors.New("角色不能重复")
			}
			seen[str(id)] = true
			if missing(findPack(rows, id)) {
				return nil, fmt.Errorf("角色 %s 未在此模式启用", id)
			}
		}
		cfg = object(spread{cfg}, pair{"packRoster", rows}, pair{"packCatalogId", c.id}, pair{"packRulesDigest", c.digest})
		if len(c.base) > 0 {
			setField(cfg, "baseRules", fromWire(c.base))
		}
		out = createGame(cfg)
	default:
		return Call(operation, raw)
	}
	if missing(out) {
		return json.RawMessage(`{"__salonMissing":true}`), nil
	}
	return encodeValue(out)
}
func (c *Catalog) Roster(mode string) json.RawMessage {
	scope, name, ok := strings.Cut(mode, ".")
	if !ok {
		name = scope
		scope = "online"
	}
	b, _ := encodeValue(c.resolve(name, scope))
	return b
}

func SalonRulesDigest(chars []content.Character, base json.RawMessage) string {
	// Hash the canonical gameplay data so whitespace and JSONB key order have no influence.
	rules, err := basepack.GameplayData(base)
	if err != nil {
		return ""
	}
	bytes, _ := json.Marshal([]any{PackageRuntimeVersion, content.RulesDigest(chars), rules})
	return fmt.Sprintf("%x", sha256.Sum256(bytes))
}
