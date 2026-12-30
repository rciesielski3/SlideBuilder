import {
  groundYOf,
  RIDER_HEIGHT,
  seatedPose,
  type DraftRun,
  type Playback,
  type Point,
  type RagdollPose,
  type TrackNode,
} from '../../core';
import type { Insets } from '../../platform/safeArea';
import { boundsPoints } from './ragdollView';
import { deckHeadroom, type Seat } from './riderPose';
import { flagPoint, sandboxSpan, sceneExtent } from './stageProps';

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface ViewTransform {
  readonly scale: number;
  readonly toScreen: (p: Point) => Point;
}

const boundsOf = (points: readonly Point[]): { minX: number; maxX: number; minY: number; maxY: number } => {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
};

export const fitBounds = (points: readonly Point[], screen: Size, insets: Insets): ViewTransform => {
  const { minX, maxX, minY, maxY } = boundsOf(points);
  const worldW = maxX - minX || 1;
  const worldH = maxY - minY || 1;
  const { top, right, bottom, left } = insets;
  const scale = Math.max(0, Math.min((screen.width - left - right) / worldW, (screen.height - top - bottom) / worldH));
  return {
    scale,
    toScreen: (p) => ({ x: left + (p.x - minX) * scale, y: top + (maxY - p.y) * scale }),
  };
};

export const MIN_RIDER_PX = 32;
export const MIN_PLAYBACK_SCALE = MIN_RIDER_PX / RIDER_HEIGHT;
export const MAX_BUILD_SCALE = 48;

const centredOn = (focus: Point, at: Point, scale: number): ViewTransform => ({
  scale,
  toScreen: (p) => ({ x: at.x + (p.x - focus.x) * scale, y: at.y - (p.y - focus.y) * scale }),
});

const towerBase = (nodes: readonly TrackNode[]): Point[] =>
  nodes.slice(0, 1).map(({ x }) => ({ x, y: groundYOf(nodes) }));

const centreOf = (screen: Size, { top, right, bottom, left }: Insets): Point => ({
  x: (left + screen.width - right) / 2,
  y: (top + screen.height - bottom) / 2,
});

const centredFit = (points: readonly Point[], screen: Size, insets: Insets): ViewTransform => {
  const { minX, maxX, minY, maxY } = boundsOf(points);
  const scale = Math.min(fitBounds(points, screen, insets).scale, MAX_BUILD_SCALE);
  return centredOn({ x: (minX + maxX) / 2, y: (minY + maxY) / 2 }, centreOf(screen, insets), scale);
};

/** `hudBottom` is where the opaque top strip ends; the deck rider's head, or the hat reaching `headTop` rider radii above it, has to stay below it. */
export const buildView = (
  nodes: readonly TrackNode[],
  screen: Size,
  insets: Insets,
  hudBottom = Number.NEGATIVE_INFINITY,
  headTop?: number,
  seat?: Seat,
): ViewTransform => {
  const extent = sceneExtent(nodes);
  const view = centredFit(extent, screen, insets);
  const [start] = nodes;
  if (!start || view.scale === 0) return view;
  // the rider has a minimum size, so on a small scale it outgrows the framing of the tower
  const clipped = ({ scale, toScreen }: ViewTransform): boolean =>
    toScreen(start).y - deckHeadroom(start, scale, headTop, seat) < hudBottom;
  if (!clipped(view)) return view;
  const roomy = ({ scale }: ViewTransform): ViewTransform => {
    const headroom = deckHeadroom(start, scale, headTop, seat);
    return centredFit([...extent, { x: start.x, y: start.y + headroom / scale }], screen, insets);
  };
  const fitted = roomy(view);
  // room measured at the larger scale can fall short at the smaller one, and a rider in a cart sits high enough to show it
  return seat && clipped(fitted) ? roomy(fitted) : fitted;
};

