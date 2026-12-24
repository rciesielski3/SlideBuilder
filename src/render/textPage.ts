import type { TextSection } from '../content/privacy';
import './textPage.css';
import { css, FONT_FAMILY, PALETTE } from './theme';
import type { Rect } from './utils/layout';

/** A long text over the canvas, in an HTML element so the browser wraps and scrolls it. */
export class TextPage {
  private shown: { readonly key: string; readonly element: HTMLElement } | undefined;

  constructor(private readonly host: HTMLElement) {}

  /** The text is built again only for a new `key`, so a redraw or a resize keeps the scroll position. */
  show(key: string, lang: string, rect: Rect, sections: () => readonly TextSection[]): void {
    if (this.shown?.key !== key) {
      this.hide();
      const element = this.build(lang, sections());
      this.host.append(element);
      this.shown = { key, element };
    }
    const { style } = this.shown.element;
    style.left = `${String(rect.x)}px`;
    style.top = `${String(rect.y)}px`;
    style.width = `${String(rect.width)}px`;
    style.height = `${String(rect.height)}px`;
  }

  hide(): void {
    this.shown?.element.remove();
    this.shown = undefined;
  }

  private build(lang: string, sections: readonly TextSection[]): HTMLElement {
    const doc = this.host.ownerDocument;
    const element = doc.createElement('div');
    element.className = 'text-page';
    element.lang = lang;
    element.style.fontFamily = FONT_FAMILY;
    element.style.color = css(PALETTE.ink);
    for (const { heading, body } of sections) {
      const title = doc.createElement('h2');
      title.textContent = heading;
      const text = doc.createElement('p');
      text.textContent = body;
      element.append(title, text);
    }
    return element;
  }
}
