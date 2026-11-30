package seed

import _ "embed"

// Catalog is exported from the unchanged TypeScript definitions with npm run export:backend.
//
//go:embed catalog.json
var Catalog []byte

// LegacySalon is frozen solely for old saves/catalogs without a pinned roster.
// It is deliberately independent of the official package distribution build.
//
//go:embed legacy-salon-v01517.json
var LegacySalon []byte
