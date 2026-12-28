import * as Phaser from 'phaser';
import { resolveLook, type Progress, type WorldDef } from '../../core';
import { CATALOGUE } from '../../content/skins';
import { themeOf } from '../../content/themes';
import { prefersReducedMotion } from '../../platform/reducedMotion';
import { readSafeArea, type Insets } from '../../platform/safeArea';
import { Backdrop } from '../backdrop';
import { addCanvasTexture, sceneKey } from '../canvasTexture';
import appIconUrl from '../assets/app-icon.png';
import { publishState } from '../debugState';
import { drawItems, drawLayer, drawOverlay } from '../drawMenu';
import { paintPicture } from '../paintLook';
import { paintPreview } from '../paintPreview';
import { lookKey } from '../riderArt';
import { getLocale } from '../locale';
import { PageSwipe } from '../pageSwipe';
import { pageText } from '../pageText';
import { Rider } from '../rider';
import { Sheet } from '../sheet';
import { TextPage } from '../textPage';
import { dpSize, ratioOf, toDp } from '../utils/density';
import { css, PALETTE, TEXT_SIZE, textStyle, UI } from '../theme';
import { HINT_EVENT } from './RideScene';
import { homeLayout, MENU_HORIZON_DP, worldMapLayout, type Rect } from '../utils/layout';
import { mapCardCount, mapPageCount } from '../utils/mapPages';
import { handlesBack, type MenuEvent } from '../utils/menuFlow';
import type { MenuItem, MenuLayer, MenuScenery, TextSpec } from '../ui/types';
import { activeLayer, hitItem, layerTexts, menuView, tapEvent, worldMapChrome, worldMapPage } from '../utils/menuView';
import type { Navigator } from '../utils/navigator';
import { textureSize } from '../utils/planes';
import { deckFigure } from '../utils/riderPose';
import { SHOWCASE_NODES, SHOWCASE_PIECES } from '../utils/showcase';
import { isTap } from '../utils/tap';
import { showcaseView, type Size } from '../utils/view';

// the backdrop and the rider sit below 0
const DEPTH = { sheet: 0, page: 0.5, text: 1, dialog: 2, dialogText: 3 } as const;
// how far the outlines of the cards reach outside their rows
const PAGE_BLEED = 4;
const APP_ICON = 'app-icon';
const HINT_Y_FROM_BOTTOM = 24;
const HINT_STROKE = 4;
// Phaser measures a text without its drop shadow, so the shadow needs room of its own
const TEXT_PADDING = 2;

export interface MenuDeps {
  readonly worlds: readonly WorldDef[];
  readonly nav: Navigator;
  readonly teaser?: boolean;
  readonly version?: string;
  readonly reducedMotion?: () => boolean;
}

/** A page of the world map baked beside the one shown, `step` screens away from it. */
interface PageSlot {
  readonly step: -1 | 0 | 1;
  readonly sheet: Sheet;
  readonly pool: Phaser.GameObjects.Text[];
  layer: MenuLayer | undefined;
}

const styleOf = (spec: TextSpec, resolution: number): Phaser.Types.GameObjects.Text.TextStyle => {
  const shadow = spec.outline?.shadow ?? 0;
  const padding = TEXT_PADDING + shadow;
  return {
    ...textStyle(spec.size, spec.colour, resolution),
    padding: { top: padding, bottom: padding },
    align: spec.align ?? 'center',
    stroke: css(PALETTE.ink),
    strokeThickness: spec.outline?.width ?? 0,
    shadow: { offsetX: 0, offsetY: shadow, color: css(PALETTE.ink), blur: 0, stroke: shadow > 0, fill: shadow > 0 },
  };
};

