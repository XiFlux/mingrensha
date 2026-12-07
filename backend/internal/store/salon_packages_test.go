package store_test

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"log/slog"
	"mingrensha/backend/internal/game"
	"mingrensha/backend/internal/online"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"mingrensha/backend/internal/characterpkg"
	"mingrensha/backend/internal/content"
	"mingrensha/backend/internal/store"
	"mingrensha/backend/internal/testutil"
	"mingrensha/backend/seed"
)

// Exercise actual staged archives (including voice bytes), the starter catalog,
// approval boundaries, admin export and the historical release after rollback.
func TestSalonPackageLifecycleWithPostgres(t *testing.T) {
	db := testutil.Database(t)
	ctx := context.Background()
	staged := stageOfficialPacks(t, db)
	var e error
	if e = db.ImportCatalog(ctx, seed.Catalog); e != nil {
		t.Fatal(e)
	}
	if e = db.SeedOfficialCatalog(ctx); e != nil {
		t.Fatal(e)
	}
	_, baseline, e := db.Catalog(ctx)
	if e != nil || !strings.HasPrefix(baseline, "official-") {
		t.Fatal("missing immutable official catalog", baseline, e)
	}
	if e = db.SeedOfficialCatalog(ctx); e != nil {
		t.Fatal(e)
	}
	_, same, _ := db.Catalog(ctx)
	if same != baseline {
		t.Fatal("seed generated another release on an identical installation")
	}
	original, e := db.CatalogRelease(ctx, baseline)
	if e != nil || len(original.SalonCharacters) != 21 || len(original.BaseRules) == 0 {
		t.Fatal("official seed or base rules missing", e)
	}
	owner, e := db.InitializeAdministrator(ctx, "package_author", "作者", "unused-test-hash")
	if e != nil {
		t.Fatal(e)
	}
	draft, e := db.CatalogDraft(ctx, owner.ID)
	if e != nil || draft.HasChanges {
		t.Fatal(e)
	}
	var lanping content.Character
	for _, c := range original.SalonCharacters {
		if c.ID == "lanping" {
			lanping = c
		}
	}
	if len(lanping.Voices) != 11 || len(lanping.Skins) != 2 {
		t.Fatal("voice or independent skin missing at seed")
	}
	v := lanping.Voices[0]
	parts := strings.Split(v.Asset, "/")
	m, e := db.PublishedPackageMedia(ctx, parts[len(parts)-2], parts[len(parts)-1])
	if e != nil || m.MIME != "audio/ogg" || !bytes.HasPrefix(m.Bytes, []byte("OggS")) {
		t.Fatal("released voice unavailable", e)
	}

	// Create an additional package after the runtime and official packages are fixed.
	old := original.SalonCharacters[0]
	raw, e := db.PublishedPackage(ctx, baseline, old.PackageRef.Checksum)
	if e != nil {
		t.Fatal(e)
	}
	decoded, e := characterpkg.DecodeV2(raw)
	if e != nil {
		t.Fatal(e)
	}
	c := *decoded.Character
	c.ID = "trial_scholar"
	c.Name = "测试学者"
	c.Skills = []content.Skill{{ID: "study", Name: "研读", Text: "开局时摸一张牌", Program: json.RawMessage(`{"triggers":[{"event":"game.start","effects":[{"op":"draw","amount":1}]}]}`)}}
	c.Voices = nil
	c.Presentation = nil
	c.Dependencies = nil
	archive, e := characterpkg.BuildV2(c, characterpkg.Manifest{PackageID: "test.trial_scholar", Version: "1.0.0"}, func(n string) ([]byte, string, error) { a := decoded.Assets[n]; return a.Bytes, a.MIME, nil })
	if e != nil {
		t.Fatal(e)
	}
	imported, e := characterpkg.Read(archive, characterpkg.V2EngineCapabilities, characterpkg.V2UICapabilities)
	if e != nil {
		t.Fatal(e)
	}
	res, e := db.ImportCharacterPackage(ctx, owner.ID, draft.Revision, "新增角色", "", imported, archive)
	if e != nil {
		t.Fatal(e)
	}
	target := res.Draft.Document.SalonCharacters[len(res.Draft.Document.SalonCharacters)-1]
	if target.ID != c.ID || target.Enabled == nil || *target.Enabled {
		t.Fatal("new role unexpectedly enabled")
	}
	hash := strings.Split(target.Portrait, "/")
	asset := hash[len(hash)-1]
	if _, e = db.PublishedPackageMedia(ctx, imported.Digest, asset); !errors.Is(e, store.ErrNotFound) {
		t.Fatal("draft media visible", e)
	}
	if _, e = db.PublishedPackage(ctx, baseline, imported.Digest); !errors.Is(e, store.ErrNotFound) {
		t.Fatal("draft ZIP visible", e)
	}
	enabled, e := db.SaveCatalogItem(ctx, owner.ID, res.Draft.Revision, "salon-characters", c.ID, json.RawMessage(`{"enabled":true}`), false, "允许新局选将")
	if e != nil {
		t.Fatal(e)
	}
	pub, e := db.PublishCatalog(ctx, owner.ID, enabled.Revision, "正式发布")
	if e != nil {
		t.Fatal(e)
	}
	live, e := db.CatalogRelease(ctx, pub.BaseReleaseID)
	if e != nil || len(live.SalonCharacters) != len(original.SalonCharacters)+1 || !*live.SalonCharacters[len(original.SalonCharacters)].Enabled {
		t.Fatal("published roster incorrect", e)
	}
	rooms := online.New(db, 4, 8, slog.New(slog.NewTextHandler(io.Discard, nil)))
	defer rooms.Close()
	player, e := db.CreateUser(ctx, "pack_table_one", "玩家一", "test-hash", "player")
	if e != nil {
		t.Fatal(e)
	}
	firstRoom, e := rooms.Create(ctx, player, game.RandomID(), online.CreateOptions{SalonRules: true, Mode: "identity5"})
	if e != nil || firstRoom.CatalogID != live.ID || len(firstRoom.Characters) != len(original.SalonCharacters)+1 {
		t.Fatal("new room ignored its active published catalog", e)
	}
	affiliations := map[string]string{}
	for _, ch := range firstRoom.SalonCharacters {
		affiliations[ch.ID] = ch.Faction
	}
	if affiliations["xixi"] != "9-313" || affiliations["majin"] != "9-314" ||
		affiliations["yuge"] != "9-314" || affiliations["gaoyu_haosi"] != "9-314" || affiliations["zhang"] != "国民党" {
		t.Fatal("published room lost the new character or faction")
	}
	b, e := db.PublishedPackage(ctx, live.ID, imported.Digest)
	if e != nil || !bytes.Equal(b, archive) {
		t.Fatal("release ZIP changed", e)
	}
	if _, e = db.PublishedPackageMedia(ctx, imported.Digest, asset); e != nil {
		t.Fatal(e)
	}
	export, e := db.ExportDraftCharacterPackage(ctx, owner.ID, c.ID, true)
	if e != nil {
		t.Fatal(e)
	}
	if _, e = characterpkg.DecodeV2(export); e != nil {
		t.Fatal(e)
	}
	disabled, e := db.SaveCatalogItem(ctx, owner.ID, pub.Revision, "salon-characters", c.ID, json.RawMessage(`{"enabled":false}`), false, "停用新局角色")
	if e != nil {
		t.Fatal(e)
	}
	next, e := db.PublishCatalog(ctx, owner.ID, disabled.Revision, "停用目录")
	if e != nil {
		t.Fatal(e)
	}
	secondPlayer, e := db.CreateUser(ctx, "pack_table_two", "玩家二", "test-hash", "player")
	if e != nil {
		t.Fatal(e)
	}
	secondRoom, e := rooms.Create(ctx, secondPlayer, game.RandomID(), online.CreateOptions{SalonRules: true, Mode: "landlord3"})
	if e != nil || secondRoom.CatalogID != next.BaseReleaseID || len(secondRoom.Characters) != len(original.SalonCharacters) {
		t.Fatal("role still in a new room after disable", e)
	}
	originalRoom, e := rooms.Room(ctx, firstRoom.Code, player.ID)
	if e != nil || originalRoom.CatalogID != live.ID || len(originalRoom.Characters) != len(original.SalonCharacters)+1 {
		t.Fatal("existing account room's roster changed", e)
	}
	locked, e := db.CatalogRelease(ctx, live.ID)
	if e != nil || !*locked.SalonCharacters[len(original.SalonCharacters)].Enabled {
		t.Fatal("previous release changed", e)
	}
	restore, e := db.RollbackCatalog(ctx, owner.ID, next.Revision, baseline, "恢复原有角色")
	if e != nil || len(restore.Document.SalonCharacters) != len(original.SalonCharacters) {
		t.Fatal("rollback failed", e)
	}
	if _, e = db.PublishedPackageMedia(ctx, imported.Digest, asset); e != nil {
		t.Fatal("historical media lost after rollback", e)
	}
	// After rollback the same immutable package can be imported into the draft again.
	again, e := db.ImportCharacterPackage(ctx, owner.ID, restore.Revision, "再次选用角色", "", imported, archive)
	if e != nil || again.Duplicate || len(again.Draft.Document.SalonCharacters) != len(original.SalonCharacters)+1 {
		t.Fatal("reimport after rollback failed", e)
	}

	// A truncated upgrade stays fail-closed and never advances the live pointer.
	file := filepath.Join(staged, old.PackageRef.ID+"-"+old.PackageRef.Version+".mrs-character.zip")
	if e = os.WriteFile(file, []byte("incomplete"), 0600); e != nil && !errors.Is(e, fs.ErrPermission) {
		t.Fatal(e)
	}
	if e = db.SeedOfficialCatalog(ctx); e == nil {
		t.Fatal("bad upgrade accepted")
	}
	_, still, _ := db.Catalog(ctx)
	if still != baseline {
		t.Fatal("failed upgrade selected a partial release")
	}
}

