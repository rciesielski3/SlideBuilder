import { describe, expect, it } from 'vitest';
import { freshProgress, type WorldDef } from '../core';
import { TEASER } from '../content/teaser';
import { TEST_WORLD } from './testFixtures';
import { cardLayout, confirmLayout } from './utils/layout';
import { HOME } from './utils/menuFlow';
import type { MenuLayer } from './ui/types';
import { layerIcons, layerTexts, menuView } from './utils/menuView';

// explicit numbers, so a change to the shared screen templates cannot move a screen unnoticed
const PINNED: Readonly<Record<string, readonly string[]>> = {
  '640 home': [
    'item play selected 33.6,200.64 208x80',
    'item look button 512,8 52x52',
    'item settings button 576,8 52x52',
    'text SLIDE @30.4,90.56 o0 size56 wrap- lines1',
    'text BUILDER @33.68,137.46 o0 size47 wrap- lines1',
    'text Graj @160.48,240.64 o0.5 size32 wrap105.83999999999997 lines1',
    'icon play @89.76,240.64',
    'icon shirt @538,34',
    'icon gear @602,34',
  ],
  '640 worldMap': [
    'item back button 8,8 48x48',
    'item title pill 64,12 106x40',
    'item total pill 520,12 112x40',
    'item world:tw card 8,74 197.33x222 bar 24,277 165.33x10',
    'item world:w2 locked 221.33,74 197.33x222 bar 237.33,277 165.33x10',
    'item soon soon 434.67,74 197.33x222',
    'text Światy @117,32 o0.5 size18 wrap82 lines1',
    'text 0 @560,32 o0 size18 wrap- lines1',
    'text tw @24,235 o0 size20 wrap157.33333333333334 lines1',
    'text 0/9 @50,260 o0 size15 wrap157.33333333333334 lines1',
    'text Park @237.33,235 o0 size20 wrap157.33333333333334 lines1',
    'text 0/5 @263.33,260 o0 size15 wrap157.33333333333334 lines1',
    'text ? @533.33,150 o0.5 size56 wrap153.33333333333334 lines1',
    'text Nowy świat @450.67,235 o0 size20 wrap157.33333333333334 lines1',
    'text Wkrótce @450.67,266 o0 size15 wrap157.33333333333334 lines1',
    'icon dot @208.33,185',
    'icon dot @218.33,185',
    'icon dot @421.67,185',
    'icon dot @431.67,185',
    'icon back @32,32',
    'icon star @540,32',
    'icon star @32,260',
    'icon lock @320,150',
    'icon star @245.33,260',
  ],
  '640 levelSelect': [
    'item back button 8,8 48x48',
    'item title pill 64,12 62x40',
    'item total pill 520,12 112x40',
    'item level:0 selected 110,74 128x124',
    'item level:1 locked 256,74 128x124',
    'item level:2 locked 402,74 128x124',
    'text tw @95,32 o0.5 size18 wrap38 lines1',
    'text 0/9 @560,32 o0 size18 wrap- lines1',
    'text 1 @174,128.56 o0.5 size42 wrap104 lines1',
    'text 2 @320,128.56 o0.5 size42 wrap104 lines1',
    'text 3 @466,128.56 o0.5 size42 wrap104 lines1',
    'icon back @32,32',
    'icon star @540,32',
    'icon star @144.1,170.1',
    'icon star @174,170.1',
    'icon star @203.9,170.1',
    'icon lock @320,171.56',
    'icon lock @466,171.56',
  ],
  '640 confirm': [
    'card 100,77 440x206',
    'title 320,117',
    'body 320,155',
    'confirm 116,199 196x60',
    'cancel 328,199 196x60',
  ],
  '640 result': [
    'card 20,22 600x316',
    'levels 36,254 178.67x60',
    'build 230.67,254 178.67x60',
    'next 425.33,254 178.67x60',
    'title 154,52',
    'score 154,180 50',
    'star 86,112 r27',
    'star 154,104 r35',
    'star 222,112 r27',
    'row 288,40 316x54 mark 580,67',
    'row 288,102 316x54 mark 580,129',
    'row 288,164 316x54 mark 580,191',
  ],
  '844 home': [
    'item play selected 81.76,220 232x80',
    'item look button 716,24 52x52',
    'item settings button 780,24 52x52',
    'text SLIDE @77.54,108 o0 size74 wrap- lines1',
    'text BUILDER @81.86,169.85 o0 size62 wrap- lines1',
    'text Graj @223.28,260 o0.5 size32 wrap123.36000000000001 lines1',
    'icon play @144.4,260',
    'icon shirt @742,50',
    'icon gear @806,50',
  ],
  '844 worldMap': [
    'item back button 48,24 48x48',
    'item title pill 104,28 106x40',
    'item total pill 724,28 112x40',
    'item world:tw card 52,90 236x236 bar 68,294 204x10',
    'item world:w2 locked 304,90 236x236 bar 320,294 204x10',
    'item soon soon 556,90 236x236',
    'text Światy @157,48 o0.5 size18 wrap82 lines1',
    'text 0 @764,48 o0 size18 wrap- lines1',
    'text tw @68,276 o0 size20 wrap120 lines1',
    'text 0/9 @234,276 o0 size15 wrap60 lines1',
    'text Park @320,276 o0 size20 wrap120 lines1',
    'text 0/5 @486,276 o0 size15 wrap60 lines1',
    'text ? @674,177 o0.5 size56 wrap192 lines1',
    'text Nowy świat @572,276 o0 size20 wrap196 lines1',
    'text Wkrótce @572,304 o0 size15 wrap196 lines1',
    'icon dot @291,208',
    'icon dot @301,208',
    'icon dot @543,208',
    'icon dot @553,208',
    'icon back @72,48',
    'icon star @744,48',
    'icon star @216,276',
    'icon lock @422,177',
    'icon star @468,276',
  ],
  '844 levelSelect': [
    'item back button 48,24 48x48',
    'item title pill 104,28 62x40',
    'item total pill 724,28 112x40',
    'item level:0 selected 212,90 128x124',
    'item level:1 locked 358,90 128x124',
    'item level:2 locked 504,90 128x124',
    'text tw @135,48 o0.5 size18 wrap38 lines1',
    'text 0/9 @764,48 o0 size18 wrap- lines1',
    'text 1 @276,144.56 o0.5 size42 wrap104 lines1',
    'text 2 @422,144.56 o0.5 size42 wrap104 lines1',
    'text 3 @568,144.56 o0.5 size42 wrap104 lines1',
    'icon back @72,48',
    'icon star @744,48',
    'icon star @246.1,186.1',
    'icon star @276,186.1',
    'icon star @305.9,186.1',
    'icon lock @422,187.56',
    'icon lock @568,187.56',
  ],
  '844 confirm': [
    'card 222,96 440x206',
    'title 442,136',
    'body 442,174',
    'confirm 238,218 196x60',
    'cancel 450,218 196x60',
  ],
  '844 result': [
    'card 142,41 600x316',
    'levels 158,273 178.67x60',
    'build 352.67,273 178.67x60',
    'next 547.33,273 178.67x60',
    'title 276,71',
    'score 276,199 50',
    'star 208,131 r27',
    'star 276,123 r35',
    'star 344,131 r27',
    'row 410,59 316x54 mark 702,86',
    'row 410,121 316x54 mark 702,148',
    'row 410,183 316x54 mark 702,210',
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
    menuView(state, worlds, freshProgress(), size, safe, TEASER);
  const pinned = (key: string): readonly string[] => PINNED[`${name} ${key}`] ?? [];

  it('keeps the home screen where it was', () => {
    expect(layerLines(view(HOME).base)).toEqual(pinned('home'));
  });

  it('keeps the world map where it was', () => {
    expect(layerLines(view({ screen: 'worldMap', page: 0 }).base)).toEqual(pinned('worldMap'));
  });

  it('keeps the level select where it was', () => {
    expect(layerLines(view({ screen: 'levelSelect', worldId: 'tw' }).base)).toEqual(pinned('levelSelect'));
  });

  it('keeps the clear confirmation where it was', () => {
    const { card, title, body, buttons } = confirmLayout(size, safe);
    expect([
      `card ${rect(card)}`,
      `title ${round(title.x)},${round(title.y)}`,
      `body ${round(body.x)},${round(body.y)}`,
      ...buttons.map((b) => `${b.id} ${rect(b)}`),
    ]).toEqual(pinned('confirm'));
  });

  it('keeps the result card where it was', () => {
    const { card, buttons, title, score, scoreSize, stars, rows } = cardLayout(size, safe);
    expect([
      `card ${rect(card)}`,
      ...buttons.map((b) => `${b.id} ${rect(b)}`),
      `title ${round(title.x)},${round(title.y)}`,
      `score ${round(score.x)},${round(score.y)} ${String(scoreSize)}`,
      ...stars.map((s) => `star ${round(s.x)},${round(s.y)} r${round(s.radius)}`),
      ...rows.map((row) => `row ${rect(row.rect)} mark ${round(row.mark.x)},${round(row.mark.y)}`),
    ]).toEqual(pinned('result'));
  });
});
