import type { ArenaConfig } from '../../core/arena/ArenaConfig';
import { NYLOCAS_PILLAR_SIZE, NYLOCAS_PILLAR_TILES, NYLOCAS_ROOM_FLOOR } from '../../npcs/nylocas/constants';
import { CollisionFlag } from '../../rs/collision/CollisionFlag';
import { type CollisionMap, createCollisionMap } from '../../rs/collision/WalkabilityAnalyzer';
import { NYLOCAS_BARRIER, NYLOCAS_CORRIDOR, NYLOCAS_ROOM } from './constants';

const MAP_SQUARE_TILES = 64;

type Side = 'north' | 'east' | 'south' | 'west';
const SIDES = {
  north: {
    step: [0, 1],
    facing: 'south',
    wall: CollisionFlag.WALL_NORTH,
    blocker: CollisionFlag.WALL_NORTH_PROJECTILE_BLOCKER,
  },
  east: {
    step: [1, 0],
    facing: 'west',
    wall: CollisionFlag.WALL_EAST,
    blocker: CollisionFlag.WALL_EAST_PROJECTILE_BLOCKER,
  },
  south: {
    step: [0, -1],
    facing: 'north',
    wall: CollisionFlag.WALL_SOUTH,
    blocker: CollisionFlag.WALL_SOUTH_PROJECTILE_BLOCKER,
  },
  west: {
    step: [-1, 0],
    facing: 'east',
    wall: CollisionFlag.WALL_WEST,
    blocker: CollisionFlag.WALL_WEST_PROJECTILE_BLOCKER,
  },
} as const;

/** The invisible wall on one side of a tile. One that only stops walking can be shot through. */
function addWall(map: CollisionMap, x: number, y: number, side: Side, stopsProjectiles = true): void {
  const { step, facing, wall, blocker } = SIDES[side];
  map.flag(x, y, wall | (stopsProjectiles ? blocker : 0));
  map.flag(x + step[0], y + step[1], SIDES[facing].wall | (stopsProjectiles ? SIDES[facing].blocker : 0));
}

/**
 * What stands in the room, as the map has it: a wall along both sides of each lane, one across its mouth that only stops
 * walking, the four supports and the barrier. A fallen support still stands in the way.
 */
function collision(): CollisionMap {
  const map = createCollisionMap(MAP_SQUARE_TILES, MAP_SQUARE_TILES);
  for (const { from, to, out, inward, end, mouth } of [
    { from: 16, to: 25, out: 'west', inward: 'east', end: 16, mouth: 24 },
    { from: 38, to: 47, out: 'east', inward: 'west', end: 47, mouth: 39 },
  ] as const) {
    for (let x: number = from; x <= to; x++) {
      addWall(map, x, 25, 'north', x !== mouth);
      addWall(map, x, 24, 'south', x !== mouth);
    }
    for (const y of [24, 25]) {
      addWall(map, end, y, out);
      addWall(map, mouth, y, inward, false);
    }
  }
  for (let y = 9; y <= 18; y++) {
    addWall(map, 31, y, 'west', y !== 17);
    addWall(map, 32, y, 'east', y !== 17);
  }
  for (const x of [31, 32]) {
    addWall(map, x, 9, 'south');
    addWall(map, x, 17, 'north', false);
  }
  const solid = CollisionFlag.OBJECT | CollisionFlag.OBJECT_PROJECTILE_BLOCKER;
  for (const [left, bottom] of Object.values(NYLOCAS_PILLAR_TILES)) {
    for (let x = left; x < left + NYLOCAS_PILLAR_SIZE; x++) {
      for (let y = bottom; y < bottom + NYLOCAS_PILLAR_SIZE; y++) map.flag(x, y, solid);
    }
  }
  const [barrierX, barrierY] = NYLOCAS_BARRIER.position;
  for (const x of [barrierX, barrierX + 1]) map.flag(x, barrierY, solid);
  return map;
}

/** Where a player can stand: the room's floor, and the corridor on the other side of the barrier. */
function walkableTiles(): Set<string> {
  const tiles = new Set(NYLOCAS_ROOM_FLOOR);
  const { minX, maxX, minY, maxY } = NYLOCAS_CORRIDOR;
  for (let x = minX; x <= maxX; x++) for (let y = minY; y <= maxY; y++) tiles.add(`${x},${y}`);
  return tiles;
}

const { minX, maxX, minY, maxY } = NYLOCAS_ROOM;
export const NYLOCAS_ARENA: ArenaConfig = {
  bounds: { minX, maxX, minY, maxY, width: maxX - minX + 1, height: maxY - minY + 1 },
  walkableTiles: walkableTiles(),
  collisionMap: collision(),
};
