// packctl uses the same archive reader and rule engine as the running game.
package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"sort"

	"mingrensha/backend/internal/characterpkg"
)

const usage = "packctl init <新目录> <角色ID> <名字> | validate <目录或ZIP> | pack <目录> <新ZIP> | simulate <目录或ZIP> | migrate <v1 ZIP> <新目录>"

func main() {
	if err := execute(os.Args[1:]); err != nil {
		b, _ := json.Marshal(map[string]string{"error": "package_error", "message": err.Error()})
		fmt.Fprintln(os.Stderr, string(b))
		os.Exit(1)
	}
}
func execute(a []string) error {
	if len(a) == 0 {
		return errors.New(usage)
	}
	switch a[0] {
	case "init":
		if len(a) != 4 {
			return errors.New(usage)
		}
		return scaffold(a[1], a[2], a[3])
	case "migrate":
		if len(a) != 3 {
			return errors.New(usage)
		}
		return migrate(a[1], a[2])
	case "validate", "pack", "simulate":
		if len(a) < 2 || len(a) > 3 || (a[0] == "pack") != (len(a) == 3) {
			return errors.New(usage)
		}
		raw, err := loadArchive(a[1])
		if err != nil {
			return err
		}
		d, err := characterpkg.DecodeV2(raw)
		if err != nil {
			return err
		}
		if a[0] == "simulate" {
			return simulate(raw, d)
		}
		if a[0] == "pack" {
			if err := createFile(a[2], raw); err != nil {
				return err
			}
		}
		return json.NewEncoder(os.Stdout).Encode(map[string]any{"id": d.Manifest.PackageID, "version": d.Manifest.Version, "kind": d.Manifest.Kind, "sha256": characterpkg.Digest(raw), "bytes": len(raw)})
	}
	return errors.New(usage)
}

func readLimited(path string, limit int64) ([]byte, error) {
	file, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer file.Close()
	raw, err := io.ReadAll(io.LimitReader(file, limit+1))
	if int64(len(raw)) > limit {
		return nil, fmt.Errorf("%s 超过包大小限制", path)
	}
	return raw, err
}

func loadArchive(path string) ([]byte, error) {
	stat, err := os.Stat(path)
	if err != nil {
		return nil, err
	}
	if !stat.IsDir() {
		return readLimited(path, characterpkg.MaxCompressed)
	}
	files := map[string][]byte{}
	var total int64
	err = fs.WalkDir(os.DirFS(path), ".", func(n string, e fs.DirEntry, eErr error) error {
		if eErr != nil {
			return eErr
		}
		if e.IsDir() {
			return nil
		}
		if !e.Type().IsRegular() {
			return fmt.Errorf("不支持的文件 %s", n)
		}
		if n == "checksums.sha256" {
			return nil
		}
		if len(files) >= characterpkg.MaxFiles-1 {
			return errors.New("角色包文件数超限")
		}
		b, err := readLimited(filepath.Join(path, filepath.FromSlash(n)), characterpkg.MaxExpanded-total)
		if err != nil {
			return err
		}
		total += int64(len(b))
		files[n] = b
		return nil
	})
	if err != nil {
		return nil, err
	}
	return characterpkg.Zip(files, true)
}

func createFile(path string, b []byte) error {
	f, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0644)
	if err != nil {
		return err
	}
	_, err = f.Write(b)
	closeErr := f.Close()
	if err == nil {
		err = closeErr
	}
	if err != nil {
		_ = os.Remove(path)
	}
	return err
}

func pretty(x any) []byte {
	b, err := json.MarshalIndent(x, "", "  ")
	if err != nil {
		panic(err)
	}
	return append(b, '\n')
}
func writeTree(dir string, files map[string][]byte) error {
	// Stage a complete new directory. A partially generated draft can't overwrite another package.
	if _, err := os.Lstat(dir); err == nil {
		return fmt.Errorf("输出目录已存在 %s", dir)
	} else if !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	parent := filepath.Dir(dir)
	temp, err := os.MkdirTemp(parent, ".mrs-character-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(temp)
	names := make([]string, 0, len(files))
	for k := range files {
		names = append(names, k)
	}
	sort.Strings(names)
	for _, name := range names {
		if !fs.ValidPath(name) || !filepath.IsLocal(filepath.FromSlash(name)) {
			return fmt.Errorf("无效文件名 %s", name)
		}
		file := filepath.Join(temp, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(file), 0755); err != nil {
			return err
		}
		if err := os.WriteFile(file, files[name], 0644); err != nil {
			return err
		}
	}
	return os.Rename(temp, dir)
}
