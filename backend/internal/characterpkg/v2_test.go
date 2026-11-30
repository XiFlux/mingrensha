package characterpkg_test

import (
	"encoding/json"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"strings"
	"testing"

	"mingrensha/backend/internal/characterpkg"
	"mingrensha/backend/internal/content"
)

func sourceArchive(t *testing.T, folder string) []byte {
	t.Helper()
	root := filepath.Join("..", "..", "..", "content", filepath.FromSlash(folder))
	files := map[string][]byte{}
	err := fs.WalkDir(os.DirFS(root), ".", func(n string, d fs.DirEntry, e error) error {
		if e != nil || d.IsDir() {
			return e
		}
		b, e := os.ReadFile(filepath.Join(root, filepath.FromSlash(n)))
		files[n] = b
		return e
	})
	if err != nil {
		t.Fatal(err)
	}
	raw, err := characterpkg.Zip(files, true)
	if err != nil {
		t.Fatal(err)
	}
	return raw
}
func TestOfficialV2CatalogRoundTrip(t *testing.T) {
	var index content.PackageIndex
	raw, err := os.ReadFile(filepath.Join("..", "..", "..", "public", "assets", "packages", "index.json"))
	if err != nil {
		t.Fatal(err)
	}
	if err = json.Unmarshal(raw, &index); err != nil {
		t.Fatal(err)
	}
	if len(index.Characters) != 17 || len(index.Packages) != 18 {
		t.Fatalf("unexpected official counts %d/%d", len(index.Characters), len(index.Packages))
	}
	if actual := content.RulesDigest(index.Characters); index.RulesDigest != actual {
		t.Fatalf("rules digest differs across languages: want %s got %s", index.RulesDigest, actual)
	}
	if err := content.ValidateSalonPackages(index.Characters); err != nil {
		t.Fatal(err)
	}
	for _, row := range index.Packages {
		dir := "official/" + row.CharacterID
		if row.Kind == "skin" {
			dir = "skins/lanping-stage"
		}
		t.Run(row.ID, func(t *testing.T) {
			raw := sourceArchive(t, dir)
			d, e := characterpkg.DecodeV2(raw)
			if e != nil {
				t.Fatal(e)
			}
			if len(d.Assets) < 1 || d.Manifest.CharacterID != row.CharacterID {
				t.Fatal("empty package")
			}
			if row.Kind == "skin" {
				if d.Skin == nil || d.Skin.ID != "stage" {
					t.Fatal("skin not decoded")
				}
				return
			}
			p, e := characterpkg.Read(raw, characterpkg.V2EngineCapabilities, characterpkg.V2UICapabilities)
			if e != nil {
				t.Fatal(e)
			}
			if p.Character.Portrait == d.Character.Portrait || !strings.HasPrefix(p.Character.Portrait, "/api/v1/package-assets/") {
				t.Fatal("asset view not scoped")
			}
			if row.CharacterID == "lanping" {
				if len(d.Character.Voices) != 11 || len(d.Character.Skins) != 1 {
					t.Fatal("lanping voice and skin collection changed")
				}
				archive, e := characterpkg.BuildV2(*d.Character, d.Manifest, func(n string) ([]byte, string, error) { m := d.Assets[n]; return m.Bytes, m.MIME, nil })
				if e != nil {
					t.Fatal(e)
				}
				again, e := characterpkg.DecodeV2(archive)
				if e != nil || len(again.Character.Voices) != 11 {
					t.Fatal("voice export round trip", e)
				}
			}
		})
	}
}
func TestRulesDigestPresentationAndDependencies(t *testing.T) {
	chars := content.BuiltinSalonCharacters()
	before := content.RulesDigest(chars)
	chars[0].Name = "展示别名"
	chars[0].Portrait = "assets/cosmetics.webp"
	if len(chars[0].Skills) == 0 {
		t.Fatal("missing skill")
	}
	chars[0].Skills[0].Text = "新排版"
	if before != content.RulesDigest(chars) {
		t.Fatal("cosmetic changes modified rules hash")
	}
	chars[0].MaxHP++
	if before == content.RulesDigest(chars) {
		t.Fatal("gameplay change did not modify rules hash")
	}
	chars[0].Dependencies = map[string]string{chars[1].PackageRef.ID: "^1.0.0"}
	if content.ValidateSalonPackages(chars) == nil {
		t.Fatal("incompatible dependency accepted")
	}
	chars[0].Dependencies[chars[1].PackageRef.ID] = "^2.0.0"
	chars[1].Dependencies = map[string]string{chars[0].PackageRef.ID: "2.0.0"}
	if content.ValidateSalonPackages(chars) == nil {
		t.Fatal("dependency cycle accepted")
	}
	a, _ := json.Marshal(content.Document{SalonCharacters: []content.Character{}})
	b, _ := json.Marshal(content.Document{})
	if !strings.Contains(string(a), "\"salonCharacters\":[]") || strings.Contains(string(b), "salonCharacters") {
		t.Fatal("zero roster was lost")
	}
}
func TestV2RejectsMissingAndMismatchedMedia(t *testing.T) {
	raw := sourceArchive(t, "official/lanping")
	d, e := characterpkg.DecodeV2(raw)
	if e != nil {
		t.Fatal(e)
	}
	_, e = characterpkg.BuildV2(*d.Character, d.Manifest, func(n string) ([]byte, string, error) {
		m := d.Assets[n]
		if path.Ext(n) == ".ogg" {
			corrupt := append([]byte(nil), m.Bytes...)
			corrupt[len(corrupt)-1] ^= 1
			return corrupt, m.MIME, nil
		}
		return m.Bytes, m.MIME, nil
	})
	if e == nil {
		t.Fatal("corrupt Ogg accepted")
	}
}
