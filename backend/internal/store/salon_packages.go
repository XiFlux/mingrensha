package store

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strings"

	"github.com/jackc/pgx/v5"
	"mingrensha/backend/internal/basepack"
	"mingrensha/backend/internal/characterpkg"
	"mingrensha/backend/internal/content"
)

func draftHasPackage(d content.Document, digest string) bool {
	for _, c := range d.SalonCharacters {
		if c.PackageRef != nil && c.PackageRef.Checksum == digest {
			return true
		}
		for _, skin := range c.Skins {
			if skin.PackageRef != nil && skin.PackageRef.Checksum == digest {
				return true
			}
		}
	}
	return false
}
func applyV2Package(d *content.Document, p *characterpkg.Package, replace string, review bool) error {
	chars := d.SalonCharacters
	for i := range chars {
		c := &chars[i]
		if c.ID != p.Manifest.CharacterID {
			continue
		}
		if skin := p.Skin; skin != nil {
			for j, old := range c.Skins {
				if old.ID != skin.ID {
					continue
				}
				if old.PackageRef == nil {
					return fmt.Errorf("%w: 内置皮肤随角色包更新", ErrConflict)
				}
				if replace != c.ID {
					return fmt.Errorf("%w: 请确认替换同一角色的已有皮肤", ErrConflict)
				}
				c.Skins[j] = *skin
				return nil
			}
			c.Skins = append(c.Skins, *skin)
			return nil
		}
		if replace != c.ID {
			return fmt.Errorf("%w: 请确认替换同一正式角色", ErrConflict)
		}
		next := p.Character
		next.Enabled = c.Enabled
		// Preserve independently installed skins unless the new provider claims the same ID.
		for _, s := range c.Skins {
			if s.PackageRef != nil {
				next.Skins = append(next.Skins, s)
			}
		}
		*c = next
		return nil
	}
	if p.Skin != nil {
		return fmt.Errorf("%w: 先安装皮肤对应角色 %s", ErrInvalid, p.Manifest.CharacterID)
	}
	if replace != "" {
		return ErrNotFound
	}
	c := p.Character
	if review {
		enabled := false
		c.Enabled = &enabled
	}
	d.SalonCharacters = append(chars, c)
	return nil
}

// Register publication in the same transaction as the active pointer.
// A failed pre-publication or a private upload never becomes downloadable.
func registerPublished(ctx context.Context, tx pgx.Tx, d content.Document) error {
	if _, err := tx.Exec(ctx, "INSERT INTO catalog_public_releases(release_id) VALUES($1) ON CONFLICT DO NOTHING", d.ID); err != nil {
		return err
	}
	add := func(ref *content.PackageRef) error {
		if ref == nil {
			return nil
		}
		_, err := tx.Exec(ctx, "INSERT INTO catalog_public_packages(release_id,digest) VALUES($1,$2) ON CONFLICT DO NOTHING", d.ID, ref.Checksum)
		return err
	}
	for _, c := range d.SalonCharacters {
		if err := add(c.PackageRef); err != nil {
			return err
		}
		for _, skin := range c.Skins {
			if err := add(skin.PackageRef); err != nil {
				return err
			}
		}
	}
	return nil
}
func (s *Store) CatalogRelease(ctx context.Context, id string) (content.Document, error) {
	var raw []byte
	var d content.Document
	err := s.Pool.QueryRow(ctx, "SELECT r.document FROM catalog_releases r JOIN catalog_public_releases pub ON pub.release_id=r.id WHERE r.id=$1", id).Scan(&raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return d, ErrNotFound
	}
	if err != nil {
		return d, err
	}
	err = json.Unmarshal(raw, &d)
	return d, err
}

func (s *Store) readPackageDigest(digest string) ([]byte, error) {
	if !content.AssetID.MatchString(digest) {
		return nil, ErrNotFound
	}
	r, err := s.packageRoot()
	if err != nil {
		return nil, err
	}
	defer r.Close()
	f, err := r.Open(digest + ".zip")
	if errors.Is(err, fs.ErrNotExist) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	defer f.Close()
	b, err := io.ReadAll(io.LimitReader(f, characterpkg.MaxCompressed+1))
	if err != nil {
		return nil, err
	}
	if len(b) > characterpkg.MaxCompressed || characterpkg.Digest(b) != digest {
		return nil, fmt.Errorf("原始包校验失败")
	}
	return b, nil
}

