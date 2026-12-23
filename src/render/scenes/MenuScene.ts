import * as Phaser from 'phaser';
import type { Progress, WorldDef } from '../../core';
import { readSafeArea, type Insets } from '../../platform/safeArea';
import { publishState } from '../debugState';
import { drawLayer } from '../drawMenu';
import { dpSize, ratioOf, toDp } from '../utils/density';
import { css, PALETTE, TEXT_SIZE, textStyle } from '../theme';
import { HINT_EVENT } from './RideScene';
import { handlesBack, type MenuEvent } from '../utils/menuFlow';
import type { MenuLayer, TextSpec } from '../ui/types';
import { hitItem, layerTexts, menuView, tapEvent } from '../utils/menuView';
import type { Navigator } from '../utils/navigator';
import { isTap } from '../utils/tap';
import type { Size } from '../utils/view';

const DEPTH = { base: 0, text: 1 } as const;
const HINT_Y_FROM_BOTTOM = 24;
const HINT_STROKE = 4;

export interface MenuDeps {
  readonly worlds: readonly WorldDef[];
  readonly nav: Navigator;
}

export class MenuScene extends Phaser.Scene {
  private safeArea: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  private gfx: Phaser.GameObjects.Graphics | undefined;
  private hint: Phaser.GameObjects.Text | undefined;
  private hintTimer: Phaser.Time.TimerEvent | undefined;
  private pressed: string | undefined;
  private pool: Phaser.GameObjects.Text[] = [];

  constructor(private readonly deps: MenuDeps) {
    super('menu');
  }

  create(): void {
    this.pool = [];
    this.pressed = undefined;
    this.cameras.main.setOrigin(0, 0).setZoom(ratioOf(this.scale));
    this.gfx = this.add.graphics().setDepth(DEPTH.base);
    this.hint = this.add
      .text(0, 0, '', { ...textStyle(TEXT_SIZE.label, PALETTE.star, ratioOf(this.scale)), align: 'center' })
      .setStroke(css(PALETTE.surface), HINT_STROKE)
      .setOrigin(0.5)
      .setDepth(DEPTH.text);
    this.input.on('pointerdown', this.handlePress);
    this.input.on('pointerup', this.handleTap);
    this.scale.on('resize', this.handleResize);
    this.game.events.on(HINT_EVENT, this.showHint);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.off('pointerdown', this.handlePress);
      this.input.off('pointerup', this.handleTap);
      this.scale.off('resize', this.handleResize);
      this.game.events.off(HINT_EVENT, this.showHint);
      this.hintTimer?.remove();
    });
    this.handleResize();
  }

  handleBack(): boolean {
    if (!handlesBack(this.deps.nav.state())) return false;
    this.apply({ type: 'back' });
    return true;
  }

  private get screenSize(): Size {
    return dpSize(this.scale);
  }

  private get progress(): Progress {
    return this.deps.nav.progress();
  }

  private get view(): ReturnType<typeof menuView> {
    return menuView(this.deps.nav.state(), this.deps.worlds, this.progress, this.screenSize, this.safeArea);
  }

  private apply(event: MenuEvent): void {
    if (this.deps.nav.dispatch(event) && this.deps.nav.scene() === 'menu') this.render();
  }

  private placeTexts(layer: MenuLayer): void {
    const specs: readonly TextSpec[] = layerTexts(layer, this.pressed);
    const { pool } = this;
    specs.forEach((spec, i) => {
      const text = pool[i] ?? this.add.text(0, 0, '').setDepth(DEPTH.text);
      pool[i] = text;
      text
        .setStyle({ ...textStyle(spec.size, spec.colour, ratioOf(this.scale)), align: 'center' })
        .setOrigin(spec.originX, 0.5)
        .setPosition(spec.at.x, spec.at.y)
        .setText(spec.text)
        .setVisible(true);
      if (spec.maxLines > 1 && spec.wrapWidth) text.setWordWrapWidth(spec.wrapWidth, true);
      else text.setWordWrapWidth(0);
    });
    pool.slice(specs.length).forEach((text) => text.setVisible(false));
  }

  private render(): void {
    const { gfx } = this;
    if (!gfx) return;
    const view = this.view;
    const screen = this.screenSize;
    gfx.clear();
    drawLayer(gfx, view.base, this.pressed);
    this.placeTexts(view.base);
    this.hint?.setPosition(screen.width / 2, screen.height - this.safeArea.bottom - HINT_Y_FROM_BOTTOM);
    this.publish(view);
  }

  private publish(view: ReturnType<typeof menuView>): void {
    const state = this.deps.nav.state();
    const layer = view.base;
    publishState({
      scene: 'menu',
      screen: state.screen,
      ...(state.screen === 'levelSelect' && { worldId: state.worldId }),
      progress: this.progress,
      items: layer.items.map(({ id, rect, look, event, stars, missing, texts }) => ({
        id,
        ...rect,
        look,
        tappable: event !== undefined,
        ...(stars !== undefined && { stars }),
        ...(missing !== undefined && { missing }),
        texts: texts.map(({ text }) => text),
      })),
    });
  }

  private readonly handlePress = (pointer: Phaser.Input.Pointer): void => {
    const { x, y } = toDp(pointer, this.scale);
    const hit = hitItem(this.view, { x, y });
    this.pressed = hit?.event ? hit.id : undefined;
    if (this.pressed) this.render();
  };

  private readonly handleTap = (pointer: Phaser.Input.Pointer): void => {
    const pressed = this.pressed;
    this.pressed = undefined;
    // a release whose press went to another scene (the Levels button of a result) must not act here
    if (!pressed) return;
    if (!isTap(pointer, this.scale.zoom)) {
      this.render();
      return;
    }
    const event = tapEvent(this.view, toDp(pointer, this.scale));
    if (event) this.apply(event);
    else this.render();
  };

  private readonly showHint = (text: string, durationMs: number): void => {
    this.hint?.setText(text);
    this.hintTimer?.remove();
    this.hintTimer = this.time.delayedCall(durationMs, () => this.hint?.setText(''));
  };

  private readonly handleResize = (): void => {
    this.safeArea = readSafeArea();
    this.render();
  };
}
