import * as Phaser from 'phaser';
import { groundYOf, type PieceKind, type TrackNode } from '../core';
import { themeOf, type Theme } from '../content/themes';
import {
  paintClouds,
  paintFence,
  paintHills,
  paintProps,
  paintStage,
  paintSun,
  paintTower,
  paintTrackBack,
  paintTrackFront,
  propsBox,
  type Paint,
} from './paintBackdrop';
import { addCanvasTexture } from './canvasTexture';
import { mix } from './utils/colour';
import { ratioOf } from './utils/density';
import {
  PLANES,
  planeTop,
  snap,
  texelRatio,
  textureSize,
  tileOffset,
  tileScale,
  type PlaneId,
  type PlaneSpec,
} from './utils/planes';
import { FLAG_HEIGHT_M, PROPS_PAD_M, sandboxSpan, supportOf } from './utils/stageProps';
import { textureHeightM, towerBox, towerPlacement, TOWER_REF_SCALE } from './utils/tower';
import { jointsOf, trackBox, trackStale, type TrackKey } from './utils/trackLayer';
import { trackStroke } from './utils/trackStroke';
import type { Size, ViewTransform } from './utils/view';

export const DEPTH = {
  sun: -9.95,
  planes: -10,
  ground: -9.3,
  tower: -4,
  props: -3.5,
  trackBack: -3,
  trackFront: -2,
} as const;
const MAX_TRACK_PIXELS = 3_000_000;
// the ground band sits under the stage band, overlapping it so no seam shows between them
const GROUND_OVERLAP_DP = 4;
const SUN_SIZE_DP = 80;
const SUN_X = 0.78;
const SUN_Y_DP = 100;

const painterFor = (theme: Theme, { id, periodDp: w, heightDp: h, aboveDp }: PlaneSpec): Paint => {
  const painters: Readonly<Record<PlaneId, () => Paint>> = {
    clouds: () => paintClouds(theme, w, h),
    farHills: () =>
      paintHills(mix(theme.hills, theme.sky, 0.55), w, h, [
        [1, 0.4],
        [3, 2],
      ]),
    nearHills: () =>
      paintHills(mix(theme.hills, theme.sky, 0.2), w, h, [
        [2, 3.5],
        [5, 1],
      ]),
    fence: () => paintFence(theme, w, h),
    stage: () => paintStage(theme, w, h, aboveDp),
  };
  return painters[id]();
};

interface Layers {
  readonly themeId: string;
  readonly ratio: number;
  readonly towerHeightM: number;
  readonly keys: readonly string[];
  readonly planes: readonly {
    readonly sprite: Phaser.GameObjects.TileSprite;
    readonly scale: { readonly x: number; readonly y: number };
    readonly texture: Size;
  }[];
  readonly ground: Phaser.GameObjects.Rectangle;
  readonly sun: Phaser.GameObjects.Image;
  readonly tower: Phaser.GameObjects.Image;
  readonly towerTexel: number;
  readonly towerTexture: Size;
  readonly props: Phaser.GameObjects.Image;
  readonly propsTexel: number;
}

// the riding rider is drawn between the two images, so the near wall covers the seat
interface TrackImage {
  readonly images: readonly Phaser.GameObjects.Image[];
  readonly keys: readonly string[];
  readonly built: TrackKey;
}

export class Backdrop {
  private layers: Layers | undefined;
  private track: TrackImage | undefined;
  private trackSerial = 0;
  private screen: Size = { width: 0, height: 0 };

  constructor(private readonly scene: Phaser.Scene) {}

