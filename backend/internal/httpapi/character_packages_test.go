package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"image"
	"image/png"
	"io"
	"log/slog"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strconv"
	"testing"
	"time"

	"mingrensha/backend/internal/auth"
	"mingrensha/backend/internal/characterpkg"
	"mingrensha/backend/internal/config"
	"mingrensha/backend/internal/store"
	"mingrensha/backend/internal/testutil"
	"mingrensha/backend/seed"
)

func packageForm(t *testing.T, raw []byte, revision int64, duplicate bool) ([]byte, string) {
	t.Helper()
	var b bytes.Buffer
	m := multipart.NewWriter(&b)
	_ = m.WriteField("revision", strconv.FormatInt(revision, 10))
	_ = m.WriteField("reason", "import test character")
	if duplicate {
		_ = m.WriteField("revision", "1")
	}
	f, _ := m.CreateFormFile("file", "test.mrs-character.zip")
	_, _ = f.Write(raw)
	_ = m.Close()
	return b.Bytes(), m.FormDataContentType()
}
func TestCharacterPackageMultipartValidation(t *testing.T) {
	for _, duplicate := range []bool{false, true} {
		body, mime := packageForm(t, []byte("ZIP bytes"), 1, duplicate)
		r := httptest.NewRequest("POST", "/", bytes.NewReader(body))
		r.Header.Set("Content-Type", mime)
		out, err := readPackageUpload(httptest.NewRecorder(), r)
		if duplicate && err == nil {
			t.Fatal("accepted duplicate multipart fields")
		}
		if !duplicate && (err != nil || out.Revision != 1 || string(out.File) != "ZIP bytes") {
			t.Fatal("failed ordinary multipart", err)
		}
	}
	r := httptest.NewRequest("POST", "/", bytes.NewBufferString("{}"))
	r.Header.Set("Content-Type", "application/json")
	if _, err := readPackageUpload(httptest.NewRecorder(), r); err == nil {
		t.Fatal("accepted JSON file upload")
	}
}

func TestCharacterPackageHTTPPermissionsImportAndDownload(t *testing.T) {
	s := testutil.Database(t)
	ctx := context.Background()
	if err := s.ImportCatalog(ctx, seed.Catalog); err != nil {
		t.Fatal(err)
	}
	s.AppRoot = t.TempDir()
	s.CharacterPackageDir = filepath.Join(s.AppRoot, "private-packages")
	owner, err := s.InitializeAdministrator(ctx, "pkg_http_owner", "管理员", "test-hash")
	if err != nil {
		t.Fatal(err)
	}
	player, err := s.CreateUser(ctx, "pkg_http_player", "玩家", "test-hash", "player")
	if err != nil {
		t.Fatal(err)
	}
	ownerSession, _ := auth.Token()
	playerSession, _ := auth.Token()
	tokens := map[string]string{owner.ID: ownerSession, player.ID: playerSession}
	for id, token := range tokens {
		if err = s.NewSession(ctx, id, "test-hash", auth.TokenHash(token), time.Now().Add(time.Hour)); err != nil {
			t.Fatal(err)
		}
	}
	a, err := New(s, config.Config{PublicOrigin: "https://example.test", SessionTTL: time.Hour}, slog.New(slog.NewTextHandler(io.Discard, nil)))
	if err != nil {
		t.Fatal(err)
	}
	handler := a.Handler()
	call := func(method, path, token, csrf, ctype string, body []byte, want int) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(method, path, bytes.NewReader(body))
		if token != "" {
			r.AddCookie(&http.Cookie{Name: cookieName, Value: token})
		}
		r.Header.Set("X-CSRF-Token", csrf)
		r.Header.Set("Content-Type", ctype)
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		if w.Code != want {
			t.Fatalf("%s %s got %d want %d: %s", method, path, w.Code, want, w.Body.String())
		}
		return w
	}
	for _, p := range []string{"/api/v1/admin/character-packages", "/api/v1/admin/character-packages/capabilities", "/api/v1/admin/character-packages/export-all", "/api/v1/admin/character-packages/lanping/source", "/api/v1/admin/character-packages/lanping/source-media"} {
		call("GET", p, "", "", "", nil, 401)
		call("GET", p, tokens[player.ID], "", "", nil, 403)
	}
	call("PUT", "/api/v1/admin/character-packages/lanping/source", tokens[owner.ID], "", "application/json", []byte("{}"), 403)
	call("PUT", "/api/v1/admin/character-packages/lanping/source", tokens[player.ID], auth.CSRF(tokens[player.ID]), "application/json", []byte("{}"), 403)
	d, err := s.CatalogDraft(ctx, owner.ID)
	if err != nil {
		t.Fatal(err)
	}
	c := d.Document.Characters[0]
	c.ID = "http_package_guest"
	c.Portrait = "assets/portrait.png"
	c.AwakenedName = ""
	c.AwakenedPortrait = ""
	c.Forms = nil
	c.Presentation = nil
	c.ModeProfiles = nil
	c.PackageRef = nil
	var picture bytes.Buffer
	_ = png.Encode(&picture, image.NewRGBA(image.Rect(0, 0, 64, 96)))
	raw, err := characterpkg.Build(c, characterpkg.Manifest{PackageID: "http.test", Version: "1.0.0"}, func(string) ([]byte, string, error) { return picture.Bytes(), "image/png", nil })
	if err != nil {
		t.Fatal(err)
	}
	body, mime := packageForm(t, raw, d.Revision, false)
	url := "/api/v1/admin/character-packages/import"
	ownerToken := tokens[owner.ID]
	csrf := auth.CSRF(ownerToken)
	call("POST", url, ownerToken, "", mime, body, 403)
	call("POST", url, tokens[player.ID], auth.CSRF(tokens[player.ID]), mime, body, 403)
	w := call("POST", url, ownerToken, csrf, mime, body, 201)
	var imported store.CharacterPackageImport
	if err = json.Unmarshal(w.Body.Bytes(), &imported); err != nil {
		t.Fatal(err)
	}
	if imported.Draft.Revision != d.Revision+1 {
		t.Fatal("import response missing updated draft")
	}
	call("POST", url, ownerToken, csrf, mime, body, 200)
	w = call("GET", "/api/v1/admin/character-packages/"+c.ID+"/export?source=version&version=1.0.0", ownerToken, "", "", nil, 200)
	if !bytes.Equal(w.Body.Bytes(), raw) || w.Header().Get("Content-Type") != "application/zip" || w.Header().Get("Cache-Control") != "private, no-store" {
		t.Fatal("original download changed or not private")
	}
	w = call("GET", "/api/v1/admin/character-packages/"+c.ID+"/export?source=draft", ownerToken, "", "", nil, 200)
	engine, ui := packageCapabilities()
	if _, err = characterpkg.Read(w.Body.Bytes(), engine, ui); err != nil {
		t.Fatal("HTTP export cannot re-import", err)
	}
	call("GET", "/api/v1/admin/character-packages/"+c.ID+"/export?source=unknown", ownerToken, "", "", nil, 400)
	call("GET", "/api/v1/admin/character-packages/capabilities", ownerToken, "", "", nil, 200)
	call("GET", "/api/v1/admin/character-packages", ownerToken, "", "", nil, 200)
}
