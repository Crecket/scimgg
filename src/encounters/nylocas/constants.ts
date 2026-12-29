import type { EncounterLocInteractionTarget } from '../../core/encounters/types';
import type { Coordinate } from '../../types/simulation';

/** Sources: docs/encounters/nylocas-facts-spec.md. */
export const NYLOCAS_KIND = 'nylocas';
export const NYLOCAS_MAP_SQUARE = { x: 51, y: 66 } as const;
export const NYLOCAS_MAP_LEVEL = 1;
export const NYLOCAS_ROOM = { minX: 16, maxX: 47, minY: 9, maxY: 35 } as const;
/** The corridor outside the barrier. */
export const NYLOCAS_CORRIDOR = { minX: 30, maxX: 33, minY: 32, maxY: 35 } as const;
export const NYLOCAS_PLAYER_START: Coordinate = [31, 32];
/** The row just inside, two tiles past the barrier's approach. */
export const NYLOCAS_ENTRY_Y = 30;
export const NYLOCAS_MAX_RAID_SCALE = 5;

export const NYLOCAS_BARRIER_KEY = 'nylocas-barrier';
export const NYLOCAS_BARRIER: EncounterLocInteractionTarget = {
  key: NYLOCAS_BARRIER_KEY,
  locId: 32755,
  position: [31, 31],
  sizeX: 2,
  sizeY: 1,
  name: 'Barrier',
  option: 'Pass',
  approachTiles: [
    [31, 32],
    [32, 32],
  ],
};

/** The boss drops in on the fifth cycle start after the last Nylocas is gone. */
export const NYLOCAS_BOSS_DELAY = 16;
