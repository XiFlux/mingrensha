package characterpkg_test

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"image"
	"image/color"
	"image/png"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"mingrensha/backend/internal/characterpkg"
	"mingrensha/backend/internal/content"
)

func capabilities() []string {
	out := []string{}
	for _, c := range content.Capabilities() {
		out = append(out, c.Handler)
	}
	return out
}
func fixture(t *testing.T) (content.Character, []byte) {
	t.Helper()
	im := image.NewRGBA(image.Rect(0, 0, 64, 96))
	for y := 0; y < 96; y++ {
		for x := 0; x < 64; x++ {
			im.Set(x, y, color.RGBA{uint8(x), uint8(y), 200, 255})
		}
	}
	var b bytes.Buffer
	if err := png.Encode(&b, im); err != nil {
		t.Fatal(err)
	}
	c := content.Templates().Characters[0]
	for _, v := range content.Templates().Characters {
		if len(v.Skills) >= 2 {
			c = v
			break
		}
	}
	c.Portrait = "assets/portrait.png"
	c.AwakenedPortrait = ""
	c.AwakenedName = ""
	c.Forms = nil
	c.PackageRef = nil
	c.ModeProfiles = nil
	c.Presentation = nil
	return c, b.Bytes()
}
func build(t *testing.T, c content.Character, picture []byte) []byte {
	t.Helper()
	b, err := characterpkg.Build(c, characterpkg.Manifest{PackageID: "test.character", Version: "1.0.0"}, func(string) ([]byte, string, error) { return picture, "image/png", nil })
	if err != nil {
		t.Fatal(err)
	}
	return b
}
func unpack(t *testing.T, raw []byte) map[string][]byte {
	t.Helper()
	z, e := zip.NewReader(bytes.NewReader(raw), int64(len(raw)))
	if e != nil {
		t.Fatal(e)
	}
	out := map[string][]byte{}
	for _, f := range z.File {
		r, _ := f.Open()
		out[f.Name], e = io.ReadAll(r)
		r.Close()
		if e != nil {
			t.Fatal(e)
		}
	}
	return out
}
func repack(t *testing.T, files map[string][]byte) []byte {
	t.Helper()
	b, e := characterpkg.Zip(files, true)
	if e != nil {
		t.Fatal(e)
	}
	return b
}

