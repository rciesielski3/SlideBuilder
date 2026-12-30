import { CATALOGUE } from '../../content/skins';
import { resolveLook, type Progress, type WorldDef } from '../../core';
import type { Insets } from '../../platform/safeArea';
import { STRINGS } from '../strings';
import type { PictureSpec, PreviewSpec } from '../ui/types';
import type { ResultWindow } from './game';
import { rewardLayout, type RewardLayout } from './layout';
import { pictureLook } from './lookView';
import type { Size } from './view';

export interface RewardView {
  readonly layout: RewardLayout;
  readonly title: string;
  readonly name: string;
  readonly later: string;
  /** The label of the main button. */
  readonly action: string;
  /** The thing alone, as its card on the Look screen draws it, or the world, as its card on the map does. */
  readonly picture: PictureSpec | PreviewSpec;
}

export const rewardView = (
  window: ResultWindow,
  progress: Progress,
  worlds: readonly WorldDef[],
  screen: Size,
  safe: Insets,
): RewardView | undefined => {
  const layout = rewardLayout(screen, safe, window.kind);
  const common = { layout, later: STRINGS.later };
  if (window.kind === 'world') {
    const { world } = window;
    return {
      ...common,
      title: STRINGS.worldTitle,
      name: STRINGS.worldName(world),
      action: STRINGS.go,
      picture: { rect: layout.preview, theme: world.theme, muted: false, rider: true },
    };
  }
  const { reward } = window;
  const slot = CATALOGUE.skins.find((s) => s.id === reward.id)?.slot;
  if (!slot) return undefined;
  return {
    ...common,
    title: STRINGS.rewardTitle,
    name: STRINGS.rewardName(reward),
    action: STRINGS.wear,
    picture: {
      rect: layout.picture,
      kind: slot,
      look: pictureLook(resolveLook(progress, CATALOGUE, worlds), slot, reward.id),
      muted: false,
    },
  };
};
