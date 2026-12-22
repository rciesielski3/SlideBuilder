import { describe, expect, it } from 'vitest';
import { STRINGS } from './strings';

const sources = import.meta.glob<string>(['./**/*.ts', '!./**/*.test.ts', '!./strings.ts', '../main.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

const flatten = (value: object | string): string[] =>
  typeof value === 'string' ? [value] : Object.values(value as Record<string, string>).flatMap(flatten);

const LITERALS = [/[ąćęłńóśźż]/i, /(?:setText|add\.text)\([^)]*(['"`])(?:(?!\1).)+\1/];

const strayText = (source: string): string[] =>
  source
    .split('\n')
    .filter(
      (line) =>
        LITERALS.some((pattern) => pattern.test(line)) ||
        flatten(STRINGS).some((text) => [`'${text}'`, `"${text}"`, `\`${text}\``].some((q) => line.includes(q))),
    );

describe('player-facing strings', () => {
  it('scans the render code and the entry point', () => {
    expect(Object.keys(sources)).toEqual(
      expect.arrayContaining(['./hudTexts.ts', './scenes/RideScene.ts', './utils/hud.ts', '../main.ts']),
    );
    expect(Object.keys(sources)).not.toContain('./strings.ts');
  });

  it.each(["emit('Naciśnij')", "label.setText('Play')", "add.text(0, 0, 'Play')", "const label = 'Popraw tor';"])(
    'catches %s',
    (line) => {
      expect(strayText(line)).toEqual([line]);
    },
  );

  it('all live in strings.ts', () => {
    const offenders = Object.entries(sources).flatMap(([file, source]) =>
      strayText(source).map((line) => `${file}: ${line.trim()}`),
    );
    expect(offenders).toEqual([]);
  });
});
