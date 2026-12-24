import type * as Phaser from 'phaser';
import { dismountBonus, RIDER_HEIGHT, type Point, type RideResult } from '../core';
import { addCanvasTexture, sceneKey } from './canvasTexture';
import { STRINGS } from './strings';
import { CONFETTI_COLOURS, css, FONT_FAMILY, PALETTE } from './theme';
import { ratioOf } from './utils/density';
import {
  clampCentre,
  CONFETTI_COUNT,
  confettiAt,
  cueAt,
  HOP_CUE,
  hopCueBonus,
  hopCueGold,
  hopCueSize,
  hopPath,
  LANDED_CUE,
  PUFF_CIRCLES,
  PUFF_LIFE,
  puffAt,
  trailDots,
  type Bounds,
  type CueFrame,
  type Disc,
  type HopPath,
  type Piece,
} from './utils/rideEffects';
import type { ViewTransform } from './utils/view';

// above the rider, below the HUD at 0 and the result card at 0.7, so the card covers the effects
const DEPTH = { sprites: -1, cues: 0.3 } as const;
const DISC_DP = 28;
const TRAIL_DOT_DP = 5;
const PIECE_DP = { width: 10, height: 7 } as const;
const CUE_GAP_PX = 8;
const STROKE_SHARE = 0.24;
const CUE_TILT_DEG = -5;
const PUFF_SLOTS = 3;
const TRAIL_SLOTS = 48;

const ORIGIN: Point = { x: 0, y: 0 };

export interface EffectsFrame {
  readonly ride: RideResult;
  /** Seconds since the start of the ride; keeps running after the ride ends so a finish can play out. */
  readonly clock: number;
  readonly view: ViewTransform;
  /** Screen area, in dp, the cues must stay inside. */
  readonly bounds: Bounds;
  readonly reducedMotion: boolean;
}

class Pool {
  private shown = 0;

  constructor(readonly images: readonly Phaser.GameObjects.Image[]) {}

  show(count: number): void {
    const n = Math.min(count, this.images.length);
    for (let i = n; i < this.shown; i++) this.images[i]?.setVisible(false);
    for (let i = this.shown; i < n; i++) this.images[i]?.setVisible(true);
    this.shown = n;
  }
}

interface CueSprite {
  readonly image: Phaser.GameObjects.Image;
  key: string;
  visible: boolean;
}

interface Baked {
  readonly width: number;
  readonly height: number;
}

interface Parts {
  readonly ratio: number;
  readonly dust: Pool;
  readonly trail: Pool;
  readonly confetti: Pool;
  readonly hopCue: CueSprite;
  readonly finishCue: CueSprite;
}

const paintDisc = (ctx: CanvasRenderingContext2D): void => {
  ctx.fillStyle = css(PALETTE.surface);
  ctx.beginPath();
  ctx.arc(DISC_DP / 2, DISC_DP / 2, DISC_DP / 2 - 0.5, 0, Math.PI * 2);
  ctx.fill();
};

const paintPiece = (ctx: CanvasRenderingContext2D): void => {
  ctx.fillStyle = css(PALETTE.surface);
  ctx.beginPath();
  ctx.roundRect(0, 0, PIECE_DP.width, PIECE_DP.height, 1.5);
  ctx.fill();
};

const fontOf = (size: number): string => `bold ${String(size)}px ${FONT_FAMILY}`;

const cueKey = (text: string, size: number, gold: boolean): string => `${text}|${String(size)}|${gold ? 'g' : 'w'}`;

/** Hop trail, landing dust, confetti and the floating cues; every sprite is pooled and drawn from baked textures. */
export class RideEffects {
  private parts: Parts | undefined;
  private paths: { readonly ride: RideResult; readonly byHop: (HopPath | undefined)[] } | undefined;
  private baked: { readonly ride: RideResult; readonly keys: Map<string, Baked> } | undefined;
  private readonly cue: CueFrame = { alpha: 1, rise: 0, scale: 1 };
  private readonly disc: Disc = { x: 0, y: 0, radius: 0 };
  private readonly piece: Piece = { x: 0, y: 0, angle: 0 };
  private ox = 0;
  private oy = 0;
  private zoom = 1;

  constructor(private readonly scene: Phaser.Scene) {}

  warm(): void {
    this.prepare();
  }

