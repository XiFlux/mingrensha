package store_test

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"image"
	"image/png"
	"io"
	"log/slog"
	"reflect"
	"testing"

	"mingrensha/backend/internal/content"
	"mingrensha/backend/internal/game"
	"mingrensha/backend/internal/localgame/current"
	"mingrensha/backend/internal/online"
	"mingrensha/backend/internal/store"
	"mingrensha/backend/internal/testutil"
	"mingrensha/backend/seed"
)

func TestFormalWorkbenchPublishAndRollback(t *testing.T) {
	ctx := context.Background()
	db := testutil.Database(t)
	stageOfficialPacks(t, db)
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	must(db.ImportCatalog(ctx, seed.Catalog))
	must(db.SeedOfficialCatalog(ctx))
	admin, err := db.InitializeAdministrator(ctx, "rules_editor", "服主", "test-hash")
	must(err)
	d, err := db.CatalogDraft(ctx, admin.ID)
	must(err)
	baseline := d.BaseReleaseID
	oldDocument := d.Document
	rooms := online.New(db, 4, 8, slog.New(slog.NewTextHandler(io.Discard, nil)))
	defer rooms.Close()
	player, err := db.CreateUser(ctx, "old_deck_seat", "旧桌", "test-hash", "player")
	must(err)
	oldRoom, err := rooms.Create(ctx, player, game.RandomID(), online.CreateOptions{SalonRules: true, Mode: "landlord3"})
	must(err)

	var rules struct {
		Decks   map[string][]content.DeckCard
		Cards   map[string]map[string]any
		Effects map[string]json.RawMessage
	}
	must(json.Unmarshal(d.Document.BaseRules, &rules))
	oldDeck := rules.Decks["junzheng"]
	extra := content.DeckCard{ID: "copy_wuxie", Kind: "wuxie", Suit: "heart", Rank: 13}
	newDeck := append(append([]content.DeckCard(nil), oldDeck...), extra)
	modeEdit, err := json.Marshal(map[string]any{"hand": 4, "deck": "landlord_deck", "createDeck": true, "cards": newDeck})
	must(err)
	beforeRevision := d.Revision
	d, err = db.SaveFormalRules(ctx, admin.ID, d.Revision, "modes", "landlord3", modeEdit, "斗地主增加红桃K无懈")
	must(err)
	if _, err = db.SaveFormalRules(ctx, admin.ID, beforeRevision, "modes", "landlord3", modeEdit, "过期"); !errors.Is(err, store.ErrConflict) {
		t.Fatal("stale draft accepted", err)
	}
	if _, err = db.SaveFormalRules(ctx, admin.ID, d.Revision, "modes", "identity5", modeEdit, "重复牌堆 ID"); !errors.Is(err, store.ErrConflict) {
		t.Fatal("collision overwrote existing deck", err)
	}
	if _, err = db.SaveFormalRules(ctx, player.ID, d.Revision, "modes", "landlord3", modeEdit, "无权限"); !errors.Is(err, store.ErrForbidden) {
		t.Fatal("unauthorized editor", err)
	}

	var source bytes.Buffer
	must(png.Encode(&source, image.NewRGBA(image.Rect(0, 0, 32, 32))))
	normalized, err := content.Normalize(source.Bytes())
	must(err)
	upload, err := db.AddAsset(ctx, admin.ID, normalized)
	must(err)
	card := rules.Cards["wuxie"]
	card["name"] = "无懈·测试"
	card["voices"] = map[string]string{"male": "assets/audio/missing-workbench.ogg"}
	badMedia, err := json.Marshal(map[string]any{"card": card, "effect": rules.Effects["wuxie"]})
	must(err)
	if _, err = db.SaveFormalRules(ctx, admin.ID, d.Revision, "cards", "wuxie", badMedia, "缺失音频"); !errors.Is(err, store.ErrInvalid) {
		t.Fatal("missing media accepted", err)
	}
	card["voices"] = map[string]string{"male": "/assets/audio/voices/male/wuxie.ogg"}
	card["artwork"] = map[string]string{"path": "/api/v1/assets/" + upload.ID}
	cardEdit, err := json.Marshal(map[string]any{"card": card, "effect": rules.Effects["wuxie"]})
	must(err)
	d, err = db.SaveFormalRules(ctx, admin.ID, d.Revision, "cards", "wuxie", cardEdit, "关联牌面")
	must(err)
	if err = db.DeleteAsset(ctx, admin.ID, upload.ID, "仍在草稿中"); !errors.Is(err, store.ErrReferenced) {
		t.Fatal("removed draft art", err)
	}
	if !reflect.DeepEqual(oldDocument.Cards, d.Document.Cards) || !reflect.DeepEqual(oldDocument.Decks, d.Document.Decks) {
		t.Fatal("formal edits changed compatibility tables")
	}

	trial := func(doc content.Document, mode, platform string) current.TrialResult {
		t.Helper()
		r, e := current.RunDraftTrial(ctx, doc, current.TrialConfig{Mode: mode, Platform: platform, Seed: 117})
		must(e)
		return r
	}
	opened := trial(d.Document, "landlord3", "local")
	oldLandlord := trial(oldDocument, "landlord3", "local")
	if len(opened.Deck) != len(oldLandlord.Deck)+1 {
		t.Fatal("landlord deck change did not reach opening")
	}
	pub, err := db.PublishCatalog(ctx, admin.ID, d.Revision, "发布斗地主牌堆")
	must(err)
	doc, err := db.CatalogRelease(ctx, pub.BaseReleaseID)
	must(err)
	if !reflect.DeepEqual(opened.Deck, trial(doc, "landlord3", "online").Deck) {
		t.Fatal("published network opening order differs from local draft")
	}
	if !reflect.DeepEqual(trial(doc, "identity5", "online").Deck, trial(oldDocument, "identity5", "online").Deck) {
		t.Fatal("shared identity deck mutated")
	}
	reopened, err := rooms.Room(ctx, oldRoom.Code, player.ID)
	must(err)
	if reopened.CatalogID != baseline {
		t.Fatal("existing room followed new publication")
	}
	nextPlayer, err := db.CreateUser(ctx, "new_deck_seat", "新桌", "test-hash", "player")
	must(err)
	newRoom, err := rooms.Create(ctx, nextPlayer, game.RandomID(), online.CreateOptions{SalonRules: true, Mode: "landlord3"})
	must(err)
	if newRoom.CatalogID != doc.ID {
		t.Fatal("new room missed active publication")
	}
	restored, err := db.RollbackCatalog(ctx, admin.ID, pub.Revision, baseline, "回滚斗地主牌堆")
	must(err)
	if !reflect.DeepEqual(oldLandlord.Deck, trial(restored.Document, "landlord3", "local").Deck) {
		t.Fatal("rollback changed original deck order")
	}
	retained, err := db.Asset(ctx, upload.ID)
	must(err)
	if !retained.Published {
		t.Fatal("historical release lost its artwork")
	}
}
