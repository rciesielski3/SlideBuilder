import {
  groundYOf,
  RIDER_HEIGHT,
  standingPose,
  type DraftRun,
  type Playback,
  type Point,
  type RagdollPose,
  type TrackNode,
} from '../../core';
import { boundsPoints } from './ragdollView';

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

export const fitBounds = (points: readonly Point[], screen: Size, margin: number): ViewTransform => {
  const { minX, maxX, minY, maxY } = boundsOf(points);
  const worldW = maxX - minX || 1;
  const worldH = maxY - minY || 1;
  const scale = Math.max(0, Math.min((screen.width - 2 * margin) / worldW, (screen.height - 2 * margin) / worldH));
  return {
    scale,
    toScreen: (p) => ({ x: margin + (p.x - minX) * scale, y: margin + (maxY - p.y) * scale }),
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

const centredFit = (points: readonly Point[], screen: Size, margin: number): ViewTransform => {
  const { minX, maxX, minY, maxY } = boundsOf(points);
  const scale = Math.min(fitBounds(points, screen, margin).scale, MAX_BUILD_SCALE);
  return centredOn(
    { x: (minX + maxX) / 2, y: (minY + maxY) / 2 },
    { x: screen.width / 2, y: screen.height / 2 },
    scale,
  );
};

export const buildView = (
  nodes: readonly TrackNode[],
  screen: Size,
  barHeight: number,
  margin: number,
): ViewTransform =>
  centredFit([...nodes, ...towerBase(nodes)], { width: screen.width, height: screen.height - barHeight }, margin);

export const poseOf = (playback: Playback): RagdollPose => {
  if (!('rider' in playback)) return playback.pose;
  if (playback.phase === 'done' && playback.pose) return playback.pose;
  return standingPose(playback.rider, playback.rider.heading);
};

export const focusOf = (playback: Playback): Point => poseOf(playback).torso;

type PlaybackCamera = (run: Pick<DraftRun, 'nodes' | 'crash'>, screen: Size, focus: Point) => ViewTransform;

export const playbackCamera = (margin: number): PlaybackCamera => {
  let cached: { run: Parameters<PlaybackCamera>[0]; screen: Size; fit: ViewTransform } | undefined;
  return (run, screen, focus) => {
    if (cached?.run !== run || cached.screen.width !== screen.width || cached.screen.height !== screen.height) {
      const { nodes, crash } = run;
      const headroom = nodes.map(({ x, y }) => ({ x, y: y + RIDER_HEIGHT }));
      const points = [...boundsPoints(nodes, crash), ...towerBase(nodes), ...headroom];
      cached = { run, screen, fit: centredFit(points, screen, margin) };
    }
    if (cached.fit.scale >= MIN_PLAYBACK_SCALE) return cached.fit;
    return centredOn(focus, { x: screen.width / 2, y: screen.height / 2 }, MIN_PLAYBACK_SCALE);
  };
};
