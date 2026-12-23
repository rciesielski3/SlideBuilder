import { PALETTE } from '../theme';
import type { Rect } from '../utils/layout';
import type { MenuEvent } from '../utils/menuFlow';
import { centre, leftAligned, withinCentre } from './items';
import type { IconSpec, MenuItem } from './types';

export const ROW = {
  height: 56,
  pitch: 64,
  inset: 16,
  gap: 16,
  label: 18,
  control: 14,
  segment: { width: 50, height: 40, pitch: 54 },
} as const;
const COLUMNS = 2;

export type RowControl =
  | { readonly kind: 'toggle'; readonly on: boolean }
  | {
      readonly kind: 'choice';
      readonly options: readonly { readonly label: string; readonly event: MenuEvent }[];
      readonly selected: number;
    }
  | { readonly kind: 'link' }
  | { readonly kind: 'gate' };

export const panelRows = (panel: Rect, count: number): Rect[] => {
  const width = (panel.width - 2 * ROW.inset - (COLUMNS - 1) * ROW.gap) / COLUMNS;
  return Array.from({ length: count }, (_, i) => ({
    x: panel.x + ROW.inset + (i % COLUMNS) * (width + ROW.gap),
    y: panel.y + ROW.inset + Math.floor(i / COLUMNS) * ROW.pitch,
    width,
    height: ROW.height,
  }));
};

const right = (rect: Rect, offset: number): number => rect.x + rect.width - ROW.control - offset;

// a row is one tappable strip with its label; a choice adds one button per option on top of it
export const rowItems = (id: string, rect: Rect, label: string, control: RowControl, event?: MenuEvent): MenuItem[] => {
  const middle = centre(rect).y;
  const icons: IconSpec[] =
    control.kind === 'toggle'
      ? [{ kind: 'switch', on: control.on, at: { x: right(rect, 30), y: middle } }]
      : control.kind === 'link' || control.kind === 'gate'
        ? [
            { kind: 'chevron', at: { x: right(rect, 0), y: middle } },
            ...(control.kind === 'gate' ? [{ kind: 'lock' as const, at: { x: right(rect, 40), y: middle } }] : []),
          ]
        : [];
  const row: MenuItem = {
    id,
    rect,
    look: 'row',
    ...(control.kind !== 'choice' && event && { event }),
    texts: [leftAligned(label, ROW.label, rect, ROW.inset + 2)],
    icons,
  };
  if (control.kind !== 'choice') return [row];
  const { width, height, pitch } = ROW.segment;
  const segments = control.options.map(({ label: text, event: tap }, i): MenuItem => {
    const box = { x: right(rect, 0) - (control.options.length - i) * pitch, y: middle - height / 2, width, height };
    const on = i === control.selected;
    return {
      id: `${id}:${String(i)}`,
      rect: box,
      look: on ? 'selected' : 'button',
      event: tap,
      texts: [withinCentre(text, ROW.label, box, on ? PALETTE.goIcon : PALETTE.ink)],
      icons: [],
    };
  });
  return [row, ...segments];
};
