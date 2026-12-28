export const DIFFICULTY_TARGETS: Readonly<Record<string, readonly number[]>> = {
  w1: [0.3, 0.25, 0.2, 0.15, 0.12, 0.1, 0.06, 0.04, 0.02, 0.01],
  w2: [0.12, 0.1, 0.08, 0.07, 0.06, 0.05, 0.035, 0.025, 0.015, 0.01],
  w3: [0.15, 0.12, 0.1, 0.08, 0.06, 0.05, 0.04, 0.03, 0.015, 0.01],
};

export const targetShare = (worldId: string, levelIndex: number): number | undefined =>
  DIFFICULTY_TARGETS[worldId]?.[levelIndex];
