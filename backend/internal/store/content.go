package store

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5"
	"mingrensha/backend/internal/basepack"
	"mingrensha/backend/internal/content"
)

var ErrForbidden = errors.New("content permission denied")
var ErrInvalid = errors.New("invalid content")
var ErrReferenced = errors.New("asset referenced")

type Draft struct {
	LegacySalon   bool             `json:"legacySalon,omitempty"`
	Revision      int64            `json:"revision"`
	BaseReleaseID string           `json:"baseReleaseId"`
	Document      content.Document `json:"document"`
	UpdatedAt     time.Time        `json:"updatedAt"`
	HasChanges    bool             `json:"hasChanges"`
}
type Release struct {
	FormalCards      int       `json:"formalCards"`
	FormalCharacters int       `json:"formalCharacters"`
	ID               string    `json:"id"`
	CreatedAt        time.Time `json:"createdAt"`
	Cards            int       `json:"cards"`
	Characters       int       `json:"characters"`
	Current          bool      `json:"current"`
}
type Asset struct {
	ID        string    `json:"id"`
	MIME      string    `json:"mime"`
	Width     int       `json:"width"`
	Height    int       `json:"height"`
	Bytes     int       `json:"bytes"`
	CreatedAt time.Time `json:"createdAt"`
	Published bool      `json:"published"`
	Data      []byte    `json:"-"`
	Thumbnail []byte    `json:"-"`
}

