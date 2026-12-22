export const PROGRESS_SCHEMA_VERSION = 2;

export type StarCount = 0 | 1 | 2 | 3;

export interface LevelProgress {
  readonly stars: StarCount;
  readonly bestScore: number;
  readonly attempts: number;
}

export interface Progress {
  readonly schemaVersion: 2;
  readonly levels: Readonly<Record<string, LevelProgress>>;
  readonly rewards: readonly string[];
  readonly look: Readonly<Record<string, string>>;
  readonly keyUnlocked: readonly string[];
  readonly packs: readonly string[];
}

export type LoadStatus = 'ok' | 'migrated' | 'fresh' | 'corrupt' | 'future';

export const freshProgress = (): Progress => ({
  schemaVersion: PROGRESS_SCHEMA_VERSION,
  levels: {},
  rewards: [],
  look: {},
  keyUnlocked: [],
  packs: [],
});