/** The menu's slide: fitted into `region` with its ground on `horizonY`, so it stands on the backdrop's grass. */
export const showcaseView = (
  nodes: readonly TrackNode[],
  region: Point & Size,
  horizonY: number,
  seat?: Seat,
): ViewTransform => {
  const [start] = nodes;
  const ground = groundYOf(nodes);
  const { minX, maxX, maxY } = boundsOf(sceneExtent(nodes));
  const width = maxX - minX || 1;
  const fit = (headroom: number): number =>
    Math.max(
      0,
      Math.min(MAX_BUILD_SCALE, region.width / width, (horizonY - region.y) / (maxY + headroom - ground || 1)),
    );
  const rough = fit(0);
  const scale = start && rough > 0 ? fit(deckHeadroom(start, rough, undefined, seat) / rough) : rough;
  const left = region.x + (region.width - width * scale) / 2;
  return { scale, toScreen: (p) => ({ x: left + (p.x - minX) * scale, y: horizonY - (p.y - ground) * scale }) };
};

export const poseOf = (playback: Playback): RagdollPose => {
  if (!('rider' in playback)) return playback.pose;
  if (playback.phase === 'done' && playback.pose) return playback.pose;
  return seatedPose(playback.rider, playback.rider.heading);
};

export const focusOf = (playback: Playback): Point => poseOf(playback).torso;

export const LEAD_MAX_M = 2.6;
const LEAD_SECONDS = 0.24;

export const leadOf = (playback: Playback): number =>
  playback.phase === 'ride' ? Math.min(LEAD_MAX_M, playback.rider.speed * LEAD_SECONDS) : 0;

const FOLLOW_X = 0.09;
const FOLLOW_Y = 0.11;
const FOLLOW_HZ = 60;
const MAX_FOLLOW_STEP_S = 0.1;
const MAX_TARGET_SPEED_MPS = 40;
const MIN_CUT_DT_S = 1 / 120;

/** Per-axis share of the way to the target covered in `dt` seconds, the same at any frame rate. */
export const followShare = (rate: number, dt: number): number => 1 - (1 - rate) ** (Math.max(0, dt) * FOLLOW_HZ);

const smooth = (x: number): number => x * x * (3 - 2 * x);

const LEAD_FADE = 0.09;
const LEAD_TAPER_S = 1;

/**
 * The camera looks ahead of a moving rider. A camera ahead of a rider who stops can only run on or turn back, so the
 * lead is taken off over the last `LEAD_TAPER_S` of the ride, and what is left when it ends dies away from its value.
 */
export const cameraFocus = (): ((playback: Playback, at?: number, rideEnd?: number) => Point) => {
  let last: { at: number; lead: number } | undefined;
  return (playback, at, rideEnd) => {
    const { x, y } = focusOf(playback);
    const left =
      at !== undefined && rideEnd !== undefined ? Math.max(0, rideEnd - at) / Math.min(LEAD_TAPER_S, rideEnd / 2) : 1;
    const wanted = leadOf(playback) * smooth(Math.min(1, left));
    const dt = last !== undefined && at !== undefined ? at - last.at : Number.NaN;
    // a clock that went back means a replay: the lead starts again from what is wanted
    const lead =
      last !== undefined && dt >= 0 && wanted < last.lead
        ? wanted + (last.lead - wanted) * (1 - followShare(LEAD_FADE, Math.min(dt, MAX_FOLLOW_STEP_S)))
        : wanted;
    last = at === undefined ? undefined : { at, lead };
    return { x: x + lead, y };
  };
};

export const INTRO_S = 0.5;

/**
 * The ride starts on the frame the builder last saw and settles into the playback camera over INTRO_S, so the
 * track is not re-fitted when the bottom bar goes. Both views are a scale and an offset, so blending the scale and
 * where `anchor` lands blends the whole frame.
 */
