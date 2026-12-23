import { describe, expect, it } from 'vitest';
import { buildTrack, groundYOf, TRACK_START } from '../../core';
import { jointsOf, TRACK_PAD_DP, trackBox, trackStale, type TrackKey } from './trackLayer';

const nodes = buildTrack({ ...TRACK_START, pieces: ['straight', 'curve-down'] });
const key: TrackKey = { nodes, scale: 20, ratio: 2, themeId: 'playground' };

describe('track image cache', () => {
  it('is stale before the first build', () => {
    expect(trackStale(undefined, key)).toBe(true);
  });

  it('stays valid while only the camera pans, which changes no key field', () => {
    expect(trackStale(key, { ...key })).toBe(false);
  });

  it('goes stale when the piece list changes and a new node list is built', () => {
    const more = buildTrack({ ...TRACK_START, pieces: ['straight', 'curve-down', 'straight'] });
    expect(trackStale(key, { ...key, nodes: more })).toBe(true);
  });

  it.each([{ scale: 21 }, { ratio: 3 }, { themeId: 'park' }])('goes stale when %j changes', (patch) => {
    expect(trackStale(key, { ...key, ...patch })).toBe(true);
  });
});

describe('track box', () => {
  it('holds the nodes and the ground with the wall padding on every side', () => {
    const box = trackBox(nodes, groundYOf(nodes), 20);
    const pad = TRACK_PAD_DP / 20;
    expect(box.left).toBeCloseTo(Math.min(...nodes.map((n) => n.x)) - pad);
    expect(box.top).toBeCloseTo(Math.max(...nodes.map((n) => n.y)) + pad);
    expect(box.height / 20).toBeCloseTo(box.top - groundYOf(nodes) + pad);
  });
});

describe('piece joints', () => {
  it('sit at the piece boundaries but not at the track ends, counting a bump as four metres', () => {
    const pieces = ['straight', 'bump', 'curve-down'] as const;
    const track = buildTrack({ ...TRACK_START, pieces: [...pieces] });
    const at = jointsOf(pieces, track).map((n) => n.distance);
    expect(at).toHaveLength(2);
    expect(at[0]).toBeCloseTo(2);
    expect(at[1]).toBeCloseTo(6);
  });

  it('has none for zero or one piece', () => {
    expect(jointsOf([], nodes)).toEqual([]);
    expect(jointsOf(['straight'], buildTrack({ ...TRACK_START, pieces: ['straight'] }))).toEqual([]);
  });
});
