import type { Point } from '../core';
import { vectors, type Gfx } from './draw';
import { drawIcon } from './drawHud';
import { PALETTE, UI } from './theme';
import { drawFace } from './ui/face';
import type { IconSpec, MenuItem, MenuLayer } from './ui/types';
import { dashedOutline } from './utils/dashes';
import { starPoints } from './utils/iconShapes';
import type { Rect } from './utils/layout';
import type { Size } from './utils/view';

const MENU = {
  pillLine: 2,
  flatLine: 3,
  dash: { length: 9, gap: 7 },
  starLine: 2,
  starDrop: 2,
  back: { reach: 9, lean: 4.5, width: 5 },
  disc: { radius: 27, line: 3, lock: 1.25 },
  dot: 2.5,
  wash: 0.35,
  frame: { radius: 10, line: 2.5 },
} as const;

const drawLock = (gfx: Gfx, { x, y }: Point, scale = 1): void => {
  const { width, height, shackle, corner, stroke } = UI.lock;
  const top = y - (height / 2) * scale;
  const reach = shackle * scale;
  gfx.lineStyle(stroke * scale, PALETTE.muted, 1);
  gfx.beginPath();
  gfx.arc(x, top, reach, Math.PI, 0).strokePath();
  gfx.lineBetween(x - reach, top, x - reach, y).lineBetween(x + reach, top, x + reach, y);
  gfx
    .fillStyle(PALETTE.muted, 1)
    .fillRoundedRect(x - (width / 2) * scale, y - corner * scale, width * scale, height * scale, corner * scale);
};

const drawDiscLock = (gfx: Gfx, at: Point): void => {
  const { radius, line, lock } = MENU.disc;
  gfx.fillStyle(PALETTE.surface, 1).fillCircle(at.x, at.y, radius);
  gfx.lineStyle(line, PALETTE.lockedLine, 1).strokeCircle(at.x, at.y, radius);
  drawLock(gfx, at, lock);
};

// a gold star stands on a darker copy of itself; an empty one is white with a grey-blue line
const drawMenuStar = (gfx: Gfx, { x, y }: Point, filled: boolean, radius: number): void => {
  const at = (dy: number): ReturnType<typeof vectors> =>
    vectors(starPoints(radius).map((p) => ({ x: x + p.x, y: y + dy + p.y })));
  if (filled) {
    gfx.fillStyle(PALETTE.starShade, 1).fillPoints(at(MENU.starDrop), true);
    gfx.lineStyle(MENU.starLine, PALETTE.ink, 1).strokePoints(at(MENU.starDrop), true);
  }
  gfx.fillStyle(filled ? PALETTE.star : PALETTE.surface, 1).fillPoints(at(0), true);
  gfx.lineStyle(MENU.starLine, filled ? PALETTE.ink : PALETTE.lockedLine, 1).strokePoints(at(0), true);
};

const drawBack = (gfx: Gfx, { x, y }: Point): void => {
  const { reach, lean, width } = MENU.back;
  gfx.lineStyle(width, PALETTE.ink, 1);
  gfx.lineBetween(x + lean, y - reach, x - lean, y).lineBetween(x - lean, y, x + lean, y + reach);
  gfx.fillStyle(PALETTE.ink, 1);
  for (const p of [
    { x: x + lean, y: y - reach },
    { x: x - lean, y },
    { x: x + lean, y: y + reach },
  ])
    gfx.fillCircle(p.x, p.y, width / 2);
};

const drawChevron = (gfx: Gfx, { x, y }: Point): void => {
  const { chevron } = UI.row;
  gfx.lineStyle(UI.outline + 1.5, PALETTE.ink, 1);
  gfx
    .lineBetween(x - chevron / 2, y - chevron, x + chevron / 2, y)
    .lineBetween(x + chevron / 2, y, x - chevron / 2, y + chevron);
};

const drawSwitch = (gfx: Gfx, { x, y }: Point, on: boolean): void => {
  const { track, knob, stroke } = UI.row;
  gfx
    .fillStyle(on ? PALETTE.go : PALETTE.undo, 1)
    .fillRoundedRect(x - track.width / 2, y - track.height / 2, track.width, track.height, track.height / 2);
  gfx
    .lineStyle(stroke, PALETTE.ink, 1)
    .strokeRoundedRect(x - track.width / 2, y - track.height / 2, track.width, track.height, track.height / 2);
  const centre = x + (on ? 1 : -1) * (track.width / 2 - track.height / 2);
  gfx.fillStyle(PALETTE.surface, 1).fillCircle(centre, y, knob);
  gfx.strokeCircle(centre, y, knob);
};