// Read immutable originals before advancing the live pointer. This also
// detects incomplete restores of the private archive directory.
func (s *Store) verifyCatalogPackages(d content.Document) error {
	seen := map[string]bool{}
	check := func(ref *content.PackageRef) error {
		if ref == nil || seen[ref.Checksum] {
			return nil
		}
		seen[ref.Checksum] = true
		_, err := s.readPackageDigest(ref.Checksum)
		if err != nil {
			return fmt.Errorf("角色包 %s %s 原件不可用: %w", ref.ID, ref.Version, err)
		}
		return nil
	}
	for _, c := range d.SalonCharacters {
		// Catalogs predating v2 have static distribution URLs and no private original.
		dynamic := strings.HasPrefix(c.Portrait, "/api/v1/package-assets/")
		if dynamic {
			if err := check(c.PackageRef); err != nil {
				return err
			}
		}
		for _, skin := range c.Skins {
			if dynamic || strings.HasPrefix(skin.Portrait, "/api/v1/package-assets/") {
				if err := check(skin.PackageRef); err != nil {
					return err
				}
			}
		}
	}
	return nil
}

func (s *Store) PublishedPackage(ctx context.Context, release, digest string) ([]byte, error) {
	var ok bool
	if err := s.Pool.QueryRow(ctx, "SELECT EXISTS(SELECT 1 FROM catalog_public_packages WHERE release_id=$1 AND digest=$2)", release, digest).Scan(&ok); err != nil {
		return nil, err
	}
	if !ok {
		return nil, ErrNotFound
	}
	return s.readPackageDigest(digest)
}

func (s *Store) packageMedia(digest, asset string) (characterpkg.Media, error) {
	var empty characterpkg.Media
	if !content.AssetID.MatchString(digest) || !content.AssetID.MatchString(asset) {
		return empty, ErrNotFound
	}
	r, err := s.packageRoot()
	if err != nil {
		return empty, err
	}
	defer r.Close()
	// Cache validated media under its immutable digest. Both filesystem cache and
	// original ZIP are private; publication authorization is checked by the caller.
	cache := digest + ".media/" + asset
	if f, e := r.Open(cache); e == nil {
		b, e := io.ReadAll(io.LimitReader(f, content.MaxUpload+1))
		_ = f.Close()
		if e == nil && len(b) <= content.MaxUpload && characterpkg.Digest(b) == asset {
			return typedMedia(b), nil
		}
	}
	raw, err := s.readPackageDigest(digest)
	if err != nil {
		return empty, err
	}
	z, err := zip.NewReader(bytes.NewReader(raw), int64(len(raw)))
	if err != nil {
		return empty, err
	}
	for _, entry := range z.File {
		if !strings.HasPrefix(entry.Name, "assets/") || entry.UncompressedSize64 > content.MaxUpload {
			continue
		}
		f, e := entry.Open()
		if e != nil {
			return empty, e
		}
		b, e := io.ReadAll(io.LimitReader(f, content.MaxUpload+1))
		_ = f.Close()
		if e != nil {
			return empty, e
		}
		if characterpkg.Digest(b) == asset {
			if e = r.MkdirAll(digest+".media", 0700); e == nil {
				unique, e := ID()
				if e == nil {
					tmp := cache + "." + unique + ".tmp"
					if r.WriteFile(tmp, b, 0600) == nil {
						_ = r.Rename(tmp, cache)
					}
					_ = r.Remove(tmp)
				}
			}
			return typedMedia(b), nil
		}
	}
	return empty, ErrNotFound
}
func typedMedia(b []byte) characterpkg.Media {
	mime := http.DetectContentType(b)
	if bytes.HasPrefix(b, []byte("OggS")) {
		mime = "audio/ogg"
	}
	return characterpkg.Media{MIME: mime, Bytes: b}
}
func (s *Store) PublishedPackageMedia(ctx context.Context, digest, asset string) (characterpkg.Media, error) {
	var ok bool
	if err := s.Pool.QueryRow(ctx, "SELECT EXISTS(SELECT 1 FROM catalog_public_packages WHERE digest=$1)", digest).Scan(&ok); err != nil {
		return characterpkg.Media{}, err
	}
	if !ok {
		return characterpkg.Media{}, ErrNotFound
	}
	return s.packageMedia(digest, asset)
}

