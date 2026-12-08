package store

import (
	"context"
	"fmt"
	"github.com/jackc/pgx/v5"
	"mingrensha/backend/internal/content"
)

func validateReleaseCandidate(ctx context.Context, tx pgx.Tx, doc content.Document) error {
	if err := content.Validate(doc, true); err != nil {
		return fmt.Errorf("%w: %s", ErrInvalid, err)
	}
	return checkAssets(ctx, tx, doc)
}

// Read the exact candidate once. The preview may finish after another editor saves,
// but its revision can never authorize publishing the later draft.
func (s *Store) CheckedDraft(ctx context.Context, actor string, revision int64) (Draft, error) {
	tx, err := s.contentTx(ctx, actor)
	if err != nil {
		return Draft{}, err
	}
	defer tx.Rollback(ctx)
	d, err := readDraft(ctx, tx)
	if err != nil {
		return Draft{}, err
	}
	if d.Revision != revision {
		return Draft{}, ErrConflict
	}
	if err = validateReleaseCandidate(ctx, tx, d.Document); err != nil {
		return Draft{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return Draft{}, err
	}
	if err = s.prepareReleaseMedia(ctx, d.Document); err != nil {
		return Draft{}, err
	}
	return d, nil
}

func (s *Store) prepareReleaseMedia(ctx context.Context, doc content.Document) error {
	if err := s.verifyCatalogPackages(doc); err != nil {
		return fmt.Errorf("%w: %s", ErrInvalid, err)
	}
	if err := s.VerifyFormalMedia(ctx, doc.BaseRules); err != nil {
		return err
	}
	return s.EnsureCatalogMedia(ctx, doc)
}
