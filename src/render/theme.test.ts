import { describe, expect, it } from 'vitest';
import { css, PALETTE, textStyle } from './theme';

const sources = import.meta.glob<string>(
  ['./**/*.ts', '!./**/*.test.ts', '!./theme.ts', '../main.ts', '../../index.html'],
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
    expect([css(PALETTE.ink), css(0xff)]).toEqual(['#1d3557', '#0000ff']);
  });

  it('gives every text the shared font, bold', () => {
    expect(textStyle(20)).toMatchObject({ fontSize: 20, fontStyle: 'bold', color: css(PALETTE.ink) });
    expect(textStyle(20).fontFamily).toContain('ui-rounded');
  });
});