func (s *Store) contentTx(ctx context.Context, actor string) (pgx.Tx, error) {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	ok := false
	defer func() {
		if !ok {
			_ = tx.Rollback(ctx)
		}
	}()
	if _, err = tx.Exec(ctx, "SELECT pg_advisory_xact_lock(73619203)"); err != nil {
		return nil, err
	}
	var role, status string
	err = tx.QueryRow(ctx, "SELECT role,status FROM users WHERE id=$1 FOR SHARE", actor).Scan(&role, &status)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && (status != "active" || role != "system_admin")) {
		return nil, ErrForbidden
	}
	if err != nil {
		return nil, err
	}
	ok = true
	return tx, nil
}
func readDraft(ctx context.Context, tx pgx.Tx) (Draft, error) {
	var d Draft
	var raw, baseline []byte
	_, err := tx.Exec(ctx, "INSERT INTO catalog_drafts(singleton,base_release_id,document) SELECT true,r.id,r.document FROM catalog_releases r JOIN catalog_current c ON c.release_id=r.id WHERE c.singleton ON CONFLICT(singleton) DO NOTHING")
	if err != nil {
		return d, err
	}
	err = tx.QueryRow(ctx, "SELECT d.revision,d.base_release_id,d.document,d.updated_at,r.document FROM catalog_drafts d JOIN catalog_releases r ON r.id=d.base_release_id WHERE d.singleton FOR UPDATE OF d").Scan(&d.Revision, &d.BaseReleaseID, &raw, &d.UpdatedAt, &baseline)
	if errors.Is(err, pgx.ErrNoRows) {
		return d, ErrNotFound
	}
	if err != nil {
		return d, err
	}
	if err = json.Unmarshal(raw, &d.Document); err != nil {
		return d, err
	}
	// Historical immutable releases may contain empty maps/optional fields that
	// typed saves omit. Compare effective content, without rewriting history.
	var base content.Document
	if err = json.Unmarshal(baseline, &base); err != nil {
		return d, err
	}
	// Legacy immutable catalogs intentionally lacked the formal roster. Keep their
	// original bytes while allowing the administrator to manage the effective roster.
	if d.Document.SalonCharacters == nil {
		d.LegacySalon = true
		d.Document.SalonCharacters = content.BuiltinSalonCharacters()
	}
	if base.SalonCharacters == nil {
		base.SalonCharacters = content.BuiltinSalonCharacters()
	}
	currentCanonical, err := json.Marshal(d.Document)
	if err != nil {
		return d, err
	}
	baseCanonical, err := json.Marshal(base)
	if err != nil {
		return d, err
	}
	d.HasChanges = !bytes.Equal(currentCanonical, baseCanonical)
	return d, nil
}
func auditContent(ctx context.Context, tx pgx.Tx, actor, action, target, reason string, extra map[string]any) error {
	if extra == nil {
		extra = map[string]any{}
	}
	extra["reason"] = reason
	raw, _ := json.Marshal(extra)
	_, err := tx.Exec(ctx, "INSERT INTO admin_audit_logs(actor_id,action,target_id,details) VALUES($1,$2,$3,$4)", actor, action, target, raw)
	return err
}
func saveDraft(ctx context.Context, tx pgx.Tx, actor string, d Draft) (Draft, error) {
	raw, err := json.Marshal(d.Document)
	if err != nil {
		return d, err
	}
	_, err = tx.Exec(ctx, "UPDATE catalog_drafts SET document=$1,base_release_id=$2,revision=revision+1,updated_by=$3,updated_at=now() WHERE singleton", raw, d.BaseReleaseID, actor)
	if err != nil {
		return d, err
	}
	return readDraft(ctx, tx)
}
func checkAssets(ctx context.Context, tx pgx.Tx, d content.Document) error {
	for _, id := range content.Assets(d) {
		var exists bool
		if err := tx.QueryRow(ctx, "SELECT EXISTS(SELECT 1 FROM media_assets WHERE id=$1)", id).Scan(&exists); err != nil {
			return err
		}
		if !exists {
			return fmt.Errorf("%w: 图片 %s 不存在，请重新上传", ErrInvalid, id)
		}
	}
	return nil
}
func (s *Store) CatalogDraft(ctx context.Context, actor string) (Draft, error) {
	tx, err := s.contentTx(ctx, actor)
	if err != nil {
		return Draft{}, err
	}
	defer tx.Rollback(ctx)
	d, err := readDraft(ctx, tx)
	if err != nil {
		return d, err
	}
	return d, tx.Commit(ctx)
}
func strictContent(raw []byte, v any) error {
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(v); err != nil {
		return fmt.Errorf("%w: 设置字段或格式错误", ErrInvalid)
	}
	if err := dec.Decode(new(any)); !errors.Is(err, io.EOF) {
		return ErrInvalid
	}
	return nil
}
func (s *Store) mutateDraft(ctx context.Context, actor string, revision int64, reason, target string, change func(*content.Document) error) (Draft, error) {
	tx, err := s.contentTx(ctx, actor)
	if err != nil {
		return Draft{}, err
	}
	defer tx.Rollback(ctx)
	d, err := readDraft(ctx, tx)
	if err != nil {
		return d, err
	}
	if revision != d.Revision {
		return d, ErrConflict
	}
	if err = change(&d.Document); err != nil {
		return d, err
	}
	if err = content.Validate(d.Document, false); err != nil {
		return d, fmt.Errorf("%w: %s", ErrInvalid, err)
	}
	if err = checkAssets(ctx, tx, d.Document); err != nil {
		return d, err
	}
	d, err = saveDraft(ctx, tx, actor, d)
	if err != nil {
		return d, err
	}
	if err = auditContent(ctx, tx, actor, "catalog.draft.save", target, reason, map[string]any{"revision": d.Revision}); err != nil {
		return d, err
	}
	return d, tx.Commit(ctx)
}
func (s *Store) SaveCatalogItem(ctx context.Context, actor string, revision int64, kind, id string, raw []byte, create bool, reason string) (Draft, error) {
	return s.mutateDraft(ctx, actor, revision, reason, kind+"/"+id, func(d *content.Document) error {
		switch kind {
		case "cards":
			var item content.Card
			if err := strictContent(raw, &item); err != nil {
				return err
			}
			if item.ID != id {
				return ErrInvalid
			}
			for i, c := range d.Cards {
				if c.ID == id {
					if create {
						return ErrConflict
					}
					d.Cards[i] = item
					return nil
				}
			}
			if !create {
				return ErrNotFound
			}
			d.Cards = append(d.Cards, item)
		case "salon-characters":
			if create {
				return ErrInvalid
			}
			var change struct {
				Enabled    *bool  `json:"enabled"`
				RemoveSkin string `json:"removeSkin,omitempty"`
			}
			if err := strictContent(raw, &change); err != nil {
				return err
			}
			if (change.Enabled == nil) == (change.RemoveSkin == "") {
				return ErrInvalid
			}
			for i := range d.SalonCharacters {
				if d.SalonCharacters[i].ID == id {
					c := &d.SalonCharacters[i]
					if change.Enabled != nil {
						c.Enabled = change.Enabled
						return nil
					}
					for j, skin := range c.Skins {
						if skin.ID == change.RemoveSkin {
							if skin.PackageRef == nil || c.DefaultSkin == skin.ID {
								return fmt.Errorf("%w: 仅可移除独立外观", ErrInvalid)
							}
							c.Skins = append(c.Skins[:j], c.Skins[j+1:]...)
							return nil
						}
					}
					return ErrNotFound
				}
			}
			return ErrNotFound
		case "characters":
			var item content.Character
			if err := strictContent(raw, &item); err != nil {
				return err
			}
			if item.ID != id {
				return ErrInvalid
			}
			for i, c := range d.Characters {
				if c.ID == id {
					if create {
						return ErrConflict
					}
					d.Characters[i] = item
					return nil
				}
			}
			if !create {
				return ErrNotFound
			}
			d.Characters = append(d.Characters, item)
		default:
			return ErrInvalid
		}
		return nil
	})
}
func (s *Store) SaveDeck(ctx context.Context, actor string, revision int64, id string, deck []content.DeckCard, reason string) (Draft, error) {
	return s.mutateDraft(ctx, actor, revision, reason, "decks/"+id, func(d *content.Document) error {
		if id != "basic" && id != "junzheng" {
			return ErrInvalid
		}
		d.Decks[id] = deck
		return nil
	})
}
func (s *Store) PublishCatalog(ctx context.Context, actor string, revision int64, reason string) (Draft, error) {
	tx, err := s.contentTx(ctx, actor)
	if err != nil {
		return Draft{}, err
	}
	defer tx.Rollback(ctx)
	d, err := readDraft(ctx, tx)
	if err != nil {
		return d, err
	}
	if revision != d.Revision {
		return d, ErrConflict
	}
	if !d.HasChanges {
		return d, fmt.Errorf("%w: 草稿没有变更", ErrInvalid)
	}
	var current string
	if err = tx.QueryRow(ctx, "SELECT release_id FROM catalog_current WHERE singleton FOR UPDATE").Scan(&current); err != nil {
		return d, err
	}
	if current != d.BaseReleaseID {
		return d, ErrConflict
	}
	if err = validateReleaseCandidate(ctx, tx, d.Document); err != nil {
		return d, err
	}
	id, err := ID()
	if err != nil {
		return d, err
	}
	d.Document.ID = "content-" + id
	raw, _ := json.Marshal(d.Document)
	sum := sha256.Sum256(raw)
	// Only stage private bytes until the candidate and revision have both been verified.
	if err = auditContent(ctx, tx, actor, "catalog.prepare", d.Document.ID, reason, nil); err != nil {
		return d, err
	}
	if err = tx.Commit(ctx); err != nil {
		return d, err
	}
	if err = s.prepareReleaseMedia(ctx, d.Document); err != nil {
		return d, err
	}
	prepared := d.Document
	tx, err = s.contentTx(ctx, actor)
	if err != nil {
		return d, err
	}
	defer tx.Rollback(ctx)
	d, err = readDraft(ctx, tx)
	if err != nil {
		return d, err
	}
	if d.Revision != revision || d.BaseReleaseID != current {
		return d, ErrConflict
	}
	var active string
	if err = tx.QueryRow(ctx, "SELECT release_id FROM catalog_current WHERE singleton FOR UPDATE").Scan(&active); err != nil {
		return d, err
	}
	if active != current {
		return d, ErrConflict
	}
	d.Document = prepared
	if _, err = tx.Exec(ctx, "INSERT INTO catalog_releases(id,checksum,document) VALUES($1,$2,$3)", prepared.ID, hex.EncodeToString(sum[:]), raw); err != nil {
		return d, err
	}
	for _, asset := range content.Assets(prepared) {
		if _, err = tx.Exec(ctx, "INSERT INTO catalog_asset_refs(release_id,asset_id) VALUES($1,$2)", prepared.ID, asset); err != nil {
			return d, err
		}
	}
	if err = registerPublished(ctx, tx, d.Document); err != nil {
		return d, err
	}
	if _, err = tx.Exec(ctx, "UPDATE catalog_current SET release_id=$1 WHERE singleton", d.Document.ID); err != nil {
		return d, err
	}
	d.BaseReleaseID = d.Document.ID
	d, err = saveDraft(ctx, tx, actor, d)
	if err != nil {
		return d, err
	}
	if err = auditContent(ctx, tx, actor, "catalog.publish", d.BaseReleaseID, reason, map[string]any{"previousReleaseId": current}); err != nil {
		return d, err
	}
	if err = tx.Commit(ctx); err != nil {
		return d, err
	}
	// The API already serves the verified private copy. Mirror it to Nginx only after publication.
	if err = s.EnsureCatalogMedia(ctx, prepared); err != nil {
		slog.Warn("deferred public media mirror", "release", prepared.ID, "error", err)
	}
	return d, nil
}
func (s *Store) RollbackCatalog(ctx context.Context, actor string, revision int64, id, reason string) (Draft, error) {
	tx, err := s.contentTx(ctx, actor)
	if err != nil {
		return Draft{}, err
	}
	defer tx.Rollback(ctx)
	d, err := readDraft(ctx, tx)
	if err != nil {
		return d, err
	}
	if revision != d.Revision {
		return d, ErrConflict
	}
	if d.HasChanges {
		return d, fmt.Errorf("%w: 请先发布或明确放弃草稿，避免回滚覆盖未发布修改", ErrInvalid)
	}
	var raw []byte
	err = tx.QueryRow(ctx, "SELECT r.document FROM catalog_releases r JOIN catalog_public_releases p ON p.release_id=r.id WHERE r.id=$1", id).Scan(&raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return d, ErrNotFound
	}
	if err != nil {
		return d, err
	}
	previous := d.BaseReleaseID
	if previous == id {
		return d, fmt.Errorf("%w: 已经是当前版本", ErrInvalid)
	}
	var target content.Document
	if err = json.Unmarshal(raw, &target); err != nil {
		return d, err
	}
	// The release is immutable. Verify its bytes outside the draft lock, then
	// compare the revision again before changing either database pointer.
	if err = tx.Commit(ctx); err != nil {
		return d, err
	}
	if err = s.prepareReleaseMedia(ctx, target); err != nil {
		return d, err
	}
	tx, err = s.contentTx(ctx, actor)
	if err != nil {
		return d, err
	}
	defer tx.Rollback(ctx)
	d, err = readDraft(ctx, tx)
	if err != nil {
		return d, err
	}
	if d.Revision != revision || d.BaseReleaseID != previous || d.HasChanges {
		return d, ErrConflict
	}
	d.Document = target
	d.BaseReleaseID = id
	tag, err := tx.Exec(ctx, "UPDATE catalog_current SET release_id=$1 WHERE singleton AND release_id=$2", id, previous)
	if err != nil {
		return d, err
	}
	if tag.RowsAffected() != 1 {
		return d, ErrConflict
	}
	d, err = saveDraft(ctx, tx, actor, d)
	if err != nil {
		return d, err
	}
	if err = auditContent(ctx, tx, actor, "catalog.rollback", id, reason, map[string]any{"previousReleaseId": previous}); err != nil {
		return d, err
	}
	return d, tx.Commit(ctx)
}

