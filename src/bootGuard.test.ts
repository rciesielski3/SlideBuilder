import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface FakeElement {
  textContent: string;
  readonly style: { cssText: string };
  readonly children: FakeElement[];
  append(...elements: FakeElement[]): void;
}

const element = (): FakeElement => {
  const made: FakeElement = {
    textContent: '',
    style: { cssText: '' },
    children: [],
    append: (...added): void => void made.children.push(...added),
  };
  return made;
};

let body: FakeElement;
const listeners = new Map<string, (event: object) => void>();

const load = async (languages: readonly string[] = ['en-GB']): Promise<typeof import('./bootGuard')> => {
  vi.stubGlobal('navigator', { languages });
  return await import('./bootGuard');
};

const shown = (): string[][] => body.children.map((message) => message.children.map((child) => child.textContent));

const emit = (type: 'error' | 'unhandledrejection', event: object): void => listeners.get(type)?.(event);

beforeEach(() => {
  vi.resetModules();
  listeners.clear();
  body = element();
  vi.stubGlobal('window', {
    addEventListener: (type: string, fn: (event: object) => void): void => void listeners.set(type, fn),
    removeEventListener: (type: string, fn: (event: object) => void): void => {
      if (listeners.get(type) === fn) listeners.delete(type);
    },
  });
  vi.stubGlobal('document', { body, createElement: () => element() });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('boot guard', () => {
  it('shows nothing while nothing fails', async () => {
    await load();
    expect(shown()).toEqual([]);
  });

  it('reports an uncaught error with the version, in the system language', async () => {
    const { default: pkg } = await import('../package.json');
    await load();
    emit('error', { error: new Error('e.at is not a function') });
    expect(shown()).toEqual([
      [
        'The game could not start',
        'Update Android System WebView and try again.',
        'e.at is not a function',
        `Version ${pkg.version}`,
      ],
    ]);
  });

  it('reports an unhandled rejection in Polish, whatever was rejected', async () => {
    await load(['pl-PL']);
    emit('unhandledrejection', { reason: 'no canvas' });
    expect(shown()[0]?.slice(0, 3)).toEqual([
      'Nie udało się uruchomić gry',
      'Zaktualizuj Android System WebView i spróbuj ponownie.',
      'no canvas',
    ]);
  });

  it('uses the language set after it was installed', async () => {
    const { fail } = await load(['en-GB']);
    const { setLocale } = await import('./render/locale');
    setLocale('pl');
    fail(new Error('x'));
    expect(shown()[0]?.[0]).toBe('Nie udało się uruchomić gry');
  });

  it('writes markup in the error as plain text', async () => {
    const { fail } = await load();
    fail(new Error('<img src=x>'));
    expect(shown()[0]?.[2]).toBe('<img src=x>');
  });

  it.each([null, undefined])('ignores an error event whose error is %s', async (error) => {
    await load();
    emit('error', { error, message: 'ResizeObserver loop limit exceeded' });
    expect(shown()).toEqual([]);
  });

  it('keeps the first failure only', async () => {
    const { fail } = await load();
    fail(new Error('first'));
    fail(new Error('second'));
    expect(shown().map((lines) => lines[2])).toEqual(['first']);
  });

  it('stops listening and stays silent once disarmed', async () => {
    const { fail, disarm } = await load();
    disarm();
    expect(listeners.size).toBe(0);
    fail(new Error('later'));
    expect(shown()).toEqual([]);
  });

  it('keeps a failure on screen even if a frame is drawn afterwards', async () => {
    const { fail, disarm } = await load();
    fail(new Error('boot rejected after the game was created'));
    disarm();
    expect(shown()).toHaveLength(1);
  });
});
