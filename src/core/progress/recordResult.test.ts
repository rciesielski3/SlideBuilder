import { describe, expect, it } from 'vitest';
import type { LevelDef } from '../levels';
import { recordResult } from './recordResult';
import { freshProgress, type Progress } from './schema';

const level = (reward?: LevelDef['reward']): LevelDef => ({
  id: 'l1',
  name: 'l1',
  budget: 3,
  stars: [{ type: 'finish' }, { type: 'landOnFeet' }, { type: 'minScore', value: 100 }],
  reference: [],
  ...(reward && { reward }),
});

describe('recordResult', () => {
  it('creates an entry with attempts 1 on the first result', () => {
    const { progress } = recordResult(freshProgress(), level(), 2, 250);
    expect(progress.levels.l1).toEqual({ stars: 2, bestScore: 250, attempts: 1 });
  });

  it('counts a zero-star attempt', () => {
    const { progress } = recordResult(freshProgress(), level(), 0, 0);
    expect(progress.levels.l1).toEqual({ stars: 0, bestScore: 0, attempts: 1 });
  });

  it('never lowers stars or best score but always counts the attempt', () => {
    const first = recordResult(freshProgress(), level(), 3, 500).progress;
    const second = recordResult(first, level(), 1, 100).progress;
    expect(second.levels.l1).toEqual({ stars: 3, bestScore: 500, attempts: 2 });
  });

  it('raises stars and best score on a better result', () => {
    const first = recordResult(freshProgress(), level(), 1, 100).progress;
    expect(recordResult(first, level(), 2, 300).progress.levels.l1).toEqual({
      stars: 2,
      bestScore: 300,
      attempts: 2,
    });
  });

  it('does not mutate the input progress', () => {
    const base = freshProgress();
    recordResult(base, level({ kind: 'skin', id: 'a', when: 'complete' }), 1, 1);
    expect(base).toEqual(freshProgress());
  });

  describe('rewards', () => {
    const complete = level({ kind: 'skin', id: 'czapka', when: 'complete' });
    const three = level({ kind: 'piece', id: 'bump', when: 'threeStars' });

    it('grants a complete reward at one star and not at zero', () => {
      expect(recordResult(freshProgress(), complete, 0, 0).newRewards).toEqual([]);
      const r = recordResult(freshProgress(), complete, 1, 10);
      expect(r.newRewards).toEqual([complete.reward]);
      expect(r.progress.rewards).toEqual(['skin:czapka']);
    });

    it('grants a threeStars reward only at three stars', () => {
      expect(recordResult(freshProgress(), three, 2, 10).newRewards).toEqual([]);
      const r = recordResult(freshProgress(), three, 3, 10);
      expect(r.progress.rewards).toEqual(['piece:bump']);
    });

    it('does not regrant a threeStars reward after a worse later result', () => {
      const earlier = recordResult(freshProgress(), three, 3, 10).progress;
      expect(recordResult(earlier, three, 1, 5).newRewards).toEqual([]);
    });

    it('grants a reward missing from rewards when stars were already stored', () => {
      const stored: Progress = { ...freshProgress(), levels: { l1: { stars: 3, bestScore: 9, attempts: 1 } } };
      const r = recordResult(stored, three, 0, 0);
      expect(r.newRewards).toEqual([three.reward]);
      expect(r.progress.rewards).toEqual(['piece:bump']);
    });

    it('grants a complete reward once, even across later results', () => {
      const first = recordResult(freshProgress(), complete, 1, 10);
      const second = recordResult(first.progress, complete, 3, 99);
      expect(second.newRewards).toEqual([]);
      expect(second.progress.rewards).toEqual(['skin:czapka']);
    });

    it('does nothing for levels without a reward', () => {
      expect(recordResult(freshProgress(), level(), 3, 1).newRewards).toEqual([]);
    });
  });
});
