package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"image"
	"image/color"
	"image/png"
	"io"
	"log/slog"
	"mime/multipart"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	"mingrensha/backend/internal/auth"
	"mingrensha/backend/internal/config"
	"mingrensha/backend/internal/content"
	"mingrensha/backend/internal/store"
	"mingrensha/backend/internal/testutil"
	"mingrensha/backend/seed"
)

func TestContentPersistencePermissionsAndPublication(t *testing.T) {
	s := testutil.Database(t)
	ctx := context.Background()
	if err := s.ImportCatalog(ctx, seed.Catalog); err != nil {
		t.Fatal(err)
	}
	hash, err := auth.HashPassword("content-integration-password")
	if err != nil {
		t.Fatal(err)
	}
	for _, u := range []struct{ name, role string }{{"editor", "system_admin"}, {"player", "player"}} {
		if _, err = s.CreateUser(ctx, u.name, u.name, hash, u.role); err != nil {
			t.Fatal(err)
		}
	}
	a, err := New(s, config.Config{PublicOrigin: "https://example.test", SessionTTL: time.Hour}, slog.New(slog.NewTextHandler(io.Discard, nil)))
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(a.Handler())
	defer srv.Close()
	client := func() *http.Client {
		jar, _ := cookiejar.New(nil)
		return &http.Client{Jar: jar, Timeout: 15 * time.Second}
	}
	editor, player, anon := client(), client(), client()
	request := func(c *http.Client, method, path string, body any, csrf string, want int) []byte {
		t.Helper()
		raw, _ := json.Marshal(body)
		req, _ := http.NewRequest(method, srv.URL+path, bytes.NewReader(raw))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-CSRF-Token", csrf)
		resp, e := c.Do(req)
		if e != nil {
			t.Fatal(e)
		}
		defer resp.Body.Close()
		data, _ := io.ReadAll(resp.Body)
		if resp.StatusCode != want {
			t.Fatalf("%s %s: got %d want %d: %s", method, path, resp.StatusCode, want, data)
		}
		return data
	}
	login := func(c *http.Client, name string) string {
		var out struct {
			CSRF string `json:"csrfToken"`
		}
		_ = json.Unmarshal(request(c, "POST", "/api/v1/auth/login", map[string]string{"username": name, "password": "content-integration-password"}, "", 200), &out)
		return out.CSRF
	}
	csrf := login(editor, "editor")
	playerCSRF := login(player, "player")
	request(anon, "GET", "/api/v1/admin/catalog/draft", nil, "", 401)
	request(player, "GET", "/api/v1/admin/catalog/draft", nil, "", 403)
	request(editor, "GET", "/api/v1/admin/users", nil, "", 200)
	var draft store.Draft
	_ = json.Unmarshal(request(editor, "GET", "/api/v1/admin/catalog/draft", nil, "", 200), &draft)
	preview := "/api/v1/admin/workbench/preview"
	candidate := map[string]any{"revision": draft.Revision}
	request(anon, "POST", preview, candidate, "", 401)
	request(player, "POST", preview, candidate, playerCSRF, 403)
	request(editor, "POST", preview, candidate, "", 403)
	request(editor, "POST", preview, candidate, csrf, 200)
	baseline := draft.BaseReleaseID
	imageBytes := func(red uint8) []byte {
		im := image.NewRGBA(image.Rect(0, 0, 64, 96))
		im.Set(0, 0, color.RGBA{R: red, A: 255})
		var b bytes.Buffer
		_ = png.Encode(&b, im)
		return b.Bytes()
	}
	upload := func(c *http.Client, data []byte, token, origin string, want int) map[string]any {
		t.Helper()
		var b bytes.Buffer
		form := multipart.NewWriter(&b)
		part, _ := form.CreateFormFile("file", "picture.png")
		_, _ = part.Write(data)
		_ = form.Close()
		req, _ := http.NewRequest("POST", srv.URL+"/api/v1/admin/assets", &b)
		req.Header.Set("Content-Type", form.FormDataContentType())
		req.Header.Set("X-CSRF-Token", token)
		req.Header.Set("Origin", origin)
		resp, e := c.Do(req)
		if e != nil {
			t.Fatal(e)
		}
		defer resp.Body.Close()
		raw, _ := io.ReadAll(resp.Body)
		if resp.StatusCode != want {
			t.Fatalf("upload got %d want %d: %s", resp.StatusCode, want, raw)
		}
		var out map[string]any
		_ = json.Unmarshal(raw, &out)
		return out
	}
	upload(player, imageBytes(1), playerCSRF, "", 403)
	upload(editor, imageBytes(1), "", "", 403)
	upload(editor, imageBytes(1), csrf, "https://other.test", 403)
	upload(editor, []byte("<svg/>"), csrf, "", 422)
	upload(editor, make([]byte, content.MaxUpload+1), csrf, "", 413)
	uploaded := upload(editor, imageBytes(1), csrf, "", 201)
	path := uploaded["path"].(string)
	if upload(editor, imageBytes(1), csrf, "", 201)["path"] != path {
		t.Fatal("duplicate image created another asset")
	}
	request(anon, "GET", path, nil, "", 404)
	request(player, "GET", path, nil, "", 404)
	request(editor, "GET", path+"/thumbnail", nil, "", 200)
	save := func(kind, id string, item any, create bool, want int) {
		t.Helper()
		url := "/api/v1/admin/catalog/" + kind
		method := "POST"
		if !create {
			url += "/" + id
			method = "PUT"
		}
		raw := request(editor, method, url, map[string]any{"revision": draft.Revision, "reason": "content integration test", "item": item}, csrf, want)
		if want < 300 {
			if e := json.Unmarshal(raw, &draft); e != nil {
				t.Fatal(e)
			}
		}
	}
	card := draft.Document.Cards[0]
	card.Name = "保存后的杀"
	card.Artwork.Path = path
	staleRevision := draft.Revision
	save("cards", card.ID, card, false, 200)
	request(editor, "POST", preview, candidate, csrf, 409)
	request(editor, "PUT", "/api/v1/admin/catalog/cards/sha", map[string]any{"revision": staleRevision, "reason": "stale write", "item": card}, csrf, 409)
	public := request(anon, "GET", "/api/v1/catalog/current", nil, "", 200)
	var current content.Document
	_ = json.Unmarshal(public, &current)
	if current.Cards[0].Name == card.Name {
		t.Fatal("draft leaked to public catalog")
	}
	bad := card
	bad.BehaviorKey = "script"
	save("cards", bad.ID, bad, false, 422)
	bad = card
	bad.Artwork.Path = "/api/v1/assets/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
	save("cards", bad.ID, bad, false, 422)
	copy := card
	copy.ID = "custom_sha"
	copy.Name = "复制卡牌"
	save("cards", copy.ID, copy, true, 201)
	character := draft.Document.Characters[0]
	character.HP = 3
	character.Name = "已编辑角色"
	save("characters", character.ID, character, false, 200)
	newCharacter := character
	newCharacter.ID = "custom_character"
	newCharacter.Name = "新增角色"
	save("characters", newCharacter.ID, newCharacter, true, 201)
	deck := append(draft.Document.Decks["basic"], content.DeckCard{ID: "extra_card", Kind: copy.ID, Suit: "heart", Rank: 13})
	save("decks", "basic", deck, false, 200)
	request(editor, "DELETE", pathReplace(path, "/api/v1/assets/", "/api/v1/admin/assets/"), map[string]string{"reason": "draft protection"}, csrf, 409)
	raw := request(editor, "POST", "/api/v1/admin/catalog/publish", map[string]any{"revision": draft.Revision, "reason": "publish test"}, csrf, 200)
	_ = json.Unmarshal(raw, &draft)
	published := draft.BaseReleaseID
	if draft.HasChanges || published == baseline {
		t.Fatal("publish did not advance/reset draft")
	}
	request(anon, "GET", path, nil, "", 200)
	raw = request(anon, "GET", "/api/v1/catalog/current", nil, "", 200)
	_ = json.Unmarshal(raw, &current)
	if current.ID != published || current.Cards[0].Name != card.Name {
		t.Fatal("published data missing")
	}
	request(editor, "DELETE", pathReplace(path, "/api/v1/assets/", "/api/v1/admin/assets/"), map[string]string{"reason": "published protection"}, csrf, 409)
	// Open a new pool: content and canonical image bytes must survive process-local state loss.
	reopened, e := store.Open(ctx, s.Pool.Config().ConnString())
	if e != nil {
		t.Fatal(e)
	}
	defer reopened.Pool.Close()
	data, id, e := reopened.Catalog(ctx)
	if e != nil || id != published || !bytes.Contains(data, []byte("保存后的杀")) {
		t.Fatal("content not persistent", e)
	}
	assetID := path[len("/api/v1/assets/"):]
	asset, e := reopened.Asset(ctx, assetID)
	if e != nil || len(asset.Data) == 0 || !asset.Published {
		t.Fatal("asset not persistent", e)
	}
	unused := upload(editor, imageBytes(2), csrf, "", 201)["path"].(string)
	request(editor, "DELETE", pathReplace(unused, "/api/v1/assets/", "/api/v1/admin/assets/"), map[string]string{"reason": "cleanup unused upload"}, csrf, 200)
	request(editor, "GET", unused, nil, "", 404)
	raw = request(editor, "POST", "/api/v1/admin/catalog/rollback", map[string]any{"revision": draft.Revision, "releaseId": baseline, "reason": "rollback test"}, csrf, 200)
	_ = json.Unmarshal(raw, &draft)
	if draft.BaseReleaseID != baseline || len(draft.Document.Cards) != 20 {
		t.Fatal("rollback not atomic")
	}
	request(anon, "GET", path, nil, "", 200) // historical releases retain their image references
	card = draft.Document.Cards[0]
	card.Enabled = false
	save("cards", card.ID, card, false, 200)
	request(editor, "POST", "/api/v1/admin/catalog/publish", map[string]any{"revision": draft.Revision, "reason": "invalid disabled reference"}, csrf, 422)
	request(editor, "POST", "/api/v1/admin/catalog/rollback", map[string]any{"revision": draft.Revision, "releaseId": published, "reason": "protect draft"}, csrf, 422)
	raw = request(editor, "POST", "/api/v1/admin/catalog/discard", map[string]any{"revision": draft.Revision, "reason": "discard invalid draft"}, csrf, 200)
	_ = json.Unmarshal(raw, &draft)
	if draft.HasChanges || !draft.Document.Cards[0].Enabled {
		t.Fatal("discard did not restore current release")
	}
	var count int
	if e = s.Pool.QueryRow(ctx, "SELECT count(*) FROM admin_audit_logs WHERE action IN ('catalog.publish','catalog.rollback','catalog.draft.save','asset.upload')").Scan(&count); e != nil || count < 10 {
		t.Fatal("content changes not audited", e)
	}
}
func pathReplace(s, old, next string) string { return next + s[len(old):] }

