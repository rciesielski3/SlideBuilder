import type { WorldDef } from '../levels';
import { ALL_KEYS_PACK, PACK_KEYS, keysAvailable, keysBought, keysSpent } from './keys';
import { ownsSkin, visibleSkins, type LookCatalogue } from './look';
import type { Progress } from './schema';

export type OfferedPackId = 'keys_1' | 'keys_3' | typeof ALL_KEYS_PACK;
export type BlockReason = 'none' | 'refunded' | 'covered' | 'tooFew';

export type PackOffer =
  | { readonly state: 'owned' }
  | { readonly state: 'available' }
  | { readonly state: 'blocked'; readonly reason: BlockReason };

export interface PackOffers {
  readonly offers: Readonly<Record<OfferedPackId, PackOffer>>;
  readonly itemsLeft: number;
}

const OFFERED: readonly OfferedPackId[] = ['keys_1', 'keys_3', ALL_KEYS_PACK];

const blocked = (reason: BlockReason): PackOffer => ({ state: 'blocked', reason });

/** Which key packs the shop may sell: never one that would give fewer keys than it promises. */
export const packOffers = (progress: Progress, catalogue: LookCatalogue, worlds: readonly WorldDef[]): PackOffers => {
  const itemsLeft = visibleSkins(catalogue, worlds).filter(
    (s) => s.key === true && !ownsSkin(progress, catalogue, s.id),
  ).length;
  const spare = itemsLeft - keysAvailable(progress);
  const refunded = keysSpent(progress) > keysBought(progress);

  const offer = (id: OfferedPackId): PackOffer => {
    if (progress.packs.includes(id)) return { state: 'owned' };
    const keys = id === ALL_KEYS_PACK ? 1 : (PACK_KEYS[id] ?? 1);
    if (itemsLeft === 0) return blocked('none');
    if (refunded && id !== ALL_KEYS_PACK) return blocked('refunded');
    if (spare <= 0) return blocked('covered');
    if (spare < keys) return blocked('tooFew');
    return { state: 'available' };
  };

  return {
    offers: Object.fromEntries(OFFERED.map((id) => [id, offer(id)])) as Record<OfferedPackId, PackOffer>,
    itemsLeft,
  };
};
