import { offsetRight, type Point, type TrackNode } from '../../core';

export const TRACK_WIDTH_PX = 8;

// the stroke hangs under the track line, so its top edge is what the rider sits on
export const trackStroke = (nodes: readonly TrackNode[], scale: number): Point[] =>
  offsetRight(nodes, TRACK_WIDTH_PX / 2 / scale);
