package main

import (
	"encoding/json"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"mingrensha/backend/internal/characterpkg"
)

func TestPackctlRejectsUndeclaredPunishmentForValidateAndPack(t *testing.T) {
	root := filepath.Join("..", "..", "..", "content", "official", "yuge")
	if err := execute([]string{"validate", root}); err != nil {
		t.Fatal("original source", err)
	}
	tmp := t.TempDir()
	valid := filepath.Join(tmp, "valid.mrs-character.zip")
	if err := execute([]string{"pack", root, valid}); err != nil {
		t.Fatal("pack original source", err)
	}
	if err := execute([]string{"validate", valid}); err != nil {
		t.Fatal("validate original archive", err)
	}
	broken := filepath.Join(tmp, "source")
	if err := fs.WalkDir(os.DirFS(root), ".", func(path string, d fs.DirEntry, e error) error {
		if e != nil {
			return e
		}
		dst := filepath.Join(broken, filepath.FromSlash(path))
		if d.IsDir() {
			return os.Mkdir(dst, 0755)
		}
		b, err := os.ReadFile(filepath.Join(root, filepath.FromSlash(path)))
		if err != nil {
			return err
		}
		if path == "manifest.json" {
			var manifest characterpkg.Manifest
			if err := json.Unmarshal(b, &manifest); err != nil {
				return err
			}
			manifest.Requires.EngineCapabilities = []string{"rules.v2"}
			b = pretty(manifest)
		}
		return os.WriteFile(dst, b, 0644)
	}); err != nil {
		t.Fatal(err)
	}
	failure := filepath.Join(tmp, "rejected.mrs-character.zip")
	for _, args := range [][]string{{"validate", broken}, {"pack", broken, failure}} {
		err := execute(args)
		if err == nil || !strings.Contains(err.Error(), "punishment-record") || !strings.Contains(err.Error(), "punishment-targeting") {
			t.Fatalf("%s failed to diagnose both omissions: %v", args[0], err)
		}
	}
	if _, err := os.Stat(failure); !os.IsNotExist(err) {
		t.Fatal("pack wrote an archive despite the capability error", err)
	}
}
