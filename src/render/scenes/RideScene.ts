import * as Phaser from 'phaser';
import { buildTrack, draftSpec, playbackAt, type DraftRun } from '../../core';
import { logCrashTime, publishState } from '../debugState';
import { drawBar, drawButtons, drawRider, drawWorld } from '../draw';
import { hudText } from '../utils/hud';
import { initialFlow, isEnabled, isScoreReady, reduceFlow, type FlowEvent, type FlowState } from '../utils/flow';
import { BAR_HEIGHT, buttonLayout, hitButton, type Button } from '../utils/layout';
import { isTap } from '../utils/tap';
import { buildView, focusOf, playbackCamera, poseOf, type Size } from '../utils/view';

const BUILD_MARGIN_PX = 32;
const PLAY_MARGIN_PX = 40;
const TEXT_PADDING_PX = 16;
const TEXT_STYLE = { fontSize: '24px', color: '#1d3557' };
const SPEED_STYLE = { ...TEXT_STYLE, fontSize: '56px', fontStyle: 'bold' };

export const HINT_EVENT = 'hint';

export class RideScene extends Phaser.Scene {
  private state: FlowState = initialFlow;
  private rides = 0;
  private crashMs: number | undefined;
  private readonly camera = playbackCamera(PLAY_MARGIN_PX);
  private gfx: Phaser.GameObjects.Graphics | undefined;
  private label: Phaser.GameObjects.Text | undefined;
  private speed: Phaser.GameObjects.Text | undefined;
  private hint: Phaser.GameObjects.Text | undefined;
  private hintTimer: Phaser.Time.TimerEvent | undefined;

  constructor() {
    super('ride');
  }

  create(): void {
    this.state = initialFlow;
    this.rides = 0;
    this.crashMs = undefined;
    this.gfx = this.add.graphics();
    this.label = this.add.text(TEXT_PADDING_PX, TEXT_PADDING_PX, '', TEXT_STYLE);
    this.speed = this.add.text(0, TEXT_PADDING_PX, '', SPEED_STYLE).setOrigin(1, 0);
    this.hint = this.add.text(0, 0, '', { ...TEXT_STYLE, align: 'center' }).setOrigin(0.5, 1);

    this.input.on('pointerup', this.handleTap);
    this.scale.on('resize', this.handleResize);
    this.game.events.on(HINT_EVENT, this.showHint);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.off('pointerup', this.handleTap);
      this.hintTimer?.remove();
      this.scale.off('resize', this.handleResize);
      this.game.events.off(HINT_EVENT, this.showHint);
    });
    this.handleResize();
  }

  update(_time: number, deltaMs: number): void {
    if (this.state.screen !== 'build') this.dispatch({ type: 'tick', dt: deltaMs / 1000 });
  }

  private dispatch(event: FlowEvent): void {
    const previous = this.state;
    const started = previous.screen === 'build' ? performance.now() : undefined;
    const next = reduceFlow(previous, event);
    if (next === previous) return;
    // only leaving the build screen computes a run, a replay reuses it
    if (started !== undefined && next.screen === 'playing') this.timeCrash(next.run, performance.now() - started);
    this.state = next;
    if (next.screen === 'playing' && previous.screen !== 'playing') this.rides += 1;
    this.render();
    const changed = next.screen !== previous.screen || next.draft !== previous.draft;
    if (changed || isScoreReady(next) !== isScoreReady(previous)) this.publish();
  }

  private timeCrash(run: DraftRun, ms: number): void {
    this.crashMs = run.crash ? ms : undefined;
    if (run.crash) logCrashTime(ms);
  }

  private get screenSize(): Size {
    return { width: this.scale.width, height: this.scale.height };
  }

  private get buttons(): Button[] {
    return buttonLayout(this.state.screen, this.screenSize);
  }

  private render(): void {
    const { gfx, state } = this;
    if (!gfx) return;
    const screen = this.screenSize;
    gfx.clear();
    if (state.screen === 'build') {
      const nodes = buildTrack(draftSpec(state.draft));
      drawWorld(gfx, buildView(nodes, screen, BAR_HEIGHT, BUILD_MARGIN_PX), nodes, screen.width);
      drawBar(gfx, screen);
    } else {
      const { nodes, ride, crash } = state.run;
      const playback = playbackAt(ride, crash, state.screen === 'playing' ? state.elapsed : Number.POSITIVE_INFINITY);
      // the strip under the view stays clear for the Build button, also while riding so the camera does not jump
      const area = { width: screen.width, height: screen.height - BAR_HEIGHT };
      const view = this.camera(state.run, area, focusOf(playback));
      drawWorld(gfx, view, nodes, screen.width);
      drawRider(gfx, view, poseOf(playback));
    }
    drawButtons(gfx, this.buttons, (id) => !isEnabled(id, state.draft));
    const hud = hudText(state);
    this.label?.setText(hud.label);
    this.speed?.setText(hud.speed);
  }

  private publish(): void {
    const { state } = this;
    const run = state.screen === 'build' ? undefined : state.run;
    publishState({
      scene: 'ride',
      screen: state.screen,
      pieceCount: state.draft.pieces.length,
      pieces: state.draft.pieces,
      rides: this.rides,
      scoreReady: isScoreReady(state),
      buttons: this.buttons,
      ...(run && { outcome: run.ride.outcome, score: run.score, ragdollFrames: run.crash?.frames.length ?? 0 }),
      ...(run?.crash && this.crashMs !== undefined && { crashMs: this.crashMs }),
    });
  }

  private readonly handleTap = (pointer: Phaser.Input.Pointer): void => {
    // Phaser reports a touch taken over by a system gesture as a pointerup too
    if (isTap(pointer)) this.dispatch({ type: 'tap', button: hitButton(this.buttons, pointer) });
  };

  private readonly showHint = (text: string, durationMs: number): void => {
    this.hint?.setText(text);
    this.hintTimer?.remove();
    this.hintTimer = this.time.delayedCall(durationMs, () => this.hint?.setText(''));
  };

  private readonly handleResize = (): void => {
    const { width, height } = this.screenSize;
    const textWidth = width - 2 * TEXT_PADDING_PX;
    this.label?.setWordWrapWidth(textWidth, true);
    this.speed?.setPosition(width - TEXT_PADDING_PX, TEXT_PADDING_PX);
    this.hint?.setWordWrapWidth(textWidth, true).setPosition(width / 2, height - BAR_HEIGHT - TEXT_PADDING_PX / 2);
    this.render();
    this.publish();
  };
}
