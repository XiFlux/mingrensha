package media

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"os"
	"path/filepath"
	"testing"
)

func TestPrivatePublicFilesAndImmutableIdentity(t *testing.T) {
	root := t.TempDir()
	d, err := Open(root, filepath.Join(root, "data", "uploads"))
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	data, thumb := []byte("canonical image"), []byte("preview")
	hash := sha256.Sum256(data)
	id := hex.EncodeToString(hash[:])
	if err = d.Ensure(id, "image/png", data, thumb, false); err != nil {
		t.Fatal(err)
	}
	if _, err = d.PublicURL(id, "image/png", false); err == nil {
		t.Fatal("private file exposed")
	}
	if got, err := d.Read(id, "image/png", false); err != nil || !bytes.Equal(got, data) {
		t.Fatal("private file not persisted", err)
	}
	if err = d.Ensure(id, "image/png", data, thumb, true); err != nil {
		t.Fatal(err)
	}
	if url, err := d.PublicURL(id, "image/png", false); err != nil || url != "/uploads/"+id+"/original.png" {
		t.Fatal(url, err)
	}
	if err = d.Ensure(id, "image/png", data, []byte("modified preview"), true); err == nil {
		t.Fatal("overwrote immutable preview")
	}
	if _, err = d.Read("../../escape", "image/png", false); err == nil {
		t.Fatal("path traversal accepted")
	}
	if err = d.DeletePrivate(id); err != nil {
		t.Fatal(err)
	}
	if _, err = d.PublicURL(id, "image/png", true); err != nil {
		t.Fatal("private cleanup removed public historical image")
	}
	if _, err = Open(root, filepath.Dir(root)); err == nil {
		t.Fatal("upload root escaped application")
	}
	outside := t.TempDir()
	if err = os.Symlink(outside, filepath.Join(root, "outside-link")); err == nil {
		if escaped, e := Open(root, filepath.Join(root, "outside-link", "uploads")); e == nil {
			escaped.Close()
			t.Fatal("symlink escaped application root")
		}
	}
}
