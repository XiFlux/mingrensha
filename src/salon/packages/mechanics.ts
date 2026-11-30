import type { Player } from '../game/types';

// Only snapshots saved before packages existed lack a frozen list of capabilities.
const historical:Record<string,string>={
  "place-building": "xujiayin",
  "delayed-flood": "jiang",
  "deposit-bottom": "songml",
  "search-and-play": "daili",
  "matching-pair-volley": "huang",
  "mark-prey": "wangyq",
  "exchange-ink": "junpei",
  "end-deck-poison": "junpei",
  "global-draw-assault": "du",
  "health-cost-volley": "zhangxl",
  "use-other-ink": "shinji",
  "assassination-stock": "daili",
  "slash-levy": "zhang",
  "virtual-use-limit": "luxun",
  "legacy-qianru": "caiyp",
  "legacy-awakening": "lanping",
  "gift-type-truce": "zhangxl",
  "highest-health-response-lock": "huang",
  "armor-donation": "tokugawa_gashuin",
  "target-ink-arrange": "shinji",
  "conversion-mission": "wangjw",
  "copy-lost-kind": "luxun",
  "chain-ambush": "katsuragi_ren"
};
export function usesMechanic(p:Player,ability:string){
  if(p.skillsDisabled)return false;
  if(!p.packSheet)return historical[ability]===p.charId;
  const skill=p.packSheet.capabilities?.[ability];
  return !!skill && p.packEnabled?.[skill]!==false;
}
export function instrumentFor(p:Player) {
  return ["delayed-flood","legacy-qianru","deposit-bottom","place-building","search-and-play","legacy-awakening","mark-prey","copy-lost-kind","gift-type-truce","highest-health-response-lock","armor-donation","end-deck-poison","target-ink-arrange","conversion-mission","chain-ambush"].find(cap=>usesMechanic(p,cap));
}
