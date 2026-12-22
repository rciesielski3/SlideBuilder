import { MAX_PIECES } from '../draft';
import { PIECES, type PieceKind } from '../track';
import {
  WORLD_SCHEMA_VERSION,
  type Goal,
  type LevelDef,
  type PhysicsModifier,
  type Reward,
  type WorldDef,
} from './schema';

export type WorldMigration = (json: Record<string, unknown>) => Record<string, unknown>;

export const migrateWorld: Readonly<Record<number, WorldMigration>> = {};

const PIECE_KINDS = Object.keys(PIECES);
const PHYSICS_KEYS = ['gravityScale', 'frictionScale', 'dragScale'] as const;
const PHYSICS_MIN = 0.5;
const PHYSICS_MAX = 2;
const VALUE_GOALS = ['minHops', 'minTopSpeed', 'maxTime', 'minScore'];
const FLAG_GOALS = ['finish', 'landOnFeet'];

type Obj = Record<string, unknown>;

const fail = (path: string, message: string): never => {
  throw new Error(`${path}: ${message}`);
};

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

const obj = (v: unknown, path: string): Obj => (isObj(v) ? v : fail(path, 'expected object'));

const str = (v: unknown, path: string): string =>
  typeof v === 'string' && v.length > 0 ? v : fail(path, 'expected non-empty string');

const arr = (v: unknown, path: string): unknown[] => (Array.isArray(v) ? v : fail(path, 'expected array'));

const int = (v: unknown, path: string, min: number, max = Infinity): number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max
    ? v
    : fail(path, `expected integer >= ${String(min)}${max === Infinity ? '' : ` and <= ${String(max)}`}`);

const positive = (v: unknown, path: string): number =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : fail(path, 'expected finite number > 0');

const finite = (v: unknown, path: string): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fail(path, 'expected finite number');

const pieceKind = (v: unknown, path: string): PieceKind =>
  typeof v === 'string' && PIECE_KINDS.includes(v) ? (v as PieceKind) : fail(path, 'unknown piece kind');

const pieceList = (v: unknown, path: string): PieceKind[] =>
  arr(v, path).map((p, i) => pieceKind(p, `${path}[${String(i)}]`));

const physics = (v: unknown, path: string): PhysicsModifier => {
  const o = obj(v, path);
  const out: Record<string, number> = {};
  for (const key of Object.keys(o)) {
    if (!(PHYSICS_KEYS as readonly string[]).includes(key)) fail(`${path}.${key}`, 'unknown field');
  }
  for (const key of PHYSICS_KEYS) {
    if (o[key] === undefined) continue;
    const n = finite(o[key], `${path}.${key}`);
    if (n < PHYSICS_MIN || n > PHYSICS_MAX) {
      fail(`${path}.${key}`, `expected ${String(PHYSICS_MIN)}..${String(PHYSICS_MAX)}`);
    }
    out[key] = n;
  }
  return out;
};

const goal = (v: unknown, path: string): Goal => {
  const o = obj(v, path);
  const type = o.type;
  if (typeof type !== 'string') return fail(`${path}.type`, 'expected string');
  if (FLAG_GOALS.includes(type)) return { type } as Goal;
  if (VALUE_GOALS.includes(type)) return { type, value: positive(o.value, `${path}.value`) } as Goal;
  return fail(`${path}.type`, `unknown goal "${type}"`);
};

const stars = (v: unknown, path: string): [Goal, Goal, Goal] => {
  const list = arr(v, path);
  if (list.length !== 3) fail(path, 'expected 3 goals');
  const [a, b, c] = list.map((g, i) => goal(g, `${path}[${String(i)}]`)) as [Goal, Goal, Goal];
  if (a.type !== 'finish') fail(`${path}[0]`, 'first star must be finish');
  if (c.type !== 'minScore') fail(`${path}[2]`, 'third star must be minScore');
  if (b.type === 'finish' || b.type === 'minScore') {
    fail(`${path}[1]`, 'second star must not be finish or minScore');
  }
  return [a, b, c];
};

const reward = (v: unknown, path: string): Reward => {
  const o = obj(v, path);
  const kind = o.kind;
  if (kind !== 'skin' && kind !== 'piece') fail(`${path}.kind`, 'expected skin or piece');
  const when = o.when;
  if (when !== 'complete' && when !== 'threeStars') {
    fail(`${path}.when`, 'expected complete or threeStars');
  }
  const id = kind === 'piece' ? pieceKind(o.id, `${path}.id`) : str(o.id, `${path}.id`);
  return { kind, id, when } as Reward;
};

