import type { Point } from '../core';
import { vectors, type Gfx } from './draw';
import { drawIcon } from './drawHud';
import { PALETTE, UI } from './theme';
import { drawDialog } from './ui/dialog';
import { drawFace, faceColour } from './ui/face';
import { FRAME, pressShift } from './ui/items';
import {
  drawBack,
  drawBar,
  drawGear,
  drawGift,
  drawKey,
  drawPill,
  drawShirt,
  drawStar,
  drawSwatch,
  drawWornBadge,
} from './ui/marks';
import type { IconSpec, ItemLook, MenuItem, MenuLayer } from './ui/types';
import { mix } from './utils/colour';
import { dashedOutline } from './utils/dashes';
import { PAGER, type Rect } from './utils/layout';
import { APP_ICON_SIZE } from './utils/settingsLayout';
import type { Size } from './utils/view';

const MENU = {
  dash: { length: 9, gap: 7 },
  disc: { radius: 27, line: 3, lock: 1.25 },
  dot: 2.5,
  wash: 0.35,
  frame: { radius: 10, line: 2.5 },
  // the face is lower than the touch area around it
  segment: { radius: 12, line: 2.5, margin: 4 },
  // the page arrows wear the look of a tab that is not chosen, in a circle inside their touch area
  round: { diameter: 44 },
  appIcon: { radius: 22, line: 3 },
  close: { reach: 7 },
  erase: { half: 10, tip: 16, cross: 4 },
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

const drawChevron = (gfx: Gfx, { x, y }: Point): void => {
  const { chevron } = UI.row;
  gfx.lineStyle(UI.outline + 1.5, PALETTE.ink, 1);
  gfx
    .lineBetween(x - chevron / 2, y - chevron, x + chevron / 2, y)
    .lineBetween(x + chevron / 2, y, x - chevron / 2, y + chevron);
};

const drawErase = (gfx: Gfx, { x, y }: Point): void => {
  const { half, tip, cross } = MENU.erase;
  gfx.lineStyle(UI.outline + 0.5, PALETTE.ink, 1);
  gfx
    .lineBetween(x + half, y - half, x - half / 2, y - half)
    .lineBetween(x - half / 2, y - half, x - tip, y)
    .lineBetween(x - tip, y, x - half / 2, y + half)
    .lineBetween(x - half / 2, y + half, x + half, y + half)
    .lineBetween(x + half, y + half, x + half, y - half);
  gfx
    .lineBetween(x - cross + 3, y - cross, x + cross + 3, y + cross)
    .lineBetween(x + cross + 3, y - cross, x - cross + 3, y + cross);
};

const drawClose = (gfx: Gfx, { x, y }: Point): void => {
  const { reach } = MENU.close;
  gfx.lineStyle(UI.outline + 1.5, PALETTE.ink, 1);
  gfx.lineBetween(x - reach, y - reach, x + reach, y + reach).lineBetween(x + reach, y - reach, x - reach, y + reach);
};

/** `position` runs from 0, off, to 1, on, with the knob and the colour of the track between. */
export const drawSwitch = (gfx: Gfx, { x, y }: Point, position: number): void => {
  const { track, knob, stroke } = UI.row;
  gfx
    .fillStyle(mix(PALETTE.undo, PALETTE.go, position), 1)
    .fillRoundedRect(x - track.width / 2, y - track.height / 2, track.width, track.height, track.height / 2);
  gfx
    .lineStyle(stroke, PALETTE.ink, 1)
    .strokeRoundedRect(x - track.width / 2, y - track.height / 2, track.width, track.height, track.height / 2);
  const centre = x + (2 * position - 1) * (track.width / 2 - track.height / 2);
  gfx.fillStyle(PALETTE.surface, 1).fillCircle(centre, y, knob);
  gfx.strokeCircle(centre, y, knob);
};

const drawPageDot = (gfx: Gfx, { x, y }: Point, current: boolean): void => {
  const { dot } = PAGER;
  const radius = current ? dot.current : dot.other;
  gfx.fillStyle(current ? PALETTE.star : PALETTE.surface, 1).fillCircle(x, y, radius);
  gfx.lineStyle(dot.line, PALETTE.ink, 1).strokeCircle(x, y, radius);
};

const drawMenuIcon = (gfx: Gfx, icon: IconSpec): void => {
  switch (icon.kind) {
    case 'star':
      drawStar(gfx, icon.at, icon.filled, icon.radius);
      return;
    case 'lock':
      if (icon.disc) drawDiscLock(gfx, icon.at);
      else drawLock(gfx, icon.at, icon.scale);
      return;
    case 'key':
      drawKey(gfx, icon.at, icon.scale);
      return;
    case 'gift':
      drawGift(gfx, icon.at, icon.size);
      return;
    case 'chevron':
      drawChevron(gfx, icon.at);
      return;
    case 'switch':
      drawSwitch(gfx, icon.at, icon.on ? 1 : 0);
      return;
    case 'back':
      drawBack(gfx, icon.at);
      return;
    case 'forward':
      drawBack(gfx, icon.at, -1);
      return;
    case 'pageDot':
      drawPageDot(gfx, icon.at, icon.current);
      return;
    case 'play':
      drawIcon(gfx, 'play', icon.at);
      return;
    case 'gear':
      drawGear(gfx, icon.at);
      return;
    case 'check':
      drawIcon(gfx, 'check', icon.at);
      return;
    case 'shirt':
      drawShirt(gfx, icon.at);
      return;
    case 'worn':
      drawWornBadge(gfx, icon.at);
      return;
    case 'erase':
      drawErase(gfx, icon.at);
      return;
    case 'close':
      drawClose(gfx, icon.at);
      return;
    case 'swatch':
      drawSwatch(gfx, icon.at, icon.colour, icon);
      return;
    case 'dot':
      gfx.fillStyle(PALETTE.lockedBar, 1).fillCircle(icon.at.x, icon.at.y, MENU.dot);
  }
};

const drawMenuBar = (gfx: Gfx, { rect, fraction }: NonNullable<MenuItem['bar']>, muted: boolean): void => {
  drawBar(gfx, rect, fraction, muted ? PALETTE.lockedBar : PALETTE.star, muted ? PALETTE.lockedLine : PALETTE.ink);
};

// a locked or coming card lies flat: no lip, so it reaches as low as the lip of a raised card
const drawFlat = (gfx: Gfx, { x, y, width, height }: Rect, fill: number, dashed: boolean): void => {
  const full = { x, y, width, height: height + UI.lip };
  gfx.fillStyle(fill, 1).fillRoundedRect(x, y, width, full.height, UI.radius);
  gfx.lineStyle(FRAME.flat.line, PALETTE.lockedLine, 1);
  if (!dashed) {
    gfx.strokeRoundedRect(x, y, width, full.height, UI.radius);
    return;
  }
  for (const run of dashedOutline(full, UI.radius, MENU.dash.length, MENU.dash.gap)) gfx.strokePoints(vectors(run));
};

const drawDisc = (gfx: Gfx, { x, y, width }: Rect): void => {
  gfx.fillStyle(PALETTE.goalEarned, 1).fillCircle(x + width / 2, y + width / 2, width / 2);
  gfx.lineStyle(MENU.disc.line, PALETTE.ink, 1).strokeCircle(x + width / 2, y + width / 2, width / 2);
};

const drawWorn = (gfx: Gfx, { x, y, width, height }: Rect): void => {
  const { radius, line } = FRAME.worn;
  gfx.fillStyle(PALETTE.goalEarned, 1).fillRoundedRect(x, y, width, height, radius);
  gfx.lineStyle(line, PALETTE.ink, 1).strokeRoundedRect(x, y, width, height, radius);
};

const SEGMENT_FILL = PALETTE.surface;

const drawSegment = (gfx: Gfx, { x, y, width, height }: Rect, fill: number, pressed: boolean): void => {
  const { radius, line, margin } = MENU.segment;
  const top = y + margin + (pressed ? UI.press.shift : 0);
  const faceHeight = height - 2 * margin;
  gfx.fillStyle(faceColour(fill, pressed ? 'pressed' : 'active'), 1).fillRoundedRect(x, top, width, faceHeight, radius);
  gfx.lineStyle(line, PALETTE.ink, 1).strokeRoundedRect(x, top, width, faceHeight, radius);
};

const drawRound = (gfx: Gfx, { x, y, width, height }: Rect, pressed: boolean): void => {
  const radius = MENU.round.diameter / 2;
  const at = { x: x + width / 2, y: y + height / 2 + (pressed ? UI.press.shift : 0) };
  gfx.fillStyle(faceColour(PALETTE.strip, pressed ? 'pressed' : 'active'), 1).fillCircle(at.x, at.y, radius);
  gfx.lineStyle(MENU.segment.line, PALETTE.ink, 1).strokeCircle(at.x, at.y, radius);
};

const FACE_FILLS: Partial<Record<ItemLook, number>> = { selected: PALETTE.go, danger: PALETTE.danger };

const drawItem = (gfx: Gfx, { rect, look, preview }: MenuItem, pressed: boolean): void => {
  switch (look) {
    case 'locked':
    case 'soon':
      drawFlat(gfx, rect, preview || look === 'soon' ? PALETTE.lockedWorld : PALETTE.lockedLevel, look === 'soon');
      return;
    case 'bare':
      return;
    case 'disc':
      drawDisc(gfx, rect);
      return;
    case 'worn':
      drawWorn(gfx, rect);
      return;
    case 'row':
      gfx.fillStyle(PALETTE.strip, 1).fillRoundedRect(rect.x, rect.y, rect.width, rect.height, UI.radius);
      return;
    case 'pill':
      drawPill(gfx, rect);
      return;
    case 'segment':
    case 'chosen':
      drawSegment(gfx, rect, look === 'chosen' ? PALETTE.ink : SEGMENT_FILL, pressed);
      return;
    case 'round':
      drawRound(gfx, rect, pressed);
      return;
    case 'off':
      drawFace(gfx, rect, PALETTE.lockedLevel, 'active');
      return;
    case 'faded':
      drawFace(gfx, rect, FACE_FILLS.danger ?? PALETTE.surface, 'disabled');
      return;
    default:
      drawFace(gfx, rect, FACE_FILLS[look] ?? PALETTE.surface, pressed ? 'pressed' : 'active');
  }
};

const isPressed = (item: MenuItem, pressedId: string | undefined): boolean =>
  item.id === pressedId && item.event !== undefined;

/** Faces of the items, under the baked previews; `screen` is needed for the wash over the backdrop. */
export const drawItems = (gfx: Gfx, layer: MenuLayer, screen: Size, pressedId: string | undefined): void => {
  if (layer.wash) gfx.fillStyle(PALETTE.strip, MENU.wash).fillRect(0, 0, screen.width, screen.height);
  if (layer.dialog) drawDialog(gfx, screen, layer.dialog);
  for (const item of layer.items) drawItem(gfx, item, isPressed(item, pressedId));
};

export const drawPreviewFrame = (gfx: Gfx, { x, y, width, height }: Rect, colour: number = PALETTE.ink): void => {
  gfx.lineStyle(MENU.frame.line, colour, 1).strokeRoundedRect(x, y, width, height, MENU.frame.radius);
};

/** Everything that lies on top of the previews: their frames, the bars and every icon. */
export const drawOverlay = (gfx: Gfx, layer: MenuLayer, pressedId: string | undefined): void => {
  for (const item of layer.items) {
    const shift = pressShift(item, pressedId);
    const muted = item.look === 'locked' || item.look === 'soon';
    if (item.preview) {
      const { rect } = item.preview;
      drawPreviewFrame(gfx, { ...rect, y: rect.y + shift }, muted ? PALETTE.lockedLine : PALETTE.ink);
    }
    if (item.appIcon) {
      const { x, y, width, height } = item.appIcon;
      const { radius, line } = MENU.appIcon;
      gfx.lineStyle(line, PALETTE.ink, 1).strokeRoundedRect(x, y, width, height, (radius * width) / APP_ICON_SIZE);
    }
    if (item.bar) drawMenuBar(gfx, { ...item.bar, rect: { ...item.bar.rect, y: item.bar.rect.y + shift } }, muted);
    for (const icon of item.icons) {
      // the switches of the rows move, so the scene draws them live and they stay out of the baked picture
      if (icon.kind !== 'switch') drawMenuIcon(gfx, { ...icon, at: { x: icon.at.x, y: icon.at.y + shift } });
    }
  }
  for (const icon of layer.icons) drawMenuIcon(gfx, icon);
};

export const drawLayer = (gfx: Gfx, layer: MenuLayer, screen: Size, pressedId: string | undefined): void => {
  drawItems(gfx, layer, screen, pressedId);
  drawOverlay(gfx, layer, pressedId);
};
