// both first: Phaser and the app need the built-ins, and its import errors need the guard
import './polyfills';
import { disarm, fail } from './bootGuard';
import * as Phaser from 'phaser';
import './fonts.css';
import { lockLandscape } from './platform/orientation';
import { onAppResume } from './platform/appResume';
import { initialAppActive, onAppActiveChange } from './platform/appState';
import { createSoundPort, type SoundPort } from './platform/audio';
import { createHapticsPort } from './platform/haptics';
import { registerBackToExit } from './platform/backButton';
import { createPurchases } from './platform/purchases';
import { createProgressStore } from './platform/progressStore';
import { openExternal } from './platform/externalLinks';
import { createSettingsStore } from './platform/settingsStore';
import { samePacks } from './core';
import { TEASER } from './content/teaser';
import { WORLDS } from './content/worlds';
import {
  audioEnabled,
  chooseHapticsPort,
  chooseSoundPort,
  debugCatalogue,
  debugPurchases,
  publishAudio,
  withHapticLog,
  withPlayLog,
  withRideLog,
} from './render/debugState';
import { MenuScene } from './render/scenes/MenuScene';
import { HINT_EVENT, RideScene } from './render/scenes/RideScene';
import { hapticFor } from './render/utils/hapticFor';
import { createNavigator } from './render/utils/navigator';
import { loadUiFonts } from './render/utils/fonts';
import { detectLocale, setLocale } from './render/locale';
import { STRINGS } from './render/strings';
import { backingSize, pixelRatio } from './render/utils/density';
import { PALETTE } from './render/theme';

const EXIT_WINDOW_MS = 2000;
// off in the Play release: no switches and no engine; dev, e2e and a VITE_AUDIO=1 build (the .dev test app) have both
const AUDIO_ENABLED = audioEnabled();

const boot = async (): Promise<void> => {
  const store = createProgressStore();
  const settings = createSettingsStore();
  const [{ progress }, { locale, sound, vibration }] = await Promise.all([
    store.loadStoredProgress(),
    settings.load(),
    loadUiFonts(document.fonts),
  ]);
  setLocale(locale ?? detectLocale(navigator.languages));
  const sounds = chooseSoundPort(window.location.search, createSoundPort);
  sounds.setEnabled(sound);
  let activeReported = false;
  onAppActiveChange((active) => {
    activeReported = true;
    sounds.setActive(active);
  });
  void initialAppActive().then((active) => {
    if (!activeReported) sounds.setActive(active);
  });
  const haptics = withHapticLog(chooseHapticsPort(createHapticsPort));
  haptics.setEnabled(vibration);
  const logged = withPlayLog(sounds);
  // the two switches are independent: the engine gates its own sound and the haptics port its own vibration
  const play: SoundPort['play'] = (event) => {
    logged.play(event);
    const kind = hapticFor(event);
    if (kind) haptics.fire(kind);
  };
  publishAudio(sounds, play);
  const catalogue = debugCatalogue();
  const nav = createNavigator({
    worlds: WORLDS,
    progress,
    show: (next, previous) => {
      game.scene.stop(previous);
      game.scene.start(next);
    },
    pickLanguage: (next) => {
      setLocale(next);
      void settings.saveLocale(next);
    },
    ...(AUDIO_ENABLED && {
      audio: { sound, vibration },
      saveSetting: (patch): void => {
        if (patch.sound !== undefined) sounds.setEnabled(patch.sound);
        if (patch.vibration !== undefined) haptics.setEnabled(patch.vibration);
        void settings.save(patch);
      },
    }),
    saveProgress: (next) => void store.save(next),
    play,
    openLink: (link) => {
      openExternal(link);
    },
    year: () => new Date().getFullYear(),
    purchases: debugPurchases() ?? createPurchases(),
    teaser: TEASER,
    ...(catalogue && { catalogue }),
  });
  void nav.sync();
  onAppResume(nav.resume);
  const host = document.getElementById('game');
  if (!host) throw new Error('#game is missing');
  const ratio = pixelRatio(window.devicePixelRatio, window.screen);
  const backing = (): ReturnType<typeof backingSize> =>
    backingSize({ width: host.clientWidth, height: host.clientHeight }, ratio);
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: host,
    backgroundColor: PALETTE.sky,
    // the WebGL canvas is opaque black until its first frame; the host's sky shows through until then
    canvasStyle: 'visibility: hidden',
    // our own sound engine owns the only AudioContext; Phaser's manager would open a second, unused one
    audio: { noAudio: true },
    scale: { mode: Phaser.Scale.NONE, ...backing(), zoom: 1 / ratio },
    scene: [
      new MenuScene({ worlds: WORLDS, nav, teaser: TEASER, version: APP_VERSION, ...(catalogue && { catalogue }) }),
      new RideScene({
        worlds: WORLDS,
        progress,
        save: (next): Promise<void> => {
          // a sync that finished during the ride knows the packs better than the snapshot the ride started from
          const current = nav.progress();
          const saved = samePacks(next, current) ? next : { ...next, packs: current.packs };
          nav.setProgress(saved);
          return store.save(saved);
        },
        launch: nav.launch,
        onExitLevel: (): void => void nav.dispatch({ type: 'back' }),
        onNextWorld: (): void => void nav.dispatch({ type: 'nextWorld' }),
        onOpenWorld: (worldId): void => void nav.dispatch({ type: 'openWorld', worldId }),
        play,
        rideLoop: withRideLog(sounds),
      }),
    ],
  });

  const reveal = (): void => {
    if (game.scene.getScenes(true).length === 0) return;
    disarm();
    game.canvas.style.visibility = '';
    game.events.off(Phaser.Core.Events.POST_RENDER, reveal);
  };
  game.events.on(Phaser.Core.Events.POST_RENDER, reveal);

  new ResizeObserver(() => {
    const { width, height } = backing();
    // resizing resets the canvas buffer, which shows black until the next frame
    if (width !== game.scale.width || height !== game.scale.height) game.scale.resize(width, height);
  }).observe(host);

  registerBackToExit({
    onBack: () => game.scene.getScene<MenuScene | RideScene>(nav.scene()).handleBack(),
    onHint: () => game.events.emit(HINT_EVENT, STRINGS.exitHint, EXIT_WINDOW_MS),
    now: () => performance.now(),
    windowMs: EXIT_WINDOW_MS,
  });
};

void lockLandscape();
void boot().catch(fail);
