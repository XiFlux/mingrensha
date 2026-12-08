export type Artwork = { path: string; zoom: number; focus: string };
export type CardDefinition = {
  id: string; behaviorKey: string; kind: string; name: string; type: string; text: string; needsTarget: boolean;
  equip?: { slot: string; range?: number }; rules: { timing: string; target: string; effect: string }; enabled: boolean; artwork: Artwork;
};
export type SkillImplementation = { type:'native'|'template'; handler:string };
export type SkillDefinition = { id: string; name: string; tag: string; text: string; derived?: boolean; implementation?:SkillImplementation; params?:Record<string,number> };
export type CharacterMode = 'online.identity5'|'local.identity5'|'local.team4'|'local.landlord3';
export type CharacterModeProfile = { enabled:boolean; initialHp?:number; maxHp?:number; skills?:SkillDefinition[] };
export type CharacterPresentation = { forms?:Record<string,{condition:'awakened'|'mission_success'|'mission_fail';name?:string;portrait:string}>; effects?:Record<string,{preset:'wave'|'petals'|'transform'|'form-change';asset?:string;durationMs?:number}> };
export type SkillCapability = { type:'native'|'template';handler:string;modes:CharacterMode[];params?:Record<string,{min:number;max:number;default:number}> };
export type CharacterDefinition = {
  id: string; name: string; faction: string; female: boolean; portrait: string; focus: string; tone: string[];
  formatVersion?:number;
  voices?:import('../src/salon/packages/catalog').PackageVoice[];
  skins?:import('../src/salon/packages/catalog').PackageSkin[];
  brief: string; biography: string; hp: number; maxHp: number; initialHp?: number; skills: SkillDefinition[]; enabled?: boolean;
  awakenedName?: string; awakenedPortrait?: string; forms?: Record<string, { name?: string; portrait: string }>;
  packageRef?:{id:string;version:string;checksum:string};modeProfiles?:Partial<Record<CharacterMode,CharacterModeProfile>>;presentation?:CharacterPresentation;
};
export type DeckCard = { id: string; kind: string; suit: string; rank: number };
export type CatalogDocument = {
  id: string; schemaVersion: number; cards: CardDefinition[]; characters: CharacterDefinition[]; salonCharacters?:CharacterDefinition[];
  decks: Record<string, DeckCard[]>; modes: unknown; modeBalance: unknown;
  baseRules?:import('./formalRules').FormalBaseRules;
};
export type CatalogDraft = { revision: number; baseReleaseId: string; document: CatalogDocument; updatedAt: string; hasChanges: boolean; legacySalon?:boolean };
export type CatalogRelease = { id: string; createdAt: string; cards: number; formalCards: number; characters: number; formalCharacters?:number; current: boolean };
export type MediaAsset = { id: string; mime: string; width: number; height: number; bytes: number; createdAt: string; published: boolean };
