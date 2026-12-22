import {
  PROGRESS_SCHEMA_VERSION,
  freshProgress,
  type LevelProgress,
  type LoadStatus,
  type Progress,
  type StarCount,
} from './schema';

type Obj = Record<string, unknown>;

export type ProgressMigration = (json: Obj) => Obj;

const addLookAndKeys: ProgressMigration = (o) => ({ ...o, look: {}, keyUnlocked: [], packs: [] });

export const migrateProgress: Readonly<Record<number, ProgressMigration>> = { 1: addLookAndKeys };

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

const parseLevel = (v: unknown): LevelProgress | undefined => {
  if (!isObj(v)) return undefined;
  const { stars, bestScore, attempts } = v;
  if (typeof stars !== 'number' || !Number.isInteger(stars) || stars < 0 || stars > 3) return undefined;
  if (typeof bestScore !== 'number' || !Number.isFinite(bestScore) || bestScore < 0) return undefined;
  if (typeof attempts !== 'number' || !Number.isInteger(attempts) || attempts < 0) return undefined;
  return { stars: stars as StarCount, bestScore, attempts };
};

const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');

const parseLook = (v: unknown): Record<string, string> =>
  isObj(v) ? Object.fromEntries(Object.entries(v).filter((e): e is [string, string] => typeof e[1] === 'string')) : {};

const parseCurrent = (o: Obj): Progress | undefined => {
  if (!isObj(o.levels) || !Array.isArray(o.rewards)) return undefined;
  if (!isStrings(o.rewards)) return undefined;
  const keyUnlocked = o.keyUnlocked ?? [];
  const packs = o.packs ?? [];
  if (!isStrings(keyUnlocked) || !isStrings(packs)) return undefined;
  const entries: [string, LevelProgress][] = [];
  for (const [id, raw] of Object.entries(o.levels)) {
    const level = parseLevel(raw);
    if (!level) return undefined;
    entries.push([id, level]);
  }
  return {
    schemaVersion: PROGRESS_SCHEMA_VERSION,
    levels: Object.fromEntries(entries),
    rewards: [...o.rewards],
    look: parseLook(o.look),
    keyUnlocked: [...keyUnlocked],
    packs: [...packs],
  };
};

const corrupt = (): { progress: Progress; status: LoadStatus } => ({
  progress: freshProgress(),
  status: 'corrupt',
});

// 'future' means the data came from a newer app: the caller must not overwrite the stored copy.
export const loadProgress = (
  raw: unknown,
  migrations: Readonly<Record<number, ProgressMigration>> = migrateProgress,
  currentVersion: number = PROGRESS_SCHEMA_VERSION,
): { progress: Progress; status: LoadStatus } => {
  if (raw === undefined || raw === null) return { progress: freshProgress(), status: 'fresh' };
  if (!isObj(raw)) return corrupt();
  const version = raw.schemaVersion;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) return corrupt();

  if (version > currentVersion) {
    return { progress: parseCurrent(raw) ?? freshProgress(), status: 'future' };
  }

  let o: Obj = raw;
  for (let v = version; v < currentVersion; v++) {
    const step = migrations[v];
    if (!step) return corrupt();
    try {
      o = { ...step(o), schemaVersion: v + 1 };
    } catch {
      return corrupt();
    }
  }
  const progress = parseCurrent(o);
  if (!progress) return corrupt();
  return { progress, status: version < currentVersion ? 'migrated' : 'ok' };
};
