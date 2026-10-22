package store_test

import (
	"context"
	"encoding/json"
	"testing"

	"mingrensha/backend/internal/content"
	"mingrensha/backend/internal/testutil"
	"mingrensha/backend/seed"
)

func TestLegacyReleaseDiscardComparesEffectiveContentAndClearsOptionalFields(t *testing.T) {
	s := testutil.Database(t)
	ctx := context.Background()
	if err := s.ImportCatalog(ctx, seed.Catalog); err != nil {
		t.Fatal(err)
	}
	owner, err := s.InitializeAdministrator(ctx, "canonical_owner", "管理员", "unused-test-hash")
	if err != nil {
		t.Fatal(err)
	}
	// Simulate an existing immutable release written before canonical seed
	// persistence: empty maps are explicit, while the first character has no
	// package metadata or presentation block at all.
	var legacy map[string]any
	if err = json.Unmarshal(seed.Catalog, &legacy); err != nil {
		t.Fatal(err)
	}
	first := legacy["characters"].([]any)[0].(map[string]any)
	delete(first, "packageRef")
	delete(first, "presentation")
	legacyRaw, err := json.Marshal(legacy)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = s.Pool.Exec(ctx, "UPDATE catalog_releases SET document=$1 WHERE id=$2", legacyRaw, legacy["id"]); err != nil {
		t.Fatal(err)
	}
	d, err := s.CatalogDraft(ctx, owner.ID)
	if err != nil || d.HasChanges {
		t.Fatal("fresh legacy draft appears dirty", err)
	}
	c := d.Document.Characters[0]
	c.PackageRef = &content.PackageRef{ID: "test.optional", Version: "1.0.0"}
	c.Presentation = &content.Presentation{}
	raw, _ := json.Marshal(c)
	d, err = s.SaveCatalogItem(ctx, owner.ID, d.Revision, "characters", c.ID, raw, false, "add optional fields")
	if err != nil || !d.HasChanges {
		t.Fatal("real content change not detected", err)
	}
	d, err = s.DiscardCatalogDraft(ctx, owner.ID, d.Revision, "restore old immutable source")
	if err != nil {
		t.Fatal(err)
	}
	if d.HasChanges || d.Document.Characters[0].PackageRef != nil || d.Document.Characters[0].Presentation != nil {
		t.Fatal("discard retained optional draft metadata or representation-only differences")
	}
	var unchanged bool
	if err = s.Pool.QueryRow(ctx, "SELECT document=$1::jsonb FROM catalog_releases WHERE id=$2", legacyRaw, legacy["id"]).Scan(&unchanged); err != nil || !unchanged {
		t.Fatal("canonical comparison rewrote immutable history", err)
	}
}

func TestInitialCatalogStoresCanonicalDocumentAndPreservesSourceChecksum(t *testing.T) {
	s := testutil.Database(t)
	ctx := context.Background()
	if err := s.ImportCatalog(ctx, seed.Catalog); err != nil {
		t.Fatal(err)
	}
	d := content.Templates()
	canonical, err := json.Marshal(d)
	if err != nil {
		t.Fatal(err)
	}
	var equal bool
	if err = s.Pool.QueryRow(ctx, "SELECT document=$1::jsonb FROM catalog_releases WHERE id=$2", canonical, d.ID).Scan(&equal); err != nil || !equal {
		t.Fatal("initial document not canonical", err)
	}
	if err = s.ImportCatalog(ctx, seed.Catalog); err != nil {
		t.Fatal("canonical persistence changed source idempotency", err)
	}
}