func TestRoundTripIncludesImagesFormsAndOrderedSkills(t *testing.T) {
	c, picture := fixture(t)
	c.Forms = map[string]content.Form{"success": {Name: "任务成功", Portrait: "assets/success.png"}, "fail": {Name: "任务失败", Portrait: "assets/fail.png"}}
	c.AwakenedName = "觉醒"
	c.AwakenedPortrait = "assets/awake.png"
	c.Presentation = &content.Presentation{Forms: map[string]content.PresentationForm{"alternate": {Condition: "awakened", Portrait: "assets/presentation.png", Name: "表现形态"}}, Effects: map[string]content.Effect{"huidi": {Preset: "wave", Asset: "assets/effect.png", DurationMS: 1200}}}
	original := c.Portrait
	raw := build(t, c, picture)
	parsed, err := characterpkg.Read(raw, capabilities(), []string{"wave", "petals", "transform", "form-change"})
	if err != nil {
		t.Fatal(err)
	}
	if c.Portrait != original || c.Forms["success"].Portrait != "assets/success.png" {
		t.Fatal("export mutated caller snapshot")
	}
	if parsed.Character.ID != c.ID || parsed.Character.Forms["fail"].Name != "任务失败" || len(parsed.Images) != 1 {
		t.Fatalf("missing exported forms/image dedup: %+v", parsed.Character)
	}
	if parsed.Character.Presentation == nil || !strings.HasPrefix(parsed.Character.Presentation.Forms["alternate"].Portrait, "/api/v1/assets/") || !strings.HasPrefix(parsed.Character.Presentation.Effects["huidi"].Asset, "/api/v1/assets/") {
		t.Fatal("presentation images not exported/normalized")
	}
	for i, sk := range c.Skills {
		if parsed.Character.Skills[i].ID != sk.ID {
			t.Fatal("changed skill order")
		}
	}
	if parsed.Character.PackageRef == nil || parsed.Character.PackageRef.Checksum != characterpkg.Digest(raw) {
		t.Fatal("package not pinned")
	}
	var normalized content.Image
	for _, im := range parsed.Images {
		normalized = im
	}
	second := build(t, parsed.Character, normalized.Data)
	if _, err = characterpkg.Read(second, capabilities(), []string{"wave"}); err != nil {
		t.Fatal("normalized export cannot re-import", err)
	}
}
func TestArchiveRejectsInvalidContentBeforeImport(t *testing.T) {
	c, picture := fixture(t)
	base := build(t, c, picture)
	cases := map[string]func(map[string][]byte){
		"duplicate json key": func(f map[string][]byte) {
			f["character.json"] = bytes.Replace(f["character.json"], []byte(`"name":`), []byte(`"name":"duplicate","name":`), 1)
		},
		"unknown JSON field": func(f map[string][]byte) {
			f["manifest.json"] = bytes.Replace(f["manifest.json"], []byte(`"formatVersion":`), []byte(`"exec":"evil","formatVersion":`), 1)
		},
		"unknown capability": func(f map[string][]byte) {
			var m characterpkg.Manifest
			_ = json.Unmarshal(f["manifest.json"], &m)
			m.Requires.EngineCapabilities = []string{"exec/arbitrary@1"}
			f["manifest.json"], _ = json.Marshal(m)
		},
		"mismatched ID": func(f map[string][]byte) {
			var m characterpkg.Manifest
			_ = json.Unmarshal(f["manifest.json"], &m)
			m.CharacterID = "unrelated"
			f["manifest.json"], _ = json.Marshal(m)
		},
		"executable":     func(f map[string][]byte) { f["assets/plugin.js"] = []byte("alert(1)") },
		"nested archive": func(f map[string][]byte) { f["assets/nested.zip"] = base },
		"missing entry":  func(f map[string][]byte) { delete(f, "presentation.json") },
		"corrupt image": func(f map[string][]byte) {
			for n := range f {
				if strings.HasPrefix(n, "assets/") {
					f[n] = []byte("not image")
				}
			}
		},
		"unreferenced image": func(f map[string][]byte) { f["assets/extra.png"] = picture },
		"invalid HP": func(f map[string][]byte) {
			f["character.json"] = bytes.Replace(f["character.json"], []byte(`"hp": 4`), []byte(`"hp": 99`), 1)
			f["character.json"] = bytes.Replace(f["character.json"], []byte(`"hp": 3`), []byte(`"hp": 99`), 1)
		},
		"invalid skill order": func(f map[string][]byte) {
			var m characterpkg.Manifest
			_ = json.Unmarshal(f["manifest.json"], &m)
			m.SkillOrder = []string{"missing"}
			f["manifest.json"], _ = json.Marshal(m)
		},
	}
	for name, change := range cases {
		t.Run(name, func(t *testing.T) {
			f := unpack(t, base)
			change(f)
			if _, err := characterpkg.Read(repack(t, f), capabilities(), nil); err == nil {
				t.Fatal("accepted invalid package")
			}
		})
	}
	f := unpack(t, base)
	f["README.md"] = []byte("tampered")
	var b bytes.Buffer
	z := zip.NewWriter(&b)
	for n, d := range f {
		w, _ := z.Create(n)
		_, _ = w.Write(d)
	}
	_ = z.Close()
	if _, e := characterpkg.Read(b.Bytes(), capabilities(), nil); e == nil {
		t.Fatal("accepted checksum mismatch")
	}
}
func TestArchiveRejectsTraversalLinksDuplicatesAndSize(t *testing.T) {
	for _, name := range []string{"../outside", "/absolute", "assets\\outside.png", "assets/a/../../outside"} {
		t.Run(name, func(t *testing.T) {
			var b bytes.Buffer
			z := zip.NewWriter(&b)
			w, _ := z.Create(name)
			_, _ = w.Write([]byte("x"))
			_ = z.Close()
			if _, e := characterpkg.Read(b.Bytes(), nil, nil); e == nil {
				t.Fatal("accepted unsafe path")
			}
		})
	}
	t.Run("symlink", func(t *testing.T) {
		var b bytes.Buffer
		z := zip.NewWriter(&b)
		h := &zip.FileHeader{Name: "assets/link.png"}
		h.SetMode(os.ModeSymlink | 0777)
		w, _ := z.CreateHeader(h)
		_, _ = w.Write([]byte("../../file"))
		_ = z.Close()
		if _, e := characterpkg.Read(b.Bytes(), nil, nil); e == nil {
			t.Fatal("accepted symlink")
		}
	})
	t.Run("duplicate", func(t *testing.T) {
		var b bytes.Buffer
		z := zip.NewWriter(&b)
		for _, n := range []string{"README.md", "readme.md"} {
			w, _ := z.Create(n)
			_, _ = w.Write([]byte("x"))
		}
		_ = z.Close()
		if _, e := characterpkg.Read(b.Bytes(), nil, nil); e == nil {
			t.Fatal("accepted duplicate")
		}
	})
	t.Run("expanded bomb", func(t *testing.T) {
		var b bytes.Buffer
		z := zip.NewWriter(&b)
		w, _ := z.Create("assets/large.png")
		_, _ = io.Copy(w, io.LimitReader(zeroReader{}, characterpkg.MaxExpanded+1))
		_ = z.Close()
		if _, e := characterpkg.Read(b.Bytes(), nil, nil); e == nil {
			t.Fatal("accepted decompression bomb")
		}
	})
	t.Run("compressed limit", func(t *testing.T) {
		if _, e := characterpkg.Read(make([]byte, characterpkg.MaxCompressed+1), nil, nil); e == nil {
			t.Fatal("accepted oversized upload")
		}
	})
}

