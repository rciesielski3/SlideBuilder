import * as Phaser from 'phaser';
import type { Progress, WorldDef } from '../../core';
import type { Teaser } from '../../content/teaser';
import { themeOf } from '../../content/themes';
import { readSafeArea, type Insets } from '../../platform/safeArea';
import { Backdrop } from '../backdrop';
import { addCanvasTexture, sceneKey } from '../canvasTexture';
import { publishState } from '../debugState';
import { drawItems, drawOverlay } from '../drawMenu';
import { paintPreview } from '../paintPreview';
import { Rider } from '../rider';
import { dpSize, ratioOf, toDp } from '../utils/density';
import { css, PALETTE, TEXT_SIZE, textStyle, UI } from '../theme';
import { HINT_EVENT } from './RideScene';
import { homeLayout, MENU_HORIZON_DP } from '../utils/layout';
import { handlesBack, type MenuEvent } from '../utils/menuFlow';
import type { MenuItem, MenuLayer, MenuScenery, TextSpec } from '../ui/types';
import { hitItem, layerTexts, menuView, tapEvent } from '../utils/menuView';
import type { Navigator } from '../utils/navigator';
import { textureSize } from '../utils/planes';
import { deckFigure } from '../utils/riderPose';
import { SHOWCASE_NODES, SHOWCASE_PIECES } from '../utils/showcase';
import { isTap } from '../utils/tap';
import { showcaseView, type Size } from '../utils/view';

// the backdrop and the rider sit below 0
const DEPTH = { sheet: 0, text: 1 } as const;
const HINT_Y_FROM_BOTTOM = 24;
const HINT_STROKE = 4;
// Phaser measures a text without its drop shadow, so the shadow needs room of its own
const TEXT_PADDING = 2;

export interface MenuDeps {
  readonly worlds: readonly WorldDef[];
  readonly nav: Navigator;
  readonly teaser?: Teaser;
}

const styleOf = (spec: TextSpec, resolution: number): Phaser.Types.GameObjects.Text.TextStyle => {
  const shadow = spec.outline?.shadow ?? 0;
  const padding = TEXT_PADDING + shadow;
  return {
    ...textStyle(spec.size, spec.colour, resolution),
    padding: { top: padding, bottom: padding },
    align: 'center',
    stroke: css(PALETTE.ink),
    strokeThickness: spec.outline?.width ?? 0,
    shadow: { offsetX: 0, offsetY: shadow, color: css(PALETTE.ink), blur: 0, stroke: shadow > 0, fill: shadow > 0 },
  };
};

export class MenuScene extends Phaser.Scene {
  private safeArea: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  private gfx: Phaser.GameObjects.Graphics | undefined;
  private overlay: Phaser.GameObjects.Graphics | undefined;
  // WebGL tessellates a Graphics again on every frame, so the cards are baked into one texture per state change
  private sheet:
    { readonly texture: Phaser.Textures.DynamicTexture; readonly image: Phaser.GameObjects.Image } | undefined;
  private backdrop: Backdrop | undefined;
  private rider: Rider | undefined;
  private hint: Phaser.GameObjects.Text | undefined;
  private hintTimer: Phaser.Time.TimerEvent | undefined;
  private pressed: string | undefined;
  private pool: Phaser.GameObjects.Text[] = [];
  private previews = new Map<string, Phaser.GameObjects.Image>();
  private baked = new Set<string>();

  constructor(private readonly deps: MenuDeps) {
    super('menu');
  }

  create(): void {
    this.pool = [];
    this.previews = new Map();
    this.baked = new Set();
    this.pressed = undefined;
    this.cameras.main.setOrigin(0, 0).setZoom(ratioOf(this.scale));
    this.backdrop = new Backdrop(this);
    this.rider = new Rider(this);
    this.gfx = this.make.graphics({}, false);
    this.overlay = this.make.graphics({}, false);
    this.sheet = undefined;
    this.hint = this.add
      .text(0, 0, '', { ...textStyle(TEXT_SIZE.label, PALETTE.star, ratioOf(this.scale)), align: 'center' })
      .setStroke(css(PALETTE.surface), HINT_STROKE)
      .setOrigin(0.5)
      .setDepth(DEPTH.text);
    this.input.on('pointerdown', this.handlePress);
    this.input.on('pointerup', this.handleTap);
    this.scale.on('resize', this.handleResize);
    // a lost WebGL context wipes the baked sheet; Phaser restores canvas textures but not dynamic ones
    this.game.renderer.on(Phaser.Renderer.Events.RESTORE_WEBGL, this.handleResize);
    this.game.events.on(HINT_EVENT, this.showHint);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.off('pointerdown', this.handlePress);
      this.input.off('pointerup', this.handleTap);
      this.scale.off('resize', this.handleResize);
      this.game.renderer.off(Phaser.Renderer.Events.RESTORE_WEBGL, this.handleResize);
      this.game.events.off(HINT_EVENT, this.showHint);
      this.hintTimer?.remove();
      this.backdrop?.destroy();
      this.backdrop = undefined;
      this.rider?.destroy();
      this.rider = undefined;
      for (const image of this.previews.values()) image.destroy();
      for (const key of this.baked) this.textures.remove(key);
      this.gfx?.destroy();
      this.overlay?.destroy();
      if (this.sheet) this.textures.remove(this.sheet.texture);
      this.sheet = undefined;
      this.previews.clear();
      this.baked.clear();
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
    const { nav, worlds, teaser } = this.deps;
    return menuView(nav.state(), worlds, this.progress, this.screenSize, this.safeArea, teaser);
  }

