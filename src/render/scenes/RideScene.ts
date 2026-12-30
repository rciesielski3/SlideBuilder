import * as Phaser from 'phaser';
import {
  buildTrack,
  draftSpec,
  entryLevel,
  evaluateStars,
  freshProgress,
  groundYOf,
  levelStars,
  needsRagdoll,
  playbackAt,
  resolveLook,
  type DraftRun,
  type LevelContext,
  type LevelRef,
  type Progress,
  type TrackDraft,
  type TrackNode,
  type WorldDef,
} from '../../core';
import { CATALOGUE } from '../../content/skins';
import type { SoundEvent } from '../../content/sounds';
import { themeOf } from '../../content/themes';
import { WORLDS } from '../../content/worlds';
import { prefersReducedMotion } from '../../platform/reducedMotion';
import { readSafeArea, type Insets } from '../../platform/safeArea';
import { logRagdollTime, logRagdollWorkerError, logRideTime, publishState } from '../debugState';
import { Backdrop } from '../backdrop';
import { drawButtons, drawCard, drawConfirm, drawCountPill, drawGoalPills, drawStrips } from '../drawHud';
import { Gauge } from '../gauge';
import { createHudTexts, type HudTexts } from '../hudTexts';
import { dpSize, ratioOf, toDp } from '../utils/density';
import { Rider } from '../rider';
import { RideSounds, type RideLoop } from '../rideSounds';
import { RewardDialog } from '../rewardDialog';
import { ReplayBars } from '../replayBars';
import { RideEffects } from '../rideEffects';
import { Sheet } from '../sheet';
import { SkipChip } from '../skipChip';
import { hudText, starsLit, type GoalMemo, type Hud } from '../utils/hud';
import { createRagdollWorker, type RagdollWorkerClient } from '../utils/ragdollWorker';
import { buttonEvent, isEnabled, isScoreReady, type ButtonId, type FlowEvent, type FlowState } from '../utils/flow';
import {
  exitsLevel,
  leavesWorld,
  opensWorld,
  reduceGame,
  resultButtons,
  resultDialog,
  startLevel,
  type GameState,
} from '../utils/game';
import {
  buttonLayout,
  cardLayout,
  confirmLayout,
  goalPills,
  hitButton,
  hudLayout,
  hudStrips,
  pillsBounds,
  type HudLayout,
  worldInsets,
  type Button,
} from '../utils/layout';
import { prepareRide } from '../utils/prepareRide';
import { rewardView } from '../utils/rewardView';
import { cartFigureAt, cartRestsAt, deckOf } from '../utils/cart';
import { figureAt, rideMotion, type Motion } from '../utils/riderPose';
import { flowSound } from '../utils/soundFor';
import { isTap } from '../utils/tap';
import type { Bounds } from '../utils/rideEffects';
import {
  MIN_PLAYBACK_SCALE,
  buildView,
  cameraFocus,
  easeIntoPlayback,
  INTRO_S,
  playbackCamera,
  type Size,
  type ViewTransform,
} from '../utils/view';

const BUILD_MARGIN_PX = 24;
const PLAY_MARGIN_PX = 24;
const SHEET_DEPTH = { hud: 0, modal: 0.7 } as const;

const sameKey = (a: readonly unknown[], b: readonly unknown[]): boolean =>
  a.length === b.length && a.every((value, i) => value === b[i]);

export const HINT_EVENT = 'hint';

export interface SceneDeps {
  readonly worlds: readonly WorldDef[];
  readonly progress: Progress;
  readonly save: (progress: Progress) => Promise<void>;
  readonly entry?: LevelRef;
  // the menu picks the level and owns the progress; without it the scene opens at entryLevel
  readonly launch?: () => { readonly ref: LevelRef; readonly progress: Progress } | undefined;
  // without it Levels and Back keep the track on the build screen
  readonly onExitLevel?: () => void;
  /** Without it the scene is silent. */
  readonly play?: (event: SoundEvent) => void;
  /** The looping noise of the ride; without it the ride is heard only through the cues of `play`. */
  readonly rideLoop?: RideLoop;
  readonly onNextWorld?: () => void;
  /** Leaves the level for the level list of a world this result unlocked. */
  readonly onOpenWorld?: (worldId: string) => void;
  readonly reducedMotion?: () => boolean;
}

