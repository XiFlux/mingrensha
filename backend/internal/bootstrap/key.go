// Package bootstrap manages the private, one-time installation credential inside APP_ROOT.
package bootstrap

import (
	"crypto/rand"
	"encoding/base64"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"strings"
)

const KeyFile = "data/initial-setup.key"

func LoadOrCreate(appRoot string) (string, error) {
	root, err := os.OpenRoot(appRoot)
	if err != nil {
		return "", fmt.Errorf("cannot open APP_ROOT for initial setup")
	}
	defer root.Close()
	if err = root.MkdirAll("data", 0700); err != nil {
		return "", err
	}
	if info, e := root.Lstat(KeyFile); e == nil && !info.Mode().IsRegular() {
		return "", fmt.Errorf("initial setup credential must be a regular file")
	}
	data, err := root.ReadFile(KeyFile)
	if err == nil {
		key := strings.TrimSpace(string(data))
		if len(key) < 32 || len(key) > 128 {
			return "", fmt.Errorf("initial setup credential file is invalid; replace it with a fresh private key")
		}
		if err = root.Chmod(KeyFile, 0600); err != nil {
			return "", err
		}
		return key, nil
	}
	if !errors.Is(err, fs.ErrNotExist) {
		return "", fmt.Errorf("cannot read the initial setup credential")
	}
	var bytes [32]byte
	if _, err = rand.Read(bytes[:]); err != nil {
		return "", err
	}
	key := base64.RawURLEncoding.EncodeToString(bytes[:])
	file, err := root.OpenFile(KeyFile, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	if errors.Is(err, fs.ErrExist) {
		return LoadOrCreate(appRoot)
	}
	if err != nil {
		return "", fmt.Errorf("cannot create the private initial setup credential")
	}
	if _, err = file.WriteString(key + "\n"); err == nil {
		err = file.Sync()
	}
	closeErr := file.Close()
	if err != nil {
		return "", err
	}
	if closeErr != nil {
		return "", closeErr
	}
	return key, nil
}

func Remove(appRoot string) error {
	root, err := os.OpenRoot(appRoot)
	if err != nil {
		return err
	}
	defer root.Close()
	err = root.Remove(KeyFile)
	if errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	return err
}
