package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"mingrensha/backend/internal/characterpkg"
	"mingrensha/backend/internal/config"
	"mingrensha/backend/internal/content"
	"mingrensha/backend/internal/testutil"
	"mingrensha/backend/seed"
)

func TestPublicVersionedPackageRoutes(t *testing.T) {
	s := testutil.Database(t)
	s.AppRoot = t.TempDir()
	s.CharacterPackageDir = filepath.Join(s.AppRoot, "private")
	static, e := filepath.Abs(filepath.Join("..", "..", "..", "public"))
	if e != nil {
		t.Fatal(e)
	}
	s.StaticAssetRoot = static
	ctx := context.Background()
	if e = s.ImportCatalog(ctx, seed.Catalog); e != nil {
		t.Fatal(e)
	}
	if e = s.SeedOfficialCatalog(ctx); e != nil {
		t.Fatal(e)
	}
	api, e := New(s, config.Config{SessionTTL: time.Hour, PublicOrigin: "https://example.test"}, slog.New(slog.NewTextHandler(io.Discard, nil)))
	if e != nil {
		t.Fatal(e)
	}
	defer api.Rooms.Close()
	handler := api.Handler()
	get := func(p string, headers map[string]string) (int, http.Header, []byte) {
		req := httptest.NewRequest("GET", p, nil)
		for k, v := range headers {
			req.Header.Set(k, v)
		}
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, req)
		return w.Code, w.Header(), w.Body.Bytes()
	}
	status, h, b := get("/api/v1/catalog/releases/current/manifest", nil)
	if status != 200 || h.Get("Cache-Control") != "no-cache" {
		t.Fatalf("current manifest %d", status)
	}
	var index content.PackageIndex
	if e = json.Unmarshal(b, &index); e != nil || len(index.Characters) != 17 || len(index.BaseRules) == 0 {
		t.Fatal("missing released content", e)
	}
	status, h, b = get("/api/v1/catalog/releases/"+index.ID+"/manifest", nil)
	if status != 200 || !strings.Contains(h.Get("Cache-Control"), "immutable") {
		t.Fatal("pinned release cache policy")
	}
	status, _, _ = get("/api/v1/catalog/releases/"+index.ID+"/manifest", map[string]string{"If-None-Match": h.Get("ETag")})
	if status != 304 {
		t.Fatal("no manifest revalidation")
	}
	p := index.Packages[0]
	status, h, b = get(p.Filename, nil)
	if status != 200 || characterpkg.Digest(b) != p.SHA256 || h.Get("Content-Type") != "application/zip" {
		t.Fatal("archive URL was not portable")
	}
	for _, c := range index.Characters {
		if c.ID == "lanping" {
			status, h, b = get(c.Voices[0].Asset, map[string]string{"Range": "bytes=0-3"})
			if status != 206 || h.Get("Content-Type") != "audio/ogg" || !bytes.Equal(b, []byte("OggS")) {
				t.Fatal("voice preview range", status)
			}
		}
	}
	status, _, _ = get("/api/v1/catalog/releases/unknown-private-release/manifest", nil)
	if status != 404 {
		t.Fatal("unknown release visible")
	}
}
