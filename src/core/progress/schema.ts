export const PROGRESS_SCHEMA_VERSION = 1;

export type StarCount = 0 | 1 | 2 | 3;

export interface LevelProgress {
  readonly stars: StarCount;
  readonly bestScore: number;
  readonly attempts: number;
}

export interface Progress {
  readonly schemaVersion: 1;
  readonly levels: Readonly<Record<string, LevelProgress>>;
  readonly rewards: readonly string[];
}

export type LoadStatus = 'ok' | 'migrated' | 'fresh' | 'corrupt' | 'future';

export const freshProgress = (): Progress => ({
  schemaVersion: PROGRESS_SCHEMA_VERSION,
  levels: {},
  rewards: [],
});
