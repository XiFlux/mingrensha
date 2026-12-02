package httpapi

import "net/http"

func (a *API) saveFormalRules(w http.ResponseWriter, r *http.Request) {
	var in contentChange
	if !decodeContent(w, r, &in) || !changeFields(w, in.Revision, in.Reason) {
		return
	}
	d, err := a.Store.SaveFormalRules(r.Context(), identity(r).user.ID, in.Revision, r.PathValue("section"), r.PathValue("id"), in.Item, in.Reason)
	if !a.contentError(w, err) {
		write(w, http.StatusOK, d)
	}
}
