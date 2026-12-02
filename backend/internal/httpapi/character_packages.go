package httpapi

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"mingrensha/backend/internal/basepack"
	"mingrensha/backend/internal/characterpkg"
	"mingrensha/backend/internal/content"
	"mingrensha/backend/internal/ruleprogram"
	"mingrensha/backend/internal/store"
)

// Sequential image decoding and ZIP construction keep peak memory bounded on
// the single-server target. The same slot covers imports and large exports.
var characterPackageSlots = make(chan struct{}, 1)

func (a *API) characterPackageRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/v1/catalog/releases/{id}/manifest", a.packageManifest)
	mux.HandleFunc("GET /api/v1/catalog/releases/{id}/packages/{digest}", a.releasedPackage)
	mux.HandleFunc("GET /api/v1/package-assets/{digest}/{asset}", a.releasedPackageMedia)

	for pattern, handler := range map[string]http.HandlerFunc{
		"GET /api/v1/admin/character-packages/capabilities": a.characterPackageCapabilities,
		"GET /api/v1/admin/character-packages/dependencies": a.packageDependencies,
		"GET /api/v1/admin/character-packages/diff":         a.packageDraftDiff,
		"GET /api/v1/admin/character-packages":              a.characterPackages,
		"POST /api/v1/admin/character-packages/import":      a.importCharacterPackage,
		"GET /api/v1/admin/character-packages/{id}/export":  a.exportCharacterPackage,
		"GET /api/v1/admin/character-packages/export-all":   a.exportAllCharacterPackages,
	} {
		mux.Handle(pattern, a.session(a.contentAdmin(handler), false))
	}
}
func packageCapabilities() ([]string, []string) {
	engine := []string{}
	for _, c := range content.Capabilities() {
		engine = append(engine, c.Handler)
	}
	return append(engine, characterpkg.V2EngineCapabilities...), characterpkg.V2UICapabilities
}
func (a *API) characterPackageCapabilities(w http.ResponseWriter, r *http.Request) {
	engine, ui := packageCapabilities()
	write(w, 200, map[string]any{"formatVersion": 2, "formalModes": map[string][]string{"online": basepack.PlayableModes("online"), "local": basepack.PlayableModes("local")}, "supportedFormatVersions": []int{1, 2}, "packageKinds": []string{"character", "skin"}, "ruleLanguage": ruleprogram.Language(), "versionRanges": []string{"exact", "^"}, "engineCapabilities": engine, "uiCapabilities": ui, "skillCapabilities": content.Capabilities(), "limits": map[string]int{"compressedBytes": characterpkg.MaxCompressed, "expandedBytes": characterpkg.MaxExpanded, "files": characterpkg.MaxFiles, "jsonBytes": characterpkg.MaxJSON, "collectionBytes": 80 * 1024 * 1024}, "supportedImageTypes": []string{"image/png", "image/jpeg", "image/webp"}, "supportedAudioTypes": []string{"audio/ogg"}})
}
func (a *API) characterPackages(w http.ResponseWriter, r *http.Request) {
	items, err := a.Store.CharacterPackages(r.Context())
	if !a.contentError(w, err) {
		write(w, 200, map[string]any{"items": items})
	}
}
func packageSlot(w http.ResponseWriter) bool {
	select {
	case characterPackageSlots <- struct{}{}:
		return true
	default:
		problem(w, 429, "BUSY", "角色包正在处理中，请稍后重试")
		return false
	}
}

type packageUpload struct {
	File              []byte
	Revision          int64
	Reason, ReplaceID string
	Retain            []string
	NewVersion        string
}

