import { expect, it } from 'vitest';
import { MapLoader } from '../../../rs/map/MapLoader';
import { openRealCache, skipWithoutRealCache } from '../../../test/helpers/real-cache';
import { NYLOCAS_PILLAR_LOC_IDS, NYLOCAS_WALL_LOC_IDS, NYLOCAS_WEB_LOC_IDS } from '../../../types/nylocasAdditions';
import { NYLOCAS_MAP_SQUARE } from '../constants';

it.skipIf(skipWithoutRealCache('pinned'))(
  "Nylocas Additions hides objects of the room's own map square",
  async () => {
    const { cache } = await openRealCache([5], 'pinned');
    const locs = await new MapLoader(cache.getIndex(5)).loadLocations(NYLOCAS_MAP_SQUARE.x, NYLOCAS_MAP_SQUARE.y);
    if (!locs) throw new Error('no objects in the map square');
    const count = (ids: ReadonlySet<number>) =>
      [...ids].map((id) => [id, locs.locations.filter((loc) => loc.id === id).length]);
    expect(count(NYLOCAS_PILLAR_LOC_IDS)).toEqual([
      [32862, 4],
      // The falling and the broken support are put there by the fight.
      [32863, 0],
      [32864, 0],
    ]);
    expect(count(NYLOCAS_WEB_LOC_IDS)).toEqual([
      [32865, 8],
      [32937, 1],
      [32939, 1],
    ]);
    expect(count(NYLOCAS_WALL_LOC_IDS)).toEqual([
      [32876, 4],
      [32899, 4],
    ]);
  },
  120_000,
);
