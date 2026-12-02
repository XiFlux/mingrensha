package store_test

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"testing"

	"mingrensha/backend/internal/characterpkg"
	"mingrensha/backend/internal/content"
	"mingrensha/backend/internal/localgame/current"
	"mingrensha/backend/internal/store"
	"mingrensha/backend/internal/testutil"
	"mingrensha/backend/seed"
)

func TestDeriveFormalPackageRoundTrip(t *testing.T) {
	db := testutil.Database(t)
	ctx := context.Background()
	stageOfficialPacks(t, db)
	if err := db.ImportCatalog(ctx, seed.Catalog); err != nil {
		t.Fatal(err)
	}
	if err := db.SeedOfficialCatalog(ctx); err != nil {
		t.Fatal(err)
	}
	admin, err := db.InitializeAdministrator(ctx, "editor_author", "作者", "test-hash")
	if err != nil {
		t.Fatal(err)
	}
	source, err := db.PackageEditor(ctx, admin.ID, "lanping", "")
	if err != nil {
		t.Fatal(err)
	}
	oldRaw, err := db.OriginalCharacterPackage(ctx, "lanping", source.Ref.Version, source.Ref.ID)
	if err != nil {
		t.Fatal(err)
	}
	original, err := characterpkg.DecodeV2(oldRaw)
	if err != nil {
		t.Fatal(err)
	}
	var entry map[string]json.RawMessage
	if err = json.Unmarshal(source.Source.Documents["character.json"], &entry); err != nil {
		t.Fatal(err)
	}
	entry["hp"], entry["maxHp"] = json.RawMessage("4"), json.RawMessage("5")
	changed, _ := json.Marshal(entry)
	first, next := original.Character.Voices[0].Asset, original.Character.Voices[1].Asset
	if bytes.Equal(original.Assets[first].Bytes, original.Assets[next].Bytes) {
		t.Fatal("fixture needs distinct audio")
	}
	edits := characterpkg.SourceEdits{Version: "2.0.1", Documents: map[string]json.RawMessage{"character.json": changed}, Assets: map[string][]byte{first: original.Assets[next].Bytes}}
	result, err := db.DerivePackage(ctx, admin.ID, "lanping", "", source.Revision, source.Ref.Checksum, "调整体力与语音", edits)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = db.DerivePackage(ctx, admin.ID, "lanping", "", source.Revision, source.Ref.Checksum, "旧编辑器", edits); !errors.Is(err, store.ErrConflict) {
		t.Fatal("stale edit accepted", err)
	}
	derived, err := db.OriginalCharacterPackage(ctx, "lanping", "2.0.1", source.Ref.ID)
	if err != nil {
		t.Fatal(err)
	}
	files, err := characterpkg.SourceChanges(oldRaw, derived)
	if err != nil || len(files) != 3 || files["manifest.json"] == "" || files["character.json"] == "" || files[first] == "" {
		t.Fatal("unrelated files changed", files, err)
	}
	exported, err := characterpkg.Read(derived, characterpkg.V2EngineCapabilities, characterpkg.V2UICapabilities)
	if err != nil {
		t.Fatal(err)
	}
	if exported.Manifest.Origin == nil || *exported.Manifest.Origin != source.Ref {
		t.Fatal("missing provenance")
	}
	repeat, err := db.ImportCharacterPackage(ctx, admin.ID, result.Draft.Revision, "重新导入", "lanping", exported, derived)
	if err != nil || !repeat.Duplicate || repeat.Draft.Revision != result.Draft.Revision {
		t.Fatal("failed immutable round trip", err)
	}
	if _, err = db.PublishedPackage(ctx, result.Draft.BaseReleaseID, result.Package.Digest); !errors.Is(err, store.ErrNotFound) {
		t.Fatal("unpublished download", err)
	}
	// A separate skin remains its own package, with the same dependency.
	skin, err := db.PackageEditor(ctx, admin.ID, "lanping", "stage")
	if err != nil {
		t.Fatal(err)
	}
	var skinData map[string]json.RawMessage
	if err = json.Unmarshal(skin.Source.Documents["skin.json"], &skinData); err != nil {
		t.Fatal(err)
	}
	skinData["name"] = json.RawMessage(`"舞台新影"`)
	skinJSON, _ := json.Marshal(skinData)
	skinEdit := characterpkg.SourceEdits{Version: "1.0.1", Documents: map[string]json.RawMessage{"skin.json": skinJSON}}
	res, err := db.DerivePackage(ctx, admin.ID, "lanping", "stage", skin.Revision, skin.Ref.Checksum, "更新独立皮肤", skinEdit)
	if err != nil {
		t.Fatal(err)
	}
	pub, err := db.PublishCatalog(ctx, admin.ID, res.Draft.Revision, "发布演练")
	if err != nil {
		t.Fatal(err)
	}
	old, err := db.PublishedPackage(ctx, result.Draft.BaseReleaseID, source.Ref.Checksum)
	if err != nil || !bytes.Equal(old, oldRaw) {
		t.Fatal("old room lost source", err)
	}
	media, err := db.PublishedPackageMedia(ctx, result.Package.Digest, characterpkg.Digest(original.Assets[next].Bytes))
	if err != nil || !bytes.Equal(media.Bytes, original.Assets[next].Bytes) {
		t.Fatal("published replacement not retrievable", err)
	}
	roster, _ := json.Marshal(pub.Document.SalonCharacters)
	ids := []string{"caiyp", "daili", "lanping"}
	match, err := current.NewMatchWithCatalog("landlord3", 31, ids, nil, []int{0, 1, 2}, roster, pub.Document.BaseRules)
	if err != nil {
		t.Fatal(err)
	}
	catalog, err := current.NewCatalog(roster)
	if err != nil {
		t.Fatal(err)
	}
	conf, _ := json.Marshal(map[string]any{"chars": ids, "mode": "landlord3", "seed": 31, "humanSeat": 1, "humanIds": []int{0, 1, 2}})
	state, err := catalog.Call("createGame", []json.RawMessage{conf})
	if err != nil {
		t.Fatal(err)
	}
	var local struct {
		Players []struct {
			HP, MaxHP int
			CharID    string
		}
	}
	if err = json.Unmarshal(state, &local); err != nil {
		t.Fatal(err)
	}
	if len(local.Players) != 3 || local.Players[2].CharID != "lanping" || local.Players[2].HP != 4 || local.Players[2].MaxHP != 5 || match.Player(2, "hp") != 4. || match.Player(2, "maxHp") != 5. {
		t.Fatalf("local and online game HP diverged: %+v; online %v/%v", local.Players, match.Player(2, "hp"), match.Player(2, "maxHp"))
	}
	for _, c := range pub.Document.SalonCharacters {
		if c.ID == "lanping" {
			if len(c.Skins) != 2 || c.PackageRef.Checksum != result.Package.Digest {
				t.Fatal("lost provider or overlay")
			}
			for _, s := range c.Skins {
				if s.ID == "stage" && (s.Name != "舞台新影" || s.PackageRef.Checksum != res.Package.Digest || s.Dependencies[source.Ref.ID] == "") {
					t.Fatal("standalone skin dependency lost")
				}
			}
		}
	}
	if err = content.ValidateSalonPackages(pub.Document.SalonCharacters, pub.Document.BaseRules); err != nil {
		t.Fatal(err)
	}
}