func (s *Store) DiscardCatalogDraft(ctx context.Context, actor string, revision int64, reason string) (Draft, error) {
	tx, err := s.contentTx(ctx, actor)
	if err != nil {
		return Draft{}, err
	}
	defer tx.Rollback(ctx)
	d, err := readDraft(ctx, tx)
	if err != nil {
		return d, err
	}
	if revision != d.Revision {
		return d, ErrConflict
	}
	var raw []byte
	if err = tx.QueryRow(ctx, "SELECT r.id,r.document FROM catalog_releases r JOIN catalog_current c ON c.release_id=r.id WHERE c.singleton").Scan(&d.BaseReleaseID, &raw); err != nil {
		return d, err
	}
	d.Document = content.Document{}
	if err = json.Unmarshal(raw, &d.Document); err != nil {
		return d, err
	}
	d, err = saveDraft(ctx, tx, actor, d)
	if err != nil {
		return d, err
	}
	if err = auditContent(ctx, tx, actor, "catalog.draft.discard", d.BaseReleaseID, reason, map[string]any{"revision": d.Revision}); err != nil {
		return d, err
	}
	return d, tx.Commit(ctx)
}
func (s *Store) CatalogReleases(ctx context.Context) ([]Release, error) {
	var standard struct{ Cards map[string]json.RawMessage }
	if err := json.Unmarshal(basepack.Freeze(nil), &standard); err != nil {
		return nil, err
	}
	rows, err := s.Pool.Query(ctx, `SELECT r.id,r.created_at,jsonb_array_length(r.document->'cards'),jsonb_array_length(r.document->'characters'),
		coalesce(jsonb_array_length(r.document->'salonCharacters'),$1),r.id=c.release_id,
		CASE WHEN r.document->'baseRules'->'cards' IS NULL THEN $2 ELSE
		   (SELECT count(*) FROM jsonb_object_keys(r.document->'baseRules'->'cards')) END
		FROM catalog_releases r JOIN catalog_public_releases p ON p.release_id=r.id CROSS JOIN catalog_current c ORDER BY r.created_at DESC,r.id DESC LIMIT 100`, len(content.BuiltinSalonCharacters()), len(standard.Cards))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []Release{}
	for rows.Next() {
		var v Release
		if err = rows.Scan(&v.ID, &v.CreatedAt, &v.Cards, &v.Characters, &v.FormalCharacters, &v.Current, &v.FormalCards); err != nil {
			return nil, err
		}
		items = append(items, v)
	}
	return items, rows.Err()
}
func (s *Store) AddAsset(ctx context.Context, actor string, image content.Image) (Asset, error) {
	tx, err := s.contentTx(ctx, actor)
	if err != nil {
		return Asset{}, err
	}
	defer tx.Rollback(ctx)
	if s.Media != nil {
		if err = s.Media.Ensure(image.ID, image.MIME, image.Data, image.Thumbnail, false); err != nil {
			return Asset{}, err
		}
	}
	_, err = tx.Exec(ctx, "INSERT INTO media_assets(id,mime,width,height,data,thumbnail,created_by) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(id) DO NOTHING", image.ID, image.MIME, image.Width, image.Height, image.Data, image.Thumbnail, actor)
	if err != nil {
		return Asset{}, err
	}
	if err = auditContent(ctx, tx, actor, "asset.upload", image.ID, "上传卡面", map[string]any{"bytes": len(image.Data)}); err != nil {
		return Asset{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return Asset{}, err
	}
	return s.Asset(ctx, image.ID)
}

const assetColumns = "a.id,a.mime,a.width,a.height,octet_length(a.data),a.created_at,EXISTS(SELECT 1 FROM catalog_asset_refs r JOIN catalog_public_releases pub ON pub.release_id=r.release_id WHERE r.asset_id=a.id)"

func (s *Store) Asset(ctx context.Context, id string) (Asset, error) {
	var a Asset
	err := s.Pool.QueryRow(ctx, "SELECT "+assetColumns+",a.data,a.thumbnail FROM media_assets a WHERE a.id=$1", id).Scan(&a.ID, &a.MIME, &a.Width, &a.Height, &a.Bytes, &a.CreatedAt, &a.Published, &a.Data, &a.Thumbnail)
	if errors.Is(err, pgx.ErrNoRows) {
		err = ErrNotFound
	}
	return a, err
}
func (s *Store) AssetMetadata(ctx context.Context, id string) (Asset, error) {
	var a Asset
	err := s.Pool.QueryRow(ctx, "SELECT "+assetColumns+" FROM media_assets a WHERE a.id=$1", id).Scan(&a.ID, &a.MIME, &a.Width, &a.Height, &a.Bytes, &a.CreatedAt, &a.Published)
	if errors.Is(err, pgx.ErrNoRows) {
		err = ErrNotFound
	}
	return a, err
}
func (s *Store) Assets(ctx context.Context) ([]Asset, error) {
	rows, err := s.Pool.Query(ctx, "SELECT "+assetColumns+" FROM media_assets a ORDER BY a.created_at DESC,a.id LIMIT 100")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []Asset{}
	for rows.Next() {
		var a Asset
		if err = rows.Scan(&a.ID, &a.MIME, &a.Width, &a.Height, &a.Bytes, &a.CreatedAt, &a.Published); err != nil {
			return nil, err
		}
		items = append(items, a)
	}
	return items, rows.Err()
}
func (s *Store) DeleteAsset(ctx context.Context, actor, id, reason string) error {
	tx, err := s.contentTx(ctx, actor)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	d, err := readDraft(ctx, tx)
	if err != nil {
		return err
	}
	for _, ref := range content.Assets(d.Document) {
		if ref == id {
			return ErrReferenced
		}
	}
	var referenced bool
	if err = tx.QueryRow(ctx, "SELECT EXISTS(SELECT 1 FROM catalog_asset_refs WHERE asset_id=$1)", id).Scan(&referenced); err != nil {
		return err
	}
	if referenced {
		return ErrReferenced
	}
	tag, err := tx.Exec(ctx, "DELETE FROM media_assets WHERE id=$1", id)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	if err = auditContent(ctx, tx, actor, "asset.delete", id, reason, nil); err != nil {
		return err
	}
	if err = tx.Commit(ctx); err != nil {
		return err
	}
	if s.Media != nil {
		return s.Media.DeletePrivate(id)
	}
	return nil
}

func (s *Store) EnsureAssetMedia(ctx context.Context, a Asset) error {
	if s.Media == nil {
		return nil
	}
	if err := s.Media.Ensure(a.ID, a.MIME, a.Data, a.Thumbnail, a.Published); err != nil {
		return fmt.Errorf("media persistence failed: %w", err)
	}
	sum := sha256.Sum256(a.Thumbnail)
	_, err := s.Pool.Exec(ctx, "UPDATE media_assets SET disk_migrated_at=now(),thumbnail_checksum=$2 WHERE id=$1", a.ID, hex.EncodeToString(sum[:]))
	return err
}
func (s *Store) EnsureCatalogMedia(ctx context.Context, d content.Document) error {
	if s.Media == nil {
		return nil
	}
	for _, id := range content.Assets(d) {
		a, err := s.Asset(ctx, id)
		if err != nil {
			return err
		}
		if err = s.EnsureAssetMedia(ctx, a); err != nil {
			return err
		}
	}
	return nil
}
func (s *Store) MigrateAssets(ctx context.Context) error {
	if s.Media == nil {
		return fmt.Errorf("media storage is not configured")
	}
	rows, err := s.Pool.Query(ctx, "SELECT id FROM media_assets ORDER BY id")
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var id string
		if err = rows.Scan(&id); err != nil {
			return err
		}
		a, err := s.Asset(ctx, id)
		if err != nil {
			return err
		}
		if err = s.EnsureAssetMedia(ctx, a); err != nil {
			return err
		}
	}
	return rows.Err()
}

// ReconcileAssets avoids loading all legacy blobs on each normal startup. Explicit assets-migrate verifies full checksums.
func (s *Store) ReconcileAssets(ctx context.Context) error {
	if s.Media == nil {
		return nil
	}
	rows, err := s.Pool.Query(ctx, "SELECT "+assetColumns+",octet_length(a.thumbnail),a.disk_migrated_at IS NOT NULL FROM media_assets a ORDER BY a.id")
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var a Asset
		var thumbSize int
		var migrated bool
		if err = rows.Scan(&a.ID, &a.MIME, &a.Width, &a.Height, &a.Bytes, &a.CreatedAt, &a.Published, &thumbSize, &migrated); err != nil {
			return err
		}
		if migrated && s.Media.Healthy(a.ID, a.MIME, a.Bytes, thumbSize, a.Published) {
			continue
		}
		a, err = s.Asset(ctx, a.ID)
		if err != nil {
			return err
		}
		if err = s.EnsureAssetMedia(ctx, a); err != nil {
			return err
		}
	}
	return rows.Err()
}
