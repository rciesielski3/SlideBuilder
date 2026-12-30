// both first: Phaser and the app need the built-ins, and its import errors need the guard
import './polyfills';
import { disarm, fail } from './bootGuard';
import * as Phaser from 'phaser';
import './fonts.css';
import { lockLandscape } from './platform/orientation';
import { onAppResume } from './platform/appResume';
import { initialAppActive, onAppActiveChange } from './platform/appState';
import { createNullSoundPort, createSoundPort } from './platform/audio';
import { registerBackToExit } from './platform/backButton';
import { createPurchases } from './platform/purchases';
import { createProgressStore } from './platform/progressStore';
import { openExternal } from './platform/externalLinks';
import { createSettingsStore } from './platform/settingsStore';
import { samePacks } from './core';
import { TEASER } from './content/teaser';
import { WORLDS } from './content/worlds';
import { DEBUG, debugCatalogue, debugPurchases, publishAudio, realAudio } from './render/debugState';
import { MenuScene } from './render/scenes/MenuScene';
import { HINT_EVENT, RideScene } from './render/scenes/RideScene';
import { createNavigator } from './render/utils/navigator';
import { loadUiFonts } from './render/utils/fonts';
import { detectLocale, setLocale } from './render/locale';
import { STRINGS } from './render/strings';
import { backingSize, pixelRatio } from './render/utils/density';
import { PALETTE } from './render/theme';

const EXIT_WINDOW_MS = 2000;
// no sound or vibration exists yet, so players do not see the switches; dev and e2e builds do
const SHOW_AUDIO_SETTINGS = false as boolean;

const boot = async (): Promise<void> => {
  const store = createProgressStore();
  const settings = createSettingsStore();
  const [{ progress }, { locale, sound, vibration }] = await Promise.all([
    store.loadStoredProgress(),
    settings.load(),
    loadUiFonts(document.fonts),
  ]);
  setLocale(locale ?? detectLocale(navigator.languages));
  const sounds = realAudio(window.location.search) ? createSoundPort() : createNullSoundPort();
  sounds.setEnabled(sound);
  let activeReported = false;
  onAppActiveChange((active) => {
    activeReported = true;
    sounds.setActive(active);
  });
  void initialAppActive().then((active) => {
    if (!activeReported) sounds.setActive(active);
  });
  publishAudio(sounds);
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
    ...((SHOW_AUDIO_SETTINGS || DEBUG) && {
      audio: { sound, vibration },
      saveSetting: (patch): void => {
        if (patch.sound !== undefined) sounds.setEnabled(patch.sound);
        void settings.save(patch);
      },
    }),
    saveProgress: (next) => void store.save(next),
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
