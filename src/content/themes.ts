import themesJson from './themes.json';

export type TreeKind = 'round' | 'pine';

export interface Theme {
  readonly sky: number;
  readonly hills: number;
  readonly ground: number;
  readonly slide: number;
  readonly post: number;
  readonly sun: number;
  readonly pit: number;
  readonly trees: TreeKind;
  readonly snow: boolean;
}

const HEX = /^#[0-9a-f]{6}$/i;

const colour = (id: string, field: string, value: unknown): number => {
  if (typeof value !== 'string' || !HEX.test(value)) throw new Error(`theme ${id}: ${field} must be #rrggbb`);
  return Number.parseInt(value.slice(1), 16);
};

const record = (id: string, value: unknown): Readonly<Record<string, unknown>> => {
  if (typeof value !== 'object' || value === null) throw new Error(`theme ${id}: must be an object`);
  return Object.fromEntries(Object.entries(value));
};

export const parseTheme = (id: string, json: unknown): Theme => {
  const o = record(id, json);
  const { trees, snow } = o;
  if (trees !== 'round' && trees !== 'pine') throw new Error(`theme ${id}: trees must be round or pine`);
  if (typeof snow !== 'boolean') throw new Error(`theme ${id}: snow must be a boolean`);
  const c = (field: string): number => colour(id, field, o[field]);
  return {
    sky: c('sky'),
    hills: c('hills'),
    ground: c('ground'),
    slide: c('slide'),
    post: c('post'),
    sun: c('sun'),
    pit: c('pit'),
    trees,
    snow,
  };
};

export const parseThemes = (json: unknown): ReadonlyMap<string, Theme> =>
  new Map(Object.entries(record('file', json)).map(([id, value]) => [id, parseTheme(id, value)]));

const THEMES = parseThemes(themesJson);

export const themeOf = (id: string): Theme => {
  const theme = THEMES.get(id);
  if (!theme) throw new Error(`unknown theme ${id}`);
  return theme;
};