func readPackageUpload(w http.ResponseWriter, r *http.Request) (packageUpload, error) {
	var out packageUpload
	r.Body = http.MaxBytesReader(w, r.Body, characterpkg.MaxCompressed+64*1024)
	reader, err := r.MultipartReader()
	if err != nil {
		return out, fmt.Errorf("请使用multipart上传ZIP文件")
	}
	seen := map[string]bool{}
	fields := map[string]string{}
	for {
		part, e := reader.NextPart()
		if errors.Is(e, io.EOF) {
			break
		}
		if e != nil {
			return out, fmt.Errorf("上传超过20 MiB或格式错误")
		}
		name := part.FormName()
		if seen[name] || (name != "file" && name != "revision" && name != "reason" && name != "replaceId" && name != "retain" && name != "newVersion") {
			part.Close()
			return out, fmt.Errorf("上传字段重复或不受支持")
		}
		seen[name] = true
		limit := int64(2048)
		if name == "retain" {
			limit = 32 << 10
		}
		if name == "file" {
			limit = characterpkg.MaxCompressed
			if !strings.HasSuffix(strings.ToLower(part.FileName()), ".zip") {
				part.Close()
				return out, fmt.Errorf("请选择ZIP角色包")
			}
		}
		b, e := io.ReadAll(io.LimitReader(part, limit+1))
		part.Close()
		if e != nil || int64(len(b)) > limit {
			return out, fmt.Errorf("上传文件或字段超过限制")
		}
		if name == "file" {
			out.File = b
		} else {
			fields[name] = string(b)
		}
	}
	if len(out.File) == 0 {
		return out, fmt.Errorf("缺少ZIP角色包")
	}
	out.Revision, err = strconv.ParseInt(fields["revision"], 10, 64)
	if err != nil || out.Revision < 1 {
		return out, fmt.Errorf("请提供当前草稿版本")
	}
	out.Reason = fields["reason"]
	out.ReplaceID = fields["replaceId"]
	if v := fields["retain"]; v != "" {
		if json.Unmarshal([]byte(v), &out.Retain) != nil || len(out.Retain) == 0 || len(out.Retain) > characterpkg.MaxFiles || !content.ValidPackageVersion(fields["newVersion"]) {
			return out, fmt.Errorf("请选择有效的保留项及合并版本")
		}
		out.NewVersion = fields["newVersion"]
	}
	if !content.Text(out.Reason, 1, 500) || (out.ReplaceID != "" && !content.Identifier.MatchString(out.ReplaceID)) {
		return out, fmt.Errorf("请提供有效的替换角色ID和1至500字操作原因")
	}
	return out, nil
}
func (a *API) importCharacterPackage(w http.ResponseWriter, r *http.Request) {
	if !packageSlot(w) {
		return
	}
	defer func() { <-characterPackageSlots }()
	in, err := readPackageUpload(w, r)
	if err != nil {
		problem(w, 400, "INVALID_PACKAGE_UPLOAD", err.Error())
		return
	}
	engine, ui := packageCapabilities()
	p, err := characterpkg.Read(in.File, engine, ui)
	if err != nil {
		write(w, 422, map[string]any{"error": map[string]any{"code": "INVALID_CHARACTER_PACKAGE", "message": err.Error(), "issues": []characterpkg.Issue{characterpkg.Diagnostic(err)}}})
		return
	}
	if r.URL.Query().Get("preview") == "1" {
		changes := map[string]string{}
		if p.Manifest.FormatVersion == 2 {
			changes, err = a.Store.PackageReplacementChanges(r.Context(), identity(r).user.ID, in.Revision, p, in.File)
			if a.contentError(w, err) {
				return
			}
		}
		write(w, 200, map[string]any{"manifest": p.Manifest, "digest": p.Digest, "revision": in.Revision, "changes": changes})
		return
	}
	var result store.CharacterPackageImport
	if len(in.Retain) > 0 {
		result, err = a.Store.MergePackageUpdate(r.Context(), identity(r).user.ID, in.Revision, in.ReplaceID, in.Reason, p, in.File, in.Retain, in.NewVersion)
	} else {
		result, err = a.Store.ImportCharacterPackage(r.Context(), identity(r).user.ID, in.Revision, in.Reason, in.ReplaceID, p, in.File)
	}
	if !a.contentError(w, err) {
		status := 201
		if result.Duplicate {
			status = 200
		}
		write(w, status, result)
	}
}
func sendCharacterArchive(w http.ResponseWriter, r *http.Request, name string, data []byte) {
	w.Header().Set("Content-Type", "application/zip")
	w.Header().Set("Content-Disposition", `attachment; filename="`+name+`"`)
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	http.ServeContent(w, r, name, time.Time{}, bytes.NewReader(data))
}
func (a *API) exportCharacterPackage(w http.ResponseWriter, r *http.Request) {
	if !packageSlot(w) {
		return
	}
	defer func() { <-characterPackageSlots }()
	id := r.PathValue("id")
	source := r.URL.Query().Get("source")
	if source == "" {
		source = "draft"
	}
	if !content.Identifier.MatchString(id) || (source != "draft" && source != "version") {
		problem(w, 400, "INVALID_FIELDS", "请选择有效角色与导出来源")
		return
	}
	var raw []byte
	var err error
	if source == "version" {
		version := r.URL.Query().Get("version")
		if version == "" || len(version) > 100 {
			problem(w, 400, "INVALID_FIELDS", "请指定原始角色包版本")
			return
		}
		packageID := r.URL.Query().Get("packageId")
		if len(packageID) > 96 {
			problem(w, 400, "INVALID_FIELDS", "角色包标识过长")
			return
		}
		raw, err = a.Store.OriginalCharacterPackage(r.Context(), id, version, packageID)
	} else {
		raw, err = a.Store.ExportDraftCharacterPackage(r.Context(), identity(r).user.ID, id, r.URL.Query().Get("ruleset") == "salon")
	}
	if !a.contentError(w, err) {
		sendCharacterArchive(w, r, id+".mrs-character.zip", raw)
	}
}
func (a *API) exportAllCharacterPackages(w http.ResponseWriter, r *http.Request) {
	if !packageSlot(w) {
		return
	}
	defer func() { <-characterPackageSlots }()
	if source := r.URL.Query().Get("source"); source != "" && source != "draft" {
		problem(w, 400, "INVALID_FIELDS", "集合导出仅支持当前草稿")
		return
	}
	raw, err := a.Store.ExportAllCharacterPackages(r.Context(), identity(r).user.ID, r.URL.Query().Get("ruleset") == "salon")
	if !a.contentError(w, err) {
		sendCharacterArchive(w, r, "characters.mrs-collection.zip", raw)
	}
}

