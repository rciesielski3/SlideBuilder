import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WORLDS } from '../content/worlds';
import { freshProgress } from '../core';
import { RewardDialog } from './rewardDialog';
import type { ResultWindow } from './utils/game';
import { rewardView, type RewardView } from './utils/rewardView';

const painted = vi.hoisted(() => [] as string[]);
const frames = vi.hoisted(() => [] as unknown[]);
vi.mock('./canvasTexture', () => ({
  addCanvasTexture: (_scene: unknown, key: string): void => {
    painted.push(key);
  },
  sceneKey: (_scene: unknown, name: string): string => name,
}));
vi.mock('./drawHud', () => ({ DEFAULT_TRACK: {}, drawButtons: vi.fn() }));
vi.mock('./drawMenu', () => ({
  drawPreviewFrame: (_gfx: unknown, rect: unknown): void => {
    frames.push(rect);
  },
}));
vi.mock('./ui/dialog', () => ({ drawDialog: vi.fn() }));
vi.mock('./sheet', () => ({
  Sheet: class {
    bake = vi.fn();
    hide = vi.fn();
    destroy = vi.fn();
  },
}));

const screen = { width: 640, height: 360 };
const safe = { top: 0, right: 0, bottom: 0, left: 0 };

// every method of a Phaser object used here returns the object itself
const chain = (): object => {
  const target: object = new Proxy({}, { get: () => (): object => target });
  return target;
};
const removed: string[] = [];
const scene = {
  scale: { width: 640, height: 360, zoom: 1 },
  add: { text: chain },
  make: { graphics: chain, image: chain },
  textures: { remove: (key: string): number => removed.push(key) },
};

const viewOf = (window: ResultWindow): RewardView | undefined =>
  rewardView(window, freshProgress(), WORLDS, screen, safe);
const [, park, winter] = WORLDS;
if (!park || !winter) throw new Error('expected three worlds');

describe('the textures of the result windows', () => {
  beforeEach(() => {
    painted.length = 0;
    removed.length = 0;
    frames.length = 0;
  });

  it('keys the picture by kind and theme, frames the slide and frees each picture on change and on close', () => {
    const dialog = new RewardDialog(scene as never);
    dialog.update(viewOf({ kind: 'world', world: park }), screen, undefined);
    dialog.update(viewOf({ kind: 'world', world: park }), screen, 'go');
    expect(painted).toHaveLength(1);
    expect(painted[0]).toContain(`reward:world:${park.theme}:`);
    expect(removed).toEqual([]);
    expect(frames.at(-1)).toEqual(viewOf({ kind: 'world', world: park })?.picture.rect);

    dialog.update(viewOf({ kind: 'world', world: winter }), screen, undefined);
    expect(painted[1]).toContain(`reward:world:${winter.theme}:`);
    expect(removed).toEqual([painted[0]]);

    dialog.update(undefined, screen, undefined);
    expect(removed).toEqual(painted);
  });
});
