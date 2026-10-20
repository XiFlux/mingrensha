package bootstrap

import (
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

func TestPrivateKeyPersistenceAndCleanup(t *testing.T) {
	root := t.TempDir()
	key, err := LoadOrCreate(root)
	if err != nil || len(key) < 32 {
		t.Fatal("key generation failed", err)
	}
	other, err := LoadOrCreate(root)
	if err != nil || key != other {
		t.Fatal("credential rotated before initialization", err)
	}
	info, err := os.Stat(filepath.Join(root, KeyFile))
	if err != nil {
		t.Fatal(err)
	}
	if runtime.GOOS != "windows" && info.Mode().Perm() != 0600 {
		t.Fatal("initial setup key is not private")
	}
	if err = Remove(root); err != nil {
		t.Fatal(err)
	}
	if err = Remove(root); err != nil {
		t.Fatal("cleanup was not idempotent", err)
	}
	if _, err = os.Stat(filepath.Join(root, KeyFile)); !os.IsNotExist(err) {
		t.Fatal("private key remains", err)
	}
}
