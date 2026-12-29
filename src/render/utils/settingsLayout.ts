import type { Point } from '../../core';
import type { Insets } from '../../platform/safeArea';
import { UI } from '../theme';
import { panelRows, ROW, type RowSpacing } from '../ui/panel';
import { floored, headerLayout, MIN_TARGET, type HeaderLayout, type Rect } from './layout';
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
const ADULTS_ROWS = 3;
const ADULTS_WIDTH = 560;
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

export interface PanelLayout {
  readonly header: HeaderLayout;
  /** The most room a panel can take under the header. */
  readonly panel: Rect;
  readonly narrow: boolean;
}

export const panelLayout = (screen: Size, safeArea: Insets): PanelLayout => {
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
  readonly sound?: Rect;
  readonly vibration?: Rect;
  /** The language row spans the panel and the rest sit two to a line; used with the switches wherever there are two columns, and on a narrow panel too short for one. */
  readonly compact: boolean;
  readonly narrow: boolean;
  readonly about: Rect;
  readonly adults: Rect;
  readonly reset: Rect;
  readonly version: Rect;
}

const SETTINGS_ROWS = 3;
const AUDIO_ROWS = 2;
interface ResetSpacing {
  readonly above: number;
  readonly below: number;
}
// a short screen takes the tight spacing the About rows use, so the third row and the reset still fit
const TIGHT_ROWS: RowSpacing = { inset: 6, pitch: MIN_TARGET + 4, height: MIN_TARGET };
const TIGHT_RESET: ResetSpacing = { above: 8, below: 8 };

export const settingsLayout = (screen: Size, safeArea: Insets, audio = false): SettingsLayout => {
  const { header, panel, narrow } = panelLayout(screen, safeArea);
  const columns = narrow ? 1 : 2;
  const build = (spacing: RowSpacing, reset: ResetSpacing, compact = false): SettingsLayout => {
    const count = SETTINGS_ROWS + (audio ? AUDIO_ROWS : 0);
    const rows = compact
      ? [
          ...panelRows(panel, 1, 1, spacing),
          ...panelRows(panel, count - 1, 2, { ...spacing, inset: spacing.inset + spacing.pitch }),
        ]
      : panelRows(panel, count, columns, spacing);
    const [language = panel, ...rest] = rows;
    const [sound, vibration] = audio ? rest.splice(0, AUDIO_ROWS) : [];
    const [about = panel, adults = panel] = rest;
    // right column: the dialog's deleting button is on the left, so a double tap on Reset cannot reach it
    const [versionColumn = panel, resetColumn = panel] = panelRows(panel, 2);
    const line = { y: adults.y + adults.height + reset.above, height: RESET.height };
    const resetRect = { ...resetColumn, ...line };
    return {
      header,
      panel: { ...panel, height: resetRect.y + RESET.height + reset.below - panel.y },
      compact,
      narrow,
      language,
      ...(sound && vibration && { sound, vibration }),
      about,
      adults,
      reset: resetRect,
      version: { ...versionColumn, ...line },
    };
  };
  const twoColumns = audio && !narrow;
  const roomy = build({ inset: PAD.roomy, pitch: ROW.pitch, height: ROW.height }, RESET, twoColumns);
  if (roomy.panel.height <= panel.height) return roomy;
  const tight = build(TIGHT_ROWS, TIGHT_RESET, twoColumns);
  return tight.panel.height <= panel.height || !audio || twoColumns ? tight : build(TIGHT_ROWS, TIGHT_RESET, true);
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

export interface AdultsLayout {
  readonly header: HeaderLayout;
  readonly panel: Rect;
  readonly rows: readonly Rect[];
}

export const adultsLayout = (screen: Size, safeArea: Insets): AdultsLayout => {
  const { header, panel } = panelLayout(screen, safeArea);
  const width = Math.min(panel.width, ADULTS_WIDTH);
  const inner = { ...panel, x: panel.x + (panel.width - width) / 2, width };
  const rows = panelRows(inner, ADULTS_ROWS, 1);
  return {
    header,
    panel: {
      ...inner,
      height: 2 * ROW.inset + ADULTS_ROWS * ROW.height + (ADULTS_ROWS - 1) * (ROW.pitch - ROW.height),
    },
    rows,
  };
};

export interface GateKey {
  readonly id: string;
  readonly rect: Rect;
}

export interface GateLayout {
  readonly card: Rect;
  readonly lock: Point;
  readonly title: Point;
  readonly close: Rect;
  readonly prompt: Point;
  readonly fields: readonly Rect[];
  readonly keys: readonly GateKey[];
}

// a short screen takes the tight column of numbers, which keeps every key as tall as a touch target
const GATE = {
  width: 460,
  padding: 16,
  gap: 8,
  field: { size: 50, pitch: 56, count: 4 },
  key: { height: 48, columns: 6 },
  close: 48,
  roomy: { height: 300, title: 34, prompt: 72, fields: 90, keys: 156, pitch: 64 },
  tight: { height: 258, title: 30, prompt: 62, fields: 76, keys: 138, pitch: 56 },
} as const;
export const GATE_KEYS: readonly string[] = ['1', '2', '3', '4', '5', 'erase', '6', '7', '8', '9', '0', 'ok'];

export const gateLayout = (screen: Size, safeArea: Insets): GateLayout => {
  const safe = floored(safeArea);
  const usable = { width: screen.width - safe.left - safe.right, height: screen.height - safe.top - safe.bottom };
  const spec = usable.height >= GATE.roomy.height ? GATE.roomy : GATE.tight;
  const width = Math.min(GATE.width, usable.width);
  const card = {
    x: safe.left + (usable.width - width) / 2,
    y: safe.top + Math.max(0, (usable.height - spec.height) / 2),
    width,
    height: spec.height,
  };
  const middle = card.x + width / 2;
  const { field } = GATE;
  const fieldsWidth = field.count * field.size + (field.count - 1) * (field.pitch - field.size);
  const keyWidth = (width - 2 * GATE.padding - (GATE.key.columns - 1) * GATE.gap) / GATE.key.columns;
  return {
    card,
    lock: { x: card.x + 34, y: card.y + spec.title + 2 },
    title: { x: middle, y: card.y + spec.title },
    close: {
      x: card.x + width - GATE.close - GATE.gap,
      y: card.y + GATE.gap,
      width: GATE.close,
      height: GATE.close,
    },
    prompt: { x: middle, y: card.y + spec.prompt },
    fields: Array.from({ length: field.count }, (_, i) => ({
      x: middle - fieldsWidth / 2 + i * field.pitch,
      y: card.y + spec.fields,
      width: field.size,
      height: field.size,
    })),
    keys: GATE_KEYS.map((id, i) => ({
      id,
      rect: {
        x: card.x + GATE.padding + (i % GATE.key.columns) * (keyWidth + GATE.gap),
        y: card.y + spec.keys + Math.floor(i / GATE.key.columns) * spec.pitch,
        width: keyWidth,
        height: GATE.key.height,
      },
    })),
  };
};
