import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { CARD_DEFS, buildDeck } from '../src/game/cards';
import { CARD_RULES } from '../src/game/cardRules';
import { CHARACTERS, startingHealth } from '../src/game/characters';
import { skillsOf } from '../src/game/skills';
import { MODES, MODE_BALANCE } from '../src/game/modes';
import { ART_ZOOM, CARD_ART } from '../src/ui/CardFace';
import { createGame, DEMO6_CONFIG, TUTORIAL_CONFIG, JIANG_DEMO_CONFIG, SONG_DEMO_CONFIG, SHINJI_DEMO_CONFIG, WANGYQ_DEMO_CONFIG, LANPING_DEMO_CONFIG, WANGJW_DEMO_CONFIG } from '../src/game/reducer';
import type { CardKind, GameConfig } from '../src/game/types';

const sha = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');
const output = (path: string, value: unknown) => writeFileSync(path, JSON.stringify(value, null, 2) + '\n');
mkdirSync('backend/seed', { recursive: true });
mkdirSync('backend/testdata', { recursive: true });
const definitions = {
  schemaVersion: 1,
  cards: Object.entries(CARD_DEFS).map(([id, def]) => ({
    id, behaviorKey: id, ...def, rules: CARD_RULES[id as CardKind], enabled: true,
    artwork: { path: CARD_ART[id as CardKind], zoom: ART_ZOOM[id as CardKind], focus: '50% 50%' },
  })),
  characters: CHARACTERS.map(c => ({ ...c, ...startingHealth(c.id), skills: skillsOf(c.id) })),
  decks: { basic: buildDeck('basic'), junzheng: buildDeck('junzheng') },
  modes: MODES,
  modeBalance: MODE_BALANCE,
};
const catalog = { id: `baseline-${sha(JSON.stringify(definitions)).slice(0, 16)}`, ...definitions };
output('backend/seed/catalog.json', catalog);

const configs: GameConfig[] = [DEMO6_CONFIG, TUTORIAL_CONFIG, JIANG_DEMO_CONFIG, SONG_DEMO_CONFIG, SHINJI_DEMO_CONFIG, WANGYQ_DEMO_CONFIG, LANPING_DEMO_CONFIG, WANGJW_DEMO_CONFIG,
  { mode: 'team4', seed: 123, humanSeat: 3, chars: ['daili', 'luxun', 'songml', 'wangjw'] },
  { mode: 'landlord3', seed: 123, humanSeat: 2, chars: ['songml', 'daili', 'jiang'] },
];
const fixtures = configs.map((config, i) => ({
  id: `opening-${i + 1}-${config.mode}-${config.chars[0]}`, config, expected: createGame(config),
}));
output('backend/testdata/typescript-openings.json', { schemaVersion: 1, fixtures });

function files(path: string): string[] {
  return readdirSync(path, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? files(join(path, entry.name)) : [join(path, entry.name)]);
}
const manifest = Object.fromEntries(files('src').sort().map(path => [relative('.', path).replaceAll('\\', '/'), sha(readFileSync(path))]));
output('backend/testdata/frontend-baseline.json', { schemaVersion: 1, files: manifest });
console.log(JSON.stringify({ release: catalog.id, cards: catalog.cards.length, characters: catalog.characters.length, fixtures: fixtures.length, frontendFiles: Object.keys(manifest).length }));
