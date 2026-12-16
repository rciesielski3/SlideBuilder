import * as Phaser from 'phaser';
import {
  buildTrack,
  DEMO_TRACK,
  elapsedAfterTap,
  playbackAt,
  RIDER_PARTS,
  RIDER_SHAPES,
  scoreRide,
  simulateRagdoll,
  simulateRide,
  type Point,
  type Ragdoll,
  type RagdollPose,
  type RiderPart,
  type RideResult,
  type TrackNode,
} from '../../core';
import { publishState } from '../debugState';
import { boundsPoints, boxCorners } from '../utils/ragdollView';
import { isTap } from '../utils/tap';
import { fitBounds, type ViewTransform } from '../utils/view';

const MARGIN_PX = 60;
const TEXT_PADDING_PX = 16;
const TEXT_STYLE = { fontSize: '24px', color: '#1d3557' };

const GROUND_COLOUR = 0x2a9d8f;
const PART_COLOURS: Readonly<Record<RiderPart, number>> = {
  torso: 0xff6b35,
  head: 0xf4a261,
  arm: 0xc44d24,
  leg: 0x1d3557,
};

export const HINT_EVENT = 'hint';

const toScreenPoints = (view: ViewTransform, points: readonly Point[]): Phaser.Math.Vector2[] =>
  points.map((point) => {
    const { x, y } = view.toScreen(point);
    return new Phaser.Math.Vector2(x, y);
  });

export class RideScene extends Phaser.Scene {
  private nodes: TrackNode[] = [];
  private ride: RideResult | undefined;
  private crash: Ragdoll | undefined;
  private view: ViewTransform | undefined;
  private trackGfx: Phaser.GameObjects.Graphics | undefined;
  private rider: Phaser.GameObjects.Arc | undefined;
  private ragdollGfx: Phaser.GameObjects.Graphics | undefined;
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
    this.crash = simulateRagdoll(this.nodes, this.ride);
    this.trackGfx = this.add.graphics();
    this.ragdollGfx = this.add.graphics();
    this.rider = this.add.circle(0, 0, 10, 0xff6b35);
    this.label = this.add.text(TEXT_PADDING_PX, TEXT_PADDING_PX, '', TEXT_STYLE);
    this.hint = this.add.text(0, 0, '', { ...TEXT_STYLE, align: 'center' }).setOrigin(0.5, 1);
    this.layout();

    this.input.on('pointerup', this.handleTap);
    this.scale.on('resize', this.layout);
    this.game.events.on(HINT_EVENT, this.showHint);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.off('pointerup', this.handleTap);
      this.hintTimer?.remove();
      this.scale.off('resize', this.layout);
      this.game.events.off(HINT_EVENT, this.showHint);
    });
    publishState({
      scene: 'ride',
      outcome: this.ride.outcome,
      score: scoreRide(this.ride),
      ragdollFrames: this.crash?.frames.length ?? 0,
    });
  }

  update(_time: number, deltaMs: number): void {
    const { ride, rider, view } = this;
    if (!ride || !rider || !view) return;
    this.elapsed += deltaMs / 1000;
    const playback = playbackAt(ride, this.crash, this.elapsed);
    const pose = 'pose' in playback ? playback.pose : undefined;
    this.ragdollGfx?.clear();
    rider.setVisible(!pose);
    if (pose) this.drawRagdoll(pose, view);
    else if ('rider' in playback) {
      const pos = view.toScreen(playback.rider);
      rider.setPosition(pos.x, pos.y);
    }
    const done = playback.phase === 'done';
    this.label?.setText(done ? `${ride.outcome.toUpperCase()}  score ${String(scoreRide(ride))}  (tap to replay)` : '');
  }

  private drawRagdoll(pose: RagdollPose, view: ViewTransform): void {
    const gfx = this.ragdollGfx;
    if (!gfx) return;
    for (const part of RIDER_PARTS) {
      const shape = RIDER_SHAPES[part];
      gfx.fillStyle(PART_COLOURS[part], 1);
      if (shape.kind === 'circle') {
        const centre = view.toScreen(pose[part]);
        gfx.fillCircle(centre.x, centre.y, shape.radius * view.scale);
      } else {
        gfx.fillPoints(toScreenPoints(view, boxCorners(pose[part], shape.width, shape.height)), true);
      }
    }
  }

  private readonly handleTap = (pointer: Phaser.Input.Pointer): void => {
    // Phaser reports a touch taken over by a system gesture as a pointerup too
    if (this.ride && isTap(pointer)) this.elapsed = elapsedAfterTap(this.ride, this.crash, this.elapsed);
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
    const screen = { width: this.scale.width, height: this.scale.height };
    const view = fitBounds(boundsPoints(this.nodes, this.crash), screen, MARGIN_PX);
    this.view = view;
    this.trackGfx?.clear().lineStyle(8, 0x457b9d, 1).strokePoints(toScreenPoints(view, this.nodes));
    if (this.crash) {
      const { y } = view.toScreen({ x: 0, y: this.crash.groundY });
      this.trackGfx?.lineStyle(4, GROUND_COLOUR, 1).lineBetween(0, y, screen.width, y);
    }
  };
}
