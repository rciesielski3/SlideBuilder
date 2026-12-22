import { parseWorld, validateWorlds, type WorldDef } from '../core/levels';

const files = import.meta.glob<unknown>('./worlds/*.json', { eager: true, import: 'default' });
// a second world so e2e can cover unlocking; the constant condition lets the production build drop it
const e2eFiles = import.meta.glob<unknown>('./e2eWorlds/*.json', { eager: true, import: 'default' });

const loadWorlds = (): readonly WorldDef[] => {
  const all = import.meta.env.MODE === 'e2e' ? { ...files, ...e2eFiles } : files;
  const worlds = Object.values(all).map((json) => parseWorld(json));
  validateWorlds(worlds);
  return worlds.sort((a, b) => a.order - b.order);
};

export const WORLDS = loadWorlds();
