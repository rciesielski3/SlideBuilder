import * as Phaser from 'phaser';
import { groundYOf, type PieceKind, type TrackNode } from '../core';
import { themeOf, type SkyArch, type SunAt, type Theme } from '../content/themes';
import {
  paintCeiling,
  paintGlow,
  paintLode,
  paintPlane,
  paintProps,
  paintSkyArch,
  paintSun,
  paintTower,
  paintTrackBack,
  paintTrackFront,
  propsBox,
  type Paint,
} from './paintBackdrop';
import { HORIZONS, paintReflection } from './paintScenery';
import { addCanvasTexture, sceneKey } from './canvasTexture';
import { ratioOf } from './utils/density';
import { glowFrame } from './utils/glow';
import {
  archFrame,
  CEILING,
  LODE,
  PLANES,
  planeTop,
  skyTop,
  skyVisible,
  snap,
  sunCentre,
  texelRatio,
  textureSize,
  tileOffset,
  tileScale,
} from './utils/planes';
import { propsCorner, supportOf } from './utils/stageProps';
import { textureHeightM, towerBox, towerPlacement, TOWER_REF_SCALE } from './utils/tower';
import { jointsOf, trackBox, trackPlacement, trackStale, type TrackBox, type TrackKey } from './utils/trackLayer';
import type { Size, ViewTransform } from './utils/view';

export const DEPTH = {
  sun: -9.95,
  // a sun with an arch stands in front of the far bank, or the bank would hide the arch
  skyArch: -9.62,
  archedSun: -9.61,
  planes: -10,
  // over the rock walls and behind the boulders, whose coal it would wash out
  glow: -9.42,
  // on the water of the near plane and behind the fence plane
  reflection: -9.4,
  ground: -9.3,
  // over the stage band, which is the last of the planes
  lode: -9.1,
  ceiling: -9,
  tower: -4,
  props: -3.5,
  trackBack: -3,
  trackFront: -2,
} as const;
const MAX_TRACK_PIXELS = 3_000_000;
// a smooth fade loses nothing by being stretched, so its texture stays small
const GLOW_PIXELS = 256;
// the ground band sits under the stage band, overlapping it so no seam shows between them
const GROUND_OVERLAP_DP = 4;

// a tile repeated across the screen
interface Band {
  readonly sprite: Phaser.GameObjects.TileSprite;
  readonly scale: { readonly x: number; readonly y: number };
  readonly texture: Size;
}

interface Planes {
  readonly themeId: string;
  readonly ratio: number;
  readonly keys: readonly string[];
  readonly planes: readonly Band[];
  readonly ceiling: Band | undefined;
  readonly lode: Band | undefined;
  readonly ground: Phaser.GameObjects.Rectangle;
  readonly glow: Phaser.GameObjects.Image | undefined;
  readonly sun: Phaser.GameObjects.Image | undefined;
  readonly sunAt: SunAt;
  readonly reflection: { readonly image: Phaser.GameObjects.Image; readonly aboveDp: number } | undefined;
  // `drop` is how far the middle of the image lies below the sun's centre
  readonly skyArch: { readonly image: Phaser.GameObjects.Image; readonly drop: number } | undefined;
}

// the tower and the sandbox; menus that show only the planes never build them
interface Stage {
  readonly towerHeightM: number;
  readonly keys: readonly string[];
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
  readonly texel: number;
  readonly box: TrackBox;
}

export class Backdrop {
  private layers: Planes | undefined;
  private stage: Stage | undefined;
  private track: TrackImage | undefined;
  private trackSerial = 0;
  private screen: Size = { width: 0, height: 0 };

  constructor(private readonly scene: Phaser.Scene) {}

