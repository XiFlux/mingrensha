// Package media stores immutable content-addressed files within the application root.
package media

import (
	"bytes"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"sync"

	"mingrensha/backend/internal/content"
)

type Disk struct {
	root *os.Root
	mu   sync.Mutex
}

func Open(appRoot, uploadDir string) (*Disk, error) {
	app, err := os.OpenRoot(appRoot)
	if err != nil {
		return nil, fmt.Errorf("APP_ROOT cannot be opened")
	}
	defer app.Close()
	rel, err := filepath.Rel(appRoot, uploadDir)
	if err != nil || !filepath.IsLocal(rel) || rel == "." {
		return nil, fmt.Errorf("UPLOAD_DIR must be inside APP_ROOT")
	}
	if err = app.MkdirAll(rel, 0755); err != nil {
		return nil, fmt.Errorf("cannot create UPLOAD_DIR")
	}
	// Public files must be traversable by a different Nginx worker user even with the start script's umask 077.
	for p := rel; p != "."; p = filepath.Dir(p) {
		if err = app.Chmod(p, 0755); err != nil {
			return nil, err
		}
	}
	root, err := app.OpenRoot(rel)
	if err != nil {
		return nil, fmt.Errorf("cannot open UPLOAD_DIR")
	}
	d := &Disk{root: root}
	for _, p := range []struct {
		name string
		mode fs.FileMode
	}{{"private", 0700}, {"public", 0755}} {
		if err = root.MkdirAll(p.name, p.mode); err != nil {
			root.Close()
			return nil, err
		}
		if err = root.Chmod(p.name, p.mode); err != nil {
			root.Close()
			return nil, err
		}
	}
	return d, nil
}
func (d *Disk) Close() error { return d.root.Close() }
func extension(mime string) (string, error) {
	switch mime {
	case "image/png":
		return "png", nil
	case "image/jpeg":
		return "jpg", nil
	}
	return "", fmt.Errorf("invalid media type")
}
func Relative(id, mime string, thumbnail bool) (string, error) {
	if !content.AssetID.MatchString(id) {
		return "", fmt.Errorf("invalid asset ID")
	}
	ext, err := extension(mime)
	if err != nil {
		return "", err
	}
	if thumbnail {
		return id + "/thumbnail.jpg", nil
	}
	return id + "/original." + ext, nil
}
func (d *Disk) write(name string, data []byte, mode fs.FileMode) error {
	if old, err := d.root.ReadFile(name); err == nil {
		if !bytes.Equal(old, data) {
			return fmt.Errorf("immutable media checksum mismatch")
		}
		return d.root.Chmod(name, mode)
	} else if !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	dirMode := fs.FileMode(0700)
	if mode == 0644 {
		dirMode = 0755
	}
	if err := d.root.MkdirAll(filepath.Dir(name), dirMode); err != nil {
		return err
	}
	if err := d.root.Chmod(filepath.Dir(name), dirMode); err != nil {
		return err
	}
	var random [12]byte
	if _, err := rand.Read(random[:]); err != nil {
		return err
	}
	tmp := filepath.Join("private", ".pending-"+hex.EncodeToString(random[:]))
	f, err := d.root.OpenFile(tmp, os.O_CREATE|os.O_EXCL|os.O_WRONLY, mode)
	if err != nil {
		return err
	}
	defer d.root.Remove(tmp)
	if _, err = f.Write(data); err != nil {
		f.Close()
		return err
	}
	if err = f.Sync(); err != nil {
		f.Close()
		return err
	}
	if err = f.Close(); err != nil {
		return err
	}
	if err = d.root.Chmod(tmp, mode); err != nil {
		return err
	}
	return d.root.Rename(tmp, name)
}

// Ensure writes private copies first. Public copies are allowed only for a committed release reference.
func (d *Disk) Ensure(id, mime string, data, thumb []byte, published bool) error {
	d.mu.Lock()
	defer d.mu.Unlock()
	sum := sha256.Sum256(data)
	if hex.EncodeToString(sum[:]) != id {
		return fmt.Errorf("original image checksum mismatch")
	}
	full, err := Relative(id, mime, false)
	if err != nil {
		return err
	}
	small, _ := Relative(id, mime, true)
	for _, v := range []struct {
		name string
		data []byte
	}{{full, data}, {small, thumb}} {
		if err = d.write(filepath.Join("private", v.name), v.data, 0600); err != nil {
			return err
		}
		if published {
			if err = d.write(filepath.Join("public", v.name), v.data, 0644); err != nil {
				return err
			}
		} else {
			// A stale mirror left by an interrupted restore must match before this hash can go live.
			b, e := d.root.ReadFile(filepath.Join("public", v.name))
			if e == nil && !bytes.Equal(b, v.data) {
				return fmt.Errorf("public media checksum mismatch")
			}
			if e != nil && !errors.Is(e, fs.ErrNotExist) {
				return e
			}
		}
	}
	return nil
}
func (d *Disk) Read(id, mime string, thumb bool) ([]byte, error) {
	p, err := Relative(id, mime, thumb)
	if err != nil {
		return nil, err
	}
	return d.root.ReadFile(filepath.Join("private", p))
}

func (d *Disk) Healthy(id, mime string, fullSize, thumbSize int, published bool) bool {
	full, e := Relative(id, mime, false)
	if e != nil {
		return false
	}
	small, _ := Relative(id, mime, true)
	for _, scope := range []string{"private", "public"} {
		if scope == "public" && !published {
			continue
		}
		for _, v := range []struct {
			name string
			size int
		}{{full, fullSize}, {small, thumbSize}} {
			st, e := d.root.Stat(filepath.Join(scope, v.name))
			if e != nil || !st.Mode().IsRegular() || st.Size() != int64(v.size) {
				return false
			}
		}
	}
	return true
}
func (d *Disk) PublicURL(id, mime string, thumb bool) (string, error) {
	p, err := Relative(id, mime, thumb)
	if err != nil {
		return "", err
	}
	if _, err = d.root.Stat(filepath.Join("public", p)); err != nil {
		return "", err
	}
	return "/uploads/" + filepath.ToSlash(p), nil
}
func (d *Disk) DeletePrivate(id string) error {
	if !content.AssetID.MatchString(id) {
		return fmt.Errorf("invalid asset ID")
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	return d.root.RemoveAll(filepath.Join("private", id))
}
