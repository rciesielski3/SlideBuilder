import type { Point } from '../core';
import type { Gfx } from './draw';
import { drawIcon, drawStar } from './drawHud';
import { PALETTE, UI } from './theme';
import { drawDialog } from './ui/dialog';
import { drawFace } from './ui/face';
import type { IconSpec, MenuItem, MenuLayer } from './ui/types';
import type { Rect } from './utils/layout';
import type { Size } from './utils/view';

const drawLock = (gfx: Gfx, { x, y }: Point): void => {
  const { width, height, shackle, corner, stroke } = UI.lock;
  gfx.lineStyle(stroke, PALETTE.muted, 1);
  gfx.beginPath();
  gfx.arc(x, y - height / 2, shackle, Math.PI, 0).strokePath();
  gfx.fillStyle(PALETTE.muted, 1).fillRoundedRect(x - width / 2, y - corner, width, height, corner);
};

const drawGear = (gfx: Gfx, { x, y }: Point): void => {
  const { radius, tooth, stroke } = UI.gear;
  gfx.lineStyle(stroke, PALETTE.ink, 1);
  for (let i = 0; i < tooth.count; i++) {
    const angle = (i * 2 * Math.PI) / tooth.count;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    gfx.lineBetween(x + cos * tooth.from, y + sin * tooth.from, x + cos * tooth.to, y + sin * tooth.to);
  }
  gfx.fillStyle(PALETTE.ink, 1).fillCircle(x, y, radius);
  gfx.fillStyle(PALETTE.surface, 1).fillCircle(x, y, radius / 2);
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
      drawStar(gfx, icon.at, icon.filled);
      return;
    case 'lock':
      drawLock(gfx, icon.at);
      return;
    case 'gear':
      drawGear(gfx, icon.at);
      return;
    case 'chevron':
      drawChevron(gfx, icon.at);
      return;
    case 'switch':
      drawSwitch(gfx, icon.at, icon.on);
      return;
    case 'back':
      drawIcon(gfx, 'arrow-left', icon.at);
  }
};

const drawBar = (gfx: Gfx, { rect, fraction }: NonNullable<MenuItem['bar']>, colour: number): void => {
  gfx.fillStyle(PALETTE.surface, 1).fillRoundedRect(rect.x, rect.y, rect.width, rect.height, rect.height / 2);
  if (fraction > 0) {
    gfx.fillStyle(colour, 1).fillRoundedRect(rect.x, rect.y, rect.width * fraction, rect.height, rect.height / 2);
  }
  gfx.lineStyle(2, PALETTE.ink, 1).strokeRoundedRect(rect.x, rect.y, rect.width, rect.height, rect.height / 2);
};

const drawFlat = (gfx: Gfx, { x, y, width, height }: Rect, fill: number, line: number | undefined): void => {
  gfx.fillStyle(fill, 1).fillRoundedRect(x, y, width, height, UI.radius);
  if (line !== undefined) gfx.lineStyle(2, line, 1).strokeRoundedRect(x, y, width, height, UI.radius);
};

const drawItem = (gfx: Gfx, { rect, look, bar }: MenuItem, pressed: boolean): void => {
  const muted = look === 'locked' || look === 'soon';
  if (muted) drawFlat(gfx, rect, PALETTE.strip, PALETTE.muted);
  else if (look === 'row') drawFlat(gfx, rect, PALETTE.strip, undefined);
  else drawFace(gfx, rect, look === 'selected' ? PALETTE.go : PALETTE.surface, pressed ? 'pressed' : 'active');
  if (bar) drawBar(gfx, bar, muted ? PALETTE.muted : PALETTE.star);
};

export const drawLayer = (gfx: Gfx, layer: MenuLayer, screen: Size, pressedId: string | undefined): void => {
  if (layer.card) drawDialog(gfx, screen, layer.card);
  for (const item of layer.items) drawItem(gfx, item, item.id === pressedId && item.event !== undefined);
  for (const item of layer.items) {
    const shift = item.id === pressedId && item.event !== undefined ? UI.press.shift : 0;
    for (const icon of item.icons) drawMenuIcon(gfx, { ...icon, at: { x: icon.at.x, y: icon.at.y + shift } });
  }
  for (const icon of layer.icons) drawMenuIcon(gfx, icon);
};
