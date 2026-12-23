import type { Point } from '../core';
import type { Gfx } from './draw';
import { drawIcon, drawModal, drawStar } from './drawHud';
import { PALETTE } from './theme';
import { drawFace } from './ui/face';
import type { MenuLayer, IconSpec, MenuItem } from './utils/menuView';
import type { Size } from './utils/view';

const RADIUS = 14;
const LOCK_BODY = { width: 24, height: 18 };
const LOCK_SHACKLE_RADIUS = 8;
const GEAR_RADIUS = 11;
const GEAR_TOOTH = { from: 12, to: 18, count: 8 };

const drawLock = (gfx: Gfx, { x, y }: Point): void => {
  gfx.lineStyle(4, PALETTE.muted, 1);
  gfx.beginPath();
  gfx.arc(x, y - LOCK_BODY.height / 2, LOCK_SHACKLE_RADIUS, Math.PI, 0).strokePath();
  gfx.fillStyle(PALETTE.muted, 1).fillRoundedRect(x - LOCK_BODY.width / 2, y - 4, LOCK_BODY.width, LOCK_BODY.height, 4);
};

const drawGear = (gfx: Gfx, { x, y }: Point): void => {
  gfx.lineStyle(4, PALETTE.ink, 1);
  for (let i = 0; i < GEAR_TOOTH.count; i++) {
    const angle = (i * 2 * Math.PI) / GEAR_TOOTH.count;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    gfx.lineBetween(
      x + cos * GEAR_TOOTH.from,
      y + sin * GEAR_TOOTH.from,
      x + cos * GEAR_TOOTH.to,
      y + sin * GEAR_TOOTH.to,
    );
  }
  gfx.fillStyle(PALETTE.ink, 1).fillCircle(x, y, GEAR_RADIUS);
  gfx.fillStyle(PALETTE.surface, 1).fillCircle(x, y, GEAR_RADIUS / 2);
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
    case 'back':
      drawIcon(gfx, 'arrow-left', icon.at, 1);
  }
};

const drawBar = (gfx: Gfx, { rect, fraction }: NonNullable<MenuItem['bar']>, colour: number): void => {
  gfx.fillStyle(PALETTE.surface, 1).fillRoundedRect(rect.x, rect.y, rect.width, rect.height, rect.height / 2);
  if (fraction > 0) {
    gfx.fillStyle(colour, 1).fillRoundedRect(rect.x, rect.y, rect.width * fraction, rect.height, rect.height / 2);
  }
  gfx.lineStyle(2, PALETTE.ink, 1).strokeRoundedRect(rect.x, rect.y, rect.width, rect.height, rect.height / 2);
};

const drawItem = (gfx: Gfx, { rect, look, bar }: MenuItem, pressed: boolean): void => {
  const muted = look === 'locked' || look === 'soon';
  if (muted) {
    gfx.fillStyle(PALETTE.strip, 1).fillRoundedRect(rect.x, rect.y, rect.width, rect.height, RADIUS);
    gfx.lineStyle(2, PALETTE.muted, 1).strokeRoundedRect(rect.x, rect.y, rect.width, rect.height, RADIUS);
  } else {
    drawFace(gfx, rect, PALETTE.surface, pressed ? 'pressed' : 'active');
  }
  if (bar) drawBar(gfx, bar, muted ? PALETTE.muted : PALETTE.star);
};

export const drawLayer = (gfx: Gfx, layer: MenuLayer, screen: Size, pressedId: string | undefined): void => {
  if (layer.card) drawModal(gfx, screen, layer.card);
  for (const item of layer.items) drawItem(gfx, item, item.id === pressedId && item.event !== undefined);
  for (const item of layer.items) for (const icon of item.icons) drawMenuIcon(gfx, icon);
  for (const icon of layer.icons) drawMenuIcon(gfx, icon);
};