func stageOfficialPacks(t *testing.T, db *store.Store) string {
	t.Helper()
	db.AppRoot = t.TempDir()
	db.CharacterPackageDir = filepath.Join(db.AppRoot, "data", "packages")
	db.StaticAssetRoot = filepath.Join(db.AppRoot, "current", "web")
	staged := filepath.Join(db.AppRoot, "current", "character-packages")
	if e := os.MkdirAll(staged, 0755); e != nil {
		t.Fatal(e)
	}
	dist := filepath.Join("..", "..", "..", "public", "assets", "packages")
	entries, e := os.ReadDir(dist)
	if e != nil {
		t.Fatal("build official package distribution first", e)
	}
	for _, file := range entries {
		if file.IsDir() {
			continue
		}
		b, e := os.ReadFile(filepath.Join(dist, file.Name()))
		if e != nil {
			t.Fatal(e)
		}
		if e = os.WriteFile(filepath.Join(staged, file.Name()), b, 0600); e != nil {
			t.Fatal(e)
		}
	}
	return staged
}

func TestBareHostAndFirstFormalPackage(t *testing.T) {
	db := testutil.Database(t)
	ctx := context.Background()
	db.AppRoot = t.TempDir()
	db.StaticAssetRoot = filepath.Join(db.AppRoot, "current", "web")
	db.CharacterPackageDir = filepath.Join(db.AppRoot, "data", "private")
	if err := db.ImportCatalog(ctx, seed.Catalog); err != nil {
		t.Fatal(err)
	}
	if err := db.SeedOfficialCatalog(ctx); err != nil {
		t.Fatal(err)
	}
	_, id, e := db.Catalog(ctx)
	if e != nil {
		t.Fatal(e)
	}
	d, e := db.CatalogRelease(ctx, id)
	if e != nil || d.SalonCharacters == nil || len(d.SalonCharacters) != 0 {
		t.Fatal("bare host did not preserve an explicitly empty roster", e)
	}
	admin, e := db.InitializeAdministrator(ctx, "empty_owner", "作者", "unused-test-hash")
	if e != nil {
		t.Fatal(e)
	}
	draft, e := db.CatalogDraft(ctx, admin.ID)
	if e != nil || len(draft.Document.SalonCharacters) != 0 || draft.HasChanges {
		t.Fatal("bare host package manager unavailable", e)
	}
	indexBytes, e := os.ReadFile(filepath.Join("..", "..", "..", "public", "assets", "packages", "index.json"))
	if e != nil {
		t.Fatal(e)
	}
	var index content.PackageIndex
	if e = json.Unmarshal(indexBytes, &index); e != nil {
		t.Fatal(e)
	}
	archive, e := os.ReadFile(filepath.Join("..", "..", "..", "public", "assets", "packages", index.Packages[0].Filename))
	if e != nil {
		t.Fatal(e)
	}
	pack, e := characterpkg.Read(archive, characterpkg.V2EngineCapabilities, characterpkg.V2UICapabilities)
	if e != nil {
		t.Fatal(e)
	}
	imported, e := db.ImportCharacterPackage(ctx, admin.ID, draft.Revision, "首个角色", "", pack, archive)
	if e != nil {
		t.Fatal(e)
	}
	enabled, e := db.SaveCatalogItem(ctx, admin.ID, imported.Draft.Revision, "salon-characters", pack.Character.ID, json.RawMessage(`{"enabled":true}`), false, "开放角色")
	if e != nil {
		t.Fatal(e)
	}
	pub, e := db.PublishCatalog(ctx, admin.ID, enabled.Revision, "首次发布")
	if e != nil || len(pub.Document.SalonCharacters) != 1 {
		t.Fatal("first package failed", e)
	}
	if e = db.SeedOfficialCatalog(ctx); e != nil {
		t.Fatal(e)
	}
	_, again, _ := db.Catalog(ctx)
	if again != pub.BaseReleaseID {
		t.Fatal("bare host seed overwrote custom roster")
	}
}
func TestOldCustomCatalogSurvivesTwoOfficialUpgrades(t *testing.T) {
	db := testutil.Database(t)
	ctx := context.Background()
	stageOfficialPacks(t, db)
	if e := db.ImportCatalog(ctx, seed.Catalog); e != nil {
		t.Fatal(e)
	}
	legacy := content.Templates()
	legacy.ID = "content-v17-custom"
	legacy.Characters[0].Name = "服主旧版角色名"
	raw, _ := json.Marshal(legacy)
	if _, e := db.Pool.Exec(ctx, "INSERT INTO catalog_releases(id,checksum,document) VALUES($1,$2,$3)", legacy.ID, characterpkg.Digest(raw), raw); e != nil {
		t.Fatal(e)
	}
	if _, e := db.Pool.Exec(ctx, "UPDATE catalog_current SET release_id=$1", legacy.ID); e != nil {
		t.Fatal(e)
	}
	if _, e := db.Pool.Exec(ctx, "INSERT INTO catalog_public_releases(release_id) VALUES($1)", legacy.ID); e != nil {
		t.Fatal(e)
	}
	var expected string
	for i := 0; i < 2; i++ {
		if e := db.SeedOfficialCatalog(ctx); e != nil {
			t.Fatal(e)
		}
		_, current, e := db.Catalog(ctx)
		if e != nil {
			t.Fatal(e)
		}
		if i == 1 && current != expected {
			t.Fatal("second upgrade moved active pointer")
		}
		expected = current
		d, e := db.CatalogRelease(ctx, current)
		if e != nil || len(d.SalonCharacters) != 21 || d.Characters[0].Name != legacy.Characters[0].Name {
			t.Fatal("lost prior administrator choices", e)
		}
	}
	var intact bool
	if e := db.Pool.QueryRow(ctx, "SELECT document=$1::jsonb FROM catalog_releases WHERE id=$2", raw, legacy.ID).Scan(&intact); e != nil || !intact {
		t.Fatal("prior immutable release changed", e)
	}
}

