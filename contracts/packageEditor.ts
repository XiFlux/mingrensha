import type { CatalogDraft } from './content';

export type PackageReference = { id: string; version: string; checksum: string };
export type SourceManifest = {
  kind: 'character' | 'skin';
  packageId: string;
  characterId: string;
  version: string;
  entry: string;
  skillOrder?: string[];
  origin?: PackageReference;
  dependencies?: Record<string, string>;
};
export type PackageEditorView = {
  revision: number;
  ref: PackageReference;
  modes: string[];
  source: {
    manifest: SourceManifest;
    documents: Record<string, unknown>;
    assets: Record<string, string>;
  };
};
export type PackageSaveResult = { draft: CatalogDraft };
