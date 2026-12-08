export type SkillCapability = { type: 'native' | 'template'; handler: string; modes: string[]; params?: Record<string, { min: number; max: number; default: number }> };
export type PackageCapabilities = {
  formatVersion: number; engineCapabilities: string[]; uiCapabilities: string[];
  skillCapabilities?: SkillCapability[];
  ruleLanguage?:Record<string,string[]>;
  formalModes: {local:string[];online:string[]};
  supportedAudioTypes?:string[];
  limits: { compressedBytes: number; expandedBytes: number; files: number; jsonBytes: number };
  supportedImageTypes: string[];
};
export type PackageMetadata = { packageId: string; version: string; characterId: string; digest: string; bytes: number; createdAt: string };
export const packageExportURL = (characterId: string, source = 'draft', version?: string, packageId?: string,ruleset?:string) => `/api/v1/admin/character-packages/${encodeURIComponent(characterId)}/export?${new URLSearchParams({ source, ...(version ? { version } : {}), ...(packageId ? { packageId } : {}),...(ruleset?{ruleset}:{}) })}`;
