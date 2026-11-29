package store_test

import (
	"bytes"
	"context"
	"errors"
	"image"
	"image/png"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"testing"

	"mingrensha/backend/internal/characterpkg"
	"mingrensha/backend/internal/content"
	"mingrensha/backend/internal/media"
	"mingrensha/backend/internal/store"
	"mingrensha/backend/internal/testutil"
	"mingrensha/backend/seed"
)

func characterPackageFixture(t *testing.T, c content.Character, version string) (*characterpkg.Package, []byte) {
	t.Helper()
	var picture bytes.Buffer
	if err := png.Encode(&picture, image.NewRGBA(image.Rect(0, 0, 64, 96))); err != nil {
		t.Fatal(err)
	}
	c.Portrait = "assets/portrait.png"
	c.AwakenedName = ""
	c.AwakenedPortrait = ""
	c.Forms = nil
	c.Presentation = nil
	c.PackageRef = nil
	c.ModeProfiles = nil
	raw, err := characterpkg.Build(c, characterpkg.Manifest{PackageID: "test." + c.ID, Version: version}, func(string) ([]byte, string, error) { return picture.Bytes(), "image/png", nil })
	if err != nil {
		t.Fatal(err)
	}
	engine := []string{}
	for _, cap := range content.Capabilities() {
		engine = append(engine, cap.Handler)
	}
	p, err := characterpkg.Read(raw, engine, nil)
	if err != nil {
		t.Fatal(err)
	}
	return p, raw
}
func packageStore(t *testing.T) (*store.Store, string) {
	t.Helper()
	s := testutil.Database(t)
	ctx := context.Background()
	if err := s.ImportCatalog(ctx, seed.Catalog); err != nil {
		t.Fatal(err)
	}
	actor, err := s.InitializeAdministrator(ctx, "package_owner", "包管理员", "unused-test-hash")
	if err != nil {
		t.Fatal(err)
	}
	s.AppRoot = t.TempDir()
	s.CharacterPackageDir = filepath.Join(s.AppRoot, "data", "private-packages")
	// Media is independently scoped to a temporary application directory.
	root := t.TempDir()
	disk, err := media.Open(root, filepath.Join(root, "data", "uploads"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = disk.Close() })
	s.Media = disk
	return s, actor.ID
}
func TestCharacterPackageImportIdempotencyAndExport(t *testing.T) {
	s, actor := packageStore(t)
	ctx := context.Background()
	draft, err := s.CatalogDraft(ctx, actor)
	if err != nil {
		t.Fatal(err)
	}
	c := draft.Document.Characters[0]
	c.ID = "package_guest"
	c.Name = "包中角色"
	p, raw := characterPackageFixture(t, c, "1.0.0")
	if _, err = s.ImportCharacterPackage(ctx, actor, draft.Revision+1, "stale revision", "", p, raw); !errors.Is(err, store.ErrConflict) {
		t.Fatal("accepted stale revision", err)
	}
	imported, err := s.ImportCharacterPackage(ctx, actor, draft.Revision, "import new character", "", p, raw)
	if err != nil {
		t.Fatal(err)
	}
	if imported.Duplicate || imported.Draft.Revision != draft.Revision+1 || len(imported.Draft.Document.Characters) != len(draft.Document.Characters)+1 {
		t.Fatal("import did not atomically advance draft")
	}
	newCharacter := imported.Draft.Document.Characters[len(imported.Draft.Document.Characters)-1]
	if newCharacter.Enabled == nil || *newCharacter.Enabled {
		t.Fatal("new imported character entered live rosters without review")
	}
	metadata, err := s.CharacterPackages(ctx)
	if err != nil || len(metadata) != 1 || metadata[0].Digest != p.Digest {
		t.Fatal("missing immutable package metadata", err)
	}
	duplicate, err := s.ImportCharacterPackage(ctx, actor, draft.Revision, "repeat same package", "", p, raw)
	if err != nil || !duplicate.Duplicate || duplicate.Draft.Revision != imported.Draft.Revision {
		t.Fatal("repeat import not idempotent", err)
	}
	c.Name = "same version different bytes"
	other, otherRaw := characterPackageFixture(t, c, "1.0.0")
	if _, err = s.ImportCharacterPackage(ctx, actor, imported.Draft.Revision, "version conflict", c.ID, other, otherRaw); !errors.Is(err, store.ErrConflict) {
		t.Fatal("overwrote immutable package", err)
	}
	original, err := s.OriginalCharacterPackage(ctx, c.ID, "1.0.0")
	if err != nil || !bytes.Equal(original, raw) {
		t.Fatal("original export changed bytes", err)
	}
	exported, err := s.ExportDraftCharacterPackage(ctx, actor, c.ID)
	if err != nil {
		t.Fatal(err)
	}
	engine := []string{}
	for _, cap := range content.Capabilities() {
		engine = append(engine, cap.Handler)
	}
	roundtrip, err := characterpkg.Read(exported, engine, nil)
	if err != nil {
		t.Fatal("draft export not portable", err)
	}
	if roundtrip.Character.Name != "包中角色" || roundtrip.Manifest.Origin == nil || roundtrip.Manifest.Origin.Checksum != p.Digest {
		t.Fatal("export lost effective data or provenance")
	}
	updated, updatedRaw := characterPackageFixture(t, c, "1.0.1")
	if _, err = s.ImportCharacterPackage(ctx, actor, imported.Draft.Revision, "replace without confirmation", "", updated, updatedRaw); !errors.Is(err, store.ErrConflict) {
		t.Fatal("replaced without explicit confirmation", err)
	}
	replaced, err := s.ImportCharacterPackage(ctx, actor, imported.Draft.Revision, "replace explicitly", c.ID, updated, updatedRaw)
	if err != nil || len(replaced.Draft.Document.Characters) != len(imported.Draft.Document.Characters) {
		t.Fatal("replacement failed", err)
	}
	if _, err = s.PublishCatalog(ctx, actor, replaced.Draft.Revision, "publish imported package"); err != nil {
		t.Fatal(err)
	}
	for _, im := range updated.Images {
		a, e := s.AssetMetadata(ctx, im.ID)
		if e != nil || !a.Published {
			t.Fatal("package media not published with catalogue", e)
		}
	}
}
func TestCharacterPackageTransactionFailurePreservesDraftAndMedia(t *testing.T) {
	s, actor := packageStore(t)
	ctx := context.Background()
	d, err := s.CatalogDraft(ctx, actor)
	if err != nil {
		t.Fatal(err)
	}
	c := d.Document.Characters[0]
	c.ID = "rollback_guest"
	p, raw := characterPackageFixture(t, c, "1.0.0")
	if _, err = s.Pool.Exec(ctx, `CREATE FUNCTION reject_package_draft() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected draft failure'; END $$; CREATE TRIGGER reject_package_draft BEFORE UPDATE ON catalog_drafts FOR EACH ROW EXECUTE FUNCTION reject_package_draft()`); err != nil {
		t.Fatal(err)
	}
	if _, err = s.ImportCharacterPackage(ctx, actor, d.Revision, "fault injection", "", p, raw); err == nil {
		t.Fatal("fault injection did not fail import")
	}
	var revision int64
	var packages, assets int
	if err = s.Pool.QueryRow(ctx, "SELECT revision,(SELECT count(*) FROM character_package_versions),(SELECT count(*) FROM media_assets) FROM catalog_drafts").Scan(&revision, &packages, &assets); err != nil {
		t.Fatal(err)
	}
	if revision != d.Revision || packages != 0 || assets != 0 {
		t.Fatal("failed import leaked transactional state", revision, packages, assets)
	}
	if _, err = s.Pool.Exec(ctx, "DROP TRIGGER reject_package_draft ON catalog_drafts"); err != nil {
		t.Fatal(err)
	}
	if _, err = s.ImportCharacterPackage(ctx, actor, d.Revision, "retry after rollback", "", p, raw); err != nil {
		t.Fatal("orphan original file prevented safe retry", err)
	}
}
func TestCharacterPackageImportPermissionsAndPrivateChecksum(t *testing.T) {
	s, actor := packageStore(t)
	ctx := context.Background()
	d, err := s.CatalogDraft(ctx, actor)
	if err != nil {
		t.Fatal(err)
	}
	c := d.Document.Characters[0]
	c.ID = "permissions_guest"
	p, raw := characterPackageFixture(t, c, "1.0.0")
	player, err := s.CreateUser(ctx, "package_player", "玩家", "unused", "player")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = s.ImportCharacterPackage(ctx, player.ID, d.Revision, "unauthorized", "", p, raw); !errors.Is(err, store.ErrForbidden) {
		t.Fatal("player imported package", err)
	}
	if _, err = s.ImportCharacterPackage(ctx, actor, d.Revision, "authorized", "", p, raw); err != nil {
		t.Fatal(err)
	}
	file := filepath.Join(s.CharacterPackageDir, p.Digest+".zip")
	if err = os.WriteFile(file, []byte("tampered"), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err = s.OriginalCharacterPackage(ctx, c.ID, "1.0.0"); err == nil {
		t.Fatal("served tampered original archive")
	}
}

func TestCharacterPackageDirectoryCannotEscapeAppRoot(t *testing.T) {
	s, actor := packageStore(t)
	ctx := context.Background()
	d, err := s.CatalogDraft(ctx, actor)
	if err != nil {
		t.Fatal(err)
	}
	c := d.Document.Characters[0]
	c.ID = "escape_guest"
	p, raw := characterPackageFixture(t, c, "1.0.0")
	outside := t.TempDir()
	target := filepath.Join(outside, "packages")
	s.CharacterPackageDir = target
	if _, err = s.ImportCharacterPackage(ctx, actor, d.Revision, "reject outside application", "", p, raw); err == nil {
		t.Fatal("accepted external package directory")
	}
	if _, err = os.Stat(target); !os.IsNotExist(err) {
		t.Fatal("wrote outside application root", err)
	}
	link := filepath.Join(s.AppRoot, "linked")
	if err = os.Symlink(outside, link); err != nil {
		if runtime.GOOS != "windows" {
			t.Fatal("create temporary directory link:", err)
		}
		// Standard Windows users can create directory junctions without the
		// symbolic-link privilege. Both are resolved by filepath.EvalSymlinks.
		junction := exec.Command("powershell.exe", "-NoProfile", "-NonInteractive", "-Command",
			"New-Item -ItemType Junction -Path $env:MRS_TEST_LINK -Target $env:MRS_TEST_TARGET -ErrorAction Stop | Out-Null")
		junction.Env = append(os.Environ(), "MRS_TEST_LINK="+link, "MRS_TEST_TARGET="+outside)
		if output, linkErr := junction.CombinedOutput(); linkErr != nil {
			t.Fatalf("create temporary directory junction: %v: %s", linkErr, output)
		}
	}
	s.CharacterPackageDir = filepath.Join(link, "packages")
	if _, err = s.ImportCharacterPackage(ctx, actor, d.Revision, "reject symlink escape", "", p, raw); err == nil {
		t.Fatal("accepted symlink escape")
	}
	if _, err = os.Stat(target); !os.IsNotExist(err) {
		t.Fatal("symlink import wrote outside application root", err)
	}
	var count int
	if err = s.Pool.QueryRow(ctx, "SELECT count(*) FROM character_package_versions").Scan(&count); err != nil || count != 0 {
		t.Fatal("path failure committed package metadata", err)
	}
}