  /**
   * `paintScale` is the zoom the track textures are painted at. While the view eases between two zooms it stays
   * fixed, so the track is stretched on screen instead of repainted every frame.
   */
  draw(
    themeId: string,
    view: ViewTransform,
    nodes: readonly TrackNode[],
    screen: Size,
    pieces: readonly PieceKind[] = [],
    paintScale: number = view.scale,
  ): void {
    const start = nodes[0];
    if (!start) return;
    const groundY = groundYOf(nodes);
    const towerHeightM = textureHeightM(start.y - groundY);
    const layers = this.planesFor(themeId, screen);
    const { ratio } = layers;
    if (!this.stage || this.stage.towerHeightM < towerHeightM) {
      this.buildStage(themeId, ratio, Math.max(towerHeightM, this.stage?.towerHeightM ?? 0));
    }
    const stage = this.stage;
    if (!stage) return;
    this.placePlanes(layers, view.toScreen({ x: 0, y: groundY }));
    if (layers.glow) {
      const { x, y, rx, ry } = glowFrame(nodes, view, screen);
      layers.glow
        .setVisible(true)
        .setPosition(x, y)
        .setDisplaySize(rx * 2, ry * 2);
    }

    const placement = towerPlacement(
      start,
      groundY,
      towerBox(stage.towerHeightM),
      view.scale,
      stage.towerTexel,
      stage.towerTexture.height,
    );
    const corner = view.toScreen(placement.corner);
    stage.tower
      .setVisible(true)
      .setPosition(snap(corner.x, ratio), snap(corner.y, ratio))
      .setScale(placement.scale)
      .setCrop(0, 0, stage.towerTexture.width, placement.cropHeight);

    const sandbox = view.toScreen(propsCorner(nodes));
    stage.props
      .setVisible(true)
      .setPosition(snap(sandbox.x, ratio), snap(sandbox.y, ratio))
      .setScale(view.scale / (TOWER_REF_SCALE * stage.propsTexel));

    this.drawTrack({ nodes, scale: paintScale, ratio, themeId }, groundY, pieces);
    const track = this.track;
    if (track) {
      const { corner, scale } = trackPlacement(track.box, view, paintScale, track.texel);
      for (const image of track.images) {
        image.setVisible(true).setPosition(snap(corner.x, ratio), snap(corner.y, ratio)).setScale(scale);
      }
    }
  }

  /** Only the sky, the planes and the ground, with the horizon `horizonY` dp from the top. */
  drawPlanes(themeId: string, screen: Size, horizonY: number): void {
    this.placePlanes(this.planesFor(themeId, screen), { x: 0, y: horizonY });
    this.layers?.glow?.setVisible(false);
    this.stage?.tower.setVisible(false);
    this.stage?.props.setVisible(false);
    for (const image of this.track?.images ?? []) image.setVisible(false);
  }

  destroy(): void {
    this.release();
  }

  private planesFor(themeId: string, screen: Size): Planes {
    const ratio = ratioOf(this.scene.scale);
    const known = this.layers;
    const layers = known?.themeId === themeId && known.ratio === ratio ? known : this.build(themeId, ratio);
    if (screen.width !== this.screen.width || screen.height !== this.screen.height) this.resize(layers, screen);
    return layers;
  }

  private placePlanes(layers: Planes, anchor: { readonly x: number; readonly y: number }): void {
    const { ratio } = layers;
    for (const [i, spec] of PLANES.entries()) {
      const plane = layers.planes[i];
      if (!plane) continue;
      if (spec.rise === undefined) plane.sprite.setPosition(0, snap(planeTop(spec, anchor.y), ratio));
      else {
        const top = skyTop(spec, anchor.y, this.screen.height);
        plane.sprite.setPosition(0, snap(top, ratio)).setVisible(skyVisible(spec, top, this.screen.height));
      }
      plane.sprite.tilePositionX = tileOffset(anchor.x, spec.factor, plane.scale.x, plane.texture);
    }
    const stage = PLANES.at(-1);
    if (stage) {
      layers.ground.setPosition(0, snap(planeTop(stage, anchor.y) + stage.heightDp - GROUND_OVERLAP_DP, ratio));
    }
    const { lode } = layers;
    if (lode) {
      lode.sprite.setPosition(0, snap(anchor.y + LODE.dropDp, ratio));
      lode.sprite.tilePositionX = tileOffset(anchor.x, LODE.factor, lode.scale.x, lode.texture);
    }
    const sun = sunCentre(layers.sunAt, this.screen, snap(anchor.y, ratio));
    layers.sun?.setPosition(sun.x, sun.y);
    const { ceiling } = layers;
    if (ceiling) ceiling.sprite.tilePositionX = tileOffset(anchor.x, CEILING.factor, ceiling.scale.x, ceiling.texture);
    layers.skyArch?.image.setPosition(sun.x, sun.y + layers.skyArch.drop);
    const { reflection } = layers;
    reflection?.image.setPosition(sun.x, snap(anchor.y - reflection.aboveDp, ratio));
  }

