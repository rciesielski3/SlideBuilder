import { describe, expect, it } from 'vitest';
import { css, PALETTE, textStyle } from './theme';

// the colours of the things a rider can wear stay with their drawings in lookArt/
const sources = import.meta.glob<string>(
  ['./**/*.ts', '!./**/*.test.ts', '!./theme.ts', '!./lookArt/**', '../main.ts', '../../index.html'],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  },
);

const LITERALS = [
  /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b/i,
  /\b0x[0-9a-f]+/i,
  /\dpx\b/,
  /fontSize:\s*['"`]?\d/,
  /fontFamily:\s*['"`]/,
  /\brgba?\(/,
  /textStyle\(\s*\d/,
];

// the page needs its colour before any script runs, so it repeats this one theme value
const PAGE_BACKGROUND = `background: ${css(PALETTE.sky)};`;

const strayLiterals = (source: string): string[] =>
  source.split('\n').filter((line) => LITERALS.some((pattern) => pattern.test(line)));

describe('theme', () => {
  it('scans the render code, the entry point and the page', () => {
    expect(Object.keys(sources)).toEqual(
      expect.arrayContaining(['./draw.ts', './drawHud.ts', './scenes/RideScene.ts', '../main.ts', '../../index.html']),
    );
    expect(Object.keys(sources)).not.toContain('./theme.ts');
  });

  it.each([
    "color: '#1d3557'",
    'fill(0x1d3557)',
    "fontSize: '24px'",
    'font: 24px serif',
    'fontSize: 24',
    "fontFamily: 'Arial'",
    "fill: 'rgba(0, 0, 0, 1)'",
    'add.text(0, 0, label, textStyle(20))',
  ])('catches %s', (line) => {
    expect(strayLiterals(line)).toEqual([line]);
  });

  it('is the only place with colour literals, fonts and text sizes', () => {
    const offenders = Object.entries(sources).flatMap(([file, source]) =>
      strayLiterals(file.endsWith('index.html') ? source.replace(PAGE_BACKGROUND, '') : source).map(
        (line) => `${file}: ${line.trim()}`,
      ),
    );
    expect(offenders).toEqual([]);
  });

  it('paints the page in the theme background before the app loads', () => {
    const page = sources['../../index.html'] ?? '';
    expect(page.match(/background:[^;]*;/g)).toEqual([PAGE_BACKGROUND]);
  });

  it('turns palette numbers into CSS colours', () => {
    expect([css(PALETTE.ink), css(0xff)]).toEqual(['#1b2a4a', '#0000ff']);
  });

  it('gives every text the shared font, bold', () => {
    expect(textStyle(20)).toMatchObject({ fontSize: 20, fontStyle: 'bold', color: css(PALETTE.ink) });
    expect(textStyle(20).fontFamily).toContain('ui-rounded');
  });

  it('styles every Text of the render code through textStyle', () => {
    const creators = Object.entries(sources).filter(([, source]) => /\.text\(|setStyle\(/.test(source));
    expect(creators.map(([file]) => file).sort()).toEqual([
      './gauge.ts',
      './hudTexts.ts',
      './rewardDialog.ts',
      './scenes/MenuScene.ts',
    ]);
    for (const [, source] of creators) expect(source).toContain('textStyle(');
  });

  it('measures the line with the tallest descenders and the Polish ogonek letters', () => {
    for (const letter of ['g', 'j', 'p', 'y', '\u0105', '\u0119']) expect(textStyle(20).testString).toContain(letter);
  });

  it('pads the top and the bottom equally, so centred text keeps its place and descenders are not cut', () => {
    const { top, bottom } = textStyle(20).padding;
    expect(bottom).toBeGreaterThan(0);
    expect(top).toBe(bottom);
  });
});

const luminance = (colour: number): number => {
  const channel = (shift: number): number => {
    const value = ((colour >> shift) & 0xff) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0);
};

const contrast = (a: number, b: number): number => {
  const [hi = 0, lo = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe('text contrast', () => {
  it.each([
    ['ink', PALETTE.ink, 'surface', PALETTE.surface],
    ['ink', PALETTE.ink, 'strip', PALETTE.strip],
    ['ink', PALETTE.ink, 'sky', PALETTE.sky],
    ['muted', PALETTE.muted, 'surface', PALETTE.surface],
    ['muted', PALETTE.muted, 'strip', PALETTE.strip],
    ['goIcon', PALETTE.goIcon, 'go', PALETTE.go],
  ])('keeps %s readable on %s', (_a, text, _b, background) => {
    expect(contrast(text, background)).toBeGreaterThanOrEqual(4.5);
  });
});
