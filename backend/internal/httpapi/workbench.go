package httpapi

import (
	"mingrensha/backend/internal/localgame/current"
	"net/http"
)

func (a *API) previewWorkbench(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Revision int64                `json:"revision"`
		Trial    *current.TrialConfig `json:"trial,omitempty"`
	}
	if !decodeContent(w, r, &in) {
		return
	}
	d, err := a.Store.CheckedDraft(r.Context(), identity(r).user.ID, in.Revision)
	if a.contentError(w, err) {
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	if in.Trial == nil {
		write(w, 200, map[string]any{"revision": d.Revision})
		return
	}
	result, err := current.RunDraftTrial(r.Context(), d.Document, *in.Trial)
	if err != nil {
		problem(w, 422, "INVALID_TRIAL", err.Error())
		return
	}
	write(w, 200, map[string]any{"revision": d.Revision, "result": result})
}
