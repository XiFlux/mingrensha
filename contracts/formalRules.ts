import type { DeckCard } from './content';

export interface FormalCard {
  kind: string;
  name: string;
  text: string;
  type: string;
  needsTarget: boolean;
  artwork?: {path:string; zoom?:number; focus?:string; scene?:string};
  voices?: Partial<Record<'male'|'female', string>>;
  rules?: {timing:string; target:string; effect:string};
  equip?: {slot:string; range?:number};
}
export interface FormalEffect {
  use:string;
  needsTarget?:boolean;
  amount?:number;
  response?:string;
  slot?:string;
  range?:number;
}
export interface FormalProfile {
  family:string;
  count:number;
  hand:number;
  deck:string;
  skillDeck?:string;
  seatHands?:Record<string,number>;
  roles?:string[];
}
export interface FormalBaseRules {
  cards:Record<string,FormalCard>;
  effects:Record<string,FormalEffect>;
  profiles:Record<string,FormalProfile>;
  decks:Record<string,DeckCard[]>;
  modes:Record<string,{name:string}>;
  roles:Record<string,{name:string}>;
  suitNames:Record<string,string>;
  suitSymbols:Record<string,string>;
  ranks:string[];
}