func (a *API) packageManifest(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	var d content.Document
	if id == "current" {
		raw, _, err := a.Store.Catalog(r.Context())
		if a.contentError(w, err) {
			return
		}
		if err = json.Unmarshal(raw, &d); err != nil {
			a.internal(w, err)
			return
		}
	} else {
		var err error
		d, err = a.Store.CatalogRelease(r.Context(), id)
		if a.contentError(w, err) {
			return
		}
	}
	w.Header().Set("ETag", strconv.Quote(d.ID))
	if r.Header.Get("If-None-Match") == strconv.Quote(d.ID) {
		w.WriteHeader(304)
		return
	}
	if id != "current" {
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	} else {
		w.Header().Set("Cache-Control", "no-cache")
	}
	write(w, 200, content.IndexForDocument(d))
}
func (a *API) releasedPackage(w http.ResponseWriter, r *http.Request) {
	digest := r.PathValue("digest")
	if !content.AssetID.MatchString(digest) {
		http.NotFound(w, r)
		return
	}
	b, e := a.Store.PublishedPackage(r.Context(), r.PathValue("id"), digest)
	if a.contentError(w, e) {
		return
	}
	servePackageBytes(w, r, digest, "application/zip", b)
}
func (a *API) releasedPackageMedia(w http.ResponseWriter, r *http.Request) {
	digest, asset := r.PathValue("digest"), r.PathValue("asset")
	if !content.AssetID.MatchString(digest) || !content.AssetID.MatchString(asset) {
		http.NotFound(w, r)
		return
	}
	m, e := a.Store.PublishedPackageMedia(r.Context(), digest, asset)
	if a.contentError(w, e) {
		return
	}
	servePackageBytes(w, r, asset, m.MIME, m.Bytes)
}
func servePackageBytes(w http.ResponseWriter, r *http.Request, id, mime string, b []byte) {
	w.Header().Set("Content-Type", mime)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("ETag", strconv.Quote(id))
	w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	http.ServeContent(w, r, id, time.Time{}, bytes.NewReader(b))
}
