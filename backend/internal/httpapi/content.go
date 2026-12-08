package httpapi

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"

	"mingrensha/backend/internal/auth"
	"mingrensha/backend/internal/content"
	"mingrensha/backend/internal/store"
)

func (a *API) contentRoutes(mux *http.ServeMux) {
	a.characterPackageRoutes(mux)
	routes := map[string]http.HandlerFunc{
		"PUT /api/v1/admin/formal/{section}/{id}":                a.saveFormalRules,
		"GET /api/v1/admin/character-packages/{id}/source":       a.characterPackageSource,
		"PUT /api/v1/admin/character-packages/{id}/source":       a.deriveCharacterPackage,
		"GET /api/v1/admin/character-packages/{id}/source-media": a.packageSourceMedia,
		"GET /api/v1/admin/catalog/migration":                    a.migrationPreview,
		"POST /api/v1/admin/catalog/migration":                   a.applyMigration,
		"GET /api/v1/admin/catalog/release-diff":                 a.releaseDiff,
		"POST /api/v1/admin/workbench/preview":                   a.previewWorkbench,
		"GET /api/v1/admin/catalog/draft":                        a.draft,
		"GET /api/v1/admin/catalog/templates":                    func(w http.ResponseWriter, r *http.Request) { write(w, 200, content.Templates()) },
		"GET /api/v1/admin/catalog/releases":                     a.releases,
		"POST /api/v1/admin/catalog/{kind}":                      a.saveContent,
		"PUT /api/v1/admin/catalog/{kind}/{id}":                  a.saveContent,
		"POST /api/v1/admin/catalog/publish":                     a.publish,
		"POST /api/v1/admin/catalog/rollback":                    a.rollback,
		"POST /api/v1/admin/catalog/discard":                     a.discard,
		"GET /api/v1/admin/assets":                               a.assets,
		"POST /api/v1/admin/assets":                              a.upload,
		"DELETE /api/v1/admin/assets/{id}":                       a.deleteAsset,
	}
	for pattern, handler := range routes {
		mux.Handle(pattern, a.session(a.contentAdmin(handler), false))
	}
	mux.HandleFunc("GET /api/v1/assets/{id}", a.asset)
	mux.HandleFunc("GET /api/v1/assets/{id}/thumbnail", a.asset)
}
func (a *API) contentAdmin(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p := identity(r)
		if p.user.Role != "system_admin" {
			problem(w, 403, "FORBIDDEN", "没有内容管理权限")
			return
		}
		next.ServeHTTP(w, r)
	})
}
func (a *API) contentError(w http.ResponseWriter, err error) bool {
	if err == nil {
		return false
	}
	switch {
	case errors.Is(err, store.ErrForbidden):
		problem(w, 403, "FORBIDDEN", "内容管理权限已变化，请重新登录")
	case errors.Is(err, store.ErrNotFound):
		problem(w, 404, "CONTENT_NOT_FOUND", "内容或版本不存在，请刷新后重试")
	case errors.Is(err, store.ErrConflict):
		problem(w, 409, "REVISION_CONFLICT", "内容已被更新或标识重复，请重新加载草稿后再编辑")
	case errors.Is(err, store.ErrReferenced):
		problem(w, 409, "ASSET_REFERENCED", "图片正被草稿或历史发布版本引用，不能删除")
	case errors.Is(err, store.ErrInvalid):
		problem(w, 422, "INVALID_CONTENT", strings.TrimPrefix(err.Error(), store.ErrInvalid.Error()+": "))
	default:
		a.internal(w, err)
	}
	return true
}
func (a *API) draft(w http.ResponseWriter, r *http.Request) {
	d, err := a.Store.CatalogDraft(r.Context(), identity(r).user.ID)
	if !a.contentError(w, err) {
		write(w, 200, d)
	}
}
func (a *API) releases(w http.ResponseWriter, r *http.Request) {
	items, err := a.Store.CatalogReleases(r.Context())
	if !a.contentError(w, err) {
		write(w, 200, map[string]any{"items": items})
	}
}

type contentChange struct {
	Revision int64           `json:"revision"`
	Reason   string          `json:"reason"`
	Item     json.RawMessage `json:"item"`
}

