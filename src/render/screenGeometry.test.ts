import { describe, expect, it } from 'vitest';
import { freshProgress, type WorldDef } from '../core';
import { TEST_WORLD } from './testFixtures';
import { cardLayout, confirmLayout } from './utils/layout';
import { HOME } from './utils/menuFlow';
import type { MenuLayer } from './ui/types';
import { layerIcons, layerTexts, menuView } from './utils/menuView';

// explicit numbers, so a change to the shared screen templates cannot move a screen unnoticed
const PINNED: Readonly<Record<string, readonly string[]>> = {
  '640 home': [
    'item play button 200,214.4 240x64',
    'item settings button 584,8 48x48',
    'text Slide Builder @320,135.2 o0.5 size56 wrap600 lines1',
    'text Graj @320,246.4 o0.5 size22 wrap216 lines1',
    'icon gear @608,32',
  ],
  '640 settings': [
    'card 92,80 456x200',
    'item close button 108,200 424x64',
    'text Ustawienia @320,120 o0.5 size22 wrap432 lines1',
    'text Wkrótce @320,168 o0.5 size18 wrap432 lines1',
    'text OK @320,232 o0.5 size22 wrap400 lines1',
  ],
  '640 worldMap': [
    'item back button 8,8 48x48',
    'item world:tw card 8,72 202.67x200 bar 24,244 170.67x12',
    'item world:w2 locked 218.67,72 202.67x200 bar 234.67,244 170.67x12',
    'item soon soon 429.33,72 202.67x200',
    'text Światy @264,32 o0.5 size22 wrap376 lines1',
    'text 0 @620,32 o1 size18 wrap- lines1',
    'text tw @109.33,122 o0.5 size15 wrap178.66666666666666 lines2',
    'text 0/9 @99.33,208 o0 size18 wrap178.66666666666666 lines1',
    'text Park @320,122 o0.5 size15 wrap178.66666666666666 lines2',
    'text 0/5 @310,208 o0 size18 wrap178.66666666666666 lines1',
    'text Wkrótce @530.67,172 o0.5 size18 wrap178.66666666666666 lines2',
    'icon star @492,32',
    'icon back @32,32',
    'icon star @79.33,208',
    'icon lock @320,172',
    'icon star @290,208',
  ],
  '640 levelSelect': [
    'item back button 8,8 48x48',
    'item level:0 card 134.4,72 118.4x140',
    'item level:1 locked 260.8,72 118.4x140',
    'item level:2 locked 387.2,72 118.4x140',
    'text tw @264,32 o0.5 size22 wrap376 lines1',
    'text 0/9 @620,32 o1 size18 wrap- lines1',
    'text 1 @193.6,114 o0.5 size22 wrap94.4 lines1',
    'text 2 @320,114 o0.5 size22 wrap94.4 lines1',
    'text 3 @446.4,114 o0.5 size22 wrap94.4 lines1',
    'icon star @492,32',
    'icon back @32,32',
    'icon star @161.6,170',
    'icon star @193.6,170',
    'icon star @225.6,170',
    'icon lock @320,170',
    'icon lock @446.4,170',
  ],
  '640 confirm': ['card 92,92 456x176', 'prompt 320,136', 'cancel 108,188 208x64', 'confirm 324,188 208x64'],
  '640 result': [
    'card 92,40 456x280',
    'levels 108,240 136x64',
    'build 252,240 136x64',
    'next 396,240 136x64',
    'outcome 320,68',
    'score 320,148',
    'star 272,110',
    'star 320,110',
    'star 368,110',
    'check 132,184 148',
    'check 132,205 148',
    'check 132,226 148',
  ],
  '844 home': [
    'item play button 322,234 240x64',
    'item settings button 788,24 48x48',
    'text Slide Builder @442,153 o0.5 size56 wrap764 lines1',
    'text Graj @442,266 o0.5 size22 wrap216 lines1',
    'icon gear @812,48',
  ],
  '844 settings': [
    'card 214,99 456x200',
    'item close button 230,219 424x64',
    'text Ustawienia @442,139 o0.5 size22 wrap432 lines1',
    'text Wkrótce @442,187 o0.5 size18 wrap432 lines1',
    'text OK @442,251 o0.5 size22 wrap400 lines1',
  ],
  '844 worldMap': [
    'item back button 48,24 48x48',
    'item world:tw card 104,88 220x200 bar 120,260 188x12',
    'item world:w2 locked 332,88 220x200 bar 348,260 188x12',
    'item soon soon 560,88 220x200',
    'text Światy @386,48 o0.5 size22 wrap540 lines1',
    'text 0 @824,48 o1 size18 wrap- lines1',
    'text tw @214,138 o0.5 size15 wrap196 lines2',
    'text 0/9 @204,224 o0 size18 wrap196 lines1',
    'text Park @442,138 o0.5 size15 wrap196 lines2',
    'text 0/5 @432,224 o0 size18 wrap196 lines1',
    'text Wkrótce @670,188 o0.5 size18 wrap196 lines2',
    'icon star @696,48',
    'icon back @72,48',
    'icon star @184,224',
    'icon lock @442,188',
    'icon star @412,224',
  ],
  '844 levelSelect': [
    'item back button 48,24 48x48',
    'item level:0 card 207.2,88 151.2x140',
    'item level:1 locked 366.4,88 151.2x140',
    'item level:2 locked 525.6,88 151.2x140',
    'text tw @386,48 o0.5 size22 wrap540 lines1',
    'text 0/9 @824,48 o1 size18 wrap- lines1',
    'text 1 @282.8,130 o0.5 size22 wrap127.19999999999999 lines1',
    'text 2 @442,130 o0.5 size22 wrap127.19999999999999 lines1',
    'text 3 @601.2,130 o0.5 size22 wrap127.19999999999999 lines1',
    'icon star @696,48',
    'icon back @72,48',
    'icon star @250.8,186',
    'icon star @282.8,186',
    'icon star @314.8,186',
    'icon lock @442,186',
    'icon lock @601.2,186',
  ],
  '844 confirm': ['card 214,111 456x176', 'prompt 442,155', 'cancel 230,207 208x64', 'confirm 446,207 208x64'],
  '844 result': [
    'card 214,59 456x280',
    'levels 230,259 136x64',
    'build 374,259 136x64',
    'next 518,259 136x64',
    'outcome 442,87',
    'score 442,167',
    'star 394,129',
    'star 442,129',
    'star 490,129',
    'check 254,203 270',
    'check 254,224 270',
    'check 254,245 270',
  ],
};

