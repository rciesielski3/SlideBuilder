import type * as Phaser from 'phaser';
import { addCanvasTexture, sceneKey } from './canvasTexture';
import { STRINGS } from './strings';
import { css, PALETTE, TEXT_SIZE, textStyle } from './theme';
import { ratioOf } from './utils/density';
import { GAUGE, GAUGE_MAX_KMH, GAUGE_RED_KMH, gaugeAngle, gaugeColour } from './utils/gauge';
import type { Rect } from './utils/layout';

const DEPTH = 0.5;
const PAD = 2;

const paintDial = (ctx: CanvasRenderingContext2D): void => {
  const centre = GAUGE.radius + PAD;
  const arc = (from: number, to: number, colour: number): void => {
    ctx.beginPath();
    ctx.arc(centre, centre, GAUGE.arcRadius, gaugeAngle(from), gaugeAngle(to));
    ctx.strokeStyle = css(colour);
    ctx.lineWidth = GAUGE.arcWidth;
    ctx.stroke();
  };
  ctx.beginPath();
  ctx.arc(centre, centre, GAUGE.radius, 0, Math.PI * 2);
  ctx.fillStyle = css(PALETTE.surface);
  ctx.fill();
  ctx.strokeStyle = css(PALETTE.ink);
  ctx.lineWidth = GAUGE.outline;
  ctx.stroke();
  arc(0, GAUGE_RED_KMH, PALETTE.gaugeSafe);
  arc(GAUGE_RED_KMH, GAUGE_MAX_KMH, PALETTE.gaugeDanger);
};

interface Parts {
  readonly ratio: number;
  readonly dial: Phaser.GameObjects.Image;
  readonly arc: Phaser.GameObjects.Graphics;
  readonly value: Phaser.GameObjects.Text;
  readonly label: Phaser.GameObjects.Text;
}

/** The speedometer: the dial is painted once, and only the value arc and number change, once per whole km/h. */
export class Gauge {
  private parts: Parts | undefined;
  private shown: number | undefined;
  private unit = '';
  private at: { readonly x: number; readonly y: number } | undefined;

  constructor(private readonly scene: Phaser.Scene) {}

  update(kmh: number | undefined, area: Rect): void {
    if (kmh === undefined) {
      if (this.shown !== undefined) this.hide();
      return;
    }
    const parts = this.prepare();
    if (this.unit !== STRINGS.speedUnit) {
      this.unit = STRINGS.speedUnit;
      parts.label.setText(this.unit);
    }
    const x = area.x + area.width / 2;
    const y = area.y + area.height / 2;
    if (this.at?.x !== x || this.at.y !== y) {
      this.at = { x, y };
      parts.dial.setPosition(x, y);
      parts.arc.setPosition(x, y);
      parts.value.setPosition(x, y + 1);
      parts.label.setPosition(x, y + GAUGE.labelOffset);
    }
    if (this.shown === kmh) return;
    this.shown = kmh;
    parts.dial.setVisible(true);
    parts.arc.setVisible(true);
    parts.value.setVisible(true).setText(String(kmh));
    parts.label.setVisible(true);
    parts.arc.clear();
    if (kmh <= 0) return;
    parts.arc
      .lineStyle(GAUGE.arcWidth, gaugeColour(kmh))
      .beginPath()
      .arc(0, 0, GAUGE.arcRadius, gaugeAngle(0), gaugeAngle(kmh))
      .strokePath();
  }

  destroy(): void {
    this.release();
    this.parts = undefined;
    this.shown = undefined;
  }

  private hide(): void {
    const parts = this.parts;
    this.shown = undefined;
    if (!parts) return;
    for (const part of [parts.dial, parts.arc, parts.value, parts.label]) part.setVisible(false);
  }

  private release(): void {
    const parts = this.parts;
    if (!parts) return;
    for (const part of [parts.dial, parts.arc, parts.value, parts.label]) part.destroy();
    this.scene.textures.remove(this.key());
  }

  private key(): string {
    return sceneKey(this.scene, 'gauge');
  }

  private prepare(): Parts {
    const ratio = ratioOf(this.scene.scale);
    if (this.parts?.ratio === ratio) return this.parts;
    this.release();
    this.at = undefined;
    this.shown = undefined;
    this.unit = '';
    const side = (GAUGE.radius + PAD) * 2;
    const pixels = { width: Math.ceil(side * ratio), height: Math.ceil(side * ratio) };
    addCanvasTexture(this.scene, this.key(), pixels, { x: ratio, y: ratio }, paintDial);
    const { add } = this.scene;
    const text = (size: number): Phaser.GameObjects.Text =>
      add
        .text(0, 0, '', textStyle(size, PALETTE.ink, ratio))
        .setOrigin(0.5)
        .setDepth(DEPTH)
        .setVisible(false);
    this.parts = {
      ratio,
      dial: add
        .image(0, 0, this.key())
        .setScale(1 / ratio)
        .setDepth(DEPTH)
        .setVisible(false),
      arc: add.graphics().setDepth(DEPTH).setVisible(false),
      value: text(TEXT_SIZE.gauge),
      label: text(TEXT_SIZE.note),
    };
    return this.parts;
  }
}