func changeFields(w http.ResponseWriter, revision int64, reason string) bool {
	if revision < 1 || !content.Text(reason, 1, 500) {
		problem(w, 400, "INVALID_FIELDS", "请提供当前草稿版本和1至500字操作原因")
		return false
	}
	return true
}
func (a *API) saveContent(w http.ResponseWriter, r *http.Request) {
	var in contentChange
	if !decodeContent(w, r, &in) || !changeFields(w, in.Revision, in.Reason) {
		return
	}
	kind, id := r.PathValue("kind"), r.PathValue("id")
	create := r.Method == "POST"
	if kind != "cards" && kind != "characters" && kind != "salon-characters" && kind != "decks" {
		problem(w, 400, "INVALID_FIELDS", "不支持的内容类型")
		return
	}
	var d store.Draft
	var err error
	if kind == "decks" {
		if create {
			problem(w, 400, "INVALID_FIELDS", "请编辑已有牌组")
			return
		}
		var deck []content.DeckCard
		if !decodeRaw(w, in.Item, &deck) {
			return
		}
		d, err = a.Store.SaveDeck(r.Context(), identity(r).user.ID, in.Revision, id, deck, in.Reason)
	} else {
		if create {
			var key struct {
				ID string `json:"id"`
			}
			if json.Unmarshal(in.Item, &key) != nil {
				problem(w, 400, "INVALID_FIELDS", "请填写内容标识")
				return
			}
			id = key.ID
		}
		if !content.Identifier.MatchString(id) {
			problem(w, 400, "INVALID_ID", "内容标识需以小写字母开头，仅含小写字母、数字、下划线，最多64位")
			return
		}
		d, err = a.Store.SaveCatalogItem(r.Context(), identity(r).user.ID, in.Revision, kind, id, in.Item, create, in.Reason)
	}
	if !a.contentError(w, err) {
		status := 200
		if create {
			status = 201
		}
		write(w, status, d)
	}
}
func decodeRaw(w http.ResponseWriter, raw []byte, v any) bool {
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(v); err != nil {
		problem(w, 400, "INVALID_JSON", "内容字段或格式错误")
		return false
	}
	return true
}
func decodeContent(w http.ResponseWriter, r *http.Request, v any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 512*1024)
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(v); err != nil {
		problem(w, 400, "INVALID_JSON", "内容字段、格式错误或请求过大")
		return false
	}
	if err := dec.Decode(new(any)); !errors.Is(err, io.EOF) {
		problem(w, 400, "INVALID_JSON", "请求只能包含一个JSON对象")
		return false
	}
	return true
}
func (a *API) publish(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Revision int64  `json:"revision"`
		Reason   string `json:"reason"`
	}
	if !decode(w, r, &in) || !changeFields(w, in.Revision, in.Reason) {
		return
	}
	d, err := a.Store.PublishCatalog(r.Context(), identity(r).user.ID, in.Revision, in.Reason)
	if !a.contentError(w, err) {
		write(w, 200, d)
	}
}
func (a *API) rollback(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Revision  int64  `json:"revision"`
		ReleaseID string `json:"releaseId"`
		Reason    string `json:"reason"`
	}
	if !decode(w, r, &in) || !changeFields(w, in.Revision, in.Reason) {
		return
	}
	if len(in.ReleaseID) > 100 || in.ReleaseID == "" {
		problem(w, 400, "INVALID_FIELDS", "发布版本标识无效")
		return
	}
	d, err := a.Store.RollbackCatalog(r.Context(), identity(r).user.ID, in.Revision, in.ReleaseID, in.Reason)
	if !a.contentError(w, err) {
		write(w, 200, d)
	}
}