const world2: WorldDef = {
  ...TEST_WORLD,
  id: 'w2',
  order: 2,
  name: 'Drugi',
  levels: TEST_WORLD.levels.map((level) => ({ ...level, id: `w2-${level.id}` })),
  unlock: { minStars: 5 },
};
const worlds = [TEST_WORLD, world2];

const round = (value: number): string => String(Math.round(value * 100) / 100);
const rect = (b: { x: number; y: number; width: number; height: number }): string =>
  `${round(b.x)},${round(b.y)} ${round(b.width)}x${round(b.height)}`;

const layerLines = (layer: MenuLayer): string[] => [
  ...(layer.card ? [`card ${rect(layer.card)}`] : []),
  ...layer.items.map((i) => `item ${i.id} ${i.look} ${rect(i.rect)}${i.bar ? ` bar ${rect(i.bar.rect)}` : ''}`),
  ...layerTexts(layer).map(
    (t) =>
      `text ${t.text} @${round(t.at.x)},${round(t.at.y)} o${String(t.originX)} size${String(t.size)} wrap${String(t.wrapWidth ?? '-')} lines${String(t.maxLines)}`,
  ),
  ...layerIcons(layer).map((i) => `icon ${i.kind} @${round(i.at.x)},${round(i.at.y)}`),
];

const SCREENS = [
  { name: '640', size: { width: 640, height: 360 }, safe: { top: 0, right: 0, bottom: 0, left: 0 } },
  { name: '844', size: { width: 844, height: 390 }, safe: { top: 24, right: 0, bottom: 16, left: 48 } },
] as const;

describe.each(SCREENS)('screen geometry on $name dp', ({ name, size, safe }) => {
  const view = (state: Parameters<typeof menuView>[0]): ReturnType<typeof menuView> =>
    menuView(state, worlds, freshProgress(), size, safe);
  const pinned = (key: string): readonly string[] => PINNED[`${name} ${key}`] ?? [];

  it('keeps the home screen where it was', () => {
    expect(layerLines(view(HOME).base)).toEqual(pinned('home'));
  });

  it('keeps the settings window where it was', () => {
    expect(
      layerLines(view({ screen: 'home', settingsOpen: true }).overlay ?? { items: [], texts: [], icons: [] }),
    ).toEqual(pinned('settings'));
  });

  it('keeps the world map where it was', () => {
    expect(layerLines(view({ screen: 'worldMap' }).base)).toEqual(pinned('worldMap'));
  });

  it('keeps the level select where it was', () => {
    expect(layerLines(view({ screen: 'levelSelect', worldId: 'tw' }).base)).toEqual(pinned('levelSelect'));
  });

  it('keeps the clear confirmation where it was', () => {
    const { card, prompt, buttons } = confirmLayout(size, safe);
    expect([
      `card ${rect(card)}`,
      `prompt ${round(prompt.x)},${round(prompt.y)}`,
      ...buttons.map((b) => `${b.id} ${rect(b)}`),
    ]).toEqual(pinned('confirm'));
  });

  it('keeps the result card where it was', () => {
    const { card, buttons, outcome, score, stars, checklist } = cardLayout(size, safe);
    expect([
      `card ${rect(card)}`,
      ...buttons.map((b) => `${b.id} ${rect(b)}`),
      `outcome ${round(outcome.x)},${round(outcome.y)}`,
      `score ${round(score.x)},${round(score.y)}`,
      ...stars.map((s) => `star ${round(s.x)},${round(s.y)}`),
      ...checklist.map((row) => `check ${round(row.mark.x)},${round(row.mark.y)} ${round(row.text.x)}`),
    ]).toEqual(pinned('result'));
  });
});
