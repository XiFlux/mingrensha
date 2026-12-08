package store_test

import (
	"bytes"
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/png"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"mingrensha/backend/internal/store"
	"mingrensha/backend/internal/testutil"
	"mingrensha/backend/seed"
)

func writeFormalArt(t *testing.T, root, path string, data []byte) {
	t.Helper()
	target := filepath.Join(root, path)
	if err := os.MkdirAll(filepath.Dir(target), 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(target, data, 0600); err != nil {
		t.Fatal(err)
	}
}

func testCardPNG(t *testing.T) []byte {
	t.Helper()
	var b bytes.Buffer
	if err := png.Encode(&b, image.NewRGBA(image.Rect(0, 0, 32, 32))); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

// Use the envelope format and distribution key from scripts/art-pack.mjs.
// Supplying an incorrect named digest lets the test distinguish GCM from SHA checks.
func sealWorkbenchArt(t *testing.T, root, name, mime, hash string, clear []byte) (string, []byte) {
	t.Helper()
	key := sha256.Sum256([]byte("mingrensha/public-art/aes-256-gcm/v1"))
	block, err := aes.NewCipher(key[:])
	if err != nil {
		t.Fatal(err)
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		t.Fatal(err)
	}
	nonce, err := hex.DecodeString(hash[:24])
	if err != nil {
		t.Fatal(err)
	}
	packed := gcm.Seal(append([]byte(nil), nonce...), nonce, clear, nil)
	manifest, err := json.Marshal(map[string]any{"schema": 1, "key": key[:], "files": []map[string]any{{"path": name, "hash": hash, "bytes": len(clear), "mime": mime}}})
	if err != nil {
		t.Fatal(err)
	}
	digest := fmt.Sprintf("%x", sha256.Sum256(manifest))
	writeFormalArt(t, root, "index.html", []byte(`<meta name="mrs-art-manifest" content="/_art/manifests/`+digest+`.json">`))
	writeFormalArt(t, root, "_art/manifests/"+digest+".json", manifest)
	blob := "_art/blobs/" + hash + ".bin"
	writeFormalArt(t, root, blob, packed)
	return blob, packed
}

func TestFormalMediaSealedDistribution(t *testing.T) {
	root := t.TempDir()
	s := store.Store{StaticAssetRoot: root}
	ctx := context.Background()
	if err := s.VerifyFormalMedia(ctx, nil); err != nil {
		t.Fatalf("official art must work without a loose media tree: %v", err)
	}
	loose := json.RawMessage(`{"cards":{"sha":{"voices":{"male":"/assets/audio/unlisted.ogg"}}}}`)
	writeFormalArt(t, root, "assets/audio/unlisted.ogg", []byte("OggS sample"))
	reject := func(name string, raw json.RawMessage) {
		t.Helper()
		if err := s.VerifyFormalMedia(ctx, raw); !errors.Is(err, store.ErrInvalid) {
			t.Fatalf("accepted %s: %v", name, err)
		}
	}
	reject("loose-only audio", loose)
	path := "/assets/cards/other.png"
	raw := json.RawMessage(`{"cards":{"sha":{"artwork":{"path":"/assets/cards/other.png"}}}}`)
	clear := testCardPNG(t)
	hash := fmt.Sprintf("%x", sha256.Sum256(clear))
	blob, packed := sealWorkbenchArt(t, root, path, "image/png", hash, clear)
	if err := s.VerifyFormalMedia(ctx, raw); err != nil {
		t.Fatal(err)
	}
	reject("unlisted media with a pinned manifest", loose)
	packed[len(packed)-1] ^= 1
	writeFormalArt(t, root, blob, packed)
	reject("equal-length modified GCM tag", raw)
	writeFormalArt(t, root, blob, packed[:len(packed)-1])
	reject("truncated ciphertext", raw)
	sealWorkbenchArt(t, root, path, "image/png", strings.Repeat("c", 64), clear)
	reject("valid ciphertext with wrong plaintext digest", raw)
	sealWorkbenchArt(t, root, path, "image/jpeg", hash, clear)
	reject("valid SHA with wrong declared MIME", raw)
}

func TestFormalRollbackRejectsCorruptHistoricalMedia(t *testing.T) {
	db := testutil.Database(t)
	ctx := context.Background()
	stageOfficialPacks(t, db)
	must := func(e error) {
		t.Helper()
		if e != nil {
			t.Fatal(e)
		}
	}
	must(db.ImportCatalog(ctx, seed.Catalog))
	must(db.SeedOfficialCatalog(ctx))
	admin, e := db.InitializeAdministrator(ctx, "media_editor", "测试", "test-hash")
	must(e)
	d, e := db.CatalogDraft(ctx, admin.ID)
	must(e)
	var rules struct {
		Cards   map[string]map[string]any
		Effects map[string]json.RawMessage
	}
	must(json.Unmarshal(d.Document.BaseRules, &rules))
	clear := testCardPNG(t)
	const art = "/assets/cards/rollback-test.png"
	hash := fmt.Sprintf("%x", sha256.Sum256(clear))
	blob, packed := sealWorkbenchArt(t, db.StaticAssetRoot, art, "image/png", hash, clear)
	card := rules.Cards["sha"]
	original := card["artwork"]
	publish := func(artwork any) string {
		t.Helper()
		card["artwork"] = artwork
		edit, e := json.Marshal(map[string]any{"card": card, "effect": rules.Effects["sha"]})
		must(e)
		d, e = db.SaveFormalRules(ctx, admin.ID, d.Revision, "cards", "sha", edit, "替换牌面")
		must(e)
		d, e = db.PublishCatalog(ctx, admin.ID, d.Revision, "发布牌面")
		must(e)
		return d.BaseReleaseID
	}
	historical := publish(map[string]any{"path": art})
	current := publish(original)
	packed[16] ^= 1
	writeFormalArt(t, db.StaticAssetRoot, blob, packed)
	if _, err := db.RollbackCatalog(ctx, admin.ID, d.Revision, historical, "回滚历史素材"); !errors.Is(err, store.ErrInvalid) {
		t.Fatal("accepted rollback with corrupt media", err)
	}
	_, active, err := db.Catalog(ctx)
	must(err)
	still, err := db.CatalogDraft(ctx, admin.ID)
	must(err)
	if active != current || still.BaseReleaseID != current || still.Revision != d.Revision || still.HasChanges {
		t.Fatal("failed rollback changed current release or draft")
	}
}
