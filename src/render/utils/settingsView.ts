import type { Insets } from '../../platform/safeArea';
import { LOCALES } from '../../content/locale';
import { getLocale } from '../locale';
import { PALETTE, TEXT_SIZE } from '../theme';
import { buttonItem, centre, centred, leftAligned, rowBox, withinCentre } from '../ui/items';
import { ROW, rowItems } from '../ui/panel';
import { screenHeader } from '../ui/screen';
import type { MenuItem, MenuLayer } from '../ui/types';
import { t } from '../uiStrings';
import { confirmLayout, type HeaderLayout, type Rect } from './layout';
import { EXTERNAL_LINKS, type ExternalLink } from '../../platform/externalLinks';
import { YEAR_DIGITS } from './ageGate';
import {
  aboutLayout,
  adultsLayout,
  APP_ICON_SIZE,
  gateLayout,
  pageLayout,
  settingsLayout,
  type SettingsLayout,
} from './settingsLayout';
import type { Size } from './view';

const RESET_SIZE = 17;
const VERSION_SIZE = 14;
const NARROW_LABEL = 15;
const COMPACT_LABEL = 14;

interface BrandLine {
  readonly y: number;
  readonly size: number;
  readonly lines: number;
}

interface BrandSpec {
  readonly height: number;
  readonly icon: number;
  readonly iconSize: number;
  readonly name: BrandLine;
  readonly version: BrandLine;
  readonly tagline: BrandLine;
  readonly copyright: BrandLine;
}

// B4-about; the narrow column wraps the two long lines. Positions scale down with the panel, text sizes do not
const BRAND: Readonly<Record<'roomy' | 'narrow', BrandSpec>> = {
  roomy: {
    height: 286,
    icon: 24,
    iconSize: APP_ICON_SIZE,
    name: { y: 144, size: 22, lines: 1 },
    version: { y: 170, size: VERSION_SIZE, lines: 1 },
    tagline: { y: 212, size: 17, lines: 1 },
    copyright: { y: 250, size: 12, lines: 1 },
  },
  narrow: {
    height: 227,
    icon: 12,
    iconSize: 64,
    name: { y: 92, size: 18, lines: 1 },
    version: { y: 114, size: VERSION_SIZE, lines: 1 },
    tagline: { y: 149, size: VERSION_SIZE, lines: 2 },
    copyright: { y: 194, size: 12, lines: 2 },
  },
};

const panelItem = (rect: Rect): MenuItem => ({ id: 'panel', rect, look: 'card', texts: [], icons: [] });

const screenLayer = (header: HeaderLayout, title: string, items: readonly MenuItem[]): MenuLayer => {
  const head = screenHeader(header, title);
  return { ...head, items: [...head.items, ...items], wash: true };
};

const versionText = (version: string): string => t('version', { value: version });

const resetItem = (rect: Rect, enabled: boolean): MenuItem => {
  const { event, ...item } = buttonItem('reset', rect, { type: 'askReset' }, [
    withinCentre(t('resetProgress'), RESET_SIZE, rect),
  ]);
  return enabled ? { ...item, event, look: 'danger' } : { ...item, look: 'faded' };
};

export interface AudioSettings {
  readonly sound: boolean;
  readonly vibration: boolean;
}

const audioRows = (layout: SettingsLayout, audio: AudioSettings | undefined, size?: number): MenuItem[] => {
  const { sound, vibration } = layout;
  if (!audio || !sound || !vibration) return [];
  return [
    ...rowItems(
      'sound',
      sound,
      t('sound'),
      { kind: 'toggle', on: audio.sound },
      { type: 'toggle', setting: 'sound' },
      size,
    ),
    ...rowItems(
      'vibration',
      vibration,
      t('vibration'),
      { kind: 'toggle', on: audio.vibration },
      { type: 'toggle', setting: 'vibration' },
      size,
    ),
  ];
};

export const settingsView = (
  screen: Size,
  safe: Insets,
  version: string,
  canReset: boolean,
  audio?: AudioSettings,
): MenuLayer => {
  const layout = settingsLayout(screen, safe, audio !== undefined);
  const languages = {
    kind: 'choice',
    options: LOCALES.map((locale) => ({ label: locale.toUpperCase(), event: { type: 'language', locale } as const })),
    selected: LOCALES.indexOf(getLocale()),
  } as const;
  const label = layout.compact && layout.narrow ? COMPACT_LABEL : undefined;
  const layer = screenLayer(layout.header, t('settings'), [
    panelItem(layout.panel),
    ...rowItems('language', layout.language, t('language'), languages),
    ...audioRows(layout, audio, label),
    ...rowItems('about', layout.about, t('about'), { kind: 'link' }, { type: 'about' }, label),
    ...rowItems('adults', layout.adults, t('adults'), { kind: 'gate' }, { type: 'gate' }, label),
    resetItem(layout.reset, canReset),
  ]);
  return { ...layer, texts: [withinCentre(versionText(version), VERSION_SIZE, layout.version, PALETTE.muted)] };
};

export const resetDialog = (screen: Size, safe: Insets, stars: number): MenuLayer => {
  const { card, title, body, buttons } = confirmLayout(screen, safe);
  return {
    dialog: card,
    items: buttons.map(({ id, ...rect }) => {
      const resets = id === 'confirm';
      return {
        ...buttonItem(`reset:${id}`, rect, { type: resets ? 'reset' : 'back' }, [
          withinCentre(t(resets ? 'reset' : 'cancel'), TEXT_SIZE.label, rect, resets ? PALETTE.ink : PALETTE.goIcon),
        ]),
        look: resets ? 'danger' : 'selected',
      };
    }),
    texts: [
      centred(t('resetPrompt'), TEXT_SIZE.heading, card, title),
      centred(t('resetLoss', { n: stars }), TEXT_SIZE.note, card, body, PALETTE.muted),
    ],
    icons: [],
  };
};

