import type { Insets } from '../../platform/safeArea';
import { UI } from '../theme';
import { panelRows, ROW } from '../ui/panel';
import { floored, headerLayout, type HeaderLayout, type Rect } from './layout';
import type { Size } from './view';

export const APP_ICON_SIZE = 92;
const GEAR = { size: 52, right: 12 } as const;
const LOOK_GAP = 12;
const PANEL = { maxWidth: 720, side: 16, top: 4 } as const;
// below this width a row of two columns has no room for a label beside its control
const NARROW_PANEL = 500;
const PAD = { roomy: ROW.inset, tight: 10 } as const;
const GAP = { roomy: ROW.pitch - ROW.height, tight: 5 } as const;
const RESET = { height: 48, above: 16, below: 20 } as const;
const ABOUT_ROWS = 4;
const PAGE_INSET = 6;

export const gearRect = (screen: Size, safeArea: Insets): Rect => ({
  x: screen.width - Math.max(GEAR.right, safeArea.right) - GEAR.size,
  y: floored(safeArea).top,
  width: GEAR.size,
  height: GEAR.size,
});

export const lookRect = (screen: Size, safeArea: Insets): Rect => {
  const gear = gearRect(screen, safeArea);
  return { ...gear, x: gear.x - LOOK_GAP - gear.width };
};

interface PanelLayout {
  readonly header: HeaderLayout;
  /** The most room a panel can take under the header. */
  readonly panel: Rect;
  readonly narrow: boolean;
}

const panelLayout = (screen: Size, safeArea: Insets): PanelLayout => {
  const safe = floored(safeArea);
  const header = headerLayout(screen, safe);
  const left = Math.max(PANEL.side, safe.left);
  const usable = screen.width - left - Math.max(PANEL.side, safe.right);
  const width = Math.min(PANEL.maxWidth, usable);
  const y = header.back.y + header.back.height + UI.lip + PANEL.top;
  const panel = { x: left + (usable - width) / 2, y, width, height: screen.height - safe.bottom - UI.lip - y };
  return { header, panel, narrow: width < NARROW_PANEL };
};

export interface SettingsLayout {
  readonly header: HeaderLayout;
  readonly panel: Rect;
  readonly language: Rect;
  readonly about: Rect;
  readonly reset: Rect;
  readonly version: Rect;
}

export const settingsLayout = (screen: Size, safeArea: Insets): SettingsLayout => {
  const { header, panel, narrow } = panelLayout(screen, safeArea);
  const [language = panel, about = panel] = panelRows(panel, 2, narrow ? 1 : 2);
  // right column: the dialog's deleting button is on the left, so a double tap on Reset cannot reach it
  const [versionColumn = panel, resetColumn = panel] = panelRows(panel, 2);
  const line = { y: about.y + ROW.height + RESET.above, height: RESET.height };
  const reset = { ...resetColumn, ...line };
  return {
    header,
    panel: { ...panel, height: reset.y + RESET.height + RESET.below - panel.y },
    language,
    about,
    reset,
    version: { ...versionColumn, ...line },
  };
};

export interface AboutLayout {
  readonly header: HeaderLayout;
  readonly panel: Rect;
  readonly narrow: boolean;
  /** The column with the icon, the name and the version. */
  readonly brand: Rect;
  readonly rows: readonly Rect[];
}

export const aboutLayout = (screen: Size, safeArea: Insets): AboutLayout => {
  const { header, panel, narrow } = panelLayout(screen, safeArea);
  const heightOf = (pad: number, gap: number): number => 2 * pad + ABOUT_ROWS * ROW.height + (ABOUT_ROWS - 1) * gap;
  const size = panel.height >= heightOf(PAD.roomy, GAP.roomy) ? 'roomy' : 'tight';
  const pad = PAD[size];
  const gap = GAP[size];
  const height = Math.min(panel.height, heightOf(pad, gap));
  const rowHeight = (height - 2 * pad - (ABOUT_ROWS - 1) * gap) / ABOUT_ROWS;
  const brandWidth = panel.width * (narrow ? 0.36 : 0.4);
  const rowsX = panel.x + brandWidth + (narrow ? 0 : PAD.roomy);
  return {
    header,
    panel: { ...panel, height },
    narrow,
    brand: { x: panel.x, y: panel.y, width: brandWidth, height },
    rows: Array.from({ length: ABOUT_ROWS }, (_, i) => ({
      x: rowsX,
      y: panel.y + pad + i * (rowHeight + gap),
      width: panel.x + panel.width - PAD.roomy - rowsX,
      height: rowHeight,
    })),
  };
};

export interface PageLayout {
  readonly header: HeaderLayout;
  readonly panel: Rect;
  /** The part of the panel the text scrolls in, clear of the panel's outline. */
  readonly page: Rect;
}

export const pageLayout = (screen: Size, safeArea: Insets): PageLayout => {
  const { header, panel } = panelLayout(screen, safeArea);
  return {
    header,
    panel,
    page: {
      x: panel.x + PAGE_INSET,
      y: panel.y + PAGE_INSET,
      width: panel.width - 2 * PAGE_INSET,
      height: panel.height - 2 * PAGE_INSET,
    },
  };
};
