package httpapi

import (
	"net/http"
	"reflect"
	"sort"

	"mingrensha/backend/internal/content"
)

type packChange struct {
	CharacterID  string              `json:"characterId"`
	Change       string              `json:"change"`
	RulesChanged bool                `json:"rulesChanged"`
	Before       *content.PackageRef `json:"before,omitempty"`
	After        *content.PackageRef `json:"after,omitempty"`
}

func (a *API) packageDraftDiff(w http.ResponseWriter, r *http.Request) {
	d, err := a.Store.CatalogDraft(r.Context(), identity(r).user.ID)
	if a.contentError(w, err) {
		return
	}
	id := r.URL.Query().Get("base")
	if id == "" {
		id = d.BaseReleaseID
	}
	base, err := a.Store.CatalogRelease(r.Context(), id)
	if a.contentError(w, err) {
		return
	}
	previous := content.IndexForDocument(base)
	changes := []packChange{}
	ids := map[string]bool{}
	before := map[string]content.Character{}
	after := map[string]content.Character{}
	for _, c := range previous.Characters {
		ids[c.ID] = true
		before[c.ID] = c
	}
	for _, c := range d.Document.SalonCharacters {
		ids[c.ID] = true
		after[c.ID] = c
	}
	for id := range ids {
		old, was := before[id]
		next, now := after[id]
		if was && now && reflect.DeepEqual(old, next) {
			continue
		}
		kind := "updated"
		if !was {
			kind = "added"
		} else if !now {
			kind = "removed"
		}
		rules := !was || !now || content.RulesDigest([]content.Character{old}) != content.RulesDigest([]content.Character{next})
		changes = append(changes, packChange{id, kind, rules, old.PackageRef, next.PackageRef})
	}
	sort.Slice(changes, func(i, j int) bool { return changes[i].CharacterID < changes[j].CharacterID })
	write(w, 200, map[string]any{"base": id, "revision": d.Revision, "changes": changes})
}
func (a *API) packageDependencies(w http.ResponseWriter, r *http.Request) {
	d, err := a.Store.CatalogDraft(r.Context(), identity(r).user.ID)
	if a.contentError(w, err) {
		return
	}
	type row struct {
		Package  *content.PackageRef `json:"package"`
		Requires map[string]string   `json:"requires"`
	}
	items := []row{}
	for _, c := range d.Document.SalonCharacters {
		items = append(items, row{c.PackageRef, c.Dependencies})
		for _, s := range c.Skins {
			if s.PackageRef != nil {
				items = append(items, row{s.PackageRef, s.Dependencies})
			}
		}
	}
	var issue string
	if e := content.ValidateSalonPackages(d.Document.SalonCharacters, d.Document.BaseRules); e != nil {
		issue = e.Error()
	}
	write(w, 200, map[string]any{"revision": d.Revision, "packages": items, "valid": issue == "", "error": issue})
}
