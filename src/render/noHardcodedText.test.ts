import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { LEVEL_NAMES, REWARD_NAMES, WORLD_NAMES } from '../content/names';
import { FONT_SAMPLE } from './utils/fonts';
import { TEST_STRING } from './theme';
import { templateTexts, UI_STRINGS } from './uiStrings';

const WORDS = /\p{L}{2,}\s+\p{L}{2,}/u;
const DIACRITICS = /[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/;

const KNOWN = new Set(
  [
    ...Object.values(UI_STRINGS).flatMap((entry) => [...templateTexts(entry.pl), ...templateTexts(entry.en)]),
    ...[WORLD_NAMES, LEVEL_NAMES, REWARD_NAMES].flatMap((names) =>
      Object.values(names).flatMap((name) => [name.pl, name.en]),
    ),
  ].filter((text) => text.length > 2),
);

const isPlayerFacing = (text: string): boolean => DIACRITICS.test(text) || WORDS.test(text) || KNOWN.has(text.trim());

const FONT_SPEC = /^(bold )?\d+px |^Nunito, /;

const isDeveloperText = (node: ts.Node): boolean =>
  ts.isImportDeclaration(node) ||
  ts.isExportDeclaration(node) ||
  (ts.isNewExpression(node) && node.expression.getText() === 'Error') ||
  (ts.isCallExpression(node) && node.expression.getText().startsWith('console.'));

const strayTexts = (source: string): string[] => {
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if (isDeveloperText(node)) return;
    if (
      ts.isStringLiteralLike(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    ) {
      if (
        isPlayerFacing(node.text) &&
        !FONT_SPEC.test(node.text) &&
        node.text !== FONT_SAMPLE &&
        node.text !== TEST_STRING
      )
        found.push(node.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile('scan.ts', source, ts.ScriptTarget.Latest, true));
  return found;
};

const sources = import.meta.glob<string>(['../main.ts', './**/*.ts', '!./**/*.test.ts', '!./uiStrings.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

describe('hardcoded text scanner', () => {
  it.each([
    ['a Polish word with diacritics', "const a = 'Łódź';", ['Łódź']],
    ['a Polish phrase without diacritics', "label('Nowa gra')", ['Nowa gra']],
    ['an English phrase', 'add.text(0, 0, "Press start")', ['Press start']],
    ['a single English UI word from the table', "setText('Play')", ['Play']],
    ['a single Polish UI word from the table', "setText('Graj')", ['Graj']],
    ['a world name', "const n = 'Park';", ['Park']],
    ['a template literal head', 'const a = `Zdobądź ${n}`;', ['Zdobądź ']],
    ['a template literal without substitutions', 'const a = `Press start`;', ['Press start']],
  ])('flags %s', (_, source, expected) => {
    expect(strayTexts(source)).toEqual(expected);
  });

  it.each([
    ['ids and keys', "const a = { kind: 'lock', id: 'w1-l01' };"],
    ['css values', "const c = '#ff00aa'; const f = 'bold 18px Nunito';"],
    ['console messages', "console.error('ragdoll worker failed', e);"],
    ['imports', "import x from './strings'; export * from './other';"],
    ['developer error messages', "throw new Error('Ragdoll worker failed');"],
    ['empty text', "setText('')"],
  ])('ignores %s', (_, source) => {
    expect(strayTexts(source)).toEqual([]);
  });
});

describe('player-facing text in the app', () => {
  it('scans the render sources and main', () => {
    expect(Object.keys(sources)).toEqual(
      expect.arrayContaining(['../main.ts', './strings.ts', './scenes/MenuScene.ts']),
    );
  });

  it.each(Object.entries(sources))('%s has no hardcoded player-facing text', (_, source) => {
    expect(strayTexts(source)).toEqual([]);
  });
});
