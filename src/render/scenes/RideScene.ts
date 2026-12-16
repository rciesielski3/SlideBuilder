import * as Phaser from 'phaser';
import { buildTrack, draftSpec, hopBonus, playbackAt, type DraftRun } from '../../core';
import { readSafeArea, type Insets } from '../../platform/safeArea';
import { logCrashTime, publishState } from '../debugState';
import { drawRider, drawWorld } from '../draw';
import { drawButtons, drawCard, drawPanel, drawStrips } from '../drawHud';
import { createHudTexts, type HudTexts } from '../hudTexts';
import { STRINGS } from '../strings';
import { hudText } from '../utils/hud';
import {
  initialFlow,
  isEnabled,
  isScoreReady,
  reduceFlow,
  type ButtonId,
  type FlowEvent,
  type FlowState,
} from '../utils/flow';
import { buttonLayout, cardLayout, hitButton, hudLayout, hudStrips, worldInsets, type Button } from '../utils/layout';
import { isTap } from '../utils/tap';
import { buildView, focusOf, playbackCamera, poseOf, type Size } from '../utils/view';

const BUILD_MARGIN_PX = 24;
const PLAY_MARGIN_PX = 24;
const HOP_CUE_DURATION_MS = 600;
const HOP_CUE_COOLDOWN = 0.5;

export const HINT_EVENT = 'hint';

export class RideScene extends Phaser.Scene {
  private state: FlowState = initialFlow;
  private rides = 0;
  private crashMs: number | undefined;
  private pressed: ButtonId | undefined;
  private rideTappedAt: number | undefined;
  private safeArea: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  private readonly camera = playbackCamera();
  private gfx: Phaser.GameObjects.Graphics | undefined;
  private modal: Phaser.GameObjects.Graphics | undefined;
  private texts: HudTexts | undefined;
  private hintTimer: Phaser.Time.TimerEvent | undefined;
  private lastHopCueAt = Number.NEGATIVE_INFINITY;

  constructor() {
    super('ride');
  }