// A bare host may start with an empty catalog. An incomplete installation
// containing archives without an index must not masquerade as a bare host.
func (s *Store) officialPackageRoot() (*os.Root, error) {
	incomplete := ""
	dirs := []string{filepath.Join(filepath.Dir(s.StaticAssetRoot), "character-packages"), filepath.Join(s.AppRoot, "current", "character-packages"), filepath.Join(s.AppRoot, "character-packages"), filepath.Join(s.StaticAssetRoot, "assets", "packages"), filepath.Join(s.AppRoot, "public", "assets", "packages")}
	if s.DistributionRoot != "" {
		dirs = []string{filepath.Join(s.DistributionRoot, "character-packages"), filepath.Join(s.DistributionRoot, "web", "assets", "packages")}
	}
	for _, dir := range dirs {
		entries, err := os.ReadDir(dir)
		if errors.Is(err, fs.ErrNotExist) {
			continue
		}
		if err != nil {
			return nil, err
		}
		for _, entry := range entries {
			if !entry.IsDir() && entry.Name() == "index.json" {
				return os.OpenRoot(dir)
			}
			if strings.HasSuffix(entry.Name(), ".zip") {
				incomplete = dir
			}
		}
	}
	if incomplete != "" {
		return nil, fmt.Errorf("%s 缺少 index.json", incomplete)
	}
	if s.DistributionRoot != "" {
		return nil, fmt.Errorf("候选发行包缺少 character-packages/index.json")
	}
	return nil, nil
}
func (s *Store) SeedOfficialCatalog(ctx context.Context) error {
	root, err := s.officialPackageRoot()
	if err != nil {
		return err
	}
	index := content.PackageIndex{FormatVersion: 2, RulesDigest: content.RulesDigest(nil), Packages: []content.PackageEntry{}}
	if root != nil {
		defer root.Close()
		file, err := root.Open("index.json")
		if err != nil {
			return err
		}
		rawIndex, err := io.ReadAll(io.LimitReader(file, (8<<20)+1))
		_ = file.Close()
		if err != nil {
			return err
		}
		if len(rawIndex) > 8<<20 || json.Unmarshal(rawIndex, &index) != nil || index.FormatVersion != 2 || index.Packages == nil || len(index.Packages) > 1000 {
			return fmt.Errorf("正式目录 index.json 无效")
		}
	}
	var roster = content.Document{SalonCharacters: []content.Character{}}
	seen := map[string]bool{}
	// Validate the actual archives. The web index is a convenience view, never an authority for skills.
	metas := make([]CharacterPackageVersion, 0, len(index.Packages))
	entries := slices.Clone(index.Packages)
	slices.SortStableFunc(entries, func(a, b content.PackageEntry) int { return strings.Compare(a.Kind, b.Kind) })
	for _, v := range entries {
		if !content.AssetID.MatchString(v.SHA256) || v.Filename != path.Base(v.Filename) || v.Filename != v.ID+"-"+v.Version+".mrs-"+v.Kind+".zip" || seen[v.ID] {
			return fmt.Errorf("无效或重复的分发包 %s", v.Filename)
		}
		seen[v.ID] = true
		file, e := root.Open(v.Filename)
		if e != nil {
			return e
		}
		b, e := io.ReadAll(io.LimitReader(file, characterpkg.MaxCompressed+1))
		_ = file.Close()
		if e != nil {
			return e
		}
		if len(b) > characterpkg.MaxCompressed || characterpkg.Digest(b) != v.SHA256 {
			return fmt.Errorf("分发包校验失败 %s", v.Filename)
		}
		p, e := characterpkg.Read(b, characterpkg.V2EngineCapabilities, characterpkg.V2UICapabilities)
		if e != nil {
			return fmt.Errorf("%s: %w", v.Filename, e)
		}
		if p.Manifest.FormatVersion != 2 || p.Manifest.PackageID != v.ID || p.Manifest.Version != v.Version || p.Manifest.Kind != v.Kind || p.Manifest.CharacterID != v.CharacterID {
			return fmt.Errorf("%s 与目录清单不一致", v.Filename)
		}
		if e = applyV2Package(&roster, p, "", false); e != nil {
			return e
		}
		if e = s.saveOriginalPackage(v.SHA256, b); e != nil {
			return e
		}
		metas = append(metas, CharacterPackageVersion{PackageID: v.ID, Version: v.Version, CharacterID: v.CharacterID, Digest: v.SHA256, Bytes: len(b)})
	}
	if content.RulesDigest(roster.SalonCharacters) != index.RulesDigest {
		return fmt.Errorf("官方目录规则摘要与实际角色包不一致")
	}
	base := basepack.Freeze(nil)
	baseFiles := []string{filepath.Join(filepath.Dir(s.StaticAssetRoot), "rules", "standard.json"), filepath.Join(s.StaticAssetRoot, "assets", "rules", "standard.json")}
	if s.DistributionRoot != "" {
		baseFiles = []string{filepath.Join(s.DistributionRoot, "rules", "standard.json"), filepath.Join(s.DistributionRoot, "web", "assets", "rules", "standard.json")}
	}
	for _, fileName := range baseFiles {
		b, e := os.ReadFile(fileName)
		if errors.Is(e, fs.ErrNotExist) {
			continue
		}
		if e != nil {
			return e
		}
		if e = basepack.Validate(b); e != nil {
			return e
		}
		base = b
		break
	}
	if err = content.ValidateSalonPackages(roster.SalonCharacters, base); err != nil {
		return err
	}
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if _, err = tx.Exec(ctx, "SELECT pg_advisory_xact_lock(73619203)"); err != nil {
		return err
	}
	for _, m := range metas {
		var digest string
		err = tx.QueryRow(ctx, "INSERT INTO character_package_versions(package_id,version,character_id,digest,bytes) VALUES($1,$2,$3,$4,$5) ON CONFLICT(package_id,version) DO UPDATE SET version=excluded.version RETURNING digest", m.PackageID, m.Version, m.CharacterID, m.Digest, m.Bytes).Scan(&digest)
		if err != nil {
			return err
		}
		if digest != m.Digest {
			return fmt.Errorf("官方包 %s %s 已存在不同内容，请提升包版本", m.PackageID, m.Version)
		}
	}
	var raw []byte
	var doc content.Document
	if err = tx.QueryRow(ctx, "SELECT r.document FROM catalog_current c JOIN catalog_releases r ON r.id=c.release_id WHERE c.singleton FOR UPDATE OF c").Scan(&raw); err != nil {
		return err
	}
	if err = json.Unmarshal(raw, &doc); err != nil {
		return err
	}
	// Explicit custom release selections continue to control new rooms on upgrade.
	if doc.SalonCharacters != nil && (root == nil || !strings.HasPrefix(doc.ID, "official-")) {
		return tx.Commit(ctx)
	}
	previous := doc.ID
	doc.SalonCharacters = roster.SalonCharacters
	doc.BaseRules = base
	doc.ID = ""
	versionBytes, err := json.Marshal(doc)
	if err != nil {
		return err
	}
	// Canonicalize embedded JSON object ordering across PostgreSQL JSONB round trips.
	var clean any
	if err = json.Unmarshal(versionBytes, &clean); err != nil {
		return err
	}
	versionBytes, _ = json.Marshal(clean)
	doc.ID = "official-" + characterpkg.Digest(versionBytes)[:24]
	if previous == doc.ID {
		return tx.Commit(ctx)
	}
	b, _ := json.Marshal(doc)
	if _, err = tx.Exec(ctx, "INSERT INTO catalog_releases(id,checksum,document) VALUES($1,$2,$3) ON CONFLICT(id) DO NOTHING", doc.ID, characterpkg.Digest(b), b); err != nil {
		return err
	}
	if err = registerPublished(ctx, tx, doc); err != nil {
		return err
	}
	if _, err = tx.Exec(ctx, "UPDATE catalog_current SET release_id=$1 WHERE singleton", doc.ID); err != nil {
		return err
	}
	// Move only an untouched draft. Pending edits retain their explicit base and revision.
	if _, err = tx.Exec(ctx, "UPDATE catalog_drafts d SET document=$1,base_release_id=$2,revision=revision+1,updated_at=now() FROM catalog_releases prev WHERE d.singleton AND prev.id=$3 AND d.base_release_id=prev.id AND d.document=prev.document", b, doc.ID, previous); err != nil {
		return err
	}
	return tx.Commit(ctx)
}
