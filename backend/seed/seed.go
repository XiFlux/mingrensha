package seed

import _ "embed"

// Catalog is exported from the unchanged TypeScript definitions with npm run export:backend.
//
//go:embed catalog.json
var Catalog []byte
