package store_test

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"

	"mingrensha/backend/internal/content"
	"mingrensha/backend/internal/localgame/current"
	"mingrensha/backend/internal/store"
	"mingrensha/backend/internal/testutil"
	"mingrensha/backend/seed"
)

// Exercise the same edit/store route used by the form, then play the new
// physical card through both runtime entry points, with and without a counter.
func TestFormalNewDrawCard(t *testing.T) {
	ctx := context.Background()
	db := testutil.Database(t)
	stageOfficialPacks(t, db)
	must := func(e error) {
		t.Helper()
		if e != nil {
			t.Fatal(e)
		}
	}
	must(db.ImportCatalog(ctx, seed.Catalog))
	must(db.SeedOfficialCatalog(ctx))
	admin, e := db.InitializeAdministrator(ctx, "draw_editor", "测试编辑", "test-hash")
	must(e)
	d, e := db.CatalogDraft(ctx, admin.ID)
	must(e)
	var base struct {
		Cards map[string]map[string]any
		Decks map[string][]content.DeckCard
	}
	must(json.Unmarshal(d.Document.BaseRules, &base))
	card := base.Cards["wuzhong"]
	card["kind"], card["name"] = "port_news", "港口来信"
	edit := func(from string) []byte {
		b, e := json.Marshal(map[string]any{"copyFrom": from, "card": card, "effect": map[string]any{"use": "draw", "amount": 3}})
		must(e)
		return b
	}
	if _, e = db.SaveFormalRules(ctx, admin.ID, d.Revision, "cards", "port_news", edit("wuxie"), "非法模板"); !errors.Is(e, store.ErrInvalid) {
		t.Fatal("accepted a host-specific template", e)
	}
	d, e = db.SaveFormalRules(ctx, admin.ID, d.Revision, "cards", "port_news", edit("wuzhong"), "复制摸牌锦囊")
	must(e)
	if _, e = db.SaveFormalRules(ctx, admin.ID, d.Revision, "cards", "port_news", edit("wuzhong"), "重复标识"); !errors.Is(e, store.ErrConflict) {
		t.Fatal("overwrote custom card", e)
	}
	cards := append(base.Decks["junzheng"], content.DeckCard{ID: "port_news_one", Kind: "port_news", Suit: "diamond", Rank: 7})
	deck, e := json.Marshal(map[string]any{"hand": 4, "deck": "copy_trial", "createDeck": true, "cards": cards})
	must(e)
	d, e = db.SaveFormalRules(ctx, admin.ID, d.Revision, "modes", "landlord3", deck, "新牌加入斗地主")
	must(e)
	published, e := db.PublishCatalog(ctx, admin.ID, d.Revision, "发布新锦囊")
	must(e)
	release, e := db.CatalogRelease(ctx, published.BaseReleaseID)
	must(e)
	for _, platform := range []string{"online", "local"} {
		for _, kind := range []string{"port_news", "wuzhong"} {
			for _, counter := range []bool{false, true} {
				hands := [][]string{{kind}, {}, {}}
				want := 2
				name := "无中生有"
				if kind == "port_news" {
					want = 3
					name = "港口来信"
				}
				if counter {
					hands[1] = []string{"wuxie"}
					want = 0
				}
				cfg := current.TrialConfig{Mode: "landlord3", Platform: platform, Seed: 117, Characters: []string{"zhang", "daili", "lanping"}, Play: &current.TrialPlay{Hands: hands}}
				result, e := current.RunDraftTrial(ctx, release, cfg)
				must(e)
				if len(result.Players[0].Hand) != want || result.Phase != "play" || !strings.Contains(strings.Join(result.Log, "\n"), "【"+name+"】") {
					t.Fatalf("%s kind=%s counter=%v: wanted %d, got %d; log %v", platform, kind, counter, want, len(result.Players[0].Hand), result.Log)
				}
			}
		}
	}
}

func TestFormalWorkbenchPublishesExecutablePeachAttack(t *testing.T) {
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
	admin, err := db.InitializeAdministrator(ctx, "effect_editor", "测试编辑", "test-hash")
	must(err)
	draft, err := db.CatalogDraft(ctx, admin.ID)
	must(err)
	var base struct{ Cards map[string]map[string]any }
	must(json.Unmarshal(draft.Document.BaseRules, &base))
	card := base.Cards["tao"]
	for _, use := range []string{"attack", "counter"} {
		input, e := json.Marshal(map[string]any{"card": card, "effect": map[string]any{"use": use, "amount": 1}})
		must(e)
		if _, e = db.SaveFormalRules(ctx, admin.ID, draft.Revision, "cards", "tao", input, "校验不可执行的结算"); !errors.Is(e, store.ErrInvalid) {
			t.Fatalf("saved an invalid %s effect: %v", use, e)
		}
	}
	card["needsTarget"] = true
	attack, err := json.Marshal(map[string]any{
		"card": card, "effect": map[string]any{"use": "attack", "amount": 1, "needsTarget": true},
	})
	must(err)
	draft, err = db.SaveFormalRules(ctx, admin.ID, draft.Revision, "cards", "tao", attack, "将桃改为攻击")
	must(err)
	published, err := db.PublishCatalog(ctx, admin.ID, draft.Revision, "发布攻击效果")
	must(err)
	doc, err := db.CatalogRelease(ctx, published.BaseReleaseID)
	must(err)
	two := 2
	for _, platform := range []string{"local", "online"} {
		result, e := current.RunDraftTrial(ctx, doc, current.TrialConfig{
			Mode: "landlord3", Platform: platform, Seed: 117, Characters: []string{"daili", "jiang", "lanping"},
			Play: &current.TrialPlay{Hands: [][]string{{"tao"}, {"jiu"}, {}}, Health: []*int{&two}, Targets: []int{1}},
		})
		must(e)
		if result.Phase != "play" || result.Players[0].HP != 2 || result.Players[1].HP != result.Players[1].MaxHP-1 {
			t.Fatalf("%s did not resolve the published attack: %+v", platform, result.Players)
		}
	}
}
