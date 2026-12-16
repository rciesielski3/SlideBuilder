export interface Insets {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

const SIDES = ['top', 'right', 'bottom', 'left'] as const;

const PADDING = SIDES.map((side) => `env(safe-area-inset-${side}, 0px)`).join(' ');

export const readSafeArea = (doc: Document = document): Insets => {
  const probe = doc.createElement('div');
  probe.style.cssText = `position:fixed;visibility:hidden;pointer-events:none;padding:${PADDING}`;
  doc.body.append(probe);
  const style = doc.defaultView?.getComputedStyle(probe);
  const read = (value: string | undefined): number => Number.parseFloat(value ?? '') || 0;
  const insets = {
    top: read(style?.paddingTop),
    right: read(style?.paddingRight),
    bottom: read(style?.paddingBottom),
    left: read(style?.paddingLeft),
  };
  probe.remove();
  return insets;
};