  create(): void {
    this.state = initialFlow;
    this.rides = 0;
    this.crashMs = undefined;
    this.pressed = undefined;
    this.rideTappedAt = undefined;
    this.gfx = this.add.graphics();
    this.modal = this.add.graphics();
    this.texts = createHudTexts(this.add);

    this.input.on('pointerdown', this.handlePress);
    this.input.on('pointerup', this.handleTap);
    this.input.on('pointerupoutside', this.release);
    this.scale.on('resize', this.handleResize);
    this.game.events.on(HINT_EVENT, this.showHint);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.off('pointerdown', this.handlePress);
      this.input.off('pointerup', this.handleTap);
      this.input.off('pointerupoutside', this.release);
      this.hintTimer?.remove();
      this.rideTappedAt = undefined;
      this.scale.off('resize', this.handleResize);
      this.game.events.off(HINT_EVENT, this.showHint);
    });
    this.handleResize();
  }

  update(_time: number, deltaMs: number): void {
    if (this.rideTappedAt === undefined) {
      if (this.state.screen !== 'build') {
        const previous = this.state;
        const nextElapsed = previous.screen === 'playing' ? previous.elapsed + deltaMs / 1000 : undefined;
        this.dispatch({ type: 'tick', dt: deltaMs / 1000 });
        if (previous.screen === 'playing' && nextElapsed !== undefined) this.showLandingCue(previous, nextElapsed);
      }
    } else if (this.game.loop.frame > this.rideTappedAt) {
      // input arrives between frames and a frame renders after its update, so by the next one the press is on screen
      this.rideTappedAt = undefined;
      this.pressed = undefined;
      this.dispatch({ type: 'tap', button: 'ride' });
    }
  }

  private dispatch(event: FlowEvent): void {
    const previous = this.state;
    const started = previous.screen === 'build' ? performance.now() : undefined;
    const next = reduceFlow(previous, event);
    if (next === previous) return;
    if (next.screen === 'playing' && previous.screen !== 'playing') this.lastHopCueAt = Number.NEGATIVE_INFINITY;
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

  private get buttons(): readonly Button[] {
    return buttonLayout(this.state.screen, this.screenSize, this.safeArea);
  }

  private render(): void {
    const { gfx, modal, state, safeArea } = this;
    if (!gfx || !modal) return;
    const screen = this.screenSize;
    const layout = hudLayout(screen, safeArea);
    gfx.clear();
    modal.clear();
    if (state.screen === 'build') {
      const nodes = buildTrack(draftSpec(state.draft));
      drawWorld(gfx, buildView(nodes, screen, worldInsets(state.screen, layout, BUILD_MARGIN_PX)), nodes, screen.width);
    } else {
      const { nodes, ride, crash } = state.run;
      const playback = playbackAt(ride, crash, state.screen === 'playing' ? state.elapsed : Number.POSITIVE_INFINITY);
      const insets = worldInsets(state.screen, layout, PLAY_MARGIN_PX);
      const view = this.camera(state.run, screen, insets, focusOf(playback));
      drawWorld(gfx, view, nodes, screen.width);
      drawRider(gfx, view, poseOf(playback));
    }
    drawStrips(gfx, hudStrips(state.screen, layout));

    const hud = hudText(state);
    const card = cardLayout(screen, safeArea);
    const isDimmed = (id: ButtonId): boolean => !isEnabled(id, state.draft);
    const pressed = this.pressed !== undefined && !isDimmed(this.pressed) ? this.pressed : undefined;
    const look = { isDimmed, pressed };
    if (state.screen === 'build') {
      drawPanel(gfx, layout.barPanel);
      drawButtons(gfx, layout.barButtons, look);
    }
    if (hud.speed) drawPanel(gfx, layout.speed);
    if (hud.count) drawPanel(gfx, layout.count);
    const outcomeIcon = this.texts?.update(hud, layout, card);
    if (hud.result && outcomeIcon) {
      drawCard(modal, screen, card, hud.result.outcome, outcomeIcon);
      drawButtons(modal, card.buttons, look, card.icons);
    }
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

  private readonly handlePress = (pointer: Phaser.Input.Pointer): void => {
    if (this.rideTappedAt !== undefined) return;
    this.pressed = hitButton(this.buttons, pointer);
    if (this.pressed !== undefined && isEnabled(this.pressed, this.state.draft)) this.render();
  };

  private readonly release = (): void => {
    if (this.pressed === undefined || this.rideTappedAt !== undefined) return;
    this.pressed = undefined;
    this.render();
  };

  private showLandingCue(previous: Extract<FlowState, { screen: 'playing' }>, nextElapsed: number): void {
    const landed = previous.run.ride.hops.find(
      ({ landingT }) =>
        landingT > previous.elapsed && landingT <= nextElapsed && landingT - this.lastHopCueAt >= HOP_CUE_COOLDOWN,
    );
    if (!landed) return;
    this.lastHopCueAt = landed.landingT;
    this.showHint(STRINGS.hopCue(hopBonus(landed.airtime)), HOP_CUE_DURATION_MS);
  }

  private readonly handleTap = (pointer: Phaser.Input.Pointer): void => {
    if (this.rideTappedAt !== undefined) return;
    const startedOn = this.pressed;
    this.release();
    // Phaser reports a touch taken over by a system gesture as a pointerup too
    if (!isTap(pointer)) return;
    const button = hitButton(this.buttons, pointer);
    // the slop is wider than the gap between buttons, so a tap can slide onto a neighbour
    if (startedOn !== undefined && button !== startedOn) return;
    if (button === 'ride' && isEnabled(button, this.state.draft)) {
      this.rideTappedAt = this.game.loop.frame;
      this.pressed = button;
      this.render();
      return;
    }
    this.dispatch({ type: 'tap', button });
  };

  private readonly showHint = (text: string, durationMs: number): void => {
    this.texts?.setHint(text);
    this.hintTimer?.remove();
    this.hintTimer = this.time.delayedCall(durationMs, () => this.texts?.setHint(''));
  };

  private readonly handleResize = (): void => {
    this.safeArea = readSafeArea();
    this.texts?.placeHint(hudLayout(this.screenSize, this.safeArea));
    this.render();
    this.publish();
  };
}
