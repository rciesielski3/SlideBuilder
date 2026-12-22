import * as Phaser from 'phaser';
import './fonts.css';
import { lockLandscape } from './platform/orientation';
import { registerBackToExit } from './platform/backButton';
import { createProgressStore } from './platform/progressStore';
import { WORLDS } from './content/worlds';
import { HINT_EVENT, RideScene } from './render/scenes/RideScene';
import { loadUiFonts } from './render/utils/fonts';
import { STRINGS } from './render/strings';
import { PALETTE } from './render/theme';

const EXIT_WINDOW_MS = 2000;

const boot = async (): Promise<void> => {
  const store = createProgressStore();
  const [{ progress }] = await Promise.all([store.loadStoredProgress(), loadUiFonts(document.fonts)]);
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    backgroundColor: PALETTE.sky,
    scale: {
      mode: Phaser.Scale.RESIZE,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    scene: [new RideScene({ worlds: WORLDS, progress, save: (next): Promise<void> => store.save(next) })],
  });

  registerBackToExit({
    onBack: () => game.scene.getScene<RideScene>('ride').handleBack(),
    onHint: () => game.events.emit(HINT_EVENT, STRINGS.exitHint, EXIT_WINDOW_MS),
    now: () => performance.now(),
    windowMs: EXIT_WINDOW_MS,
  });
};

void lockLandscape();
void boot();