export class MenuScene extends Phaser.Scene {
  private safeArea: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  private gfx: Phaser.GameObjects.Graphics | undefined;
  private overlay: Phaser.GameObjects.Graphics | undefined;
  private sheet: Sheet | undefined;
  private dialogGfx: Phaser.GameObjects.Graphics | undefined;
  private dialogSheet: Sheet | undefined;
  private appIcon: Phaser.GameObjects.Image | undefined;
  private textPage: TextPage | undefined;
  private backdrop: Backdrop | undefined;
  private rider: Rider | undefined;
  private hint: Phaser.GameObjects.Text | undefined;
  private hintTimer: Phaser.Time.TimerEvent | undefined;
  private pressed: string | undefined;
  private stopListening: (() => void) | undefined;
  private pool: Phaser.GameObjects.Text[] = [];
  private dialogPool: Phaser.GameObjects.Text[] = [];
  private previews = new Map<string, Phaser.GameObjects.Image>();
  private pictures = new Map<string, Phaser.GameObjects.Image>();
  private baked = new Set<string>();
  private bakedPictures = new Set<string>();
  private chromeSheet: Sheet | undefined;
  private slots: PageSlot[] = [];
  private shown: ReturnType<typeof menuView> | undefined;
  // a change that arrived while the page was moving, drawn once it rests
  private stale = false;
  private readonly swipe = new PageSwipe(this, {
    moved: (): void => {
      this.movePages();
    },
    rest: (step): void => {
      this.restPage(step);
    },
    reducedMotion: (): boolean => (this.deps.reducedMotion ?? prefersReducedMotion)(),
  });

  constructor(private readonly deps: MenuDeps) {
    super('menu');
  }

  preload(): void {
    if (!this.textures.exists(APP_ICON)) this.load.image(APP_ICON, appIconUrl);
  }

  create(): void {
    this.pool = [];
    this.dialogPool = [];
    this.previews = new Map();
    this.pictures = new Map();
    this.baked = new Set();
    this.bakedPictures = new Set();
    this.pressed = undefined;
    this.shown = undefined;
    this.stale = false;
    this.cameras.main.setOrigin(0, 0).setZoom(ratioOf(this.scale));
    this.backdrop = new Backdrop(this);
    this.rider = new Rider(this);
    this.gfx = this.make.graphics({}, false);
    this.overlay = this.make.graphics({}, false);
    this.sheet = new Sheet(this, 'sheet', DEPTH.sheet);
    this.chromeSheet = new Sheet(this, 'chrome', DEPTH.sheet);
    this.slots = ([-1, 0, 1] as const).map((step) => ({
      step,
      sheet: new Sheet(this, `page${String(step)}`, DEPTH.page),
      pool: [],
      layer: undefined,
    }));
    this.dialogGfx = this.make.graphics({}, false);
    this.dialogSheet = new Sheet(this, 'dialog', DEPTH.dialog);
    this.hint = this.add
      .text(0, 0, '', { ...textStyle(TEXT_SIZE.label, PALETTE.star, ratioOf(this.scale)), align: 'center' })
      .setStroke(css(PALETTE.surface), HINT_STROKE)
      .setOrigin(0.5)
      .setDepth(DEPTH.text);
    this.input.on('pointerdown', this.handlePress);
    this.input.on('pointerup', this.handleTap);
    this.input.on('pointerupoutside', this.handleTap);
    this.input.on('pointermove', this.handleMove);
    this.scale.on('resize', this.handleResize);
    // a lost WebGL context wipes the baked sheet; Phaser restores canvas textures but not dynamic ones
    this.game.renderer.on(Phaser.Renderer.Events.RESTORE_WEBGL, this.handleResize);
    this.game.events.on(HINT_EVENT, this.showHint);
    // prices, purchases and syncs finish after the tap that asked for them
    this.stopListening = this.deps.nav.onChange(() => {
      if (this.deps.nav.scene() !== 'menu') return;
      if (this.swipe.busy) this.stale = true;
      else this.render();
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.stopListening?.();
      this.stopListening = undefined;
      this.input.off('pointerdown', this.handlePress);
      this.input.off('pointerup', this.handleTap);
      this.input.off('pointerupoutside', this.handleTap);
      this.input.off('pointermove', this.handleMove);
      this.cancelMotion();
      this.chromeSheet?.destroy();
      this.chromeSheet = undefined;
      for (const { sheet } of this.slots) sheet.destroy();
      this.slots = [];
      this.scale.off('resize', this.handleResize);
      this.game.renderer.off(Phaser.Renderer.Events.RESTORE_WEBGL, this.handleResize);
      this.game.events.off(HINT_EVENT, this.showHint);
      this.hintTimer?.remove();
      this.backdrop?.destroy();
      this.backdrop = undefined;
      this.rider?.destroy();
      this.rider = undefined;
      for (const image of [...this.previews.values(), ...this.pictures.values()]) image.destroy();
      for (const key of [...this.baked, ...this.bakedPictures]) this.textures.remove(key);
      this.gfx?.destroy();
      this.overlay?.destroy();
      this.sheet?.destroy();
      this.sheet = undefined;
      this.dialogGfx?.destroy();
      this.dialogSheet?.destroy();
      this.dialogSheet = undefined;
      this.appIcon?.destroy();
      this.appIcon = undefined;
      this.textPage?.hide();
      this.textPage = undefined;
      this.previews.clear();
      this.pictures.clear();
      this.baked.clear();
      this.bakedPictures.clear();
    });
    this.handleResize();
  }