  private drawTrack(key: TrackKey, groundY: number, pieces: readonly PieceKind[]): void {
    if (!trackStale(this.track?.built, key)) return;
    const { nodes, scale, ratio, themeId } = key;
    const box = trackBox(nodes, groundY, scale);
    const texel = texelRatio(ratio, 1, box, MAX_TRACK_PIXELS);
    const pixels = textureSize(box, texel);
    this.trackSerial += 1;
    const theme = themeOf(themeId);
    const walls = [
      {
        name: 'back',
        depth: DEPTH.trackBack,
        paint: paintTrackBack(theme, nodes, supportOf(nodes), box, scale),
      },
      {
        name: 'front',
        depth: DEPTH.trackFront,
        paint: paintTrackFront(theme, nodes, jointsOf(pieces, nodes), box, scale),
      },
    ];
    const previous = this.track;
    const keys = walls.map(({ name }) => this.key(`track:${name}:${String(this.trackSerial)}`));
    const images = walls.map(({ depth, paint }, i) => {
      const key = keys[i] ?? '';
      this.texture(key, pixels, { x: texel, y: texel }, paint);
      const image = previous?.images[i]?.setTexture(key) ?? this.scene.add.image(0, 0, key).setOrigin(0, 0);
      return image.setDepth(depth).setScale(1 / texel);
    });
    for (const key of previous?.keys ?? []) this.scene.textures.remove(key);
    this.track = { images, keys, built: key, texel, box };
  }

  private key(name: string): string {
    return sceneKey(this.scene, `backdrop:${name}`);
  }

  private resize(layers: Planes, screen: Size): void {
    this.screen = screen;
    for (const band of [...layers.planes, layers.ceiling, layers.lode]) {
      band?.sprite.setSize(screen.width, band.sprite.height);
    }
    layers.ground.setSize(screen.width, screen.height);
  }

  private releaseStage(): void {
    const stage = this.stage;
    if (!stage) return;
    stage.tower.destroy();
    stage.props.destroy();
    for (const key of stage.keys) this.scene.textures.remove(key);
    this.stage = undefined;
  }

  private release(): void {
    this.releaseStage();
    for (const image of this.track?.images ?? []) image.destroy();
    for (const key of this.track?.keys ?? []) this.scene.textures.remove(key);
    this.track = undefined;
    const layers = this.layers;
    if (!layers) return;
    for (const object of [...layers.planes.map((p) => p.sprite), layers.ground]) object.destroy();
    layers.glow?.destroy();
    layers.sun?.destroy();
    layers.ceiling?.sprite.destroy();
    layers.lode?.sprite.destroy();
    layers.reflection?.image.destroy();
    layers.skyArch?.image.destroy();
    for (const key of layers.keys) this.scene.textures.remove(key);
    this.layers = undefined;
    this.screen = { width: 0, height: 0 };
  }

  private texture(key: string, pixels: Size, scale: { x: number; y: number }, paint: Paint): void {
    addCanvasTexture(this.scene, key, pixels, scale, paint);
  }