  draw(
    themeId: string,
    view: ViewTransform,
    nodes: readonly TrackNode[],
    screen: Size,
    pieces: readonly PieceKind[] = [],
  ): void {
    const start = nodes[0];
    if (!start) return;
    const groundY = groundYOf(nodes);
    const towerHeightM = textureHeightM(start.y - groundY);
    const ratio = ratioOf(this.scene.scale);
    const known = this.layers;
    if (known?.themeId !== themeId || known.ratio !== ratio || known.towerHeightM < towerHeightM) {
      this.build(themeId, ratio, Math.max(towerHeightM, known?.towerHeightM ?? 0));
    }
    const layers = this.layers;
    if (!layers) return;
    if (screen.width !== this.screen.width || screen.height !== this.screen.height) this.resize(layers, screen);

    const anchor = view.toScreen({ x: 0, y: groundY });
    for (const [i, spec] of PLANES.entries()) {
      const plane = layers.planes[i];
      if (!plane) continue;
      plane.sprite.setPosition(0, snap(planeTop(spec, anchor.y), ratio));
      plane.sprite.tilePositionX = tileOffset(anchor.x, spec.factor, plane.scale.x, plane.texture);
    }
    const stage = PLANES.at(-1);
    if (stage) {
      layers.ground.setPosition(0, snap(planeTop(stage, anchor.y) + stage.heightDp - GROUND_OVERLAP_DP, ratio));
    }

    const placement = towerPlacement(
      start,
      groundY,
      towerBox(layers.towerHeightM),
      view.scale,
      layers.towerTexel,
      layers.towerTexture.height,
    );
    const corner = view.toScreen(placement.corner);
    layers.tower
      .setPosition(snap(corner.x, ratio), snap(corner.y, ratio))
      .setScale(placement.scale)
      .setCrop(0, 0, layers.towerTexture.width, placement.cropHeight);

    const sandbox = view.toScreen({
      x: sandboxSpan(nodes).left - PROPS_PAD_M,
      y: groundY + FLAG_HEIGHT_M + PROPS_PAD_M,
    });
    layers.props
      .setPosition(snap(sandbox.x, ratio), snap(sandbox.y, ratio))
      .setScale(view.scale / (TOWER_REF_SCALE * layers.propsTexel));

    this.drawTrack({ nodes, scale: view.scale, ratio, themeId }, groundY, pieces);
    const track = this.track;
    if (track) {
      const box = trackBox(nodes, groundY, view.scale);
      const at = view.toScreen({ x: box.left, y: box.top });
      for (const image of track.images) image.setPosition(snap(at.x, ratio), snap(at.y, ratio));
    }
  }

  private drawTrack(key: TrackKey, groundY: number, pieces: readonly PieceKind[]): void {
    if (!trackStale(this.track?.built, key)) return;
    const { nodes, scale, ratio, themeId } = key;
    const box = trackBox(nodes, groundY, scale);
    const texel = texelRatio(ratio, 1, box, MAX_TRACK_PIXELS);
    const pixels = textureSize(box, texel);
    this.trackSerial += 1;
    const theme = themeOf(themeId);
    const stroke = trackStroke(nodes, scale);
    const walls = [
      {
        name: 'back',
        depth: DEPTH.trackBack,
        paint: paintTrackBack(theme, stroke, supportOf(nodes), box, scale),
      },
      {
        name: 'front',
        depth: DEPTH.trackFront,
        paint: paintTrackFront(theme, stroke, jointsOf(pieces, nodes), box, scale),
      },
    ];
    const previous = this.track;
    const keys = walls.map(({ name }) => `backdrop:track:${name}:${String(this.trackSerial)}`);
    const images = walls.map(({ depth, paint }, i) => {
      const key = keys[i] ?? '';
      this.texture(key, pixels, { x: texel, y: texel }, paint);
      const image = previous?.images[i]?.setTexture(key) ?? this.scene.add.image(0, 0, key).setOrigin(0, 0);
      return image.setDepth(depth).setScale(1 / texel);
    });
    for (const key of previous?.keys ?? []) this.scene.textures.remove(key);
    this.track = { images, keys, built: key };
  }

  destroy(): void {
    this.release();
  }

