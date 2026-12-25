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
  check: 26,
  chevron: 10,
  // the touch area; the face is drawn lower than that
  segment: { width: 50, height: 48, pitch: 54 },
} as const;

export type RowControl =
  | { readonly kind: 'toggle'; readonly on: boolean }
  | {
      readonly kind: 'choice';
      readonly options: readonly { readonly label: string; readonly event: MenuEvent }[];
      readonly selected: number;
    }
  | { readonly kind: 'link' }
  | { readonly kind: 'check' }
  | { readonly kind: 'gate' };

export interface RowSpacing {
  readonly inset: number;
  readonly pitch: number;
  readonly height: number;
}

const ROOMY_ROWS: RowSpacing = { inset: ROW.inset, pitch: ROW.pitch, height: ROW.height };

export const panelRows = (panel: Rect, count: number, columns = 2, spacing: RowSpacing = ROOMY_ROWS): Rect[] => {
  const width = (panel.width - 2 * ROW.inset - (columns - 1) * ROW.gap) / columns;
  return Array.from({ length: count }, (_, i) => ({
    x: panel.x + ROW.inset + (i % columns) * (width + ROW.gap),
    y: panel.y + spacing.inset + Math.floor(i / columns) * spacing.pitch,
    width,
    height: spacing.height,
  }));
};

// how far the control reaches from the row's right edge, so a label never runs under it
const controlWidth = (control: RowControl): number => {
  switch (control.kind) {
    case 'toggle':
      return ROW.control + 60;
    case 'choice':
      return ROW.control + control.options.length * ROW.segment.pitch;
    case 'link':
      return ROW.control + 2 * ROW.chevron;
    case 'check':
      return ROW.check + 12;
    case 'gate':
      return ROW.control + 56;
  }
};

const right = (rect: Rect, offset: number): number => rect.x + rect.width - ROW.control - offset;

// a row is one strip with its label; a choice adds one button per option on top of it
export const rowItems = (
  id: string,
  rect: Rect,
  label: string,
  control: RowControl,
  event?: MenuEvent,
  size: number = ROW.label,
): MenuItem[] => {
  const middle = centre(rect).y;
  const icons: IconSpec[] =
    control.kind === 'toggle'
      ? [{ kind: 'switch', on: control.on, at: { x: right(rect, 30), y: middle } }]
      : control.kind === 'link' || control.kind === 'gate'
        ? [
            { kind: 'chevron', at: { x: right(rect, ROW.chevron), y: middle } },
            ...(control.kind === 'gate' ? [{ kind: 'lock' as const, at: { x: right(rect, 40), y: middle } }] : []),
          ]
        : control.kind === 'check'
          ? [{ kind: 'check', at: { x: rect.x + rect.width - ROW.check, y: middle } }]
          : [];
  const row: MenuItem = {
    id,
    rect,
    look: 'row',
    ...(control.kind !== 'choice' && event && { event }),
    texts: [leftAligned(label, size, { ...rect, width: rect.width - controlWidth(control) }, ROW.inset + 2)],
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
      look: on ? 'chosen' : 'segment',
      event: tap,
      texts: [withinCentre(text, ROW.label, box, on ? PALETTE.surface : PALETTE.ink)],
      icons: [],
    };
  });
  return [row, ...segments];
};
