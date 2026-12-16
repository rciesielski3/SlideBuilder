import { describe, expect, it, vi } from 'vitest';
import { readSafeArea } from './safeArea';

const fakeDocument = (
  computed: Record<string, string> | undefined,
): { doc: Document; probe: { style: { cssText: string }; remove: () => void } } => {
  const probe = { style: { cssText: '' }, remove: vi.fn() };
  const doc = {
    createElement: (): typeof probe => probe,
    body: { append: vi.fn() },
    defaultView: computed ? { getComputedStyle: (): Record<string, string> => computed } : null,
  };
  return { doc: doc as unknown as Document, probe };
};

describe('readSafeArea', () => {
  it('reads the four insets from a probe and removes it', () => {
    const { doc, probe } = fakeDocument({
      paddingTop: '24px',
      paddingRight: '0px',
      paddingBottom: '16.5px',
      paddingLeft: '48px',
    });
    expect(readSafeArea(doc)).toEqual({ top: 24, right: 0, bottom: 16.5, left: 48 });
    expect(probe.remove).toHaveBeenCalled();
  });

  it('pads the probe with the env() inset of every side', () => {
    const { doc, probe } = fakeDocument({});
    readSafeArea(doc);
    for (const side of ['top', 'right', 'bottom', 'left']) {
      expect(probe.style.cssText).toContain(`env(safe-area-inset-${side}, 0px)`);
    }
  });

  it('reports no insets when styles cannot be read', () => {
    expect(readSafeArea(fakeDocument(undefined).doc)).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
  });
});