  private resize(layers: Layers, screen: Size): void {
    this.screen = screen;
    for (const { sprite } of layers.planes) sprite.setSize(screen.width, sprite.height);
    layers.ground.setSize(screen.width, screen.height);
    layers.sun.setPosition(screen.width * SUN_X, SUN_Y_DP);
  }

  private release(): void {
    const layers = this.layers;
    if (!layers) return;
    for (const object of [
      ...layers.planes.map((p) => p.sprite),
      layers.ground,
      layers.sun,
      layers.tower,
      layers.props,
    ]) {
      object.destroy();
    }
    for (const key of layers.keys) this.scene.textures.remove(key);
    for (const image of this.track?.images ?? []) image.destroy();
    for (const key of this.track?.keys ?? []) this.scene.textures.remove(key);
    this.track = undefined;
    this.layers = undefined;
    this.screen = { width: 0, height: 0 };
  }

  private texture(key: string, pixels: Size, scale: { x: number; y: number }, paint: Paint): void {
    addCanvasTexture(this.scene, key, pixels, scale, paint);
  }

  private build(themeId: string, ratio: number, towerHeightM: number): void {
    this.release();
    const theme = themeOf(themeId);
    const { scene } = this;
    const keys: string[] = [];
    const keyed = (name: string): string => {
      const key = `backdrop:${name}`;
      keys.push(key);
      return key;
    };
    scene.cameras.main.setBackgroundColor(theme.sky);

    const planes = PLANES.map((spec, i) => {
      const size = { width: spec.periodDp, height: spec.heightDp };
      const texture = textureSize(size, texelRatio(ratio, spec.quality, size));
      const scale = tileScale(size, texture);
      const key = keyed(spec.id);
      this.texture(key, texture, { x: 1 / scale.x, y: 1 / scale.y }, painterFor(theme, spec));
      const sprite = scene.add
        .tileSprite(0, 0, 1, spec.heightDp, key)
        .setOrigin(0, 0)
        .setTileScale(scale.x, scale.y)
        .setDepth(DEPTH.planes + i / PLANES.length);
      return { sprite, scale, texture };
    });

    const ground = scene.add.rectangle(0, 0, 1, 1, theme.ground).setOrigin(0, 0).setDepth(DEPTH.ground);

    const sunSize = { width: SUN_SIZE_DP, height: SUN_SIZE_DP };
    const sunTexture = textureSize(sunSize, ratio);
    const sunKey = keyed('sun');
    this.texture(sunKey, sunTexture, { x: ratio, y: ratio }, paintSun(theme, SUN_SIZE_DP));
    const sun = scene.add.image(0, 0, sunKey).setDisplaySize(SUN_SIZE_DP, SUN_SIZE_DP).setDepth(DEPTH.sun);

    const box = towerBox(towerHeightM);
    const towerSize = { width: box.width * TOWER_REF_SCALE, height: box.height * TOWER_REF_SCALE };
    const towerTexel = texelRatio(ratio, 1, towerSize);
    const towerTexture = textureSize(towerSize, towerTexel);
    const towerKey = keyed('tower');
    this.texture(towerKey, towerTexture, { x: towerTexel, y: towerTexel }, paintTower(theme, box));
    const tower = scene.add.image(0, 0, towerKey).setOrigin(0, 0).setDepth(DEPTH.tower);

    const propsSize = propsBox();
    const propsTexel = texelRatio(ratio, 1, propsSize);
    const propsKey = keyed('props');
    this.texture(propsKey, textureSize(propsSize, propsTexel), { x: propsTexel, y: propsTexel }, paintProps(theme));
    const props = scene.add.image(0, 0, propsKey).setOrigin(0, 0).setDepth(DEPTH.props);

    this.layers = {
      themeId,
      ratio,
      towerHeightM,
      keys,
      planes,
      ground,
      sun,
      tower,
      towerTexel,
      towerTexture,
      props,
      propsTexel,
    };
  }
}
