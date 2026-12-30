import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import pkg from '../package.json';

const read = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const NOTES_LIMIT = 500;
const BULLETS = 4;
const FIRST_VERSION_CODE_WITH_SOUND = 12;

describe('release', () => {
  it('raises the versionCode of the store build above the one without sound and vibration', () => {
    const code = /^\s*versionCode\s+(\d+)\s*$/m.exec(read('android/app/build.gradle'));
    expect(Number(code?.[1])).toBeGreaterThanOrEqual(FIRST_VERSION_CODE_WITH_SOUND);
  });

  it.each(['pl-PL', 'en-US'])('has %s release notes of four bullets within the store limit', (locale) => {
    const text = read(`release-notes/${pkg.version}/whatsnew-${locale}`).trim();
    const lines = text.split('\n');
    expect(text.length).toBeLessThanOrEqual(NOTES_LIMIT);
    expect(lines).toHaveLength(BULLETS);
    for (const line of lines) expect(line).toMatch(/^• \S.*\S$/);
    expect(text).not.toContain('\r');
    expect(text.normalize('NFC')).toBe(text);
  });
});