export const aboutView = (screen: Size, safe: Insets, version: string): MenuLayer => {
  const { header, panel, narrow, brand, rows } = aboutLayout(screen, safe);
  const spec = BRAND[narrow ? 'narrow' : 'roomy'];
  const k = brand.height / spec.height;
  const middle = brand.x + brand.width / 2;
  const iconSize = spec.iconSize * k;
  const line = (text: string, { y, size, lines }: BrandLine, colour: number): MenuLayer['texts'][number] => {
    const at = { x: middle, y: brand.y + y * k };
    return centred(text, size, rowBox(brand.x, brand.width, at.y, size, lines), at, colour, lines);
  };
  const label = narrow ? NARROW_LABEL : undefined;
  const row = (i: number): Rect => rows[i] ?? panel;
  const layer = screenLayer(header, t('about'), [
    {
      ...panelItem(panel),
      appIcon: { x: middle - iconSize / 2, y: brand.y + spec.icon * k, width: iconSize, height: iconSize },
    },
    ...rowItems('noAds', row(0), t('noAds'), { kind: 'check' }, undefined, label),
    ...rowItems('offline', row(1), t('offline'), { kind: 'check' }, undefined, label),
    ...rowItems('privacy', row(2), t('privacy'), { kind: 'link' }, { type: 'page', page: 'privacy' }, label),
    ...rowItems('licences', row(3), t('licences'), { kind: 'link' }, { type: 'page', page: 'licences' }, label),
  ]);
  return {
    ...layer,
    texts: [
      line(t('appName'), spec.name, PALETTE.ink),
      line(versionText(version), spec.version, PALETTE.muted),
      line(t('tagline'), spec.tagline, PALETTE.tagline),
      line(t('copyright'), spec.copyright, PALETTE.muted),
    ],
  };
};

export const pageView = (
  screen: Size,
  safe: Insets,
  title: 'privacy' | 'licences',
): { readonly layer: MenuLayer; readonly page: Rect } => {
  const { header, panel, page } = pageLayout(screen, safe);
  return { layer: screenLayer(header, t(title), [panelItem(panel)]), page };
};

const ADDRESS_SIZE = 13;
const LABEL_LIFT = 9;
const ADDRESS_DROP = 12;

// a row with the address it opens written under the label, so it can be read when no browser answers
const linkRow = (link: ExternalLink, rect: Rect, label: string): MenuItem[] => {
  const [row] = rowItems(link, rect, label, { kind: 'link' }, { type: 'open', link });
  const [name] = row?.texts ?? [];
  if (!row || !name) return [];
  const address = leftAligned(
    EXTERNAL_LINKS[link].label,
    ADDRESS_SIZE,
    { ...rect, width: rect.width - ROW.control - 2 * ROW.chevron },
    ROW.inset + 2,
    PALETTE.muted,
  );
  return [
    {
      ...row,
      texts: [
        { ...name, at: { x: name.at.x, y: name.at.y - LABEL_LIFT } },
        { ...address, at: { x: address.at.x, y: address.at.y + ADDRESS_DROP } },
      ],
    },
  ];
};

export const adultsView = (screen: Size, safe: Insets): MenuLayer => {
  const { header, panel, rows } = adultsLayout(screen, safe);
  const [keys = panel, contact = panel, privacy = panel] = rows;
  return screenLayer(header, t('adults'), [
    panelItem(panel),
    ...rowItems('keys', keys, t('keys'), { kind: 'link' }, { type: 'keys' }),
    ...linkRow('contact', contact, t('contact')),
    ...linkRow('privacy', privacy, t('privacyOnline')),
  ]);
};

const GATE_TEXT = { title: TEXT_SIZE.heading, prompt: TEXT_SIZE.note, digit: 26, key: 20 } as const;

export const gateDialog = (screen: Size, safe: Insets, digits: string): MenuLayer => {
  const { card, lock, title, close, prompt, fields, keys } = gateLayout(screen, safe);
  const complete = digits.length === YEAR_DIGITS;
  const fieldItems = fields.map((rect, i): MenuItem => {
    const digit = digits[i];
    return {
      id: `year:${String(i)}`,
      rect,
      look: i === digits.length ? 'worn' : 'segment',
      texts: digit === undefined ? [] : [withinCentre(digit, GATE_TEXT.digit, rect)],
      icons: [],
    };
  });
  const keyItems = keys.map(({ id, rect }): MenuItem => {
    if (id === 'erase') {
      return buttonItem(`key:${id}`, rect, { type: 'erase' }, [], [{ kind: 'erase', at: centre(rect) }]);
    }
    if (id === 'ok') {
      const text = withinCentre('OK', GATE_TEXT.key, rect, complete ? PALETTE.goIcon : PALETTE.muted);
      return complete
        ? { ...buttonItem('key:ok', rect, { type: 'submit' }, [text]), look: 'selected' }
        : { id: 'key:ok', rect, look: 'off', texts: [text], icons: [] };
    }
    return buttonItem(`key:${id}`, rect, { type: 'digit', digit: id }, [withinCentre(id, GATE_TEXT.key, rect)]);
  });
  return {
    dialog: card,
    items: [
      buttonItem('close', close, { type: 'back' }, [], [{ kind: 'close', at: centre(close) }]),
      ...fieldItems,
      ...keyItems,
    ],
    texts: [
      centred(t('adults'), GATE_TEXT.title, card, title),
      centred(t('gatePrompt'), GATE_TEXT.prompt, card, prompt, PALETTE.muted),
    ],
    icons: [{ kind: 'lock', at: lock, scale: 1 }],
  };
};
