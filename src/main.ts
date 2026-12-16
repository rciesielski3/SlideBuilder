import * as Phaser from 'phaser';
import { lockLandscape } from './platform/orientation';
import { registerBackToExit } from './platform/backButton';
import { HINT_EVENT, RideScene } from './render/scenes/RideScene';

const EXIT_WINDOW_MS = 2000;

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#f1faee',
  scale: {
    mode: Phaser.Scale.RESIZE,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  scene: [RideScene],
});

void lockLandscape();
registerBackToExit({
  onHint: () => game.events.emit(HINT_EVENT, 'Press back again to exit', EXIT_WINDOW_MS),
  now: () => performance.now(),
  windowMs: EXIT_WINDOW_MS,
});
