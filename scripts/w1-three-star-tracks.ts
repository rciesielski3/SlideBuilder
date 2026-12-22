import { readFileSync, writeFileSync } from 'node:fs';
import { canAddPiece } from '../src/core/draft';
import { levelContext, parseWorld, type LevelDef, type WorldDef } from '../src/core/levels';
import { starsOn } from '../src/content/starsOn';
import type { PieceKind } from '../src/core/track';
import { createRng, type Rng } from '../src/core/utils/rng';

const OUT = 'src/content/fixtures/w1-three-star-tracks.json';
const PER_LEVEL = 100;
const MAX_ATTEMPTS = 60_000;
const SEED = 20261222;

const randomTrack = (world: WorldDef, level: LevelDef, rng: Rng): PieceKind[] => {
  const context = levelContext(world, level);
  const pieces: PieceKind[] = [];
  while (pieces.length < level.budget) {
    const options = context.pieces.filter((kind) => canAddPiece({ pieces }, kind, context));
    const pick = options[Math.floor(rng() * options.length)];
    if (!pick) break;
    pieces.push(pick);
  }
  return pieces;
};

const world = parseWorld(JSON.parse(readFileSync('src/content/worlds/w1.json', 'utf8')) as unknown);
const tracks: Record<string, string[]> = {};
world.levels.forEach((level, i) => {
  const rng = createRng(SEED + i);
  const found = new Set<string>();
  for (let attempt = 0; attempt < MAX_ATTEMPTS && found.size < PER_LEVEL; attempt++) {
    const pieces = randomTrack(world, level, rng);
    if (starsOn(world, level, pieces) === 3) found.add(pieces.join(','));
  }
  tracks[level.id] = [...found];
  process.stdout.write(`${level.id} ${String(found.size)}\n`);
});
writeFileSync(OUT, `${JSON.stringify(tracks, null, 2)}\n`);