const drawMenuIcon = (gfx: Gfx, icon: IconSpec): void => {
  switch (icon.kind) {
    case 'star':
      drawMenuStar(gfx, icon.at, icon.filled, icon.radius);
      return;
    case 'lock':
      if (icon.disc) drawDiscLock(gfx, icon.at);
      else drawLock(gfx, icon.at);
      return;
    case 'chevron':
      drawChevron(gfx, icon.at);
      return;
    case 'switch':
      drawSwitch(gfx, icon.at, icon.on);
      return;
    case 'back':
      drawBack(gfx, icon.at);
      return;
    case 'play':
      drawIcon(gfx, 'play', icon.at);
      return;
    case 'dot':
      gfx.fillStyle(PALETTE.lockedBar, 1).fillCircle(icon.at.x, icon.at.y, MENU.dot);
  }
};

const drawBar = (gfx: Gfx, { rect, fraction }: NonNullable<MenuItem['bar']>, muted: boolean): void => {
  const radius = rect.height / 2;
  gfx.fillStyle(PALETTE.surface, 1).fillRoundedRect(rect.x, rect.y, rect.width, rect.height, radius);
  if (fraction > 0) {
    const fill = muted ? PALETTE.lockedBar : PALETTE.star;
    gfx
      .fillStyle(fill, 1)
      .fillRoundedRect(rect.x, rect.y, Math.max(rect.height, rect.width * fraction), rect.height, radius);
  }
  gfx
    .lineStyle(MENU.pillLine, muted ? PALETTE.lockedLine : PALETTE.ink, 1)
    .strokeRoundedRect(rect.x, rect.y, rect.width, rect.height, radius);
};

// a locked or coming card lies flat: no lip, so it reaches as low as the lip of a raised card
const drawFlat = (gfx: Gfx, { x, y, width, height }: Rect, fill: number, dashed: boolean): void => {
  const full = { x, y, width, height: height + UI.lip };
  gfx.fillStyle(fill, 1).fillRoundedRect(x, y, width, full.height, UI.radius);
  gfx.lineStyle(MENU.flatLine, PALETTE.lockedLine, 1);
  if (!dashed) {
    gfx.strokeRoundedRect(x, y, width, full.height, UI.radius);
    return;
  }
  for (const run of dashedOutline(full, UI.radius, MENU.dash.length, MENU.dash.gap)) gfx.strokePoints(vectors(run));
};

const drawPill = (gfx: Gfx, { x, y, width, height }: Rect): void => {
  gfx.fillStyle(PALETTE.surface, 1).fillRoundedRect(x, y, width, height, height / 2);
  gfx.lineStyle(MENU.pillLine, PALETTE.ink, 1).strokeRoundedRect(x, y, width, height, height / 2);
};

const drawItem = (gfx: Gfx, { rect, look, preview }: MenuItem, pressed: boolean): void => {
  switch (look) {
    case 'locked':
    case 'soon':
      drawFlat(gfx, rect, preview ? PALETTE.lockedWorld : PALETTE.lockedLevel, look === 'soon');
      return;
    case 'row':
      gfx.fillStyle(PALETTE.strip, 1).fillRoundedRect(rect.x, rect.y, rect.width, rect.height, UI.radius);
      return;
    case 'pill':
      drawPill(gfx, rect);
      return;
    default:
      drawFace(gfx, rect, look === 'selected' ? PALETTE.go : PALETTE.surface, pressed ? 'pressed' : 'active');
  }
};

const isPressed = (item: MenuItem, pressedId: string | undefined): boolean =>
  item.id === pressedId && item.event !== undefined;

/** Faces of the items, under the baked previews; `screen` is needed for the wash over the backdrop. */
export const drawItems = (gfx: Gfx, layer: MenuLayer, screen: Size, pressedId: string | undefined): void => {
  if (layer.wash) gfx.fillStyle(PALETTE.strip, MENU.wash).fillRect(0, 0, screen.width, screen.height);
  for (const item of layer.items) drawItem(gfx, item, isPressed(item, pressedId));
};

/** Everything that lies on top of the previews: their frames, the bars and every icon. */
export const drawOverlay = (gfx: Gfx, layer: MenuLayer, pressedId: string | undefined): void => {
  for (const item of layer.items) {
    const shift = isPressed(item, pressedId) ? UI.press.shift : 0;
    const muted = item.look === 'locked' || item.look === 'soon';
    if (item.preview) {
      const { x, y, width, height } = item.preview.rect;
      gfx
        .lineStyle(MENU.frame.line, muted ? PALETTE.lockedLine : PALETTE.ink, 1)
        .strokeRoundedRect(x, y + shift, width, height, MENU.frame.radius);
    }
    if (item.bar) drawBar(gfx, { ...item.bar, rect: { ...item.bar.rect, y: item.bar.rect.y + shift } }, muted);
    for (const icon of item.icons) drawMenuIcon(gfx, { ...icon, at: { x: icon.at.x, y: icon.at.y + shift } });
  }
  for (const icon of layer.icons) drawMenuIcon(gfx, icon);
};

export const drawLayer = (gfx: Gfx, layer: MenuLayer, screen: Size, pressedId: string | undefined): void => {
  drawItems(gfx, layer, screen, pressedId);
  drawOverlay(gfx, layer, pressedId);
};