  private apply(event: MenuEvent): void {
    if (this.deps.nav.dispatch(event) && this.deps.nav.scene() === 'menu') this.render();
  }

  private placeTexts(layer: MenuLayer): void {
    const specs: readonly TextSpec[] = layerTexts(layer, this.pressed);
    const { pool } = this;
    const resolution = ratioOf(this.scale);
    specs.forEach((spec, i) => {
      const text = pool[i] ?? this.add.text(0, 0, '').setDepth(DEPTH.text);
      pool[i] = text;
      text
        .setStyle(styleOf(spec, resolution))
        .setOrigin(spec.originX, 0.5)
        .setPosition(spec.at.x, spec.at.y)
        .setAngle(spec.angle ?? 0)
        .setText(spec.text)
        .setVisible(true);
      if (spec.maxLines > 1 && spec.wrapWidth) text.setWordWrapWidth(spec.wrapWidth, true);
      else text.setWordWrapWidth(0);
    });
    pool.slice(specs.length).forEach((text) => text.setVisible(false));
  }

  private drawScenery(scenery: MenuScenery | undefined, screen: Size): void {
    const { backdrop, rider } = this;
    if (!backdrop || !rider || !scenery) return;
    if (!scenery.showcase) {
      backdrop.drawPlanes(scenery.theme, screen, screen.height - MENU_HORIZON_DP);
      rider.hide();
      return;
    }
    const { stage, horizon } = homeLayout(screen, this.safeArea);
    const view = showcaseView(SHOWCASE_NODES, stage, horizon);
    backdrop.draw(scenery.theme, view, SHOWCASE_NODES, screen, SHOWCASE_PIECES);
    const [start] = SHOWCASE_NODES;
    if (start) rider.draw(deckFigure(start, view.scale), view);
  }

  // each preview is painted once per theme, look and size and then only moved
  private placePreviews(items: readonly MenuItem[]): Phaser.GameObjects.Image[] {
    const ratio = ratioOf(this.scale);
    const shown: Phaser.GameObjects.Image[] = [];
    for (const item of items) {
      const { preview } = item;
      if (!preview) continue;
      const { rect, theme, muted, rider } = preview;
      const key = sceneKey(
        this,
        `preview:${theme}:${muted ? 'muted' : 'colour'}:${rider ? 'rider' : 'empty'}:${String(rect.width)}x${String(rect.height)}@${String(ratio)}`,
      );
      if (!this.baked.has(key)) {
        addCanvasTexture(
          this,
          key,
          textureSize(rect, ratio),
          { x: ratio, y: ratio },
          paintPreview(themeOf(theme), rect, { muted, rider }),
        );
        this.baked.add(key);
      }
      const shift = item.id === this.pressed && item.event !== undefined ? UI.press.shift : 0;
      const image = this.previews.get(item.id) ?? this.make.image({ key }, false).setOrigin(0, 0);
      this.previews.set(item.id, image);
      image
        .setTexture(key)
        .setPosition(rect.x, rect.y + shift)
        .setDisplaySize(rect.width, rect.height);
      shown.push(image);
    }
    return shown;
  }

  private bake(entries: readonly Phaser.GameObjects.GameObject[]): void {
    const { width, height } = this.scale;
    const ratio = ratioOf(this.scale);
    const sheet = this.sheet ?? this.makeSheet(width, height);
    this.sheet = sheet;
    sheet.texture.setSize(width, height, false);
    sheet.texture.camera.setOrigin(0, 0).setZoom(ratio);
    sheet.texture
      .clear()
      .draw([...entries])
      .render();
    sheet.image.setScale(1 / ratio);
  }

  private makeSheet(width: number, height: number): NonNullable<MenuScene['sheet']> {
    const key = sceneKey(this, 'sheet');
    const texture = this.textures.addDynamicTexture(key, width, height, false);
    if (!texture) throw new Error(`texture ${key} already exists`);
    return { texture, image: this.add.image(0, 0, texture).setOrigin(0, 0).setDepth(DEPTH.sheet) };
  }

  private render(): void {
    const { gfx, overlay } = this;
    if (!gfx || !overlay) return;
    const view = this.view;
    const screen = this.screenSize;
    this.drawScenery(view.scenery, screen);
    gfx.clear();
    overlay.clear();
    drawItems(gfx, view.base, screen, this.pressed);
    const previews = this.placePreviews(view.base.items);
    drawOverlay(overlay, view.base, this.pressed);
    this.bake([gfx, ...previews, overlay]);
    this.placeTexts(view.base);
    this.hint?.setPosition(screen.width / 2, screen.height - this.safeArea.bottom - HINT_Y_FROM_BOTTOM);
    this.publish(view);
  }

  private publish(view: ReturnType<typeof menuView>): void {
    const state = this.deps.nav.state();
    publishState({
      scene: 'menu',
      screen: state.screen,
      ...(state.screen === 'levelSelect' && { worldId: state.worldId }),
      ...(view.scenery && { theme: view.scenery.theme }),
      progress: this.progress,
      items: view.base.items.map(({ id, rect, look, event, stars, missing, texts }) => ({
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
