import { offsetRight, type Point, type TrackNode } from '../../core';

export const TRACK_WIDTH_PX = 8;

// the stroke hangs under the track line, so its top edge is what the rider sits on
export const trackStroke = (nodes: readonly TrackNode[], scale: number, width: number = TRACK_WIDTH_PX): Point[] =>
  offsetRight(nodes, width / 2 / scale);
