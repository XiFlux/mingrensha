package store_test

import (
	"bytes"
	"context"
	"encoding/json"
	"image"
	"image/png"
	"os"
	"path/filepath"
	"testing"

	"mingrensha/backend/internal/content"
	"mingrensha/backend/internal/media"
	"mingrensha/backend/internal/store"
	"mingrensha/backend/internal/testutil"
	"mingrensha/backend/seed"
)

func TestDiskMigrationAndPublicationFailureKeepsCurrent(t *testing.T) {
	s := testutil.Database(t)
	ctx := context.Background()
	if err := s.ImportCatalog(ctx, seed.Catalog); err != nil {
		t.Fatal(err)
	}
	root := t.TempDir()
	disk, err := media.Open(root, filepath.Join(root, "data", "uploads"))
	if err != nil {
		t.Fatal(err)
	}
	defer disk.Close()
	s.Media = disk
	actor, err := s.CreateUser(ctx, "file_editor", "编辑", "unused", "system_admin")
	if err != nil {
		t.Fatal(err)
	}
	var picture bytes.Buffer
	_ = png.Encode(&picture, image.NewRGBA(image.Rect(0, 0, 64, 96)))
	normalized, err := content.Normalize(picture.Bytes())
	if err != nil {
		t.Fatal(err)
	}
	asset, err := s.AddAsset(ctx, actor.ID, normalized)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = disk.PublicURL(asset.ID, asset.MIME, false); err == nil {
		t.Fatal("unpublished image exposed")
	}
	draft, err := s.CatalogDraft(ctx, actor.ID)
	if err != nil {
		t.Fatal(err)
	}
	baseline := draft.BaseReleaseID
	card := draft.Document.Cards[0]
	card.Artwork.Path = "/api/v1/assets/" + asset.ID
	raw, _ := json.Marshal(card)
	draft, err = s.SaveCatalogItem(ctx, actor.ID, draft.Revision, "cards", card.ID, raw, false, "disk persistence test")
	if err != nil {
		t.Fatal(err)
	}
	public := filepath.Join(root, "data", "uploads", "public", asset.ID, "original.png")
	if err = os.MkdirAll(filepath.Dir(public), 0755); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(public, []byte("corrupt"), 0644); err != nil {
		t.Fatal(err)
	}
	if _, err = s.PublishCatalog(ctx, actor.ID, draft.Revision, "filesystem failure test"); err == nil {
		t.Fatal("corrupt immutable file accepted")
	}
	_, current, err := s.Catalog(ctx)
	if err != nil || current != baseline {
		t.Fatal("failed file publication changed current pointer", err)
	}
	meta, err := s.AssetMetadata(ctx, asset.ID)
	if err != nil || meta.Published {
		t.Fatal("failed candidate acquired a public release reference", err)
	}
	if err = os.Remove(public); err != nil {
		t.Fatal(err)
	}
	if err = s.MigrateAssets(ctx); err != nil {
		t.Fatal(err)
	}
	published, err := s.PublishCatalog(ctx, actor.ID, draft.Revision, "publish after recovery")
	if err != nil {
		t.Fatal(err)
	}
	if published.BaseReleaseID == baseline {
		t.Fatal("publication did not advance")
	}
	metadata, err := s.AssetMetadata(ctx, asset.ID)
	if err != nil || !metadata.Published || len(metadata.Data) != 0 {
		t.Fatal("metadata query loads blobs or loses public status", err)
	}
	if err = os.Remove(public); err != nil {
		t.Fatal(err)
	}
	reopened, err := store.Open(ctx, s.Pool.Config().ConnString())
	if err != nil {
		t.Fatal(err)
	}
	defer reopened.Pool.Close()
	reopened.Media = disk
	if err = reopened.ReconcileAssets(ctx); err != nil {
		t.Fatal(err)
	}
	if data, err := os.ReadFile(public); err != nil || !bytes.Equal(data, normalized.Data) {
		t.Fatal("restart recovery failed", err)
	}
	if err = s.MigrateAssets(ctx); err != nil {
		t.Fatal("repeated migration failed", err)
	}
}
