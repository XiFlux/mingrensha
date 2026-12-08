import { currentCatalog,catalogInstalled, type PackageCharacter,subscribeCatalog, packageCharacter, portraitFor } from '../packages/catalog';
import type * as API from './characters.contract';
import { nativeRule, nativeValue } from '../native';
export type { Faction } from './characters.contract';
export type { CharacterDef } from './characters.contract';
export let CHARACTERS:PackageCharacter[] = catalogInstalled()?currentCatalog().characters:nativeValue<PackageCharacter[]>("CHARACTERS");
subscribeCatalog(()=>{CHARACTERS=currentCatalog().characters;});
export const DEMO_CHARS = nativeValue<typeof API.DEMO_CHARS>("DEMO_CHARS");
export const SEAT_ORDER = nativeValue<typeof API.SEAT_ORDER>("SEAT_ORDER");
export const SEAT_LABEL = nativeValue<typeof API.SEAT_LABEL>("SEAT_LABEL");
const legacyCharacter = nativeRule<typeof API.charOf>("charOf");
export function charOf(id:string) {
  const c=packageCharacter(id);
  if(c)return {...c,...portraitFor(c)};
  const legacy=legacyCharacter(id);
  const frameStyle={objectPosition:legacy.focus};
  return {...legacy,frameStyle,galleryStyle:frameStyle};
}
export type { Form } from './characters.contract';
const legacyDisplay = nativeRule<typeof API.displayOf>("displayOf");
export function displayOf(id:string,form:API.Form=false) {
  const c=packageCharacter(id);
  if(c)return portraitFor(c,form===true?'awakened':form||'default');
  const focus=legacyCharacter(id).focus;
  const frameStyle={objectPosition:focus};
  return {...legacyDisplay(id,form),fullPortrait:undefined,fallbacks:[] as string[],focus,frameStyle,galleryStyle:frameStyle};
}
export const formOf = nativeRule<typeof API.formOf>("formOf");
export const startingHealth = nativeRule<typeof API.startingHealth>("startingHealth");
