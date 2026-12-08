package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"reflect"
	"sort"
	"strings"

	"mingrensha/backend/internal/basepack"
	"mingrensha/backend/internal/content"
)

func (a *API) migrationPreview(w http.ResponseWriter, r *http.Request) {
	revision, items, err := a.Store.MigrationPreview(r.Context(), identity(r).user.ID, r.URL.Query().Get("source"))
	if !a.contentError(w, err) {
		write(w, 200, map[string]any{"revision": revision, "items": items})
	}
}
func (a *API) applyMigration(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Revision int64    `json:"revision"`
		Reason   string   `json:"reason"`
		Source   string   `json:"source"`
		Keys     []string `json:"keys"`
	}
	if !decodeContent(w, r, &in) || !changeFields(w, in.Revision, in.Reason) {
		return
	}
	d, err := a.Store.ApplyMigration(r.Context(), identity(r).user.ID, in.Revision, in.Reason, in.Source, in.Keys)
	if !a.contentError(w, err) {
		write(w, 200, d)
	}
}

type releaseChanges struct {
	Rules        []string `json:"rules"`
	Presentation []string `json:"presentation"`
	Resources    []string `json:"resources"`
	Modes        []string `json:"modes"`
}

func diffKeys(a, b map[string]any) []string {
	keys := map[string]bool{}
	for k := range a {
		keys[k] = true
	}
	for k := range b {
		keys[k] = true
	}
	out := []string{}
	for k := range keys {
		if !reflect.DeepEqual(a[k], b[k]) {
			out = append(out, k)
		}
	}
	sort.Strings(out)
	return out
}
func values(v any) map[string]any { m, _ := v.(map[string]any); return m }
func releaseChangesBetween(before, after content.Document) (releaseChanges, error) {
	result := releaseChanges{[]string{}, []string{}, []string{}, []string{}}
	old := content.IndexForDocument(before)
	next := content.IndexForDocument(after)
	oldRules, err := basepack.GameplayData(old.BaseRules)
	if err != nil {
		return result, err
	}
	newRules, err := basepack.GameplayData(next.BaseRules)
	if err != nil {
		return result, err
	}
	var oldBase, newBase map[string]any
	if err = json.Unmarshal(old.BaseRules, &oldBase); err != nil {
		return result, err
	}
	if err = json.Unmarshal(next.BaseRules, &newBase); err != nil {
		return result, err
	}
	changedDecks := map[string]bool{}
	modeSet := map[string]bool{}
	allModes := false
	for _, section := range diffKeys(oldBase, newBase) {
		a, b := values(oldBase[section]), values(newBase[section])
		ag, bg := values(oldRules[section]), values(newRules[section])
		ids := diffKeys(a, b)
		if len(ids) == 0 {
			ids = []string{""}
		}
		for _, id := range ids {
			rule := !reflect.DeepEqual(ag[id], bg[id])
			if id == "" {
				rule = !reflect.DeepEqual(oldRules[section], newRules[section])
			}
			label := strings.TrimSuffix(section+"/"+id, "/")
			if rule {
				result.Rules = append(result.Rules, label)
			} else {
				result.Presentation = append(result.Presentation, label)
			}
			switch section {
			case "profiles", "modes":
				modeSet[id] = true
			case "decks":
				changedDecks[id] = true
			default:
				allModes = true
			}
		}
	}
	for _, base := range []map[string]any{oldBase, newBase} {
		for id, v := range values(base["profiles"]) {
			p := values(v)
			deck, _ := p["deck"].(string)
			skill, _ := p["skillDeck"].(string)
			if allModes || changedDecks[deck] || changedDecks[skill] {
				modeSet[id] = true
			}
		}
	}
	left := map[string]any{}
	right := map[string]any{}
	for _, c := range old.Characters {
		left[c.ID] = c
	}
	for _, c := range next.Characters {
		right[c.ID] = c
	}
	for _, id := range diffKeys(left, right) {
		x, hasX := left[id].(content.Character)
		y, hasY := right[id].(content.Character)
		name := y.Name
		if name == "" {
			name = x.Name
		}
		if !hasX || !hasY || content.RulesDigest([]content.Character{x}) != content.RulesDigest([]content.Character{y}) {
			result.Rules = append(result.Rules, name)
		} else {
			result.Presentation = append(result.Presentation, name)
		}
		for _, base := range []map[string]any{oldBase, newBase} {
			for mode := range values(base["profiles"]) {
				modeSet[mode] = true
			}
		}
	}
	if len(result.Rules) == 0 && old.RulesDigest != next.RulesDigest {
		result.Rules = append(result.Rules, "选将池顺序")
		for id := range values(newBase["profiles"]) {
			modeSet[id] = true
		}
	}
	// Package identity, rather than a release-specific download URL, determines whether bytes changed.
	files := func(index content.PackageIndex, base map[string]any) map[string]any {
		out := map[string]any{}
		for _, p := range index.Packages {
			out["包 "+p.ID] = p.SHA256
		}
		var visit func(string, any)
		visit = func(path string, v any) {
			switch x := v.(type) {
			case string:
				if strings.HasPrefix(x, "assets/") || strings.HasPrefix(x, "/assets/") || strings.HasPrefix(x, "/api/v1/assets/") || strings.HasPrefix(x, "/api/v1/package-assets/") {
					out[path] = x
				}
			case map[string]any:
				for k, item := range x {
					visit(path+"/"+k, item)
				}
			case []any:
				for i, item := range x {
					visit(fmt.Sprintf("%s/%d", path, i), item)
				}
			}
		}
		visit("玩法", base)
		return out
	}
	result.Resources = diffKeys(files(old, oldBase), files(next, newBase))
	for mode := range modeSet {
		if mode != "" {
			result.Modes = append(result.Modes, mode)
		}
	}
	sort.Strings(result.Modes)
	if !reflect.DeepEqual(before.Cards, after.Cards) || !reflect.DeepEqual(before.Decks, after.Decks) || !reflect.DeepEqual(before.Characters, after.Characters) || !reflect.DeepEqual(before.Modes, after.Modes) || !reflect.DeepEqual(before.ModeBalance, after.ModeBalance) {
		result.Rules = append(result.Rules, "兼容配置（历史规则房）")
	}
	return result, nil
}
func (a *API) releaseDiff(w http.ResponseWriter, r *http.Request) {
	draft, err := a.Store.CatalogDraft(r.Context(), identity(r).user.ID)
	if a.contentError(w, err) {
		return
	}
	id := r.URL.Query().Get("base")
	if id == "" {
		id = draft.BaseReleaseID
	}
	base, err := a.Store.CatalogRelease(r.Context(), id)
	if a.contentError(w, err) {
		return
	}
	result, err := releaseChangesBetween(base, draft.Document)
	if !a.contentError(w, err) {
		write(w, 200, map[string]any{"revision": draft.Revision, "changes": result})
	}
}