  private build(themeId: string, ratio: number): Planes {
    this.release();
    const theme = themeOf(themeId);
    const { scene } = this;
    const keys: string[] = [];
    const keyed = (name: string): string => {
      const key = this.key(name);
      keys.push(key);
      return key;
    };
    scene.cameras.main.setBackgroundColor(theme.sky);

    const band = (name: string, size: Size, quality: number, depth: number, paint: Paint): Band => {
      const texture = textureSize(size, texelRatio(ratio, quality, size));
      const scale = tileScale(size, texture);
      const key = keyed(name);
      this.texture(key, texture, { x: 1 / scale.x, y: 1 / scale.y }, paint);
      const sprite = scene.add
        .tileSprite(0, 0, 1, size.height, key)
        .setOrigin(0, 0)
        .setTileScale(scale.x, scale.y)
        .setDepth(depth);
      return { sprite, scale, texture };
    };
    const planes = PLANES.map((spec, i) => {
      const size = { width: spec.periodDp, height: spec.heightDp };
      return band(spec.id, size, spec.quality, DEPTH.planes + i / PLANES.length, paintPlane(theme, spec));
    });
    const roof = { width: CEILING.periodDp, height: CEILING.heightDp };
    const ceiling = theme.ceiling
      ? band('ceiling', roof, CEILING.quality, DEPTH.ceiling, paintCeiling(theme, roof.width, roof.height))
      : undefined;
    ceiling?.sprite.setPosition(0, -CEILING.tuckDp);
    const strip = { width: LODE.periodDp, height: LODE.heightDp };
    const lode = theme.lode
      ? band('lode', strip, LODE.quality, DEPTH.lode, paintLode(theme, strip.width, strip.height))
      : undefined;

    const ground = scene.add.rectangle(0, 0, 1, 1, theme.ground).setOrigin(0, 0).setDepth(DEPTH.ground);

    let glow: Phaser.GameObjects.Image | undefined;
    if (theme.glow !== undefined) {
      const key = keyed('glow');
      const pixels = { width: GLOW_PIXELS, height: GLOW_PIXELS };
      this.texture(key, pixels, { x: 1, y: 1 }, paintGlow(theme.sun, theme.glow, GLOW_PIXELS));
      glow = scene.add.image(0, 0, key).setDepth(DEPTH.glow).setVisible(false);
    }

    const picture = (name: string, size: Size, paint: Paint): Phaser.GameObjects.Image => {
      const key = keyed(name);
      this.texture(key, textureSize(size, ratio), { x: ratio, y: ratio }, paint);
      return scene.add.image(0, 0, key).setDisplaySize(size.width, size.height);
    };
    const { sunAt } = theme;
    const sunSize = { width: sunAt.size, height: sunAt.size };
    const sun = theme.ceiling
      ? undefined
      : picture('sun', sunSize, paintSun(theme, sunAt.size)).setDepth(theme.skyArch ? DEPTH.archedSun : DEPTH.sun);
    const spot = HORIZONS[theme.horizon].reflection;
    const reflection = spot && {
      image: picture('reflection', spot, paintReflection(theme, spot)).setDepth(DEPTH.reflection),
      aboveDp: spot.aboveDp,
    };

    const skyArch = theme.skyArch && this.buildSkyArch(theme, theme.skyArch, picture);
    this.layers = { themeId, ratio, keys, planes, ceiling, lode, ground, glow, sun, sunAt, reflection, skyArch };
    return this.layers;
  }

  private buildSkyArch(
    theme: Theme,
    arch: SkyArch,
    picture: (name: string, size: Size, paint: Paint) => Phaser.GameObjects.Image,
  ): Planes['skyArch'] {
    const frame = archFrame(arch, theme.stripes?.length ?? 0);
    const image = picture('skyArch', frame, paintSkyArch(theme)).setDepth(DEPTH.skyArch);
    return { image, drop: arch.below - frame.centre.y + frame.height / 2 };
  }

  private buildStage(themeId: string, ratio: number, towerHeightM: number): void {
    this.releaseStage();
    const theme = themeOf(themeId);
    const { scene } = this;
    const keys = [this.key('tower'), this.key('props')];
    const [towerKey = '', propsKey = ''] = keys;

    const box = towerBox(towerHeightM);
    const towerSize = { width: box.width * TOWER_REF_SCALE, height: box.height * TOWER_REF_SCALE };
    const towerTexel = texelRatio(ratio, 1, towerSize);
    const towerTexture = textureSize(towerSize, towerTexel);
    this.texture(towerKey, towerTexture, { x: towerTexel, y: towerTexel }, paintTower(theme, box));
    const tower = scene.add.image(0, 0, towerKey).setOrigin(0, 0).setDepth(DEPTH.tower);

    const propsSize = propsBox();
    const propsTexel = texelRatio(ratio, 1, propsSize);
    this.texture(propsKey, textureSize(propsSize, propsTexel), { x: propsTexel, y: propsTexel }, paintProps(theme));
    const props = scene.add.image(0, 0, propsKey).setOrigin(0, 0).setDepth(DEPTH.props);

    this.stage = { towerHeightM, keys, tower, towerTexel, towerTexture, props, propsTexel };
  }
}
