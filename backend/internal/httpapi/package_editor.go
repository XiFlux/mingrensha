package httpapi

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"

	"mingrensha/backend/internal/characterpkg"
)

func (a *API) characterPackageSource(w http.ResponseWriter, r *http.Request) {
	if !packageSlot(w) {
		return
	}
	defer func() { <-characterPackageSlots }()
	v, err := a.Store.PackageEditor(r.Context(), identity(r).user.ID, r.PathValue("id"), r.URL.Query().Get("skin"))
	if !a.contentError(w, err) {
		write(w, 200, v)
	}
}

func (a *API) deriveCharacterPackage(w http.ResponseWriter, r *http.Request) {
	if !packageSlot(w) {
		return
	}
	defer func() { <-characterPackageSlots }()
	var in struct {
		Revision int64  `json:"revision"`
		Digest   string `json:"digest"`
		Reason   string `json:"reason"`
		characterpkg.SourceEdits
	}
	// Media bytes are base64 in JSON. Bound encoded length before decoding.
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4*(characterpkg.MaxExpanded/3+1)+characterpkg.MaxJSON))
	dec.DisallowUnknownFields()
	if dec.Decode(&in) != nil || !errors.Is(dec.Decode(new(any)), io.EOF) {
		problem(w, 400, "INVALID_JSON", "角色包草稿格式错误或超过大小限制")
		return
	}
	if !changeFields(w, in.Revision, in.Reason) {
		return
	}
	v, err := a.Store.DerivePackage(r.Context(), identity(r).user.ID, r.PathValue("id"), r.URL.Query().Get("skin"), in.Revision, in.Digest, in.Reason, in.SourceEdits)
	if !a.contentError(w, err) {
		write(w, 201, v)
	}
}

func (a *API) packageSourceMedia(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	m, err := a.Store.PackageEditorMedia(r.Context(), identity(r).user.ID, r.PathValue("id"), q.Get("skin"), q.Get("digest"), q.Get("asset"))
	if !a.contentError(w, err) {
		w.Header().Set("Content-Type", m.MIME)
		w.Header().Set("Cache-Control", "private, no-store")
		_, _ = w.Write(m.Bytes)
	}
}