  update(frame: EffectsFrame | undefined): void {
    if (!frame) {
      this.hide();
      return;
    }
    const parts = this.prepare();
    const { ride, clock, view, reducedMotion } = frame;
    if (this.paths?.ride !== ride) this.paths = { ride, byHop: [] };
    if (this.baked?.ride !== ride) this.bake(ride);
    const origin = view.toScreen(ORIGIN);
    this.ox = origin.x;
    this.oy = origin.y;
    this.zoom = view.scale;

    let dots = 0;
    let puffs = 0;
    let cueHop = -1;
    for (let index = 0; index < ride.hops.length; index++) {
      const hop = ride.hops[index];
      if (!hop) continue;
      const airborne = trailDots(hop, clock, TRAIL_SLOTS) > 0;
      const age = clock - hop.landingT;
      const dusting = age >= 0 && age <= PUFF_LIFE;
      if (airborne || dusting) {
        const path = this.pathOf(ride, index);
        if (airborne) {
          const count = trailDots(hop, clock, path.xs.length);
          for (let k = 0; k < count && dots < TRAIL_SLOTS; k++) {
            parts.trail.images[dots++]?.setPosition(this.sx(path.xs[k] ?? 0), this.sy(path.ys[k] ?? 0));
          }
        }
        if (dusting && puffs < PUFF_SLOTS) {
          this.puff(parts, puffs++, this.sx(path.landing.x), this.sy(path.landing.y), age);
        }
      }
      if (age >= 0 && age <= HOP_CUE.life && hopCueBonus(hop.airtime, index) !== undefined) cueHop = index;
    }
    parts.trail.show(dots);

    const landed = ride.dismount?.result === 'landed';
    const last = ride.samples.at(-1);
    const sinceLanding = clock - ride.time;
    if (landed && last) {
      if (sinceLanding >= 0 && sinceLanding <= PUFF_LIFE && puffs < PUFF_SLOTS) {
        this.puff(parts, puffs++, this.sx(last.x), this.sy(last.y), sinceLanding);
      }
      this.confetti(parts, sinceLanding, this.sx(last.x), this.sy(last.y), reducedMotion);
    } else parts.confetti.show(0);
    parts.dust.show(puffs * PUFF_CIRCLES);

    const hop = ride.hops[cueHop];
    const bonus = hop ? hopCueBonus(hop.airtime, cueHop) : undefined;
    if (hop && bonus !== undefined) {
      const path = this.pathOf(ride, cueHop);
      this.placeCue(
        parts.hopCue,
        cueKey(STRINGS.hopCue(bonus), hopCueSize(bonus), hopCueGold(bonus)),
        HOP_CUE.life,
        clock - hop.landingT,
        path.landing,
        frame,
      );
    } else this.hideCue(parts.hopCue);
    const finish = dismountBonus(ride);
    if (landed && finish > 0 && last) {
      this.placeCue(
        parts.finishCue,
        cueKey(STRINGS.dismountCue(finish), LANDED_CUE.size, true),
        LANDED_CUE.life,
        sinceLanding,
        last,
        frame,
      );
    } else this.hideCue(parts.finishCue);
  }

  destroy(): void {
    this.dropCues();
    const { parts } = this;
    if (!parts) return;
    for (const pool of [parts.dust, parts.trail, parts.confetti]) for (const image of pool.images) image.destroy();
    parts.hopCue.image.destroy();
    parts.finishCue.image.destroy();
    this.scene.textures.remove(this.key('disc'));
    this.scene.textures.remove(this.key('piece'));
    this.parts = undefined;
    this.paths = undefined;
  }

  private pathOf(ride: RideResult, index: number): HopPath {
    const cache = this.paths?.byHop;
    const hop = ride.hops[index];
    const cached = cache?.[index];
    if (cached) return cached;
    if (!cache || !hop) throw new Error(`no hop ${String(index)}`);
    const path = hopPath(ride, hop);
    cache[index] = path;
    return path;
  }

  private sx(worldX: number): number {
    return this.ox + worldX * this.zoom;
  }

  private sy(worldY: number): number {
    return this.oy - worldY * this.zoom;
  }

  private puff(parts: Parts, slot: number, x: number, y: number, age: number): void {
    const { disc } = this;
    for (let i = 0; i < PUFF_CIRCLES; i++) {
      puffAt(i, age, disc);
      parts.dust.images[slot * PUFF_CIRCLES + i]
        ?.setPosition(x + disc.x, y + disc.y)
        .setScale((disc.radius * 2) / (DISC_DP * parts.ratio));
    }
  }

  private confetti(parts: Parts, u: number, x: number, y: number, reducedMotion: boolean): void {
    if (reducedMotion || u < 0) {
      parts.confetti.show(0);
      return;
    }
    const { piece } = this;
    let count = 0;
    for (let i = 0; i < CONFETTI_COUNT; i++) {
      if (!confettiAt(i, u, piece)) break;
      parts.confetti.images[i]?.setPosition(x + piece.x, y + piece.y).setRotation(piece.angle);
      count++;
    }
    parts.confetti.show(count);
  }

  private placeCue(cue: CueSprite, key: string, life: number, age: number, at: Point, frame: EffectsFrame): void {
    const frameOf = this.cue;
    const size = this.baked?.keys.get(key);
    if (!size || !cueAt(age, life, frame.reducedMotion, frameOf)) {
      this.hideCue(cue);
      return;
    }
    const ratio = ratioOf(this.scene.scale);
    const { bounds } = frame;
    const width = (size.width / ratio) * frameOf.scale;
    const height = (size.height / ratio) * frameOf.scale;
    const headTop = this.sy(at.y) - RIDER_HEIGHT * this.zoom - CUE_GAP_PX;
    const x = clampCentre(this.sx(at.x), width, bounds.left, bounds.right);
    const y = clampCentre(headTop - height / 2 - frameOf.rise, height, bounds.top, bounds.bottom);
    if (cue.key !== key) {
      cue.key = key;
      cue.image.setTexture(this.textureKey(key));
    }
    if (!cue.visible) {
      cue.visible = true;
      cue.image.setVisible(true);
    }
    cue.image
      .setPosition(x, y)
      .setScale(frameOf.scale / ratio)
      .setAlpha(frameOf.alpha);
  }

