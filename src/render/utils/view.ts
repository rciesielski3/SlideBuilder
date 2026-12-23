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
import { deckHeadroom } from './riderPose';
import { sceneExtent } from './stageProps';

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

/** `hudBottom` is where the opaque top strip ends; the deck rider's head has to stay below it. */
export const buildView = (
  nodes: readonly TrackNode[],
  screen: Size,
  insets: Insets,
  hudBottom = Number.NEGATIVE_INFINITY,
): ViewTransform => {
  const extent = sceneExtent(nodes);
  const view = centredFit(extent, screen, insets);
  const [start] = nodes;
  if (!start || view.scale === 0) return view;
  // the rider has a minimum size, so on a small scale it outgrows the framing of the tower
  const headroom = deckHeadroom(start, view.scale);
  if (view.toScreen(start).y - headroom >= hudBottom) return view;
  return centredFit([...extent, { x: start.x, y: start.y + headroom / view.scale }], screen, insets);
};

/** The menu's slide: fitted into `region` with its ground on `horizonY`, so it stands on the backdrop's grass. */
export const showcaseView = (nodes: readonly TrackNode[], region: Point & Size, horizonY: number): ViewTransform => {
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
  const scale = start && rough > 0 ? fit(deckHeadroom(start, rough) / rough) : rough;
  const left = region.x + (region.width - width * scale) / 2;
  return { scale, toScreen: (p) => ({ x: left + (p.x - minX) * scale, y: horizonY - (p.y - ground) * scale }) };
};

export const poseOf = (playback: Playback): RagdollPose => {
  if (!('rider' in playback)) return playback.pose;
  if (playback.phase === 'done' && playback.pose) return playback.pose;
  return seatedPose(playback.rider, playback.rider.heading);
};

export const focusOf = (playback: Playback): Point => poseOf(playback).torso;

type PlaybackCamera = (
  run: Pick<DraftRun, 'nodes' | 'ride' | 'crash'>,
  screen: Size,
  insets: Insets,
  focus: Point,
) => ViewTransform;

export const playbackCamera = (): PlaybackCamera => {
  let cached: { run: Parameters<PlaybackCamera>[0]; key: string; fit: ViewTransform } | undefined;
  return (run, screen, insets, focus) => {
    const { top, right, bottom, left } = insets;
    const key = [screen.width, screen.height, top, right, bottom, left].join();
    if (cached?.run !== run || cached.key !== key) {
      const { nodes, crash } = run;
      const riderPoints = run.ride.samples.map(({ x, y }) => ({ x, y }));
      const headroom = [...nodes, ...riderPoints].map(({ x, y }) => ({ x, y: y + RIDER_HEIGHT }));
      const points = [...boundsPoints(nodes, crash), ...towerBase(nodes), ...riderPoints, ...headroom];
      cached = { run, key, fit: centredFit(points, screen, insets) };
    }
    if (cached.fit.scale >= MIN_PLAYBACK_SCALE) return cached.fit;
    return centredOn(focus, centreOf(screen, insets), MIN_PLAYBACK_SCALE);
  };
};
