import { describe, expect, it } from 'vitest';
import { MAX_PIECES, playbackAt, rideDraft, type DraftRun, type LevelContext, type PieceKind } from '../../core';
import { lowGravityContext } from '../testFixtures';
import { cameraFocus, focusOf, leadOf, playbackCamera } from './view';

const screen = { width: 844, height: 390 };
const insets = { top: 96, right: 32, bottom: 104, left: 72 };
const centreX = (insets.left + screen.width - insets.right) / 2;
const probe = { x: 0, y: 0 };

const straights = (count: number): PieceKind[] => Array.from({ length: count }, (): PieceKind => 'straight');
const runOf = (pieces: readonly PieceKind[], context?: LevelContext): DraftRun => {
  const run = rideDraft({ pieces }, context);
  if (!run) throw new Error('expected a run');
  return run;
};

interface Frame {
  readonly t: number;
  /** The camera's x in world metres. */
  readonly x: number;
  /** Where the rider's torso is on screen, from the centre of the play area. */
  readonly riderX: number;
  /** The rider's x in world metres. */
  readonly rider: number;
}

/** Feeds the camera as the scene does. A skip leaves the ride at `skipAt` seconds and shows the settled end from then on. */
const frames = (run: DraftRun, fps: number, until: number, skipAt = Number.POSITIVE_INFINITY): Frame[] => {
  const camera = playbackCamera();
  const focus = cameraFocus();
  const out: Frame[] = [];
  for (let i = 0; i / fps <= until; i++) {
    const t = i / fps;
    const at = t >= skipAt ? Number.POSITIVE_INFINITY : t;
    const playback = playbackAt(run.ride, run.crash, at, run.params.gravity);
    const view = camera(run, screen, insets, focus(playback, t, run.ride.time), t);
    const rider = focusOf(playback);
    const riderX = view.toScreen(rider).x - centreX;
    out.push({ t, x: -view.toScreen(probe).x / view.scale, riderX, rider: rider.x });
  }
  return out;
};

const stepsOf = (xs: readonly Frame[], fps: number): number[] =>
  xs.slice(1).map((f, i) => (f.x - (xs[i]?.x ?? 0)) * fps);
/** Change of speed from one frame to the next, in m/s². */
const accelerations = (xs: readonly Frame[], fps: number): number[] => {
  const speeds = stepsOf(xs, fps);
  return speeds.slice(1).map((v, i) => Math.abs(v - (speeds[i] ?? 0)) * fps);
};
const between = (xs: readonly Frame[], from: number, to: number): Frame[] => xs.filter(({ t }) => t >= from && t <= to);

const MAX_ACCELERATION = 60;
const cases = [
  ['long track, ends in a fall', runOf(straights(MAX_PIECES))],
  ['short track, ends on its feet', runOf(straights(6))],
  ['short track in low gravity, ends on its feet', runOf(straights(3), lowGravityContext())],
  ['long track in low gravity, ends on its feet', runOf(straights(MAX_PIECES), lowGravityContext())],
] as const;

describe.each(cases)('the camera on a %s', (_name, run) => {
  const end = run.ride.time;
  const crashEnd = run.crash?.crashEnd ?? 3;

  describe.each([60, 120])('at %i fps', (fps) => {
    it('keeps going forward over the landing and speeds up or slows down gently', () => {
      const landing = between(frames(run, fps, end + crashEnd), end - 1, end + crashEnd);
      expect(Math.min(...stepsOf(landing, fps))).toBeGreaterThanOrEqual(-0.01);
      expect(Math.max(...accelerations(landing, fps))).toBeLessThan(MAX_ACCELERATION);
    });

    it.skipIf(run.crash !== undefined)('does not run ahead of a rider who stands still', () => {
      for (const { riderX } of between(frames(run, fps, end + 4), end, end + 4))
        expect(riderX).toBeGreaterThanOrEqual(-1);
    });

    it.each([0.2, 0.6, 0.97])('does not turn into a cut when the ride is skipped %f of the way', (share) => {
      const all = frames(run, fps, end + 4, end * share);
      const gap = Math.abs((all.at(-1)?.x ?? 0) - (all.find(({ t }) => t >= end * share)?.x ?? 0));
      // the camera chases a place `gap` away: its speed may change by a share of that, never by the whole of it at once
      expect(Math.max(...accelerations(all, fps))).toBeLessThan(Math.max(MAX_ACCELERATION, gap * 40));
    });
  });
});

describe.each([
  ['short', runOf(['curve-down', 'curve-down', 'curve-down'], lowGravityContext())],
  ['bumpy', runOf(['bump', 'bump', 'bump'], lowGravityContext())],
])('the camera over a %s fall in low gravity', (_name, run) => {
  const end = run.ride.time + (run.crash?.crashEnd ?? 0);
  // a tumble, or a drop back onto the slide after a hop, jerks harder than a feet landing; falls at normal gravity reach this
  it.each([
    [60, 70],
    [120, 130],
  ])('goes back only as a rider who rolls back does, and changes speed gently, at %i fps', (fps, maxInFall) => {
    const landing = between(frames(run, fps, end), run.ride.time - 1, end);
    const rider = landing.map((f) => ({ ...f, x: f.rider }));
    expect(run.crash).toBeDefined();
    const riderSteps = stepsOf(rider, fps);
    expect(Math.min(...stepsOf(landing, fps))).toBeGreaterThanOrEqual(Math.min(0, ...riderSteps));
    for (const [i, step] of stepsOf(landing, fps).entries()) {
      // the camera lags, so the roll back it follows may be up to half a second old
      const recent = Math.min(...riderSteps.slice(Math.max(0, i - fps / 2), i + 1));
      if (step < -0.05) expect(recent).toBeLessThan(0);
    }
    expect(Math.max(...accelerations(landing, fps))).toBeLessThan(maxInFall);
  });
});

describe('the camera over the slow-motion replay', () => {
  const run = runOf(straights(MAX_PIECES));
  const replay = run.ride.time + (run.crash?.crashEnd ?? 0);

  it.each([60, 120])('changes speed gently when the replay cuts back to the fall at %i fps', (fps) => {
    const around = between(frames(run, fps, replay + 3), replay - 0.5, replay + 3);
    expect(Math.max(...accelerations(around, fps))).toBeLessThan(250);
  });
});

describe('the lead of the camera', () => {
  it('dies away from its last value once the rider has stopped, not at once', () => {
    const run = runOf(straights(6));
    const focus = cameraFocus();
    const riding = playbackAt(run.ride, run.crash, 1);
    const lead = leadOf(riding);
    expect(lead).toBeGreaterThan(0.5);
    expect(focus(riding, 1).x - focusOf(riding).x).toBeCloseTo(lead);

    const stopped = playbackAt(run.ride, run.crash, Number.POSITIVE_INFINITY);
    const rest = focusOf(stopped).x;
    const leads = Array.from({ length: 180 }, (_, i) => focus(stopped, 1 + (i + 1) / 60).x - rest);
    expect(leads[0]).toBeGreaterThan(lead * 0.5);
    expect(leads[0]).toBeLessThan(lead);
    for (const [i, value] of leads.slice(1).entries()) expect(value).toBeLessThanOrEqual((leads[i] ?? 0) + 1e-12);
    expect(leads.at(-1)).toBeLessThan(0.01);
  });
});