export const easeIntoPlayback = (
  from: ViewTransform | undefined,
  to: ViewTransform,
  anchor: Point,
  at: number,
): ViewTransform => {
  if (!from || at >= INTRO_S) return to;
  const share = smooth(Math.max(0, at) / INTRO_S);
  const start = from.toScreen(anchor);
  const end = to.toScreen(anchor);
  const scale = from.scale + (to.scale - from.scale) * share;
  const x = start.x + (end.x - start.x) * share;
  const y = start.y + (end.y - start.y) * share;
  return { scale, toScreen: (p) => ({ x: x + (p.x - anchor.x) * scale, y: y - (p.y - anchor.y) * scale }) };
};

type PlaybackCamera = (
  run: Pick<DraftRun, 'nodes' | 'ride' | 'crash'>,
  screen: Size,
  insets: Insets,
  focus: Point,
  at?: number,
) => ViewTransform;

export const playbackCamera = (): PlaybackCamera => {
  let cached: { run: Parameters<PlaybackCamera>[0]; key: string; fit: ViewTransform } | undefined;
  let eased: { run: Parameters<PlaybackCamera>[0]; at: number; focus: Point; target: Point; shift: Point } | undefined;
  // without a clock the focus is taken as is; with one it eases towards the target
  const follow = (run: Parameters<PlaybackCamera>[0], target: Point, at: number | undefined): Point => {
    const previous = eased;
    // the ragdoll answer replaces the run but not the ride, and the focus must not snap when it does
    const dt = previous?.run.ride === run.ride && at !== undefined ? at - previous.at : Number.NaN;
    // a clock that went back means a replay: start from the target again
    if (!previous || at === undefined || !(dt >= 0)) {
      eased = at === undefined ? undefined : { run, at, focus: target, target, shift: { x: 0, y: 0 } };
      return target;
    }
    const step = Math.min(dt, MAX_FOLLOW_STEP_S);
    // a cut in the target (the replay, a skipped ride) must not turn into a cut in the camera's speed: the camera
    // chases a target that runs into the new place instead
    const cut =
      Math.hypot(target.x - previous.target.x, target.y - previous.target.y) >
      MAX_TARGET_SPEED_MPS * Math.max(dt, MIN_CUT_DT_S);
    const held = {
      x: previous.shift.x - (cut ? target.x - previous.target.x : 0),
      y: previous.shift.y - (cut ? target.y - previous.target.y : 0),
    };
    const shift = { x: held.x * (1 - followShare(FOLLOW_X, step)), y: held.y * (1 - followShare(FOLLOW_Y, step)) };
    // the mean of the shift over the frame, so the frame length hardly matters
    const focus = {
      x: previous.focus.x + (target.x + (held.x + shift.x) / 2 - previous.focus.x) * followShare(FOLLOW_X, step),
      y: previous.focus.y + (target.y + (held.y + shift.y) / 2 - previous.focus.y) * followShare(FOLLOW_Y, step),
    };
    eased = { run, at, focus, target, shift };
    return focus;
  };
  return (run, screen, insets, target, at) => {
    const focus = follow(run, target, at);
    const { top, right, bottom, left } = insets;
    const key = [screen.width, screen.height, top, right, bottom, left].join();
    if (cached?.run !== run || cached.key !== key) {
      const { nodes, crash } = run;
      const riderPoints = run.ride.samples.map(({ x, y }) => ({ x, y }));
      const headroom = [...nodes, ...riderPoints].map(({ x, y }) => ({ x, y: y + RIDER_HEIGHT }));
      const props = [{ x: sandboxSpan(nodes).left, y: groundYOf(nodes) }, flagPoint(nodes)];
      const points = [...boundsPoints(nodes, crash), ...towerBase(nodes), ...props, ...riderPoints, ...headroom];
      cached = { run, key, fit: centredFit(points, screen, insets) };
    }
    if (cached.fit.scale >= MIN_PLAYBACK_SCALE) return cached.fit;
    return centredOn(focus, centreOf(screen, insets), MIN_PLAYBACK_SCALE);
  };
};
