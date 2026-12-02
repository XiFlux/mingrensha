package store

import (
	"context"
	"encoding/json"
	"fmt"
	"sort"

	"mingrensha/backend/internal/basepack"
	"mingrensha/backend/internal/characterpkg"
	"mingrensha/backend/internal/content"
)

type PackageEditor struct {
	Revision int64                     `json:"revision"`
	Ref      content.PackageRef        `json:"ref"`
	Source   characterpkg.EditorSource `json:"source"`
	Modes    []string                  `json:"modes"`
}

func editorRef(d Draft, id, skin string) (content.PackageRef, error) {
	for _, c := range d.Document.SalonCharacters {
		if c.ID != id {
			continue
		}
		ref := c.PackageRef
		if skin != "" {
			ref = nil
			for _, s := range c.Skins {
				if s.ID == skin {
					ref = s.PackageRef
					break
				}
			}
		}
		if ref == nil {
			return content.PackageRef{}, fmt.Errorf("%w: 该条目没有独立原包，请先导入对应 ZIP", ErrInvalid)
		}
		return *ref, nil
	}
	return content.PackageRef{}, ErrNotFound
}

func (s *Store) PackageEditor(ctx context.Context, actor, id, skin string) (PackageEditor, error) {
	var out PackageEditor
	d, err := s.CatalogDraft(ctx, actor)
	if err != nil {
		return out, err
	}
	ref, err := editorRef(d, id, skin)
	if err != nil {
		return out, err
	}
	raw, err := s.readPackageDigest(ref.Checksum)
	if err != nil {
		return out, err
	}
	out.Source, err = characterpkg.Source(raw)
	if err != nil {
		return out, err
	}
	var base struct {
		Profiles map[string]struct {
			Family string `json:"family"`
		} `json:"profiles"`
	}
	if err = json.Unmarshal(basepack.Freeze(d.Document.BaseRules), &base); err != nil {
		return out, err
	}
	for mode, profile := range base.Profiles {
		if profile.Family == "practice" {
			continue
		}
		for _, platform := range []string{"local", "online"} {
			if basepack.SupportsMode(platform, mode) {
				out.Modes = append(out.Modes, platform+"."+mode)
			}
		}
	}
	sort.Strings(out.Modes)
	out.Ref, out.Revision = ref, d.Revision
	return out, err
}

func (s *Store) DerivePackage(ctx context.Context, actor, id, skin string, revision int64, digest, reason string, edit characterpkg.SourceEdits) (CharacterPackageImport, error) {
	var out CharacterPackageImport
	d, err := s.CatalogDraft(ctx, actor)
	if err != nil {
		return out, err
	}
	ref, err := editorRef(d, id, skin)
	if err != nil {
		return out, err
	}
	if d.Revision != revision || ref.Checksum != digest {
		return out, ErrConflict
	}
	raw, err := s.readPackageDigest(ref.Checksum)
	if err != nil {
		return out, err
	}
	pkg, b, err := characterpkg.Derive(raw, edit)
	if err != nil {
		return out, fmt.Errorf("%w: %s", ErrInvalid, err)
	}
	return s.ImportCharacterPackage(ctx, actor, revision, reason, id, pkg, b)
}

func (s *Store) PackageEditorMedia(ctx context.Context, actor, id, skin, digest, asset string) (characterpkg.Media, error) {
	d, err := s.CatalogDraft(ctx, actor)
	if err != nil {
		return characterpkg.Media{}, err
	}
	ref, err := editorRef(d, id, skin)
	if err != nil {
		return characterpkg.Media{}, err
	}
	if ref.Checksum != digest {
		return characterpkg.Media{}, ErrConflict
	}
	return s.packageMedia(digest, asset)
}

// MergePackageUpdate writes the administrator's file choices as one new draft version.
func (s *Store) MergePackageUpdate(ctx context.Context, actor string, revision int64, replace, reason string, p *characterpkg.Package, raw []byte, retain []string, version string) (CharacterPackageImport, error) {
	var out CharacterPackageImport
	if replace != p.Manifest.CharacterID || replace == "" {
		return out, ErrInvalid
	}
	d, err := s.CatalogDraft(ctx, actor)
	if err != nil {
		return out, err
	}
	if revision != d.Revision {
		return out, ErrConflict
	}
	skin := ""
	if p.Skin != nil {
		skin = p.Skin.ID
	}
	ref, err := editorRef(d, replace, skin)
	if err != nil {
		return out, err
	}
	local, err := s.readPackageDigest(ref.Checksum)
	if err != nil {
		return out, err
	}
	merged, b, err := characterpkg.MergeSource(local, raw, retain, version)
	if err != nil {
		return out, fmt.Errorf("%w: %s", ErrInvalid, err)
	}
	return s.ImportCharacterPackage(ctx, actor, revision, reason, replace, merged, b)
}

// Inspect a replacement against the currently selected draft, before importing.
func (s *Store) PackageReplacementChanges(ctx context.Context, actor string, revision int64, p *characterpkg.Package, raw []byte) (map[string]string, error) {
	d, err := s.CatalogDraft(ctx, actor)
	if err != nil {
		return nil, err
	}
	if revision != d.Revision {
		return nil, ErrConflict
	}
	skin := ""
	if p.Skin != nil {
		skin = p.Skin.ID
	}
	for _, c := range d.Document.SalonCharacters {
		if c.ID != p.Manifest.CharacterID {
			continue
		}
		ref := c.PackageRef
		if skin != "" {
			ref = nil
			for _, s := range c.Skins {
				if s.ID == skin {
					ref = s.PackageRef
					break
				}
			}
		}
		if ref == nil {
			break
		}
		prev, err := s.readPackageDigest(ref.Checksum)
		if err != nil {
			return nil, err
		}
		return characterpkg.SourceChanges(prev, raw)
	}
	return nil, nil
}