  handleBack(): boolean {
    if (!handlesBack(this.deps.nav.state())) return false;
    this.cancelMotion();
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
    const { nav, worlds, teaser, version } = this.deps;
    return menuView(nav.state(), worlds, this.progress, this.screenSize, this.safeArea, teaser, version);
  }

  /** The world map when it has more than one page. */
  private get pagedMap(): { readonly page: number; readonly pages: number } | undefined {
    const state = this.deps.nav.state();
    if (state.screen !== 'worldMap') return undefined;
    const pages = mapPageCount(mapCardCount(this.deps.worlds, this.deps.teaser));
    return pages > 1 ? { page: state.page, pages } : undefined;
  }

  private cancelMotion(): void {
    if (this.swipe.cancel()) this.pressed = undefined;
  }

  private apply(event: MenuEvent): void {
    if (this.deps.nav.dispatch(event) && this.deps.nav.scene() === 'menu') this.render();
  }

  private placeTexts(specs: readonly TextSpec[], pool: Phaser.GameObjects.Text[], depth: number): void {
    const resolution = ratioOf(this.scale);
    specs.forEach((spec, i) => {
      const text = pool[i] ?? this.add.text(0, 0, '').setDepth(depth);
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
    rider.setLook(resolveLook(this.progress, CATALOGUE, this.deps.worlds));
    if (start) rider.draw(deckFigure(start, view.scale), view);
  }

  // each preview is painted once per theme, look and size and then only moved
  private placePreviews(items: readonly MenuItem[], pressed: string | undefined): Phaser.GameObjects.Image[] {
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
      const shift = item.id === pressed && item.event !== undefined ? UI.press.shift : 0;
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

  private placePictures(items: readonly MenuItem[]): Map<string, Phaser.GameObjects.Image> {
    const ratio = ratioOf(this.scale);
    const shown = new Map<string, Phaser.GameObjects.Image>();
    const used = new Set<string>();
    const keys = new Set<string>();
    for (const item of items) {
      const { picture } = item;
      if (!picture) continue;
      const { rect, kind, look, muted } = picture;
      const key = sceneKey(
        this,
        `picture:${kind}:${lookKey(look)}:${muted ? 'muted' : 'colour'}:${String(rect.width)}x${String(rect.height)}@${String(ratio)}`,
      );
      if (!this.bakedPictures.has(key)) {
        addCanvasTexture(this, key, textureSize(rect, ratio), { x: ratio, y: ratio }, paintPicture(picture, rect));
        this.bakedPictures.add(key);
      }
      keys.add(key);
      const shift = item.id === this.pressed && item.event !== undefined ? UI.press.shift : 0;
      const image = this.pictures.get(item.id) ?? this.make.image({ key }, false).setOrigin(0, 0);
      this.pictures.set(item.id, image);
      used.add(item.id);
      image
        .setTexture(key)
        .setPosition(rect.x, rect.y + shift)
        .setDisplaySize(rect.width, rect.height);
      shown.set(item.id, image);
    }
    for (const [id, image] of this.pictures) {
      if (used.has(id)) continue;
      image.destroy();
      this.pictures.delete(id);
    }
    // every image that held an old picture is gone or points at a new one, so what no view uses can be freed
    for (const key of this.bakedPictures) {
      if (keys.has(key)) continue;
      this.textures.remove(key);
      this.bakedPictures.delete(key);
    }
    return shown;
  }

  private placeAppIcon(items: readonly MenuItem[]): Phaser.GameObjects.Image[] {
    const rect = items.find((item) => item.appIcon)?.appIcon;
    if (!rect) return [];
    this.appIcon ??= this.make.image({ key: APP_ICON }, false).setOrigin(0, 0);
    return [this.appIcon.setPosition(rect.x, rect.y).setDisplaySize(rect.width, rect.height)];
  }

  private drawDialog(layer: MenuLayer | undefined, screen: Size, pictures: readonly Phaser.GameObjects.Image[]): void {
    const { dialogGfx, dialogSheet } = this;
    this.placeTexts(layer ? layerTexts(layer, this.pressed) : [], this.dialogPool, DEPTH.dialogText);
    if (!layer || !dialogGfx) {
      dialogSheet?.hide();
      return;
    }
    dialogGfx.clear();
    drawLayer(dialogGfx, layer, screen, this.pressed);
    dialogSheet?.bake([dialogGfx, ...pictures]);
  }

  private showTextPage(rect: Rect | undefined): void {
    const { screen } = this.deps.nav.state();
    if (!rect || (screen !== 'privacy' && screen !== 'licences')) {
      this.textPage?.hide();
      return;
    }
    const locale = getLocale();
    this.textPage ??= new TextPage(this.game.canvas.parentElement ?? document.body);
    this.textPage.show(`${screen}:${locale}`, locale, rect, () => pageText(screen));
  }

  private bakeLayer(
    sheet: Sheet | undefined,
    layer: MenuLayer,
    pressed: string | undefined,
    pictures: readonly Phaser.GameObjects.Image[] = [],
    crop?: Rect,
  ): void {
    const { gfx, overlay } = this;
    if (!gfx || !overlay) return;
    gfx.clear();
    overlay.clear();
    drawItems(gfx, layer, this.screenSize, pressed);
    const previews = [...this.placePreviews(layer.items, pressed), ...pictures];
    drawOverlay(overlay, layer, pressed);
    sheet?.bake([gfx, ...previews, ...this.placeAppIcon(layer.items), overlay], crop);
  }

  // bakes the current page and its neighbours while the map is at rest, so that a swipe only has to move them
  private bakePages({ page, pages }: { readonly page: number; readonly pages: number }): void {
    const screen = this.screenSize;
    const { worlds, teaser = false } = this.deps;
    const args = [worlds, this.progress, screen, this.safeArea, teaser] as const;
    const chrome = worldMapChrome(...args, page);
    const [card] = worldMapLayout(screen, this.safeArea, mapCardCount(worlds, teaser)).slots;
    const band = card && {
      x: 0,
      y: card.y - PAGE_BLEED,
      width: screen.width,
      height: card.height + UI.lip + 2 * PAGE_BLEED,
    };
    this.bakeLayer(this.chromeSheet, chrome, undefined);
    this.placeTexts(layerTexts(chrome), this.pool, DEPTH.text);
    for (const slot of this.slots) {
      const at = page + slot.step;
      slot.layer = at >= 0 && at < pages ? worldMapPage(...args, at) : undefined;
      if (slot.layer) this.bakeLayer(slot.sheet, slot.layer, undefined, [], band);
      else slot.sheet.hide();
      this.placeTexts(slot.layer ? layerTexts(slot.layer) : [], slot.pool, DEPTH.text);
    }
    this.showPress();
  }

  // a pressed card is baked into a sheet of its own over the resting ones, so that a drag drops it without a bake
  private showPress(): void {
    if (this.pressed !== undefined && this.shown) {
      this.bakeLayer(this.sheet, this.shown.base, this.pressed);
      this.chromeSheet?.hide();
    } else {
      this.sheet?.hide();
      this.chromeSheet?.place(0);
    }
    this.movePages();
  }

  private movePages(): void {
    const { width } = this.screenSize;
    for (const { step, sheet, pool, layer } of this.slots) {
      if (!layer) continue;
      const x = step * width + this.swipe.offset;
      if (step === 0 && this.pressed !== undefined) sheet.hide();
      else sheet.place(x);
      layerTexts(layer, this.pressed).forEach(({ at }, i) => pool[i]?.setPosition(at.x + x, at.y));
    }
  }

  private hidePages(): void {
    this.chromeSheet?.hide();
    for (const slot of this.slots) {
      slot.sheet.hide();
      slot.layer = undefined;
      this.placeTexts([], slot.pool, DEPTH.text);
    }
  }

  private restPage(step: -1 | 0 | 1): void {
    const map = this.pagedMap;
    if (map && step !== 0) {
      this.apply({ type: 'mapPage', page: map.page + step });
      return;
    }
    this.movePages();
    if (this.stale) this.render();
    else if (this.shown) this.publish(this.shown);
  }

  private render(): void {
    const { gfx, overlay } = this;
    if (!gfx || !overlay) return;
    this.stale = false;
    const paged = this.pagedMap;
    if (!paged) this.cancelMotion();
    const view = this.view;
    this.shown = view;
    const screen = this.screenSize;
    this.drawScenery(view.scenery, screen);
    const pictures = this.placePictures([...view.base.items, ...(view.dialog?.items ?? [])]);
    const picturesOf = (items: readonly MenuItem[]): Phaser.GameObjects.Image[] =>
      items.flatMap(({ id }) => pictures.get(id) ?? []);
    if (paged) this.bakePages(paged);
    else {
      this.hidePages();
      this.bakeLayer(this.sheet, view.base, this.pressed, picturesOf(view.base.items));
      this.placeTexts(layerTexts(view.base, this.pressed), this.pool, DEPTH.text);
    }
    this.drawDialog(view.dialog, screen, picturesOf(view.dialog?.items ?? []));
    this.showTextPage(view.page);
    this.hint?.setPosition(screen.width / 2, screen.height - this.safeArea.bottom - HINT_Y_FROM_BOTTOM);
    this.publish(view);
  }

  private publish(view: ReturnType<typeof menuView>): void {
    const state = this.deps.nav.state();
    const { items, texts: labels } = activeLayer(view);
    publishState({
      scene: 'menu',
      screen: state.screen,
      ...(state.screen === 'levelSelect' && { worldId: state.worldId }),
      ...(state.screen === 'worldMap' && {
        page: state.page,
        pages: mapPageCount(mapCardCount(this.deps.worlds, this.deps.teaser)),
        settled: !this.swipe.busy,
      }),
      ...(view.scenery && { theme: view.scenery.theme }),
      progress: this.progress,
      labels: labels.map(({ text }) => text),
      items: items.map(({ id, rect, look, event, stars, missing, texts }) => ({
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
    if (this.swipe.sliding) return;
    const at = toDp(pointer, this.scale);
    const map = this.pagedMap;
    if (map) this.swipe.start(at, map.page, map.pages, this.screenSize.width);
    const hit = hitItem(this.view, at);
    this.pressed = hit?.event ? hit.id : undefined;
    if (!this.pressed) return;
    if (map) this.showPress();
    else this.render();
  };

  // true once per gesture, when it stops being a tap: the pressed look goes with it
  private latchDrag(pointer: Phaser.Input.Pointer): boolean {
    if (!this.swipe.move(toDp(pointer, this.scale))) return false;
    this.pressed = undefined;
    this.showPress();
    if (this.shown) this.publish(this.shown);
    return true;
  }

  private readonly handleMove = (pointer: Phaser.Input.Pointer): void => {
    if (!pointer.isDown) return;
    if (!this.latchDrag(pointer) && this.swipe.busy) this.movePages();
  };

  private readonly handleTap = (pointer: Phaser.Input.Pointer): void => {
    // a flick may end without a single move event
    this.latchDrag(pointer);
    if (this.swipe.release(pointer.wasCanceled)) return;
    const pressed = this.pressed;
    this.pressed = undefined;
    // a release whose press went to another scene (the Levels button of a result) must not act here
    if (!pressed) return;
    if (!isTap(pointer, this.scale.zoom)) {
      this.render();
      return;
    }
    const event = tapEvent(this.view, toDp(pointer, this.scale));
    const map = this.pagedMap;
    if (event?.type === 'mapPage' && map) {
      this.showPress();
      this.swipe.slide(event.page > map.page ? 1 : -1, this.screenSize.width);
      if (this.swipe.busy && this.shown) this.publish(this.shown);
    } else if (event) this.apply(event);
    else this.render();
  };

  private readonly showHint = (text: string, durationMs: number): void => {
    this.hint?.setText(text);
    this.hintTimer?.remove();
    this.hintTimer = this.time.delayedCall(durationMs, () => this.hint?.setText(''));
  };

  private readonly handleResize = (): void => {
    this.cancelMotion();
    this.safeArea = readSafeArea();
    this.render();
  };
}
