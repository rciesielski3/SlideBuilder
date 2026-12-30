/// <reference types="node" />
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SOUND_EVENTS, SOUND_MANIFEST, SOUND_URLS, type SoundEntry } from './sounds';

const AUDIO_DIR = new URL('../render/assets/audio/', import.meta.url);
const MAX_TOTAL_BYTES = 1024 * 1024;
// Own work and public-domain dedications only; anything else needs a deliberate addition here.
const ALLOWED_LICENCES = ['CC0 1.0', 'own work'];
const isAllowed = (licence: string): boolean => ALLOWED_LICENCES.includes(licence) && !licence.includes('NC');
const isThirdParty = (entry: SoundEntry): boolean => entry.retrieved !== undefined;
const isCredited = (entry: SoundEntry): boolean =>
  isAllowed(entry.licence) && (!isThirdParty(entry) || /^https?:\/\/\S+$/.test(entry.source));
const filesOnDisk = (): string[] => readdirSync(AUDIO_DIR);
const bytesOf = (name: string): Buffer => readFileSync(new URL(name, AUDIO_DIR));

const pcmSamples = (wav: Buffer): { samples: Int16Array; channels: number; bits: number } => {
  let offset = 12;
  let channels = 0;
  let bits = 0;
  while (offset + 8 <= wav.length) {
    const id = wav.toString('ascii', offset, offset + 4);
    const size = wav.readUInt32LE(offset + 4);
    if (id === 'fmt ') {
      channels = wav.readUInt16LE(offset + 10);
      bits = wav.readUInt16LE(offset + 22);
    }
    if (id === 'data') {
      const data = wav.subarray(offset + 8, offset + 8 + size);
      return { samples: new Int16Array(data.buffer.slice(data.byteOffset, data.byteOffset + size)), channels, bits };
    }
    offset += 8 + size + (size % 2);
  }
  throw new Error('no data chunk');
};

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
    for (const entry of SOUND_MANIFEST) expect(isCredited(entry)).toBe(true);
    expect(isAllowed('CC BY-NC 4.0')).toBe(false);
    expect(isAllowed('CC0 1.0 NC')).toBe(false);
    expect(isAllowed('All rights reserved')).toBe(false);
  });

  it('accepts a third-party file that names its source address, author, licence and retrieval date', () => {
    const kenney: SoundEntry = {
      event: 'tap',
      file: 'tap.mp3',
      gainDb: -3,
      jitter: 0,
      loop: false,
      source: 'https://kenney.nl/assets/interface-sounds',
      author: 'Kenney (kenney.nl)',
      licence: 'CC0 1.0',
      retrieved: '2026-12-30',
    };
    expect(isCredited(kenney)).toBe(true);
    expect(isCredited({ ...kenney, licence: 'CC BY-NC 4.0' })).toBe(false);
    expect(isCredited({ ...kenney, source: 'kenney pack' })).toBe(false);
  });

  it('keeps loudness and pitch randomisation in sane ranges', () => {
    for (const entry of SOUND_MANIFEST) {
      expect(entry.gainDb).toBeGreaterThanOrEqual(-24);
      expect(entry.gainDb).toBeLessThanOrEqual(12);
      expect(entry.jitter).toBeGreaterThanOrEqual(0);
      expect(entry.jitter).toBeLessThanOrEqual(0.2);
    }
  });

  it('limits simultaneous voices to 1..8, three for the frequent taps and one for start and ride', () => {
    for (const entry of SOUND_MANIFEST) {
      if (entry.voices === undefined) continue;
      expect(Number.isInteger(entry.voices)).toBe(true);
      expect(entry.voices).toBeGreaterThanOrEqual(1);
      expect(entry.voices).toBeLessThanOrEqual(8);
    }
    const voices = (event: string): number | undefined => SOUND_MANIFEST.find((e) => e.event === event)?.voices;
    for (const event of ['tap', 'place', 'undo', 'trash']) expect(voices(event)).toBe(3);
    for (const event of ['start', 'ride']) expect(voices(event)).toBe(1);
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

  it('gives the three stars three different recordings', () => {
    const hashes = ['star1', 'star2', 'star3'].map((event) => {
      const file = SOUND_MANIFEST.find((entry) => entry.event === event)?.file ?? '';
      return createHash('sha256').update(bytesOf(file)).digest('hex');
    });
    expect(new Set(hashes).size).toBe(3);
  });

  describe('ride loop file', () => {
    const wav = (): ReturnType<typeof pcmSamples> => {
      const file = SOUND_MANIFEST.find((entry) => entry.event === 'ride')?.file ?? '';
      expect(file.endsWith('.wav')).toBe(true);
      return pcmSamples(bytesOf(file));
    };

    it('is 16-bit mono PCM, which loops by sample with no encoder padding', () => {
      const { channels, bits, samples } = wav();
      expect({ channels, bits }).toEqual({ channels: 1, bits: 16 });
      expect(samples.length).toBeGreaterThan(0);
    });

    it('has no silence at either end and no jump at the join', () => {
      const { samples } = wav();
      const edge = 20;
      const peak = (part: Int16Array): number => part.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
      expect(peak(samples.subarray(0, edge))).toBeGreaterThan(100);
      expect(peak(samples.subarray(samples.length - edge))).toBeGreaterThan(100);
      let largestStep = 0;
      for (let i = 1; i < samples.length; i += 1) {
        largestStep = Math.max(largestStep, Math.abs((samples[i] ?? 0) - (samples[i - 1] ?? 0)));
      }
      const join = Math.abs((samples[0] ?? 0) - (samples[samples.length - 1] ?? 0));
      expect(join).toBeLessThanOrEqual(largestStep);
    });
  });
});

describe('audio flag outside the source', () => {
  const ROOT = new URL('../../', import.meta.url);
  const workflows = (): string[] =>
    readdirSync(new URL('.github/workflows/', ROOT)).map((name) =>
      readFileSync(new URL(`.github/workflows/${name}`, ROOT), 'utf8'),
    );

  it('is set by no CI workflow', () => {
    expect(workflows().length).toBeGreaterThan(0);
    for (const text of workflows()) expect(text).not.toContain('VITE_AUDIO');
  });

  it('is set by the dev sync script only, not by the release scripts', () => {
    const { scripts } = JSON.parse(readFileSync(new URL('package.json', ROOT), 'utf8')) as {
      scripts: Record<string, string>;
    };
    expect(Object.keys(scripts).filter((name) => scripts[name]?.includes('VITE_AUDIO'))).toEqual(['cap:sync:dev']);
  });
});
