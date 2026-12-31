import type { SoundEvent } from '../content/sounds';
import { evaluateStars, type DraftRun, type Ragdoll } from '../core';
import type { SoundPort } from '../platform/audio';
import type { GameState } from './utils/game';
import type { FlowState } from './utils/flow';
import { promptSound, visiblePrompt, type Prompt } from './utils/promptSound';
import { starsLit } from './utils/hud';
import { outcomeSound, rideCues, speedLevel, type RideCue } from './utils/rideCues';
import { sampleAt } from './utils/rideEffects';

export type RideLoop = Pick<SoundPort, 'startRide' | 'setRideSpeed' | 'stopRide'>;

/** The loop of a cart dies away this slowly as the cart comes to stand. */
export const ROLL_FADE_S = 0.15;

const STAR_SOUNDS = ['star1', 'star2', 'star3'] as const;

/**
 * Turns the state of a ride into sounds: the loop while the rider is on the track, the cues of the ride when the
 * playback reaches them, then the stars, the reward and the unlocked world on the result. Each sound is asked for once
 * per ride whatever the frame rate; the replay of a fall and a skipped ride add no loop and no second outcome.
 */
export class RideSounds {
  private run: DraftRun | undefined;
  private cues: { readonly crash: Ragdoll | undefined; readonly list: readonly RideCue[] } | undefined;
  private next = 0;
  private looping = false;
  private closed = false;
  private starsPlayed = 0;
  private earned = 0;
  private readonly announced = new Set<Prompt['ref']>();

  constructor(
    private readonly play: ((event: SoundEvent) => void) | undefined,
    private readonly loop: RideLoop | undefined,
  ) {}

  /**
   * `skipped`: the tap that ended the ride, so the cues it never reached are dropped. `rollEnd`, given for a cart,
   * is when it comes to stand: the loop dies away there, though the ride may go on.
   */
  update(game: GameState, skipped = false, rollEnd?: number): void {
    const { flow } = game;
    if (flow.screen === 'build') {
      this.stop();
      return;
    }
    if (this.run?.ride !== flow.run.ride) this.begin(flow);
    const fadeS = rollEnd === undefined ? undefined : ROLL_FADE_S;
    if (flow.screen === 'playing') this.riding(flow, rollEnd ?? flow.run.ride.time, fadeS);
    else this.result(flow, skipped, game, fadeS);
  }

  stop(): void {
    this.stopLoop();
    this.run = undefined;
  }

  private begin(flow: Exclude<FlowState, { screen: 'build' }>): void {
    this.stopLoop();
    this.run = flow.run;
    this.cues = undefined;
    this.next = 0;
    this.closed = false;
    this.starsPlayed = 0;
    this.earned = evaluateStars(flow.session.level, flow.run.ride, flow.run.score).stars;
    this.announced.clear();
  }

  private riding({ run, elapsed }: Extract<FlowState, { screen: 'playing' }>, rollEnd: number, fadeS?: number): void {
    const { ride } = run;
    if (elapsed < Math.min(ride.time, rollEnd)) this.steer(run, elapsed);
    else this.stopLoop(fadeS);
    this.playDue(run, elapsed);
    if (this.closed && outcomeSound(ride) === 'feet') this.lightStars(starsLit(elapsed - ride.time, this.earned));
  }

  private result(
    flow: Extract<FlowState, { screen: 'score' }>,
    skipped: boolean,
    game: GameState,
    fadeS?: number,
  ): void {
    this.stopLoop(fadeS);
    if (skipped) this.next = Infinity;
    this.playDue(flow.run, Infinity);
    this.close(outcomeSound(flow.run.ride));
    this.lightStars(starsLit(flow.shown, this.earned));
    this.announce(game);
  }

  // one sound for each window or banner of the result, the moment it opens
  private announce(game: GameState): void {
    const prompt = visiblePrompt(game);
    const sound = promptSound(prompt);
    if (!prompt || !sound || this.announced.has(prompt.ref)) return;
    this.announced.add(prompt.ref);
    this.play?.(sound);
  }

  private steer({ ride }: DraftRun, elapsed: number): void {
    const loop = this.loop;
    if (!loop) return;
    const sample = sampleAt(ride.samples, elapsed);
    loop.setRideSpeed(sample ? speedLevel(sample) : 0);
    if (this.looping) return;
    this.looping = true;
    loop.startRide();
  }

  private stopLoop(fadeS?: number): void {
    if (!this.looping) return;
    this.looping = false;
    this.loop?.stopRide(fadeS);
  }

  private playDue({ ride, crash, nodes }: DraftRun, elapsed: number): void {
    const known = this.cues;
    const fresh = known && known.crash === crash ? known : { crash, list: rideCues(ride, crash, nodes) };
    this.cues = fresh;
    const { list } = fresh;
    while (this.next < list.length && (list[this.next]?.t ?? Infinity) <= elapsed) {
      const cue = list[this.next++];
      if (!cue) break;
      const closing = cue.event === 'feet' || cue.event === 'fall';
      // the crash can arrive after a skip already played the outcome
      if (closing && this.closed) continue;
      if (closing) this.closed = true;
      this.play?.(cue.event);
    }
  }

  private close(event: 'feet' | 'fall' | undefined): void {
    if (this.closed) return;
    this.closed = true;
    if (event) this.play?.(event);
  }

  private lightStars(lit: number): void {
    while (this.starsPlayed < lit) {
      const sound = STAR_SOUNDS[this.starsPlayed++];
      if (sound) this.play?.(sound);
    }
  }
}