  private hideCue(cue: CueSprite): void {
    if (!cue.visible) return;
    cue.visible = false;
    cue.image.setVisible(false);
  }

  private hide(): void {
    const { parts } = this;
    if (!parts) return;
    for (const pool of [parts.dust, parts.trail, parts.confetti]) pool.show(0);
    this.hideCue(parts.hopCue);
    this.hideCue(parts.finishCue);
  }

  private textureKey(key: string): string {
    return this.key(`cue:${key}`);
  }

  private dropCues(): void {
    const { parts } = this;
    if (parts) {
      parts.hopCue.key = '';
      parts.finishCue.key = '';
    }
    for (const key of this.baked?.keys.keys() ?? []) this.scene.textures.remove(this.textureKey(key));
    this.baked = undefined;
  }

  // every string a ride can show is known up front, so the outlined words are painted once, when the ride starts
  private bake(ride: RideResult): void {
    this.dropCues();
    const keys = new Map<string, Baked>();
    this.baked = { ride, keys };
    const ratio = ratioOf(this.scene.scale);
    const words: { text: string; size: number; gold: boolean }[] = [];
    ride.hops.forEach((hop, index) => {
      const bonus = hopCueBonus(hop.airtime, index);
      if (bonus !== undefined)
        words.push({ text: STRINGS.hopCue(bonus), size: hopCueSize(bonus), gold: hopCueGold(bonus) });
    });
    const finish = dismountBonus(ride);
    if (ride.dismount?.result === 'landed' && finish > 0) {
      words.push({ text: STRINGS.dismountCue(finish), size: LANDED_CUE.size, gold: true });
    }
    const probe = document.createElement('canvas').getContext('2d');
    if (!probe) throw new Error('2d canvas is unavailable');
    for (const { text, size, gold } of words) {
      const key = cueKey(text, size, gold);
      if (keys.has(key)) continue;
      probe.font = fontOf(size);
      const stroke = size * STROKE_SHARE;
      const width = Math.ceil(probe.measureText(text).width + stroke * 2);
      const height = Math.ceil(size * 1.4 + stroke * 2);
      keys.set(key, { width: width * ratio, height: height * ratio });
      addCanvasTexture(
        this.scene,
        this.textureKey(key),
        { width: Math.ceil(width * ratio), height: Math.ceil(height * ratio) },
        { x: ratio, y: ratio },
        (ctx) => {
          ctx.font = fontOf(size);
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.lineJoin = 'round';
          ctx.lineWidth = stroke;
          ctx.strokeStyle = css(PALETTE.ink);
          ctx.fillStyle = css(gold ? PALETTE.star : PALETTE.surface);
          ctx.strokeText(text, width / 2, height / 2);
          ctx.fillText(text, width / 2, height / 2);
        },
      );
    }
  }

  private key(name: string): string {
    return sceneKey(this.scene, `effects:${name}`);
  }

  private prepare(): Parts {
    const ratio = ratioOf(this.scene.scale);
    if (this.parts?.ratio === ratio) return this.parts;
    this.destroy();
    const side = Math.ceil(DISC_DP * ratio);
    addCanvasTexture(this.scene, this.key('disc'), { width: side, height: side }, { x: ratio, y: ratio }, paintDisc);
    addCanvasTexture(
      this.scene,
      this.key('piece'),
      { width: Math.ceil(PIECE_DP.width * ratio), height: Math.ceil(PIECE_DP.height * ratio) },
      { x: ratio, y: ratio },
      paintPiece,
    );
    const { add } = this.scene;
    const pool = (count: number, texture: string, tints: (i: number) => number, scale: number): Pool =>
      new Pool(
        Array.from({ length: count }, (_, i) =>
          add
            .image(0, 0, this.key(texture))
            .setTint(tints(i))
            .setScale(scale)
            .setDepth(DEPTH.sprites)
            .setVisible(false),
        ),
      );
    const cue = (): CueSprite => ({
      image: add.image(0, 0, this.key('disc')).setAngle(CUE_TILT_DEG).setDepth(DEPTH.cues).setVisible(false),
      key: '',
      visible: false,
    });
    this.parts = {
      ratio,
      dust: pool(PUFF_SLOTS * PUFF_CIRCLES, 'disc', () => PALETTE.surface, 1 / ratio),
      trail: pool(TRAIL_SLOTS, 'disc', () => PALETTE.surface, TRAIL_DOT_DP / (DISC_DP * ratio)),
      confetti: pool(
        CONFETTI_COUNT,
        'piece',
        (i) => CONFETTI_COLOURS[i % CONFETTI_COLOURS.length] ?? PALETTE.surface,
        1 / ratio,
      ),
      hopCue: cue(),
      finishCue: cue(),
    };
    return this.parts;
  }
}
