import { describe, expect, it } from 'vitest';
import { TextPage } from './textPage';

interface FakeElement {
  readonly tag: string;
  readonly style: Record<string, string>;
  readonly children: FakeElement[];
  textContent: string;
  append(...elements: FakeElement[]): void;
  remove(): void;
}

const setup = (): { page: TextPage; shown: () => readonly FakeElement[] } => {
  const element = (tag: string, parent?: FakeElement): FakeElement => {
    const made: FakeElement = {
      tag,
      style: {},
      children: [],
      textContent: '',
      append: (...added): void => {
        for (const child of added) {
          child.remove = (): void => void made.children.splice(made.children.indexOf(child), 1);
          made.children.push(child);
        }
      },
      remove: (): void => void parent?.children.splice(0),
    };
    return made;
  };
  const host = Object.assign(element('host'), { ownerDocument: { createElement: (tag: string) => element(tag) } });
  return { page: new TextPage(host as unknown as HTMLElement), shown: () => host.children };
};

const rect = { x: 10, y: 20, width: 300, height: 200 };
const sections = [{ heading: 'Heading', body: '<a href="x">not a link</a>' }];

describe('text page', () => {
  it('shows headings and bodies as plain text over the given rectangle', () => {
    const { page, shown } = setup();
    page.show('privacy:pl', 'pl', rect, () => sections);
    const [element] = shown();
    expect(element?.children.map((c) => [c.tag, c.textContent])).toEqual([
      ['h2', 'Heading'],
      ['p', '<a href="x">not a link</a>'],
    ]);
    expect(element?.style).toMatchObject({ left: '10px', top: '20px', width: '300px', height: '200px' });
  });

  it('keeps the element on a resize and replaces it for another text', () => {
    const { page, shown } = setup();
    page.show('privacy:pl', 'pl', rect, () => sections);
    const [first] = shown();
    page.show('privacy:pl', 'pl', { ...rect, width: 360 }, () => sections);
    expect(shown()).toEqual([first]);
    expect(first?.style.width).toBe('360px');
    page.show('licences:pl', 'pl', rect, () => sections);
    expect(shown()).toHaveLength(1);
    expect(shown()[0]).not.toBe(first);
  });

  it('removes the element when hidden', () => {
    const { page, shown } = setup();
    page.show('privacy:pl', 'pl', rect, () => sections);
    page.hide();
    expect(shown()).toEqual([]);
  });
});
