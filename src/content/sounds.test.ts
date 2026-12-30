/// <reference types="node" />
import { readdirSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SOUND_EVENTS, SOUND_MANIFEST, SOUND_URLS } from './sounds';

const AUDIO_DIR = new URL('../render/assets/audio/', import.meta.url);
const MAX_TOTAL_BYTES = 1024 * 1024;
// Own work and public-domain dedications only; anything else needs a deliberate addition here.
const ALLOWED_LICENCES = ['CC0 1.0', 'own work'];
const isAllowed = (licence: string): boolean => ALLOWED_LICENCES.includes(licence) && !licence.includes('NC');
const filesOnDisk = (): string[] => readdirSync(AUDIO_DIR);

describe('sound manifest', () => {
  it('has exactly one entry for every sound event', () => {
    expect(SOUND_MANIFEST.map((entry) => entry.event).sort()).toEqual([...SOUND_EVENTS].sort());
  });

  it('lists every file in the audio folder and no file that is missing', () => {
    expect(SOUND_MANIFEST.map((entry) => entry.file).sort()).toEqual(filesOnDisk().sort());
  });

  it('gives every file a bundled url', () => {
    for (const entry of SOUND_MANIFEST) expect(SOUND_URLS.get(entry.file)).toBeTruthy();
  });

  it('names source, author, licence and a date for every file', () => {
    for (const entry of SOUND_MANIFEST) {
      expect(entry.source.trim()).not.toBe('');
      expect(entry.author.trim()).not.toBe('');
      expect(entry.licence.trim()).not.toBe('');
      expect((entry.date ?? entry.retrieved ?? '').trim()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it('allows only licences on the allow-list and rejects non-commercial or unknown ones', () => {
    for (const entry of SOUND_MANIFEST) expect(isAllowed(entry.licence)).toBe(true);
    expect(isAllowed('CC BY-NC 4.0')).toBe(false);
    expect(isAllowed('CC0 1.0 NC')).toBe(false);
    expect(isAllowed('All rights reserved')).toBe(false);
  });

  it('keeps loudness and pitch randomisation in sane ranges', () => {
    for (const entry of SOUND_MANIFEST) {
      expect(entry.gainDb).toBeGreaterThanOrEqual(-24);
      expect(entry.gainDb).toBeLessThanOrEqual(12);
      expect(entry.jitter).toBeGreaterThanOrEqual(0);
      expect(entry.jitter).toBeLessThanOrEqual(0.2);
    }
  });

  it('loops only the ride sound', () => {
    expect(SOUND_MANIFEST.filter((entry) => entry.loop).map((entry) => entry.event)).toEqual(['ride']);
  });

  it('gives the three stars three different files', () => {
    const files = SOUND_MANIFEST.filter((entry) => /^star[123]$/.test(entry.event)).map((entry) => entry.file);
    expect(new Set(files).size).toBe(3);
  });

  it('stays within one megabyte in total', () => {
    const total = filesOnDisk().reduce((sum, name) => sum + statSync(new URL(name, AUDIO_DIR)).size, 0);
    expect(total).toBeLessThanOrEqual(MAX_TOTAL_BYTES);
  });
});
