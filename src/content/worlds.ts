import { parseWorld, validateWorlds, type WorldDef } from '../core/levels';

const files = import.meta.glob<unknown>('./worlds/*.json', { eager: true, import: 'default' });

const loadWorlds = (): readonly WorldDef[] => {
  const worlds = Object.values(files).map((json) => parseWorld(json));
  validateWorlds(worlds);
  return worlds.sort((a, b) => a.order - b.order);
};

export const WORLDS = loadWorlds();
