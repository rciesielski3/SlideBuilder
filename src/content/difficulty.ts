export const DIFFICULTY_TARGETS: Readonly<Record<string, readonly number[]>> = {
  // speed goals compare in km/h as shown on screen; w1-L1 has 8 tracks, so one track is 12.5 pp
  w1: [0.4, 0.25, 0.2, 0.15, 0.12, 0.1, 0.06, 0.04, 0.02, 0.01],
  w2: [0.12, 0.1, 0.08, 0.07, 0.06, 0.05, 0.035, 0.025, 0.015, 0.01],
  w3: [0.15, 0.12, 0.1, 0.08, 0.065, 0.05, 0.04, 0.03, 0.015, 0.01],
  w4: [0.18, 0.15, 0.12, 0.1, 0.08, 0.06, 0.05, 0.035, 0.02, 0.01],
};

export const targetShare = (worldId: string, levelIndex: number): number | undefined =>
  DIFFICULTY_TARGETS[worldId]?.[levelIndex];
