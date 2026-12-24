import { CATALOGUE } from '../../content/skins';
import { resolveLook, type Progress, type Reward, type WorldDef } from '../../core';
import type { Insets } from '../../platform/safeArea';
import { STRINGS } from '../strings';
import type { PictureSpec } from '../ui/types';
import { rewardLayout, type RewardLayout } from './layout';
import { pictureLook } from './lookView';
import type { Size } from './view';

export interface RewardView {
  readonly layout: RewardLayout;
  readonly title: string;
  readonly name: string;
  readonly later: string;
  readonly wear: string;
  /** The thing alone, as its card on the Look screen draws it. */
  readonly picture: PictureSpec;
}

export const rewardView = (
  reward: Reward,
  progress: Progress,
  worlds: readonly WorldDef[],
  screen: Size,
  safe: Insets,
): RewardView | undefined => {
  const slot = CATALOGUE.skins.find((s) => s.id === reward.id)?.slot;
  if (!slot) return undefined;
  const layout = rewardLayout(screen, safe);
  return {
    layout,
    title: STRINGS.rewardTitle,
    name: STRINGS.rewardName(reward),
    later: STRINGS.later,
    wear: STRINGS.wear,
    picture: {
      rect: layout.picture,
      kind: slot,
      look: pictureLook(resolveLook(progress, CATALOGUE, worlds), slot, reward.id),
      muted: false,
    },
  };
};
