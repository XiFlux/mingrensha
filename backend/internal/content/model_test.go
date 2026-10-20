package content

import (
	"bytes"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"testing"
)

func TestBaselineAndBehaviorValidation(t *testing.T) {
	d := Templates()
	if err := Validate(d, true); err != nil {
		t.Fatal("baseline rejected", err)
	}
	card := d.Cards[0]
	card.ID = "custom_sha"
	d.Cards = append(d.Cards, card)
	d.Decks["basic"] = append(d.Decks["basic"], DeckCard{ID: "custom_instance", Kind: card.ID, Suit: "heart", Rank: 1})
	if err := Validate(d, true); err != nil {
		t.Fatal("reused behavior rejected", err)
	}
	d.Cards[len(d.Cards)-1].BehaviorKey = "execute_script"
	if Validate(d, false) == nil {
		t.Fatal("accepted unknown behavior")
	}
	d = Templates()
	d.Cards[0].Artwork.Path = "https://evil.test/tracker.png"
	if Validate(d, false) == nil {
		t.Fatal("accepted remote artwork")
	}
	d = Templates()
	d.Characters[0].HP = 11
	if Validate(d, false) == nil {
		t.Fatal("accepted excessive health")
	}
	d = Templates()
	d.Decks["basic"][0].Kind = "missing"
	if Validate(d, false) == nil {
		t.Fatal("accepted broken card reference")
	}
	d = Templates()
	d.Cards[0].Enabled = false
	if err := Validate(d, false); err != nil {
		t.Fatal("cannot save intermediate disabled draft", err)
	}
	if Validate(d, true) == nil {
		t.Fatal("published disabled deck entry")
	}
	d = Templates()
	d.Cards[0].Artwork.Path = "/api/v1/assets/" + string(bytes.Repeat([]byte("a"), 64))
	if len(Assets(d)) != 1 {
		t.Fatal("asset references not collected")
	}
}
func TestImageNormalizationAndBounds(t *testing.T) {
	im := image.NewNRGBA(image.Rect(0, 0, 768, 1024))
	im.Set(0, 0, color.NRGBA{R: 200, A: 255})
	var input bytes.Buffer
	if err := png.Encode(&input, im); err != nil {
		t.Fatal(err)
	}
	data := append(input.Bytes(), []byte("hidden-payload")...)
	a, err := Normalize(data)
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(a.Data, []byte("hidden-payload")) || a.Width != 768 || a.Height != 1024 {
		t.Fatal("normalization failed")
	}
	cfg, err := jpeg.DecodeConfig(bytes.NewReader(a.Thumbnail))
	if err != nil || cfg.Width > 512 || cfg.Height > 512 {
		t.Fatal("thumbnail invalid", err)
	}
	again, err := Normalize(input.Bytes())
	if err != nil || again.ID != a.ID {
		t.Fatal("content deduplication not stable")
	}
	if _, err = Normalize([]byte(`<svg xmlns="http://www.w3.org/2000/svg"/>`)); err == nil {
		t.Fatal("SVG accepted")
	}
	var tiny bytes.Buffer
	_ = png.Encode(&tiny, image.NewRGBA(image.Rect(0, 0, 1, 1)))
	if _, err = Normalize(tiny.Bytes()); err == nil {
		t.Fatal("tiny image accepted")
	}
	var huge bytes.Buffer
	_ = png.Encode(&huge, image.NewGray(image.Rect(0, 0, 4097, 32)))
	if _, err = Normalize(huge.Bytes()); err == nil {
		t.Fatal("oversized dimensions accepted")
	}
	if _, err = Normalize(make([]byte, MaxUpload+1)); err == nil {
		t.Fatal("oversized upload accepted")
	}
}
