export * from './types';
export { RESOURCES } from './resources';
export { CROPS } from './crops';
export { LIVESTOCK } from './livestock';
export { WORKERS } from './workers';
export { BUILDINGS } from './buildings';
export { ENEMIES } from './enemies';
export { STAGES } from './stages';
export { CONSTRUCTION_SITES } from './blueprints';
export {
  MAP_ZONES,
  ZONE_COLS,
  ZONE_ROWS,
  TILE_SIZE,
  MAP_GRID_COLS,
  MAP_GRID_ROWS,
} from './mapZones';

import { RESOURCES } from './resources';
import { CROPS } from './crops';
import { LIVESTOCK } from './livestock';
import { WORKERS } from './workers';
import { BUILDINGS } from './buildings';
import { ENEMIES } from './enemies';
import { STAGES } from './stages';
import { MAP_ZONES } from './mapZones';

function toLookup<T extends { id: string }>(items: T[]): Record<string, T> {
  return Object.fromEntries(items.map((item) => [item.id, item]));
}

export const RESOURCE_MAP = toLookup(RESOURCES);
export const CROP_MAP = toLookup(CROPS);
export const LIVESTOCK_MAP = toLookup(LIVESTOCK);
export const WORKER_MAP = toLookup(WORKERS);
export const BUILDING_MAP = toLookup(BUILDINGS);
export const ENEMY_MAP = toLookup(ENEMIES);
export const MAP_ZONE_MAP = toLookup(MAP_ZONES);
export const STAGE_MAP = Object.fromEntries(
  STAGES.map((s) => [s.stage, s])
);