func TestIndependentSkinUpgradeAndRemoval(t *testing.T) {
	db := testutil.Database(t)
	ctx := context.Background()
	staged := stageOfficialPacks(t, db)
	if e := db.ImportCatalog(ctx, seed.Catalog); e != nil {
		t.Fatal(e)
	}
	if e := db.SeedOfficialCatalog(ctx); e != nil {
		t.Fatal(e)
	}
	_, first, _ := db.Catalog(ctx)
	candidate := filepath.Join(db.AppRoot, "releases", "next")
	if e := os.MkdirAll(candidate, 0755); e != nil {
		t.Fatal(e)
	}
	newStage := filepath.Join(candidate, "character-packages")
	if e := os.CopyFS(newStage, os.DirFS(staged)); e != nil {
		t.Fatal(e)
	}
	db.DistributionRoot = candidate
	staged = newStage
	raw, e := os.ReadFile(filepath.Join(staged, "index.json"))
	if e != nil {
		t.Fatal(e)
	}
	var index content.PackageIndex
	if e = json.Unmarshal(raw, &index); e != nil {
		t.Fatal(e)
	}
	files := map[string][]byte{}
	dir := os.DirFS(filepath.Join("..", "..", "..", "content", "skins", "lanping-stage"))
	e = fs.WalkDir(dir, ".", func(n string, entry fs.DirEntry, e error) error {
		if e != nil || entry.IsDir() {
			return e
		}
		b, e := fs.ReadFile(dir, n)
		files[n] = b
		return e
	})
	if e != nil {
		t.Fatal(e)
	}
	var manifest characterpkg.Manifest
	var skin content.Skin
	if e = json.Unmarshal(files["manifest.json"], &manifest); e != nil {
		t.Fatal(e)
	}
	if e = json.Unmarshal(files["skin.json"], &skin); e != nil {
		t.Fatal(e)
	}
	manifest.Version = "1.1.0"
	skin.Name = "舞台旧影·新装"
	files["skin.json"], _ = json.Marshal(skin)
	files["manifest.json"], _ = json.Marshal(manifest)
	archive, e := characterpkg.Zip(files, true)
	if e != nil {
		t.Fatal(e)
	}
	file := manifest.PackageID + "-" + manifest.Version + ".mrs-skin.zip"
	hash := characterpkg.Digest(archive)
	for i := range index.Packages {
		if index.Packages[i].ID == manifest.PackageID {
			index.Packages[i].Version = manifest.Version
			index.Packages[i].Filename = file
			index.Packages[i].SHA256 = hash
		}
	}
	raw, _ = json.Marshal(index)
	if e = os.WriteFile(filepath.Join(staged, file), archive, 0600); e != nil {
		t.Fatal(e)
	}
	if e = os.WriteFile(filepath.Join(staged, "index.json"), raw, 0600); e != nil {
		t.Fatal(e)
	}
	if e = db.SeedOfficialCatalog(ctx); e != nil {
		t.Fatal(e)
	}
	_, second, _ := db.Catalog(ctx)
	if first == second {
		t.Fatal("skin update did not create new release")
	}
	old, e := db.CatalogRelease(ctx, first)
	if e != nil {
		t.Fatal(e)
	}
	fresh, e := db.CatalogRelease(ctx, second)
	if e != nil {
		t.Fatal(e)
	}
	if content.RulesDigest(old.SalonCharacters) != content.RulesDigest(fresh.SalonCharacters) {
		t.Fatal("independent skin update changed rules")
	}
	admin, e := db.InitializeAdministrator(ctx, "skin_author", "作者", "test-hash")
	if e != nil {
		t.Fatal(e)
	}
	draft, e := db.CatalogDraft(ctx, admin.ID)
	if e != nil {
		t.Fatal(e)
	}
	removed, e := db.SaveCatalogItem(ctx, admin.ID, draft.Revision, "salon-characters", "lanping", json.RawMessage(`{"removeSkin":"stage"}`), false, "移除独立皮肤")
	if e != nil {
		t.Fatal(e)
	}
	if _, e = db.SaveCatalogItem(ctx, admin.ID, removed.Revision, "salon-characters", "lanping", json.RawMessage(`{"removeSkin":"default"}`), false, "检验默认皮肤"); !errors.Is(e, store.ErrInvalid) {
		t.Fatal("removed default character skin", e)
	}
	release, e := db.PublishCatalog(ctx, admin.ID, removed.Revision, "发布皮肤选择")
	if e != nil {
		t.Fatal(e)
	}
	for _, c := range release.Document.SalonCharacters {
		if c.ID == "lanping" && len(c.Skins) != 1 {
			t.Fatal("removed skin still offered")
		}
	}
	if _, e = db.PublishedPackage(ctx, release.BaseReleaseID, hash); !errors.Is(e, store.ErrNotFound) {
		t.Fatal("removed skin listed for new release", e)
	}
	if _, e = db.PublishedPackage(ctx, second, hash); e != nil {
		t.Fatal("old room skin lost", e)
	}
}
