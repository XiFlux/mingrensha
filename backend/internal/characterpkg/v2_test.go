package characterpkg_test

import (
	"encoding/json"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"mingrensha/backend/internal/characterpkg"
	"mingrensha/backend/internal/content"
)

func sourceArchive(t *testing.T, folder string) []byte {
	t.Helper()
	return zipSources(t, sourceFiles(t, folder))
}

func sourceFiles(t *testing.T, folder string) map[string][]byte {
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
	return files
}

func zipSources(t *testing.T, files map[string][]byte) []byte {
	t.Helper()
	raw, err := characterpkg.Zip(files, true)
	if err != nil {
		t.Fatal(err)
	}
	return raw
}

func TestV2RejectsOmittedEngineCapabilitiesInValidationPackingAndImport(t *testing.T) {
	for _, tc := range []struct {
		id      string
		omitted []string
	}{
		{"yuge", []string{"punishment-record", "punishment-targeting"}},
		{"gaoyu_haosi", []string{"hand-health-cap", "single-damage-guard"}},
		{"xixi", []string{"phase-use-awakening", "turn-loss-reclaim"}},
		{"majin", []string{"damage-retaliation-volley"}},
		{"daili", []string{"search-and-play"}},
		{"caiyp", []string{"rules.v2"}},
	} {
		t.Run(tc.id, func(t *testing.T) {
			files := sourceFiles(t, "official/"+tc.id)
			original, err := characterpkg.DecodeV2(zipSources(t, files))
			if err != nil {
				t.Fatal(err)
			}
			manifest := original.Manifest
			manifest.Requires.EngineCapabilities = slices.DeleteFunc(slices.Clone(manifest.Requires.EngineCapabilities), func(s string) bool {
				return slices.Contains(tc.omitted, s)
			})
			files["manifest.json"], err = json.Marshal(manifest)
			if err != nil {
				t.Fatal(err)
			}
			incomplete := zipSources(t, files)
			_, validateErr := characterpkg.DecodeV2(incomplete)
			_, importErr := characterpkg.Read(incomplete, []string{"rules.v2"}, characterpkg.V2UICapabilities)
			_, packErr := characterpkg.BuildV2(*original.Character, manifest, func(string) ([]byte, string, error) {
				t.Fatal("must reject an incomplete manifest before reading media")
				return nil, "", nil
			})
			for stage, check := range map[string]error{"validate": validateErr, "import": importErr, "pack": packErr} {
				assertMissingCapabilities(t, stage, check, tc.omitted...)
			}
		})
	}
}

func TestV2InfersExtensionRequirementsFromModeTriggersAndZones(t *testing.T) {
	files := sourceFiles(t, "official/caiyp")
	files["modes.json"] = []byte(`{"local.landlord3":{"skills":[{"id":"watch_health","name":"旁观","tag":"触发技","text":"观察体力上限变化","program":{"usableZones":["buildings"],"triggers":[{"event":"health.capLoss","actor":"any","effects":[{"op":"cue"}]}]}}]}}`)
	_, err := characterpkg.DecodeV2(zipSources(t, files))
	assertMissingCapabilities(t, "validate", err, "hand-health-cap", "place-building")
	var manifest characterpkg.Manifest
	if err := json.Unmarshal(files["manifest.json"], &manifest); err != nil {
		t.Fatal(err)
	}
	manifest.Requires.EngineCapabilities = append(manifest.Requires.EngineCapabilities, "hand-health-cap", "place-building")
	files["manifest.json"], err = json.Marshal(manifest)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := characterpkg.DecodeV2(zipSources(t, files)); err != nil {
		t.Fatal("mode-only requirements were declared", err)
	}
}

func assertMissingCapabilities(t *testing.T, stage string, err error, caps ...string) {
	t.Helper()
	if err == nil {
		t.Fatalf("%s accepted omitted capabilities", stage)
	}
	issue := characterpkg.Diagnostic(err)
	if issue.Code != "MISSING_CAPABILITY" || issue.File != "manifest.json" || issue.Field != "requires.engineCapabilities" {
		t.Fatalf("%s reported an unrelated error: %+v", stage, issue)
	}
	for _, cap := range caps {
		if !strings.Contains(issue.Message, cap) {
			t.Fatalf("%s failed to name %s: %v", stage, cap, err)
		}
	}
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
	if len(index.Characters) != 21 || len(index.Packages) != 22 {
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
