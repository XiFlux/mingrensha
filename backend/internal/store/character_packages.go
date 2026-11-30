package store

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"mingrensha/backend/internal/characterpkg"
	"mingrensha/backend/internal/content"
)

type CharacterPackageVersion struct {
	PackageID   string    `json:"packageId"`
	Version     string    `json:"version"`
	CharacterID string    `json:"characterId"`
	Digest      string    `json:"digest"`
	Bytes       int       `json:"bytes"`
	CreatedAt   time.Time `json:"createdAt"`
}
type CharacterPackageImport struct {
	Draft     Draft                   `json:"draft"`
	Package   CharacterPackageVersion `json:"package"`
	Duplicate bool                    `json:"duplicate"`
}

const packageColumns = "package_id,version,character_id,digest,bytes,created_at"

func (s *Store) CharacterPackages(ctx context.Context) ([]CharacterPackageVersion, error) {
	rows, err := s.Pool.Query(ctx, "SELECT "+packageColumns+" FROM character_package_versions ORDER BY created_at DESC,package_id,version LIMIT 1000")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []CharacterPackageVersion{}
	for rows.Next() {
		var p CharacterPackageVersion
		if err = rows.Scan(&p.PackageID, &p.Version, &p.CharacterID, &p.Digest, &p.Bytes, &p.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

// Original archives are immutable private files addressed solely by SHA256.
// The database is authoritative: an interrupted transaction may leave an unused
// file, but never a half-imported character or dangling committed package record.
func (s *Store) packageRoot() (*os.Root, error) {
	if s.CharacterPackageDir == "" {
		return nil, fmt.Errorf("CHARACTER_PACKAGE_DIR is not configured")
	}
	if s.AppRoot == "" {
		return nil, fmt.Errorf("APP_ROOT is not configured")
	}
	rel, err := filepath.Rel(s.AppRoot, s.CharacterPackageDir)
	if err != nil || !filepath.IsLocal(rel) || rel == "." {
		return nil, fmt.Errorf("CHARACTER_PACKAGE_DIR must be inside APP_ROOT")
	}
	app, err := os.OpenRoot(s.AppRoot)
	if err != nil {
		return nil, err
	}
	defer app.Close()
	if err = app.MkdirAll(rel, 0700); err != nil {
		return nil, err
	}
	r, err := app.OpenRoot(rel)
	if err != nil {
		return nil, err
	}
	if err = r.Chmod(".", 0700); err != nil {
		r.Close()
		return nil, err
	}
	return r, nil
}
func (s *Store) saveOriginalPackage(digest string, raw []byte) error {
	if !content.AssetID.MatchString(digest) || characterpkg.Digest(raw) != digest {
		return ErrInvalid
	}
	r, err := s.packageRoot()
	if err != nil {
		return err
	}
	defer r.Close()
	name := digest + ".zip"
	if b, e := r.ReadFile(name); e == nil {
		if !bytes.Equal(b, raw) {
			return fmt.Errorf("immutable package checksum mismatch")
		}
		return nil
	} else if !errors.Is(e, fs.ErrNotExist) {
		return e
	}
	unique, err := ID()
	if err != nil {
		return err
	}
	temporary := "." + digest + "." + unique + ".tmp"
	f, err := r.OpenFile(temporary, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	if err != nil {
		return err
	}
	defer r.Remove(temporary)
	_, err = f.Write(raw)
	if err == nil {
		err = f.Sync()
	}
	if e := f.Close(); err == nil {
		err = e
	}
	if err != nil {
		return err
	}
	return r.Rename(temporary, name)
}
func (s *Store) ImportCharacterPackage(ctx context.Context, actor string, revision int64, reason, replaceID string, p *characterpkg.Package, raw []byte) (CharacterPackageImport, error) {
	var result CharacterPackageImport
	if p == nil || revision < 1 || !content.Text(reason, 1, 500) || characterpkg.Digest(raw) != p.Digest {
		return result, ErrInvalid
	}
	if replaceID != "" && replaceID != p.Character.ID {
		return result, fmt.Errorf("%w: 替换确认必须与包内角色ID一致", ErrInvalid)
	}
	tx, err := s.contentTx(ctx, actor)
	if err != nil {
		return result, err
	}
	defer tx.Rollback(ctx)
	d, err := readDraft(ctx, tx)
	if err != nil {
		return result, err
	}
	var old CharacterPackageVersion
	err = tx.QueryRow(ctx, "SELECT "+packageColumns+" FROM character_package_versions WHERE package_id=$1 AND version=$2", p.Manifest.PackageID, p.Manifest.Version).Scan(&old.PackageID, &old.Version, &old.CharacterID, &old.Digest, &old.Bytes, &old.CreatedAt)
	existing := err == nil
	if existing {
		if old.Digest != p.Digest || old.CharacterID != p.Character.ID {
			return result, ErrConflict
		}
		if err = s.saveOriginalPackage(p.Digest, raw); err != nil {
			return result, err
		}
		if p.Manifest.FormatVersion != 2 || draftHasPackage(d.Document, p.Digest) {
			result = CharacterPackageImport{Draft: d, Package: old, Duplicate: true}
			return result, tx.Commit(ctx)
		}
	}
	if !existing && !errors.Is(err, pgx.ErrNoRows) {
		return result, err
	}
	if revision != d.Revision {
		return result, ErrConflict
	}
	if p.Manifest.FormatVersion == 2 {
		if err := applyV2Package(&d.Document, p, replaceID, true); err != nil {
			return result, err
		}
	} else {
		found := false
		for i, c := range d.Document.Characters {
			if c.ID == p.Character.ID {
				if replaceID == "" {
					return result, fmt.Errorf("%w: 角色ID已存在，请确认替换", ErrConflict)
				}
				d.Document.Characters[i] = p.Character
				found = true
				break
			}
		}
		if !found {
			if replaceID != "" {
				return result, ErrNotFound
			}
			// Import is reviewable content, not permission to enter every live roster.
			// Keep author mode defaults, but require an explicit global enable for new IDs.
			imported := p.Character
			disabled := false
			imported.Enabled = &disabled
			d.Document.Characters = append(d.Document.Characters, imported)
		}
	}
	if err = content.Validate(d.Document, false); err != nil {
		return result, fmt.Errorf("%w: %s", ErrInvalid, err)
	}
	for _, im := range p.Images {
		if s.Media != nil {
			if err = s.Media.Ensure(im.ID, im.MIME, im.Data, im.Thumbnail, false); err != nil {
				return result, err
			}
		}
		if _, err = tx.Exec(ctx, "INSERT INTO media_assets(id,mime,width,height,data,thumbnail,created_by) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(id) DO NOTHING", im.ID, im.MIME, im.Width, im.Height, im.Data, im.Thumbnail, actor); err != nil {
			return result, err
		}
	}
	if err = checkAssets(ctx, tx, d.Document); err != nil {
		return result, err
	}
	if err = s.saveOriginalPackage(p.Digest, raw); err != nil {
		return result, err
	}
	meta := CharacterPackageVersion{PackageID: p.Manifest.PackageID, Version: p.Manifest.Version, CharacterID: p.Character.ID, Digest: p.Digest, Bytes: len(raw)}
	if existing {
		meta = old
	} else if err = tx.QueryRow(ctx, "INSERT INTO character_package_versions(package_id,version,character_id,digest,bytes,created_by) VALUES($1,$2,$3,$4,$5,$6) RETURNING created_at", meta.PackageID, meta.Version, meta.CharacterID, meta.Digest, meta.Bytes, actor).Scan(&meta.CreatedAt); err != nil {
		return result, err
	}
	d, err = saveDraft(ctx, tx, actor, d)
	if err != nil {
		return result, err
	}
	if err = auditContent(ctx, tx, actor, "character_package.import", p.Character.ID, reason, map[string]any{"packageId": meta.PackageID, "version": meta.Version, "digest": meta.Digest, "revision": d.Revision}); err != nil {
		return result, err
	}
	result = CharacterPackageImport{Draft: d, Package: meta}
	return result, tx.Commit(ctx)
}

func (s *Store) OriginalCharacterPackage(ctx context.Context, characterID, version string, packageIDs ...string) ([]byte, error) {
	packageID := ""
	if len(packageIDs) > 0 {
		packageID = packageIDs[0]
	}
	rows, err := s.Pool.Query(ctx, "SELECT digest,bytes FROM character_package_versions WHERE character_id=$1 AND version=$2 AND ($3='' OR package_id=$3) LIMIT 2", characterID, version, packageID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var digest string
	var size, count int
	for rows.Next() {
		count++
		if err = rows.Scan(&digest, &size); err != nil {
			return nil, err
		}
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}
	if count == 0 {
		return nil, ErrNotFound
	}
	if count > 1 {
		return nil, ErrConflict
	}
	r, err := s.packageRoot()
	if err != nil {
		return nil, err
	}
	defer r.Close()
	f, err := r.Open(digest + ".zip")
	if err != nil {
		return nil, err
	}
	defer f.Close()
	b, err := io.ReadAll(io.LimitReader(f, characterpkg.MaxCompressed+1))
	if err != nil {
		return nil, err
	}
	if len(b) != size || characterpkg.Digest(b) != digest {
		return nil, fmt.Errorf("original package checksum mismatch")
	}
	return b, nil
}
func (s *Store) characterAssetReader(ctx context.Context) characterpkg.AssetReader {
	return func(p string) ([]byte, string, error) {
		if tail, ok := strings.CutPrefix(p, "/api/v1/package-assets/"); ok {
			parts := strings.Split(tail, "/")
			if len(parts) != 2 {
				return nil, "", ErrInvalid
			}
			m, e := s.packageMedia(parts[0], parts[1])
			return m.Bytes, m.MIME, e
		}
		if strings.HasPrefix(p, "/api/v1/assets/") {
			id := strings.TrimPrefix(p, "/api/v1/assets/")
			if !content.AssetID.MatchString(id) {
				return nil, "", ErrInvalid
			}
			a, e := s.Asset(ctx, id)
			return a.Data, a.MIME, e
		}
		if !strings.HasPrefix(p, "assets/") || path.Clean(p) != p || !filepath.IsLocal(filepath.FromSlash(p)) || strings.ContainsAny(p, "\\:\x00") || s.StaticAssetRoot == "" {
			return nil, "", fmt.Errorf("%w: 静态素材路径不受支持或STATIC_DIR未配置", ErrInvalid)
		}
		r, e := os.OpenRoot(s.StaticAssetRoot)
		if e != nil {
			return nil, "", fmt.Errorf("静态资源目录无法打开")
		}
		defer r.Close()
		f, e := r.Open(filepath.FromSlash(p))
		if e != nil {
			return nil, "", fmt.Errorf("静态素材不存在: %s", p)
		}
		defer f.Close()
		b, e := io.ReadAll(io.LimitReader(f, content.MaxUpload+1))
		if e != nil || len(b) > content.MaxUpload {
			return nil, "", fmt.Errorf("素材过大或不可读取")
		}
		mime := "image/jpeg"
		switch path.Ext(p) {
		case ".png":
			mime = "image/png"
		case ".webp":
			mime = "image/webp"
		case ".ogg":
			mime = "audio/ogg"
		}
		return b, mime, nil
	}
}
func (s *Store) BuildCharacterPackage(ctx context.Context, c content.Character, revision int64) ([]byte, error) {
	m := characterpkg.Manifest{PackageID: "export." + c.ID, Version: fmt.Sprintf("1.0.0-draft.%d", revision), Origin: c.PackageRef}
	if c.FormatVersion == 2 {
		read := s.characterAssetReader(ctx)
		return characterpkg.BuildV2(c, m, func(p string) ([]byte, string, error) {
			b, mime, err := read(p)
			if err == nil {
				return b, mime, nil
			}
			hash, ok := characterpkg.OfficialMediaHash(p)
			if !ok {
				return nil, "", err
			}
			refs := []*content.PackageRef{c.PackageRef}
			for _, skin := range c.Skins {
				refs = append(refs, skin.PackageRef)
			}
			for _, r := range refs {
				if r != nil {
					if a, e := s.packageMedia(r.Checksum, hash); e == nil {
						return a.Bytes, a.MIME, nil
					}
				}
			}
			return nil, "", err
		})
	}
	seen := map[string]bool{}
	add := func(skills []content.Skill) {
		for _, sk := range skills {
			if sk.Implementation != nil && !seen[sk.Implementation.Handler] {
				m.Requires.EngineCapabilities = append(m.Requires.EngineCapabilities, sk.Implementation.Handler)
				seen[sk.Implementation.Handler] = true
			}
		}
	}
	add(c.Skills)
	for _, mode := range c.ModeProfiles {
		if mode.Skills != nil {
			add(*mode.Skills)
		}
	}
	if c.Presentation != nil {
		for _, fx := range c.Presentation.Effects {
			m.Requires.UICapabilities = append(m.Requires.UICapabilities, fx.Preset)
		}
	}
	return characterpkg.Build(c, m, s.characterAssetReader(ctx))
}
func (s *Store) ExportDraftCharacterPackage(ctx context.Context, actor, id string, salon ...bool) ([]byte, error) {
	d, err := s.CatalogDraft(ctx, actor)
	if err != nil {
		return nil, err
	}
	chars := d.Document.Characters
	if len(salon) > 0 && salon[0] {
		chars = d.Document.SalonCharacters
	}
	for _, c := range chars {
		if c.ID == id {
			return s.BuildCharacterPackage(ctx, c, d.Revision)
		}
	}
	return nil, ErrNotFound
}
func (s *Store) ExportAllCharacterPackages(ctx context.Context, actor string, salon ...bool) ([]byte, error) {
	d, err := s.CatalogDraft(ctx, actor)
	if err != nil {
		return nil, err
	}
	files := map[string][]byte{}
	total := 0
	chars := d.Document.Characters
	format := 1
	if len(salon) > 0 && salon[0] {
		chars = d.Document.SalonCharacters
		format = 2
	}
	for _, c := range chars {
		if err = ctx.Err(); err != nil {
			return nil, err
		}
		b, e := s.BuildCharacterPackage(ctx, c, d.Revision)
		if e != nil {
			return nil, e
		}
		total += len(b)
		if total > 80*1024*1024 {
			return nil, fmt.Errorf("%w: 集合包超过80 MiB，请逐个下载", ErrInvalid)
		}
		files[c.ID+".mrs-character.zip"] = b
	}
	manifest, _ := json.MarshalIndent(map[string]any{"formatVersion": format, "type": "character-package-collection", "count": len(files), "source": "draft", "revision": d.Revision}, "", "  ")
	files["collection.json"] = manifest
	return characterpkg.Zip(files, false)
}