func (a *API) discard(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Revision int64  `json:"revision"`
		Reason   string `json:"reason"`
	}
	if !decode(w, r, &in) || !changeFields(w, in.Revision, in.Reason) {
		return
	}
	d, err := a.Store.DiscardCatalogDraft(r.Context(), identity(r).user.ID, in.Revision, in.Reason)
	if !a.contentError(w, err) {
		write(w, 200, d)
	}
}
func (a *API) assets(w http.ResponseWriter, r *http.Request) {
	items, err := a.Store.Assets(r.Context())
	if !a.contentError(w, err) {
		write(w, 200, map[string]any{"items": items})
	}
}
func (a *API) upload(w http.ResponseWriter, r *http.Request) {
	select {
	case a.uploadSlots <- struct{}{}:
		defer func() { <-a.uploadSlots }()
	default:
		problem(w, 429, "BUSY", "图片正在处理中，请稍后重试")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, content.MaxUpload+64*1024)
	reader, err := r.MultipartReader()
	if err != nil {
		problem(w, 400, "INVALID_UPLOAD", "请选择一张PNG或JPEG图片")
		return
	}
	part, err := reader.NextPart()
	if err != nil || part.FormName() != "file" {
		problem(w, 400, "INVALID_UPLOAD", "上传字段必须为file")
		return
	}
	raw, err := io.ReadAll(io.LimitReader(part, content.MaxUpload+1))
	_ = part.Close()
	if err != nil || len(raw) > content.MaxUpload {
		problem(w, 413, "IMAGE_TOO_LARGE", "图片不能超过5 MB")
		return
	}
	if _, err = reader.NextPart(); !errors.Is(err, io.EOF) {
		problem(w, 400, "INVALID_UPLOAD", "每次仅支持上传一张图片")
		return
	}
	image, err := content.Normalize(raw)
	if err != nil {
		problem(w, 422, "INVALID_IMAGE", err.Error())
		return
	}
	asset, err := a.Store.AddAsset(r.Context(), identity(r).user.ID, image)
	if !a.contentError(w, err) {
		write(w, 201, map[string]any{"asset": asset, "path": "/api/v1/assets/" + asset.ID})
	}
}
func (a *API) asset(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !content.AssetID.MatchString(id) {
		problem(w, 404, "CONTENT_NOT_FOUND", "图片不存在")
		return
	}
	var asset store.Asset
	var err error
	if a.Store.Media != nil {
		asset, err = a.Store.AssetMetadata(r.Context(), id)
	} else {
		asset, err = a.Store.Asset(r.Context(), id)
	}
	if a.contentError(w, err) {
		return
	}
	if !asset.Published {
		cookie, e := r.Cookie(cookieName)
		if e != nil {
			problem(w, 404, "CONTENT_NOT_FOUND", "图片不存在")
			return
		}
		u, e := a.Store.SessionUser(r.Context(), auth.TokenHash(cookie.Value))
		if e != nil || u.Role != "system_admin" {
			problem(w, 404, "CONTENT_NOT_FOUND", "图片不存在")
			return
		}
	} else {
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	}
	data, mime := asset.Data, asset.MIME
	variant := ""
	thumbnail := strings.HasSuffix(r.URL.Path, "/thumbnail")
	if thumbnail {
		data = asset.Thumbnail
		mime = "image/jpeg"
		variant = "-thumb"
	}
	if a.Store.Media != nil {
		if asset.Published {
			url, err := a.Store.Media.PublicURL(id, asset.MIME, thumbnail)
			if err == nil {
				http.Redirect(w, r, url, http.StatusTemporaryRedirect)
				return
			}
		}
		var err error
		data, err = a.Store.Media.Read(id, asset.MIME, thumbnail)
		if err != nil {
			a.internal(w, err)
			return
		}
	}
	w.Header().Set("Content-Type", mime)
	w.Header().Set("ETag", strconv.Quote(id+variant))
	w.Header().Set("Content-Disposition", "inline")
	http.ServeContent(w, r, id, asset.CreatedAt, bytes.NewReader(data))
}
func (a *API) deleteAsset(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !content.AssetID.MatchString(id) {
		problem(w, 400, "INVALID_ID", "图片标识格式错误")
		return
	}
	var in struct {
		Reason string `json:"reason"`
	}
	if !decode(w, r, &in) {
		return
	}
	if !content.Text(in.Reason, 1, 500) {
		problem(w, 400, "INVALID_FIELDS", "请填写删除原因")
		return
	}
	if !a.contentError(w, a.Store.DeleteAsset(r.Context(), identity(r).user.ID, id, in.Reason)) {
		write(w, 200, map[string]bool{"ok": true})
	}
}
