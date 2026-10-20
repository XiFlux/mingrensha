export type Artwork = { path: string; zoom: number; focus: string };
export type CardDefinition = {
  id: string; behaviorKey: string; kind: string; name: string; type: string; text: string; needsTarget: boolean;
  equip?: { slot: string; range?: number }; rules: { timing: string; target: string; effect: string }; enabled: boolean; artwork: Artwork;
};
export type SkillDefinition = { id: string; name: string; tag: string; text: string; derived?: boolean };
export type CharacterDefinition = {
  id: string; name: string; faction: string; female: boolean; portrait: string; focus: string; tone: string[];
  brief: string; biography: string; hp: number; maxHp: number; initialHp?: number; skills: SkillDefinition[]; enabled?: boolean;
  awakenedName?: string; awakenedPortrait?: string; forms?: Record<string, { name?: string; portrait: string }>;
};
export type DeckCard = { id: string; kind: string; suit: string; rank: number };
export type CatalogDocument = {
  id: string; schemaVersion: number; cards: CardDefinition[]; characters: CharacterDefinition[];
  decks: Record<string, DeckCard[]>; modes: unknown; modeBalance: unknown;
};
export type CatalogDraft = { revision: number; baseReleaseId: string; document: CatalogDocument; updatedAt: string; hasChanges: boolean };
export type CatalogRelease = { id: string; createdAt: string; cards: number; characters: number; current: boolean };
export type MediaAsset = { id: string; mime: string; width: number; height: number; bytes: number; createdAt: string; published: boolean };
