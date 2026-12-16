import * as Phaser from 'phaser';
import {
  buildTrack,
  riderAt,
  scoreRide,
  simulateRide,
  type RideResult,
  type TrackNode,
  type TrackSpec,
} from '../../core';
import { publishState } from '../debugState';
import { isTap } from '../utils/tap';
import { fitBounds, type ViewTransform } from '../utils/view';

const DEMO_TRACK: TrackSpec = {
  start: { x: 0, y: 10 },
  startHeadingDeg: -40,
  pieces: ['straight', 'straight', 'straight', 'curve-up', 'bump', 'straight', 'curve-down'],
};

const MARGIN_PX = 60;
const TEXT_PADDING_PX = 16;
const TEXT_STYLE = { fontSize: '24px', color: '#1d3557' };

export const HINT_EVENT = 'hint';

export class RideScene extends Phaser.Scene {
  private nodes: TrackNode[] = [];
  private ride: RideResult | undefined;
  private view: ViewTransform | undefined;
  private trackGfx: Phaser.GameObjects.Graphics | undefined;
  private rider: Phaser.GameObjects.Arc | undefined;
  private label: Phaser.GameObjects.Text | undefined;
  private hint: Phaser.GameObjects.Text | undefined;
  private hintTimer: Phaser.Time.TimerEvent | undefined;
  private elapsed = 0;

  constructor() {
    super('ride');
  }

  create(): void {
    this.elapsed = 0;
    this.nodes = buildTrack(DEMO_TRACK);
    this.ride = simulateRide(this.nodes);
    this.trackGfx = this.add.graphics();
    this.rider = this.add.circle(0, 0, 10, 0xff6b35);
    this.label = this.add.text(TEXT_PADDING_PX, TEXT_PADDING_PX, '', TEXT_STYLE);
    this.hint = this.add.text(0, 0, '', { ...TEXT_STYLE, align: 'center' }).setOrigin(0.5, 1);
    this.layout();

    this.input.on('pointerup', this.replay);
    this.scale.on('resize', this.layout);
    this.game.events.on(HINT_EVENT, this.showHint);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off('resize', this.layout);
      this.game.events.off(HINT_EVENT, this.showHint);
    });
    publishState({ scene: 'ride', outcome: this.ride.outcome, score: scoreRide(this.ride) });
  }

  update(_time: number, deltaMs: number): void {
    const { ride, rider, view } = this;
    if (!ride || !rider || !view) return;
    this.elapsed += deltaMs / 1000;
    const pos = view.toScreen(riderAt(ride, this.elapsed));
    rider.setPosition(pos.x, pos.y);
    const done = this.elapsed >= ride.time;
    this.label?.setText(done ? `${ride.outcome.toUpperCase()}  score ${String(scoreRide(ride))}  (tap to replay)` : '');
  }

  private readonly replay = (pointer: Phaser.Input.Pointer): void => {
    // Phaser reports a touch taken over by a system gesture as a pointerup too
    if (isTap(pointer)) this.elapsed = 0;
  };

  private readonly showHint = (text: string, durationMs: number): void => {
    this.hint?.setText(text);
    this.hintTimer?.remove();
    this.hintTimer = this.time.delayedCall(durationMs, () => this.hint?.setText(''));
  };

  private readonly layout = (): void => {
    const textWidth = this.scale.width - 2 * TEXT_PADDING_PX;
    this.label?.setWordWrapWidth(textWidth, true);
    this.hint?.setWordWrapWidth(textWidth, true).setPosition(this.scale.width / 2, this.scale.height - TEXT_PADDING_PX);
    const view = fitBounds(this.nodes, { width: this.scale.width, height: this.scale.height }, MARGIN_PX);
    this.view = view;
    const points = this.nodes.map((n) => {
      const p = view.toScreen(n);
      return new Phaser.Math.Vector2(p.x, p.y);
    });
    this.trackGfx?.clear().lineStyle(8, 0x457b9d, 1).strokePoints(points);
  };
}
