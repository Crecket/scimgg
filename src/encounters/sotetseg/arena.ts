import type { ArenaConfig } from '../../core/arena/ArenaConfig';
import { SOTETSEG_PORTAL, SOTETSEG_ROOM, SOTETSEG_SHADOW_ROOM } from './constants';

/** The floors of the arena and the Shadow Realm before the cache bake, and in cache-free tests. */
export function sotetsegPlaceholderArena(): ArenaConfig {
  const walkableTiles = new Set<string>();
  for (const { minX, maxX, minY, maxY } of [SOTETSEG_ROOM, SOTETSEG_SHADOW_ROOM]) {
    for (let x = minX; x <= maxX; x++) {
      for (let y = minY; y <= maxY; y++) {
        // The entrance's end wall, and the portal.
        const isWall = x >= 13 && x <= 18 && y <= 19;
        const isPortal = x >= SOTETSEG_SHADOW_ROOM.minX && y === SOTETSEG_PORTAL.position[1];
        if (!isWall && !isPortal) walkableTiles.add(`${x},${y}`);
      }
    }
  }
  const { minX, minY, maxY } = SOTETSEG_ROOM;
  const { maxX } = SOTETSEG_SHADOW_ROOM;
  return {
    bounds: { minX, maxX, minY, maxY, width: maxX - minX + 1, height: maxY - minY + 1 },
    walkableTiles,
    collisionMap: null,
  };
}