const defaultDeps: SceneDeps = { worlds: WORLDS, progress: freshProgress(), save: () => Promise.resolve() };

export class RideScene extends Phaser.Scene {
  private app: GameState;
  private rides = 0;
  private rideMs: number | undefined;
  private ragdollMs: number | undefined;
  private ragdollReadyAtMs: number | undefined;
  private crashFrameAtMs: number | undefined;
  private readinessMarginMs: number | undefined;
  private holdPoseFallback = false;
  private holdPoseFallbackFrames = 0;
  private runToken = 0;
  private activeRagdollRequestId: number | undefined;
  private ragdollWorker: RagdollWorkerClient | undefined;
  private pressed: ButtonId | undefined;
  // a press that outlived the window it started on; its release does nothing
  private dropped = false;
  private rideTappedAt: number | undefined;
  private safeArea: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  private readonly camera = playbackCamera();
  private readonly focusAhead = cameraFocus();
  private readonly goalMemo: GoalMemo = {};
  private cameraClock = 0;
  private skippedRide = false;
  private backdrop: Backdrop | undefined;
  private rider: Rider | undefined;
  private motion: { readonly ride: DraftRun['ride']; readonly at: Motion } | undefined;
  private holdSeconds = 0;
  private drafted: { draft: TrackDraft; context: LevelContext; nodes: readonly TrackNode[] } | undefined;
  private themed: { session: FlowState['session']; theme: WorldDef['theme'] } | undefined;
  private gfx: Phaser.GameObjects.Graphics | undefined;
  private modal: Phaser.GameObjects.Graphics | undefined;
  // WebGL tessellates a Graphics again on every frame, so the HUD is baked and drawn again only when its key changes
  private sheets: { readonly hud: Sheet; readonly modal: Sheet } | undefined;
  private hudKey: readonly unknown[] = [];
  private texts: HudTexts | undefined;
  private gauge: Gauge | undefined;
  private skip: SkipChip | undefined;
  private bars: ReplayBars | undefined;
  private reward: RewardDialog | undefined;
  private replaying = false;
  // the frame the builder last saw; the ride starts on it
  private buildFrame: { readonly view: ViewTransform; readonly size: Size } | undefined;
  private stars: { readonly ride: DraftRun['ride']; readonly earned: number } | undefined;
  private hintTimer: Phaser.Time.TimerEvent | undefined;
  private effects: RideEffects | undefined;
  private view: ViewTransform | undefined;
  private effectClock = 0;
  private reducedMotion = false;
  private bounds: Bounds = { left: 0, top: 0, right: 0, bottom: 0 };
  private readonly sounds: RideSounds;

  constructor(private readonly deps: SceneDeps = defaultDeps) {
    super('ride');
    this.sounds = new RideSounds(deps.play, deps.rideLoop);
    this.app = this.open(deps.entry ?? entryLevel(deps.worlds, deps.progress), deps.progress);
  }

  private get state(): FlowState {
    return this.app.flow;
  }

  private open(ref: LevelRef, progress: Progress): GameState {
    const game = startLevel(this.deps.worlds, ref, progress);
    if (!game) throw new Error(`unknown level ${ref.worldId}:${String(ref.levelIndex)}`);
    return game;
  }

  openLevel(ref: LevelRef): void {
    this.activeRagdollRequestId = undefined;
    this.sounds.stop();
    this.app = this.open(ref, this.app.progress);
    this.render();
    this.publish();
  }

