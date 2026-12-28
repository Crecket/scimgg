import type { ArenaConfig } from '../../core/arena/ArenaConfig';
import { SOTETSEG_ROOM } from './constants';

const { minX, maxX, minY, maxY } = SOTETSEG_ROOM;

/** The floor before the cache bake, and in cache-free tests. */
export function sotetsegPlaceholderArena(): ArenaConfig {
  const walkableTiles = new Set<string>();
  for (let x = minX; x <= maxX; x++) {
    for (let y = minY; y <= maxY; y++) {
      // The entrance's end wall.
      if (!(x >= 13 && x <= 18 && y <= 19)) walkableTiles.add(`${x},${y}`);
    }
  }
  return {
    bounds: { ...SOTETSEG_ROOM, width: maxX - minX + 1, height: maxY - minY + 1 },
    walkableTiles,
    collisionMap: null,
  };
}