func TestConcurrentContentEditsAndPlayerPermissions(t *testing.T) {
	s := testutil.Database(t)
	ctx := context.Background()
	if err := s.ImportCatalog(ctx, seed.Catalog); err != nil {
		t.Fatal(err)
	}
	u, err := s.CreateUser(ctx, "concurrent_editor", "编辑", "unused", "system_admin")
	if err != nil {
		t.Fatal(err)
	}
	d, err := s.CatalogDraft(ctx, u.ID)
	if err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	results := make(chan error, 2)
	for _, name := range []string{"first", "second"} {
		wg.Add(1)
		go func(name string) {
			defer wg.Done()
			c := d.Document.Cards[0]
			c.Name = name
			raw, _ := json.Marshal(c)
			_, e := s.SaveCatalogItem(ctx, u.ID, d.Revision, "cards", c.ID, raw, false, "concurrent test")
			results <- e
		}(name)
	}
	wg.Wait()
	close(results)
	success, conflicts := 0, 0
	for e := range results {
		if e == nil {
			success++
		} else if e == store.ErrConflict {
			conflicts++
		} else {
			t.Fatal(e)
		}
	}
	if success != 1 || conflicts != 1 {
		t.Fatal("concurrent edits overwrote each other")
	}
	p, err := s.CreateUser(ctx, "unprivileged_player", "玩家", "unused", "player")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = s.CatalogDraft(ctx, p.ID); err != store.ErrForbidden {
		t.Fatal("player retained administrator permission", err)
	}
}
