package store_test

import (
	"context"
	"encoding/json"
	"errors"
	"testing"

	"mingrensha/backend/internal/basepack"
	"mingrensha/backend/internal/content"
	"mingrensha/backend/internal/store"
)

func TestWorkbenchMigrationAcrossReleases(t *testing.T) {
	db, actor := packageStore(t)
	ctx := context.Background()
	draft, err := db.CatalogDraft(ctx, actor)
	if err != nil {
		t.Fatal(err)
	}
	baseline := draft.BaseReleaseID
	if _, rows, err := db.MigrationPreview(ctx, actor, ""); err != nil || len(rows) != 0 {
		t.Fatal(rows, err)
	}
	card := draft.Document.Cards[0]
	card.Name = "历史自定义杀"
	raw, _ := json.Marshal(card)
	draft, err = db.SaveCatalogItem(ctx, actor, draft.Revision, "cards", card.ID, raw, false, "旧卡表编辑")
	if err != nil {
		t.Fatal(err)
	}
	oldDeck := draft.Document.Decks["basic"]
	draft, err = db.SaveDeck(ctx, actor, draft.Revision, "basic", oldDeck[:len(oldDeck)-1], "自定义牌堆")
	if err != nil {
		t.Fatal(err)
	}
	historical, err := db.PublishCatalog(ctx, actor, draft.Revision, "旧版发布")
	if err != nil {
		t.Fatal(err)
	}
	draft, err = db.RollbackCatalog(ctx, actor, historical.Revision, baseline, "恢复基准")
	if err != nil {
		t.Fatal(err)
	}
	rev, rows, err := db.MigrationPreview(ctx, actor, historical.BaseReleaseID)
	if err != nil || len(rows) != 2 {
		t.Fatalf("revision %d entries %+v: %v", rev, rows, err)
	}
	keys := []string{"card/" + card.ID + "/name", "deck/basic"}
	if _, err = db.ApplyMigration(ctx, actor, rev, "混入未知键", historical.BaseReleaseID, append(keys, "bad")); !errors.Is(err, store.ErrInvalid) {
		t.Fatal(err)
	}
	current, err := db.CatalogDraft(ctx, actor)
	if err != nil || current.Revision != rev || current.HasChanges {
		t.Fatal("invalid patch changed draft", err)
	}
	results := make(chan error, 2)
	for i := 0; i < 2; i++ {
		go func() {
			_, e := db.ApplyMigration(ctx, actor, rev, "迁移所选", historical.BaseReleaseID, keys)
			results <- e
		}()
	}
	successes := 0
	conflicts := 0
	for i := 0; i < 2; i++ {
		switch e := <-results; {
		case e == nil:
			successes++
		case errors.Is(e, store.ErrConflict):
			conflicts++
		default:
			t.Fatal(e)
		}
	}
	if successes != 1 || conflicts != 1 {
		t.Fatal(successes, conflicts)
	}
	draft, err = db.CatalogDraft(ctx, actor)
	if err != nil {
		t.Fatal(err)
	}
	type pack struct {
		Cards   map[string]content.Card
		Decks   map[string][]content.DeckCard
		Effects map[string]json.RawMessage
	}
	load := func(raw json.RawMessage) pack {
		var p pack
		if e := json.Unmarshal(basepack.Freeze(raw), &p); e != nil {
			t.Fatal(e)
		}
		return p
	}
	def := load(draft.Document.BaseRules)
	if def.Cards[card.ID].Name != card.Name || def.Cards["wuxie"].Name == "" || len(def.Effects) != len(def.Cards) || len(def.Decks["basic"]) != len(oldDeck) || len(def.Decks["legacy_basic"]) != len(oldDeck)-1 {
		t.Fatal("wrong migrated fields or shadowed formal data")
	}
	if _, again, e := db.MigrationPreview(ctx, actor, historical.BaseReleaseID); e != nil || len(again) != 0 {
		t.Fatal("not idempotent", again, e)
	}
	pub, err := db.PublishCatalog(ctx, actor, draft.Revision, "正式配置发布")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = db.RollbackCatalog(ctx, actor, pub.Revision, baseline, "回滚"); err != nil {
		t.Fatal(err)
	}
	saved, err := db.CatalogRelease(ctx, pub.BaseReleaseID)
	if err != nil || load(saved.BaseRules).Cards[card.ID].Name != card.Name {
		t.Fatal("immutable published release lost", err)
	}
}
