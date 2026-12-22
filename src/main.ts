import * as Phaser from 'phaser';
import { lockLandscape } from './platform/orientation';
import { registerBackToExit } from './platform/backButton';
import { HINT_EVENT, RideScene } from './render/scenes/RideScene';
import { STRINGS } from './render/strings';
import { PALETTE } from './render/theme';

const EXIT_WINDOW_MS = 2000;

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: PALETTE.sky,
  scale: {
    mode: Phaser.Scale.RESIZE,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  scene: [RideScene],
});

void lockLandscape();
registerBackToExit({
  onBack: () => game.scene.getScene<RideScene>('ride').handleBack(),
  onHint: () => game.events.emit(HINT_EVENT, STRINGS.exitHint, EXIT_WINDOW_MS),
  now: () => performance.now(),
  windowMs: EXIT_WINDOW_MS,
});
