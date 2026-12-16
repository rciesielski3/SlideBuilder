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
import { fitBounds, type ViewTransform } from '../utils/view';

const DEMO_TRACK: TrackSpec = {
  start: { x: 0, y: 10 },
  startHeadingDeg: -40,
  pieces: ['straight', 'straight', 'straight', 'curve-up', 'bump', 'straight', 'curve-down'],
};

const MARGIN_PX = 60;

export class RideScene extends Phaser.Scene {
  private nodes: TrackNode[] = [];
  private ride: RideResult | undefined;
  private view: ViewTransform | undefined;
  private trackGfx: Phaser.GameObjects.Graphics | undefined;
  private rider: Phaser.GameObjects.Arc | undefined;
  private label: Phaser.GameObjects.Text | undefined;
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
    this.label = this.add.text(16, 16, '', { fontSize: '24px', color: '#1d3557' });
    this.layout();

    this.input.on('pointerdown', this.replay);
    this.scale.on('resize', this.layout);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off('resize', this.layout);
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

  private readonly replay = (): void => {
    this.elapsed = 0;
  };

  private readonly layout = (): void => {
    const view = fitBounds(this.nodes, { width: this.scale.width, height: this.scale.height }, MARGIN_PX);
    this.view = view;
    const points = this.nodes.map((n) => {
      const p = view.toScreen(n);
      return new Phaser.Math.Vector2(p.x, p.y);
    });
    this.trackGfx?.clear().lineStyle(8, 0x457b9d, 1).strokePoints(points);
  };
}
