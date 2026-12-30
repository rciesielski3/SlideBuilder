import type * as Phaser from 'phaser';
import type { Point } from '../core';
import { drawSwitch } from './drawMenu';
import type { MenuItem } from './ui/types';

const SLIDE_MS = 120;

interface Knob {
  readonly at: Point;
  readonly target: number;
  position: number;
}

/** The switches of the menu, drawn live, so that their knobs can move without the screen being baked again. */
export class Switches {
  private knobs = new Map<string, Knob>();
  // made for the first switch shown, as most screens have none
  private gfx: Phaser.GameObjects.Graphics | undefined;

  constructor(private readonly make: () => Phaser.GameObjects.Graphics) {}

  destroy(): void {
    this.gfx?.destroy();
    this.gfx = undefined;
    this.knobs.clear();
  }

  /** Takes over the switches of a screen; one that stands where it did moves to its new side, unless `instant`. */
  show(items: readonly MenuItem[], instant: boolean): void {
    const next = new Map<string, Knob>();
    for (const { id, icons } of items) {
      for (const icon of icons) {
        if (icon.kind !== 'switch') continue;
        const { at, on } = icon;
        const target = on ? 1 : 0;
        const known = this.knobs.get(id);
        const stays = known?.at.x === at.x && known.at.y === at.y;
        next.set(id, { at, target, position: stays && !instant ? known.position : target });
      }
    }
    this.knobs = next;
    this.draw();
  }

  update(deltaMs: number): void {
    let moved = false;
    for (const knob of this.knobs.values()) {
      const left = knob.target - knob.position;
      if (left === 0) continue;
      const step = deltaMs / SLIDE_MS;
      knob.position = Math.abs(left) <= step ? knob.target : knob.position + Math.sign(left) * step;
      moved = true;
    }
    if (moved) this.draw();
  }

  /** The next screen shown starts at rest. */
  forget(): void {
    this.knobs.clear();
  }

  private draw(): void {
    if (this.knobs.size > 0) this.gfx ??= this.make();
    this.gfx?.clear();
    if (!this.gfx) return;
    for (const { at, position } of this.knobs.values()) drawSwitch(this.gfx, at, position);
  }
}