  create(): void {
    this.sounds.stop();
    this.ragdollWorker ??= createRagdollWorker();
    this.activeRagdollRequestId = undefined;
    const launch = this.deps.launch?.();
    this.app = launch
      ? this.open(launch.ref, launch.progress)
      : this.open(this.deps.entry ?? entryLevel(this.deps.worlds, this.app.progress), this.app.progress);
    this.rides = 0;
    this.rideMs = undefined;
    this.ragdollMs = undefined;
    this.ragdollReadyAtMs = undefined;
    this.crashFrameAtMs = undefined;
    this.readinessMarginMs = undefined;
    this.holdPoseFallback = false;
    this.holdPoseFallbackFrames = 0;
    this.holdSeconds = 0;
    this.runToken += 1;
    this.pressed = undefined;
    this.dropped = false;
    this.rideTappedAt = undefined;
    this.backdrop = new Backdrop(this);
    this.rider = new Rider(this, resolveLook(this.app.progress, CATALOGUE, this.deps.worlds));
    this.effects = new RideEffects(this);
    this.effects.warm();
    this.view = undefined;
    this.gfx = this.make.graphics({}, false);
    this.modal = this.make.graphics({}, false);
    this.sheets = { hud: new Sheet(this, 'hud', SHEET_DEPTH.hud), modal: new Sheet(this, 'modal', SHEET_DEPTH.modal) };
    this.hudKey = [];
    this.cameras.main.setOrigin(0, 0).setZoom(ratioOf(this.scale));
    this.texts = createHudTexts(this.add, ratioOf(this.scale));
    this.gauge = new Gauge(this);
    this.skip = new SkipChip(this);
    this.bars = new ReplayBars(this);
    this.reward = new RewardDialog(this);
    this.replaying = false;
    this.buildFrame = undefined;

    this.input.on('pointerdown', this.handlePress);
    this.input.on('pointerup', this.handleTap);
    this.input.on('pointerupoutside', this.release);
    this.scale.on('resize', this.handleResize);
    // a lost WebGL context wipes the baked sheets; Phaser restores canvas textures but not dynamic ones
    this.game.renderer.on(Phaser.Renderer.Events.RESTORE_WEBGL, this.handleRestore);
    this.game.events.on(HINT_EVENT, this.showHint);
    // a scene that is destroyed instead of stopped emits only DESTROY
    this.events.once(Phaser.Scenes.Events.DESTROY, this.stopSounds);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.events.off(Phaser.Scenes.Events.DESTROY, this.stopSounds);
      this.sounds.stop();
      this.runToken += 1;
      this.drafted = undefined;
      this.themed = undefined;
      this.activeRagdollRequestId = undefined;
      this.ragdollWorker?.shutdown();
      this.ragdollWorker = undefined;
      this.backdrop?.destroy();
      this.backdrop = undefined;
      this.rider?.destroy();
      this.rider = undefined;
      this.effects?.destroy();
      this.effects = undefined;
      this.input.off('pointerdown', this.handlePress);
      this.input.off('pointerup', this.handleTap);
      this.input.off('pointerupoutside', this.release);
      this.hintTimer?.remove();
      this.rideTappedAt = undefined;
      this.scale.off('resize', this.handleResize);
      this.game.renderer.off(Phaser.Renderer.Events.RESTORE_WEBGL, this.handleRestore);
      this.game.events.off(HINT_EVENT, this.showHint);
      this.sheets?.hud.destroy();
      this.sheets?.modal.destroy();
      this.sheets = undefined;
      this.gauge?.destroy();
      this.gauge = undefined;
      this.skip?.destroy();
      this.skip = undefined;
      this.bars?.destroy();
      this.bars = undefined;
      this.reward?.destroy();
      this.reward = undefined;
      this.gfx?.destroy();
      this.modal?.destroy();
      this.gfx = undefined;
      this.modal = undefined;
    });
    this.handleResize();
  }

  update(_time: number, deltaMs: number): void {
    if (this.rideTappedAt === undefined) {
      if (this.state.screen !== 'build') {
        const previous = this.state;
        const nextElapsed = previous.screen === 'playing' ? previous.elapsed + deltaMs / 1000 : undefined;
        let timingChanged = false;
        if (
          previous.screen === 'playing' &&
          needsRagdoll(previous.run.ride) &&
          nextElapsed !== undefined &&
          nextElapsed >= previous.run.ride.time
        ) {
          if (this.crashFrameAtMs === undefined) {
            this.crashFrameAtMs = performance.now();
            if (this.ragdollReadyAtMs !== undefined) {
              this.readinessMarginMs = this.crashFrameAtMs - this.ragdollReadyAtMs;
            }
            timingChanged = true;
          }
          if (previous.run.crash === undefined) {
            this.holdPoseFallback = true;
            this.holdPoseFallbackFrames += 1;
            this.holdSeconds += deltaMs / 1000;
            timingChanged = true;
          }
        }
        this.dispatch({ type: 'tick', dt: deltaMs / 1000 });
        if (timingChanged) this.publish();
      }
    } else if (this.game.loop.frame > this.rideTappedAt) {
      // input arrives between frames and a frame renders after its update, so by the next one the press is on screen
      this.rideTappedAt = undefined;
      this.pressed = undefined;
      this.dispatch({ type: 'tap', button: 'ride' });
    }
    this.stepEffects(deltaMs / 1000);
  }

  // effects keep their own clock past the end of the ride, so a finish plays out over the result without delaying it
  private stepEffects(dt: number): void {
    const { effects, state, view } = this;
    if (!effects) return;
    if (state.screen === 'build' || !view) {
      effects.update(undefined);
      return;
    }
    if (state.screen === 'playing') {
      this.effectClock = state.elapsed;
      this.cameraClock = state.elapsed;
    } else {
      // a skipped ride ends where it stands, so its finish plays on the result instead of the ride replaying under it
      this.effectClock = this.skippedRide ? Math.max(this.effectClock, state.run.ride.time) : this.effectClock + dt;
      this.cameraClock += dt;
      this.skippedRide = false;
    }
    effects.update({
      ride: state.run.ride,
      crash: state.run.crash,
      clock: this.effectClock,
      view,
      bounds: this.bounds,
      reducedMotion: this.reducedMotion,
    });
  }

  private dispatch(event: FlowEvent): boolean {
    const previous = this.state;
    if (this.deps.onNextWorld && leavesWorld(this.deps.worlds, this.app, event)) {
      this.deps.onNextWorld();
      return true;
    }
    const worldId = opensWorld(this.app, event);
    if (worldId !== undefined && this.deps.onOpenWorld) {
      this.deps.onOpenWorld(worldId);
      return true;
    }
    if (exitsLevel(this.app, event) && this.deps.onExitLevel) {
      this.deps.onExitLevel();
      return true;
    }
    const startsRide =
      previous.screen === 'build' && event.type === 'tap' && event.button === 'ride' ? performance.now() : undefined;
    const preparedRun = startsRide === undefined ? undefined : prepareRide(previous.draft, previous.session.context);
    const nextApp = reduceGame(this.app, event, this.deps.worlds, preparedRun);
    const next = nextApp.flow;
    // Back must not leave the level or the app while a window is up or about to be
    if (nextApp === this.app) return event.type === 'back' && this.app.windows.length > 0;
    const before = resultDialog(this.app);
    const after = resultDialog(nextApp);
    const headChanged = before?.window !== after?.window;
    const dialogChanged = headChanged || before?.active !== after?.active;
    if (headChanged) {
      this.dropped ||= this.pressed !== undefined;
      this.pressed = undefined;
    }
    if (next === previous && nextApp.progress === this.app.progress && !dialogChanged) {
      this.app = nextApp;
      return false;
    }
    const sound = flowSound(previous, event, next, dialogChanged);
    if (sound) this.deps.play?.(sound);
    const skipped = previous.screen === 'playing' && next.screen === 'score' && event.type === 'tap';
    if (skipped) this.skippedRide = true;
    if (startsRide !== undefined) {
      this.reducedMotion = (this.deps.reducedMotion ?? prefersReducedMotion)();
      this.effectClock = 0;
      this.skippedRide = false;
    }
    if (startsRide !== undefined || (previous.screen !== 'build' && next.screen === 'build')) {
      this.activeRagdollRequestId = undefined;
    }
    const runToken = startsRide === undefined ? undefined : ++this.runToken;
    if (startsRide !== undefined && next.screen === 'playing') {
      this.rideMs = performance.now() - startsRide;
      this.ragdollMs = undefined;
      this.ragdollReadyAtMs = undefined;
      this.crashFrameAtMs = undefined;
      this.readinessMarginMs = undefined;
      this.holdPoseFallback = false;
      this.holdPoseFallbackFrames = 0;
      this.holdSeconds = 0;
      logRideTime(this.rideMs);
    }
    if (nextApp.progress !== this.app.progress) void this.deps.save(nextApp.progress);
    this.app = nextApp;
    this.sounds.update(nextApp, skipped, this.rollEnd(nextApp.flow));
    if (next.screen === 'score') this.rider?.setLook(resolveLook(nextApp.progress, CATALOGUE, this.deps.worlds));
    if (next.screen === 'playing' && previous.screen !== 'playing') this.rides += 1;
    if (runToken !== undefined && preparedRun && needsRagdoll(preparedRun.ride) && next.screen === 'playing') {
      this.bars?.warm();
      this.startRagdoll(preparedRun, runToken);
    }
    this.render();
    const changed =
      next.screen !== previous.screen ||
      next.session !== previous.session ||
      next.draft !== previous.draft ||
      (next.screen === 'build' && previous.screen === 'build' && next.confirmingClear !== previous.confirmingClear);
    if (changed || dialogChanged || isScoreReady(next) !== isScoreReady(previous)) this.publish();
    return true;
  }

  handleBack(): boolean {
    return this.dispatch({ type: 'back' });
  }

  private startRagdoll(run: DraftRun, runToken: number): void {
    const worker = this.ragdollWorker;
    if (!worker) {
      logRagdollWorkerError(new Error('Ragdoll worker is unavailable'));
      this.dispatch({ type: 'crashFailed' });
      return;
    }
    const { requestId, result } = worker.request(run.nodes, run.ride, run.params);
    this.activeRagdollRequestId = requestId;
    void result.then(
      ({ requestId: responseId, crash, computeMs, readyAtMs }) => {
        if (this.activeRagdollRequestId !== responseId) return;
        this.activeRagdollRequestId = undefined;
        const state = this.state;
        if (this.runToken !== runToken || state.screen === 'build' || state.run !== run) return;
        this.ragdollMs = computeMs;
        this.ragdollReadyAtMs = readyAtMs;
        if (this.crashFrameAtMs !== undefined) this.readinessMarginMs = this.crashFrameAtMs - readyAtMs;
        logRagdollTime(this.ragdollMs);
        this.app = { ...this.app, flow: { ...state, run: { ...run, crash } } };
        this.render();
        this.publish();
      },
      (error: unknown) => {
        if (this.activeRagdollRequestId !== requestId) return;
        this.activeRagdollRequestId = undefined;
        if (this.runToken !== runToken) return;
        logRagdollWorkerError(error);
        const state = this.state;
        if (state.screen !== 'playing' || state.run !== run) return;
        this.dispatch({ type: 'crashFailed' });
      },
    );
  }

  private get screenSize(): Size {
    return dpSize(this.scale);
  }

  private get confirming(): boolean {
    return this.state.screen === 'build' && this.state.confirmingClear === true;
  }

  private get hud(): HudLayout {
    return hudLayout(this.screenSize, this.safeArea, this.state.session.context.pieces);
  }

  private get buttons(): readonly Button[] {
    const dialog = resultDialog(this.app);
    // until its buttons are live a tap must start no press, or its release could answer the window
    if (dialog && !dialog.active) return [];
    return buttonLayout(this.state.screen, this.screenSize, this.safeArea, {
      confirming: this.confirming,
      ...(dialog && { window: dialog.window.kind }),
      pieces: this.state.session.context.pieces,
      result: resultButtons(this.deps.worlds, this.app),
    });
  }

  private draftNodes(draft: TrackDraft, context: LevelContext): readonly TrackNode[] {
    if (this.drafted?.draft !== draft || this.drafted.context !== context) {
      this.drafted = { draft, context, nodes: buildTrack(draftSpec(draft, context)) };
    }
    return this.drafted.nodes;
  }

  private motionOf(ride: DraftRun['ride']): Motion {
    if (this.motion?.ride !== ride) this.motion = { ride, at: rideMotion(ride) };
    return this.motion.at;
  }

  private themeOf(session: FlowState['session']): WorldDef['theme'] {
    if (this.themed?.session !== session) {
      const theme = this.deps.worlds.find((w) => w.id === session.ref.worldId)?.theme;
      if (theme === undefined) throw new Error(`unknown world ${session.ref.worldId}`);
      this.themed = { session, theme };
    }
    return this.themed.theme;
  }

  private rollEnd(flow: FlowState): number | undefined {
    if (flow.screen === 'build' || !themeOf(this.themeOf(flow.session)).cart) return undefined;
    return cartRestsAt(flow.run.ride, flow.run.nodes, this.view?.scale ?? MIN_PLAYBACK_SCALE);
  }

  private render(): void {
    const { backdrop, rider, state } = this;
    if (!backdrop || !rider) return;
    const themeId = this.themeOf(state.session);
    const { cart } = themeOf(themeId);
    rider.setCart(cart);
    const screen = this.screenSize;
    const layout = this.hud;
    let replaying = false;
    if (state.screen === 'build') {
      const nodes = this.draftNodes(state.draft, state.session.context);
      const insets = worldInsets(state.screen, layout, BUILD_MARGIN_PX);
      const deck = deckOf(cart);
      const view = buildView(nodes, screen, insets, layout.topBar.height, rider.deckHeadTop, deck.seat);
      backdrop.draw(themeId, view, nodes, screen, state.draft.pieces);
      const [start] = nodes;
      if (start) rider.draw(deck.figure(start, view.scale), view);
      this.view = undefined;
      this.buildFrame = { view, size: screen };
    } else {
      const { nodes, ride, crash } = state.run;
      const settled = needsRagdoll(ride) && !crash ? ride.time : Number.POSITIVE_INFINITY;
      const elapsed = state.screen === 'playing' ? state.elapsed : settled;
      const playback = playbackAt(ride, crash, elapsed, state.run.params.gravity);
      replaying = playback.phase === 'slowmo';
      const insets = worldInsets(state.screen, layout, PLAY_MARGIN_PX);
      const clock = state.screen === 'playing' ? elapsed : this.cameraClock;
      const followed = this.camera(state.run, screen, insets, this.focusAhead(playback, clock, ride.time), clock);
      const { buildFrame } = this;
      const [start] = nodes;
      const startsOnBuild =
        state.screen === 'playing' &&
        buildFrame?.size.width === screen.width &&
        buildFrame.size.height === screen.height;
      const view = startsOnBuild && start ? easeIntoPlayback(buildFrame.view, followed, start, elapsed) : followed;
      const easing = startsOnBuild && elapsed < INTRO_S;
      backdrop.draw(themeId, view, nodes, screen, state.draft.pieces, easing ? followed.scale : undefined);
      this.view = view;
      const figure = {
        ride,
        crash,
        motion: this.motionOf(ride),
        groundY: groundYOf(nodes),
        headOutline: rider.headOutline,
      };
      rider.draw(
        cart
          ? cartFigureAt(figure, nodes, playback, elapsed, this.holdSeconds, view.scale)
          : figureAt(figure, playback, elapsed, this.holdSeconds, view.scale),
        view,
      );
    }
    this.replaying = state.screen === 'playing' && replaying;
    this.bars?.update(this.replaying, screen, this.safeArea);
    const lit = state.screen === 'playing' ? this.litStars(state) : 0;
    const hud = hudText(state, levelStars(this.app.progress, state.session.level.id), lit, this.goalMemo);
    this.gauge?.update(hud.speed, layout.gauge);
    this.skip?.update(state.screen === 'playing', layout.skip);
    const key = [
      state.screen,
      state.session,
      state.draft,
      this.confirming,
      this.pressed,
      screen.width,
      screen.height,
      this.safeArea,
      this.replaying,
      this.app.progress,
      state.screen === 'score' ? state.evaluation : undefined,
      lit,
      resultDialog(this.app)?.window,
      resultDialog(this.app)?.active,
    ];
    if (sameKey(key, this.hudKey)) return;
    this.hudKey = key;
    this.drawHud(hud, layout, themeId);
  }

  // the stars light one after another once the ride is over; the evaluation is the one the result will show
  private litStars(state: Extract<FlowState, { screen: 'playing' }>): number {
    const { ride } = state.run;
    if (this.stars?.ride !== ride) {
      this.stars = { ride, earned: evaluateStars(state.session.level, ride, state.run.score).stars };
    }
    return starsLit(state.elapsed - ride.time, this.stars.earned);
  }

  private drawHud(hud: Hud, layout: HudLayout, themeId: WorldDef['theme']): void {
    const { gfx, modal, sheets, state, safeArea } = this;
    if (!gfx || !modal || !sheets) return;
    const screen = this.screenSize;
    gfx.clear();
    modal.clear();
    drawStrips(gfx, hudStrips(state.screen, layout));
    const card = cardLayout(screen, safeArea, resultButtons(this.deps.worlds, this.app));
    const pills =
      state.screen === 'score' || this.replaying
        ? []
        : goalPills(state.screen === 'build' ? layout.goals : layout.rideGoals, hud.goals);
    const { context } = state.session;
    const isDimmed = (id: ButtonId): boolean => !isEnabled(id, state.draft, context);
    const pressed = this.pressed !== undefined && !isDimmed(this.pressed) ? this.pressed : undefined;
    const track = themeOf(themeId);
    const look = { isDimmed, pressed, track };
    if (state.screen === 'build') {
      drawButtons(gfx, [...layout.barButtons, layout.back], look);
      drawCountPill(gfx, layout, hud.full, track);
    }
    drawGoalPills(gfx, pills, hud.goals);
    const confirm = this.confirming ? confirmLayout(screen, safeArea) : undefined;
    const icons = this.texts?.update(hud, layout, pills, card, confirm, pressed);
    if (confirm) {
      drawConfirm(modal, screen, confirm);
      drawButtons(modal, confirm.buttons, look);
    }
    if (hud.result && state.screen === 'score') {
      drawCard(modal, screen, card, hud.result, state.session.level.stars);
      drawButtons(modal, card.buttons, { ...look, main: card.main }, icons);
    }
    // while riding the pills are all the sheet holds, so only they are composited each frame; under the result it holds nothing
    const crop = state.screen === 'playing' ? pillsBounds(pills) : undefined;
    if (state.screen === 'score' || (state.screen === 'playing' && !crop)) sheets.hud.hide();
    else sheets.hud.bake([gfx], crop);
    if (confirm || state.screen === 'score') sheets.modal.bake([modal]);
    else sheets.modal.hide();
    this.drawReward(screen);
  }

  private drawReward(screen: Size): void {
    const dialog = resultDialog(this.app);
    const view = dialog && rewardView(dialog.window, this.app.progress, this.deps.worlds, screen, this.safeArea);
    this.reward?.update(view, screen, this.pressed);
  }

  private publish(): void {
    const { state } = this;
    const run = state.screen === 'build' ? undefined : state.run;
    const dialog = resultDialog(this.app);
    publishState({
      scene: 'ride',
      screen: state.screen,
      levelId: state.session.level.id,
      budget: state.session.context.budget,
      progress: this.app.progress,
      ...(state.screen === 'score' && { stars: state.evaluation.stars, goalsMet: state.evaluation.goals }),
      confirmingClear: this.confirming,
      pieceCount: state.draft.pieces.length,
      pieces: state.draft.pieces,
      rides: this.rides,
      scoreReady: isScoreReady(state),
      ...(dialog?.window.kind === 'reward' && {
        rewardDialog: { id: dialog.window.reward.id, active: dialog.active },
      }),
      ...(dialog?.window.kind === 'world' && { worldDialog: { id: dialog.window.world.id, active: dialog.active } }),
      buttons: this.buttons,
      ...(run && { outcome: run.ride.outcome, score: run.score, ragdollFrames: run.crash?.frames.length ?? 0 }),
      ...(run?.ride.dismount && {
        dismount: { result: run.ride.dismount.result, impactSpeed: run.ride.dismount.impactSpeed },
      }),
      ...(run && this.rideMs !== undefined && { rideMs: this.rideMs }),
      ...(run?.crash && this.ragdollMs !== undefined && { ragdollMs: this.ragdollMs }),
      ...(run && { holdPoseFallback: this.holdPoseFallback, holdPoseFallbackFrames: this.holdPoseFallbackFrames }),
      ...(run && this.ragdollReadyAtMs !== undefined && { ragdollReadyAtMs: this.ragdollReadyAtMs }),
      ...(run && this.crashFrameAtMs !== undefined && { crashFrameAtMs: this.crashFrameAtMs }),
      ...(run && this.readinessMarginMs !== undefined && { readinessMarginMs: this.readinessMarginMs }),
    });
  }

  private readonly handlePress = (pointer: Phaser.Input.Pointer): void => {
    if (this.rideTappedAt !== undefined) return;
    this.dropped = false;
    this.pressed = hitButton(this.buttons, toDp(pointer, this.scale));
    if (this.pressed !== undefined && isEnabled(this.pressed, this.state.draft, this.state.session.context))
      this.render();
  };

  private readonly release = (): void => {
    if (this.pressed === undefined || this.rideTappedAt !== undefined) return;
    this.pressed = undefined;
    this.render();
  };

  private readonly handleTap = (pointer: Phaser.Input.Pointer): void => {
    if (this.rideTappedAt !== undefined) return;
    const startedOn = this.pressed;
    const answering = resultDialog(this.app) !== undefined;
    this.release();
    if (this.dropped) {
      this.dropped = false;
      return;
    }
    // Phaser reports a touch taken over by a system gesture as a pointerup too
    if (!isTap(pointer, this.scale.zoom)) return;
    const button = hitButton(this.buttons, toDp(pointer, this.scale));
    // the slop is wider than the gap between buttons, so a tap can slide onto a neighbour
    if ((startedOn !== undefined || answering) && button !== startedOn) return;
    if (button === 'ride' && isEnabled(button, this.state.draft, this.state.session.context)) {
      this.rideTappedAt = this.game.loop.frame;
      this.pressed = button;
      this.render();
      return;
    }
    this.dispatch(buttonEvent(button));
  };

  private readonly stopSounds = (): void => {
    this.sounds.stop();
  };

  private readonly showHint = (text: string, durationMs: number): void => {
    this.texts?.setHint(text);
    this.hintTimer?.remove();
    this.hintTimer = this.time.delayedCall(durationMs, () => this.texts?.setHint(''));
  };

  private readonly handleRestore = (): void => {
    this.hudKey = [];
    this.render();
  };

  private readonly handleResize = (): void => {
    this.safeArea = readSafeArea();
    const { width, height } = this.screenSize;
    const { top, right, bottom, left } = this.safeArea;
    this.bounds = { left, top, right: width - right, bottom: height - bottom };
    this.texts?.placeHint(this.hud);
    this.render();
    this.publish();
  };
}