type zeroReader struct{}

func (zeroReader) Read(b []byte) (int, error) { clear(b); return len(b), nil }
func TestStrictJSONDuplicateAndDepth(t *testing.T) {
	for _, s := range []string{`{"a":{"x":1,"x":2}}`, `{"a":1} {"b":2}`, strings.Repeat("[", 34) + "0" + strings.Repeat("]", 34)} {
		var v any
		if err := characterpkg.StrictJSON([]byte(s), &v); err == nil {
			t.Fatal("accepted unsafe JSON", s)
		}
	}
}

func TestAllBuiltinCharacterPackagesUseTheSameImporter(t *testing.T) {
	root := filepath.Join("..", "..", "..", "content", "characters")
	entries, err := os.ReadDir(root)
	if err != nil {
		t.Fatal(err)
	}
	count := 0
	for _, entry := range entries {
		if !entry.IsDir() {
			continue
		}
		count++
		t.Run(entry.Name(), func(t *testing.T) {
			files := map[string][]byte{}
			base := filepath.Join(root, entry.Name())
			err := filepath.WalkDir(base, func(p string, d os.DirEntry, e error) error {
				if e != nil {
					return e
				}
				if d.IsDir() {
					return nil
				}
				rel, e := filepath.Rel(base, p)
				if e != nil {
					return e
				}
				files[filepath.ToSlash(rel)], e = os.ReadFile(p)
				return e
			})
			if err != nil {
				t.Fatal(err)
			}
			raw, err := characterpkg.Zip(files, false)
			if err != nil {
				t.Fatal(err)
			}
			parsed, err := characterpkg.Read(raw, capabilities(), []string{"wave", "petals", "transform", "form-change"})
			if err != nil {
				t.Fatal(err)
			}
			if parsed.Character.ID != entry.Name() {
				t.Fatal("source directory ID mismatch")
			}
		})
	}
	if count != 16 {
		t.Fatalf("expected all 16 built-in packages, got %d", count)
	}
}
