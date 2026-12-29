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

/** Ticks from a support's fall until the rocks it brings down hit everyone in the room, and what they do. */
export const NYLOCAS_COLLAPSE_DELAY = 3;
export const NYLOCAS_COLLAPSE_DAMAGE: readonly [number, number] = [25, 50];
/** The game's falling rocks, over each player, a tick before they hit. */
export const NYLOCAS_ROCKFALL_SPOTANIM = 60;
/** The rocks come to rest this far below the graphic's origin, so from here they land on the floor. */
export const NYLOCAS_ROCKFALL_HEIGHT = 108;
/** The support as it stands, as it falls and once it is down. */
/** Named `…LocId` so that the cache trimmer keeps the two no map places. */
export const NYLOCAS_PILLAR_LOCS = { standingLocId: 32862, fallingLocId: 32863, brokenLocId: 32864 } as const;
export const NYLOCAS_PILLAR_FALL_SEQ = 8074;
export const NYLOCAS_PILLAR_FALL_TICKS = 4;

/** The boss drops in on the fifth cycle start after the last Nylocas is gone. */
export const NYLOCAS_BOSS_DELAY = 16;
