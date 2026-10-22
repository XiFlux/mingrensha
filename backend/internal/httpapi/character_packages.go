package httpapi

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"mingrensha/backend/internal/characterpkg"
	"mingrensha/backend/internal/content"
)

// Sequential image decoding and ZIP construction keep peak memory bounded on
// the single-server target. The same slot covers imports and large exports.
var characterPackageSlots = make(chan struct{}, 1)

func (a *API) characterPackageRoutes(mux *http.ServeMux) {
	for pattern, handler := range map[string]http.HandlerFunc{
		"GET /api/v1/admin/character-packages/capabilities": a.characterPackageCapabilities,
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
	return engine, []string{"wave", "petals", "transform", "form-change"}
}
func (a *API) characterPackageCapabilities(w http.ResponseWriter, r *http.Request) {
	engine, ui := packageCapabilities()
	write(w, 200, map[string]any{"formatVersion": 1, "engineCapabilities": engine, "uiCapabilities": ui, "skillCapabilities": content.Capabilities(), "limits": map[string]int{"compressedBytes": characterpkg.MaxCompressed, "expandedBytes": characterpkg.MaxExpanded, "files": characterpkg.MaxFiles, "jsonBytes": characterpkg.MaxJSON, "collectionBytes": 80 * 1024 * 1024}, "supportedImageTypes": []string{"image/png", "image/jpeg"}})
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
		if seen[name] || (name != "file" && name != "revision" && name != "reason" && name != "replaceId") {
			part.Close()
			return out, fmt.Errorf("上传字段重复或不受支持")
		}
		seen[name] = true
		limit := int64(2048)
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
		problem(w, 422, "INVALID_CHARACTER_PACKAGE", err.Error())
		return
	}
	result, err := a.Store.ImportCharacterPackage(r.Context(), identity(r).user.ID, in.Revision, in.Reason, in.ReplaceID, p, in.File)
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
		raw, err = a.Store.ExportDraftCharacterPackage(r.Context(), identity(r).user.ID, id)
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
	raw, err := a.Store.ExportAllCharacterPackages(r.Context(), identity(r).user.ID)
	if !a.contentError(w, err) {
		sendCharacterArchive(w, r, "characters.mrs-collection.zip", raw)
	}
}
