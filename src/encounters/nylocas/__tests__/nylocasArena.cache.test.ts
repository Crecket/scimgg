import { expect, it } from 'vitest';
import { CollisionFlag } from '../../../rs/collision/CollisionFlag';
import { analyzeWalkability } from '../../../rs/collision/WalkabilityAnalyzer';
import { ArchiveLocTypeLoader } from '../../../rs/config/loctype/LocTypeLoader';
import { MapLoader } from '../../../rs/map/MapLoader';
import { openRealCache, REAL_CACHE_TEST_TIMEOUT_MS, skipWithoutRealCache } from '../../../test/helpers/real-cache';
import { NYLOCAS_ARENA } from '../arena';
import { NYLOCAS_MAP_LEVEL, NYLOCAS_MAP_SQUARE } from '../constants';

const CONFIG_INDEX = 2;
const MAP_INDEX = 5;
const LOC_ARCHIVE = 6;

it.skipIf(skipWithoutRealCache('pinned'))(
  "has every wall and solid object of the room's own map square",
  async () => {
    const { cache, info } = await openRealCache([CONFIG_INDEX, MAP_INDEX], 'pinned');
    const { x: mapX, y: mapY } = NYLOCAS_MAP_SQUARE;
    const maps = new MapLoader(cache.getIndex(MAP_INDEX));
    const [square, placed] = [await maps.loadMapSquare(mapX, mapY), await maps.loadLocations(mapX, mapY)];
    if (!square || !placed) throw new Error('no map data for the map square');
    const types = new ArchiveLocTypeLoader(info, cache.getIndex(CONFIG_INDEX).getArchive(LOC_ARCHIVE));
    const { collisionMap } = analyzeWalkability(
      square,
      { mapX, mapY, locations: placed.locations },
      (id) => types.load(id),
      NYLOCAS_MAP_LEVEL,
    );
    const { minX, maxX, minY, maxY } = NYLOCAS_ARENA.bounds!;
    for (let x = minX - 1; x <= maxX + 1; x++) {
      for (let y = minY - 1; y <= maxY; y++) {
        const own = NYLOCAS_ARENA.collisionMap!.getFlag(x, y);
        expect([x, y, own]).toEqual([x, y, collisionMap.getFlag(x, y) & ~CollisionFlag.FLOOR_BLOCKED]);
      }
    }
  },
  REAL_CACHE_TEST_TIMEOUT_MS,
);