const level = (v: unknown, path: string, worldPieces: readonly PieceKind[]): LevelDef => {
  const o = obj(v, path);
  const id = str(o.id, `${path}.id`);
  const name = str(o.name, `${path}.name`);
  const budget = int(o.budget, `${path}.budget`, 1, MAX_PIECES);
  const own = o.pieces === undefined ? undefined : pieceList(o.pieces, `${path}.pieces`);
  own?.forEach((p, i) => {
    if (!worldPieces.includes(p)) fail(`${path}.pieces[${String(i)}]`, `"${p}" not in world pieces`);
  });
  const allowed = own ?? worldPieces;
  const reference = pieceList(o.reference, `${path}.reference`);
  if (reference.length > budget) fail(`${path}.reference`, `longer than budget ${String(budget)}`);
  reference.forEach((p, i) => {
    if (!allowed.includes(p)) fail(`${path}.reference[${String(i)}]`, `"${p}" not allowed in level`);
  });
  let start: LevelDef['start'];
  if (o.start !== undefined) {
    const s = obj(o.start, `${path}.start`);
    start = {
      ...(s.startHeadingDeg !== undefined && {
        startHeadingDeg: finite(s.startHeadingDeg, `${path}.start.startHeadingDeg`),
      }),
      ...(s.startSpeed !== undefined && {
        startSpeed: positive(s.startSpeed, `${path}.start.startSpeed`),
      }),
    };
  }
  return {
    id,
    name,
    budget,
    ...(own && { pieces: own }),
    ...(start && { start }),
    ...(o.physics !== undefined && { physics: physics(o.physics, `${path}.physics`) }),
    stars: stars(o.stars, `${path}.stars`),
    reference,
    ...(o.reward !== undefined && { reward: reward(o.reward, `${path}.reward`) }),
  };
};

const migrate = (json: unknown, migrations: Readonly<Record<number, WorldMigration>>, current: number): Obj => {
  let o = obj(json, 'world');
  let version = o.schemaVersion;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    fail('schemaVersion', 'expected positive integer');
  }
  if ((version as number) > current) {
    fail('schemaVersion', `unknown version ${String(version)}`);
  }
  while ((version as number) < current) {
    const step = migrations[version as number];
    if (!step) return fail('schemaVersion', `no migration from version ${String(version)}`);
    o = step(o);
    version = (version as number) + 1;
    o = { ...o, schemaVersion: version };
  }
  return o;
};

export const parseWorld = (
  json: unknown,
  migrations: Readonly<Record<number, WorldMigration>> = migrateWorld,
  currentVersion: number = WORLD_SCHEMA_VERSION,
): WorldDef => {
  const o = migrate(json, migrations, currentVersion);
  const pieces = pieceList(o.pieces, 'pieces');
  const unlock = obj(o.unlock, 'unlock');
  const levels = arr(o.levels, 'levels');
  if (levels.length === 0) fail('levels', 'expected at least one level');
  const parsed = levels.map((l, i) => level(l, `levels[${String(i)}]`, pieces));
  const seen = new Set<string>();
  parsed.forEach((l, i) => {
    if (seen.has(l.id)) fail(`levels[${String(i)}].id`, `duplicate level id "${l.id}"`);
    seen.add(l.id);
  });
  return {
    schemaVersion: WORLD_SCHEMA_VERSION,
    id: str(o.id, 'id'),
    order: int(o.order, 'order', 0),
    name: str(o.name, 'name'),
    theme: str(o.theme, 'theme'),
    pieces,
    ...(o.physics !== undefined && { physics: physics(o.physics, 'physics') }),
    unlock: { minStars: int(unlock.minStars, 'unlock.minStars', 0) },
    levels: parsed,
  };
};

export const validateWorlds = (worlds: readonly WorldDef[]): void => {
  const orders = new Set<number>();
  const ids = new Set<string>();
  worlds.forEach((w, wi) => {
    if (orders.has(w.order)) fail(`worlds[${String(wi)}].order`, `duplicate world order ${String(w.order)}`);
    orders.add(w.order);
    w.levels.forEach((l, li) => {
      if (ids.has(l.id)) fail(`worlds[${String(wi)}].levels[${String(li)}].id`, `duplicate level id "${l.id}"`);
      ids.add(l.id);
    });
  });
};
