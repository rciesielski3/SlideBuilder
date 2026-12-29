import type { LookCatalogue, LookSlot, SkinInfo } from '../core';
import skinsJson from './skins.json' with { type: 'json' };
import type { LocalizedName } from './names';

export interface Skin extends SkinInfo {
  readonly name: LocalizedName;
}

export interface HairColour {
  readonly id: string;
  readonly hex: number;
  readonly name: LocalizedName;
}

interface SkinsFile {
  readonly skins: readonly (Omit<Skin, 'slot'> & { readonly slot: string })[];
  readonly hairColors: readonly { readonly id: string; readonly hex: string; readonly name: LocalizedName }[];
}

const file = skinsJson as SkinsFile;

export const SKINS: readonly Skin[] = file.skins as readonly Skin[];

export const HAIR_COLOURS: readonly HairColour[] = file.hairColors.map(({ id, hex, name }) => ({
  id,
  hex: Number.parseInt(hex.slice(1), 16),
  name,
}));

/** What the Look screen draws from: the things with their names, and the hair colours by id. */
export interface SkinCatalogue extends LookCatalogue {
  readonly skins: readonly Skin[];
}

export const CATALOGUE: SkinCatalogue = { skins: SKINS, hairColours: HAIR_COLOURS.map((c) => c.id) };

export const skinsOf = (slot: LookSlot): readonly Skin[] => SKINS.filter((s) => s.slot === slot);
