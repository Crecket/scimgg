import type { ArenaConfig } from '../../core/arena/ArenaConfig';
import { chebyshevDistance } from '../../core/coordinates';
import type { Coordinate } from '../../types/simulation';
import { OCELLUS_MIDDLE, OCELLUS_SIZE } from './constants';

export type OcellusQuadrant = 'sw' | 'nw' | 'ne' | 'se';
/** Clockwise. */
export const QUADRANTS: readonly OcellusQuadrant[] = ['sw', 'nw', 'ne', 'se'];
const SIDES: Readonly<Record<OcellusQuadrant, Coordinate>> = { sw: [-1, -1], nw: [-1, 1], ne: [1, 1], se: [1, -1] };
/** His south-west tile in each quadrant. */
export const QUADRANT_STANDS: Readonly<Record<OcellusQuadrant, Coordinate>> = {
  sw: [24, 34],
  nw: [24, 46],
  ne: [36, 46],
  se: [36, 34],
};

const [MIDDLE_X, MIDDLE_Y] = OCELLUS_MIDDLE;
/** How far the floor reaches either side of the middle column, by rows from the middle row. */
const HALF_WIDTHS = [12, 12, 12, 12, 12, 11, 10, 9, 8, 7, 6, 5] as const;

export const tileKey = ([x, y]: Coordinate): string => `${x},${y}`;
export const sameTile = (a: Coordinate, b: Coordinate): boolean => a[0] === b[0] && a[1] === b[1];

/** The octagon, without the corridor he closes as the fight starts. */
export const FLOOR: readonly Coordinate[] = Array.from({ length: 2 * HALF_WIDTHS.length - 1 }, (_, row) => {
  const y = MIDDLE_Y - (HALF_WIDTHS.length - 1) + row;
  const half = HALF_WIDTHS[Math.abs(y - MIDDLE_Y)];
  return Array.from({ length: 2 * half + 1 }, (_, column): Coordinate => [MIDDLE_X - half + column, y]);
}).flat();
const FLOOR_KEYS: ReadonlySet<string> = new Set(FLOOR.map(tileKey));
export const isFloor = (tile: Coordinate): boolean => FLOOR_KEYS.has(tileKey(tile));

export const nextClockwise = (quadrant: OcellusQuadrant): OcellusQuadrant =>
  QUADRANTS[(QUADRANTS.indexOf(quadrant) + 1) % QUADRANTS.length];
export const neighbours = (quadrant: OcellusQuadrant): readonly OcellusQuadrant[] => {
  const at = QUADRANTS.indexOf(quadrant);
  return [QUADRANTS[(at + 1) % 4], QUADRANTS[(at + 3) % 4]];
};

/** The quadrant a tile is in, the middle row and column being in none. */
export function quadrantOf([x, y]: Coordinate): OcellusQuadrant | null {
  if (x === MIDDLE_X || y === MIDDLE_Y) return null;
  return QUADRANTS.find((quadrant) => {
    const [sideX, sideY] = SIDES[quadrant];
    return Math.sign(x - MIDDLE_X) === sideX && Math.sign(y - MIDDLE_Y) === sideY;
  })!;
}

const byQuadrant = (tilesOf: (quadrant: OcellusQuadrant) => readonly Coordinate[]) => ({
  sw: tilesOf('sw'),
  nw: tilesOf('nw'),
  ne: tilesOf('ne'),
  se: tilesOf('se'),
});
const QUADRANT_TILES = byQuadrant((quadrant) => FLOOR.filter((tile) => quadrantOf(tile) === quadrant));
/** Between the portals of phase 2: everything but the middle row and column. */
export const quadrantTiles = (quadrant: OcellusQuadrant): readonly Coordinate[] => QUADRANT_TILES[quadrant];

/** Off the arms, three wide, that fall as phase 3 starts. */
const onArm = ([x, y]: Coordinate): boolean => Math.abs(x - MIDDLE_X) <= 1 || Math.abs(y - MIDDLE_Y) <= 1;
const ISLAND_TILES = byQuadrant((quadrant) => QUADRANT_TILES[quadrant].filter((tile) => !onArm(tile)));
export const islandTiles = (quadrant: OcellusQuadrant): readonly Coordinate[] => ISLAND_TILES[quadrant];
export const islandOf = (tile: Coordinate): OcellusQuadrant | null =>
  !isFloor(tile) || onArm(tile) ? null : quadrantOf(tile);

/** The rocks between two islands. Policy: a row to walk along, where the game has three to jump between. */
export function bridgeTiles(a: OcellusQuadrant, b: OcellusQuadrant): readonly Coordinate[] {
  const [aX, aY] = SIDES[a];
  const [bX, bY] = SIDES[b];
  if (aX === bX && aY === bY) return [];
  // Across the north or south arm the sides differ east to west, across the others north to south.
  if (aY === bY) return armTiles((away) => [MIDDLE_X, MIDDLE_Y + aY * away], [1, 0]);
  if (aX === bX) return armTiles((away) => [MIDDLE_X + aX * away, MIDDLE_Y], [0, 1]);
  return [];
}
function armTiles(along: (away: number) => Coordinate, [sideX, sideY]: Coordinate): readonly Coordinate[] {
  return [4, 5, 6, 7, 8, 9, 10].flatMap((away) => {
    const [x, y] = along(away);
    const landings: Coordinate[] = [
      [x - sideX, y - sideY],
      [x + sideX, y + sideY],
    ];
    return [[x, y] as Coordinate, ...(ROCK_STEPS.includes(away) ? landings : [])];
  });
}
/** Tiles from the middle to each rock. */
export const ROCK_STEPS: readonly number[] = [4, 7, 10];

export function isUnder(tile: Coordinate, [x, y]: Coordinate): boolean {
  return tile[0] >= x && tile[0] < x + OCELLUS_SIZE && tile[1] >= y && tile[1] < y + OCELLUS_SIZE;
}
/** Tiles from his edge: 0 under him, 1 beside him, his corners included. */
export function awayFrom([tileX, tileY]: Coordinate, [x, y]: Coordinate): number {
  return Math.max(0, x - tileX, tileX - (x + OCELLUS_SIZE - 1), y - tileY, tileY - (y + OCELLUS_SIZE - 1));
}
export const centerOf = ([x, y]: Coordinate): Coordinate => [x + 1, y + 1];

/** One of the eight ways, from his centre toward a tile. */
export function octantToward(from: Coordinate, to: Coordinate): Coordinate {
  const angle = Math.round(Math.atan2(to[1] - from[1], to[0] - from[0]) / (Math.PI / 4)) * (Math.PI / 4);
  return [Math.round(Math.cos(angle)) + 0, Math.round(Math.sin(angle)) + 0];
}

/** The three-wide band from his edge toward `way`, over `tiles`. */
export function bandTiles(
  tiles: readonly Coordinate[],
  stand: Coordinate,
  [wayX, wayY]: Coordinate,
): readonly Coordinate[] {
  const [centerX, centerY] = centerOf(stand);
  return tiles.filter((tile) => {
    if (isUnder(tile, stand)) return false;
    const dx = tile[0] - centerX;
    const dy = tile[1] - centerY;
    // The distance along the way he faces, and off its line.
    return dx * wayX + dy * wayY > 0 && Math.abs(dx * wayY - dy * wayX) <= 1;
  });
}

/** The tiles that hit him from behind: straight across him from the tank, or off his far corner. */
export function isOppositeTank(tile: Coordinate, tank: Coordinate, stand: Coordinate): boolean {
  if (isUnder(tank, stand) || isUnder(tile, stand)) return false;
  const [centerX, centerY] = centerOf(stand);
  const [wayX, wayY] = octantToward([centerX, centerY], tank);
  const dx = tile[0] - centerX;
  const dy = tile[1] - centerY;
  if (dx * -wayX + dy * -wayY <= 0) return false;
  const off = Math.abs(dx * wayY - dy * wayX);
  return off === 0 || (wayX !== 0 && wayY !== 0 && off === 1 && awayFrom(tile, stand) === 1);
}

/**
 * The tiles either side of his corners, clockwise from the lower one on his west side. From an even one to the next is
 * along a side, past its middle; from an odd one it is a step around a corner.
 */
export function cornerTiles([x, y]: Coordinate): readonly Coordinate[] {
  return [
    [x - 1, y],
    [x - 1, y + 2],
    [x, y + 3],
    [x + 2, y + 3],
    [x + 3, y + 2],
    [x + 3, y],
    [x + 2, y - 1],
    [x, y - 1],
  ];
}

/** A quarter turn clockwise about the middle. */
export const turnClockwise = ([x, y]: Coordinate): Coordinate => [MIDDLE_X + (y - MIDDLE_Y), MIDDLE_Y - (x - MIDDLE_X)];

export function nearestTile(tiles: readonly Coordinate[], from: Coordinate): Coordinate {
  return tiles.reduce((best, tile) => (chebyshevDistance(tile, from) < chebyshevDistance(best, from) ? tile : best));
}

export interface PortalLane {
  readonly tile: Coordinate;
  readonly rotation: number;
  readonly border: 'row' | 'column';
  readonly lane: number;
}
/** The six portals on each of a quadrant's two borders. Each fires over two rows or columns. */
export function quadrantPortals(quadrant: OcellusQuadrant): readonly PortalLane[] {
  const [sideX, sideY] = SIDES[quadrant];
  const place = (middle: number, side: number, lane: number) => middle + side * (2 * lane + (side < 0 ? 1 : 2));
  return Array.from({ length: 6 }, (_, lane): PortalLane[] => [
    { tile: [MIDDLE_X, place(MIDDLE_Y, sideY, lane)], rotation: sideY < 0 ? 1 : 3, border: 'row', lane },
    { tile: [place(MIDDLE_X, sideX, lane), MIDDLE_Y], rotation: sideX < 0 ? 2 : 0, border: 'column', lane },
  ]).flat();
}
/** The two by two tiles no portal fires over, `x` and `y` tiles from the middle column and row. */
export function safeTiles(quadrant: OcellusQuadrant, [x, y]: Coordinate): readonly Coordinate[] {
  const [sideX, sideY] = SIDES[quadrant];
  return [0, 1].flatMap((i) => [0, 1].map((j): Coordinate => [MIDDLE_X + sideX * (x + i), MIDDLE_Y + sideY * (y + j)]));
}
export const quadrantTile = (quadrant: OcellusQuadrant, across: number, along: number): Coordinate => {
  const [sideX, sideY] = SIDES[quadrant];
  return [MIDDLE_X + sideX * across, MIDDLE_Y + sideY * along];
};

const xs = FLOOR.map(([x]) => x);
const ys = FLOOR.map(([, y]) => y);
const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
export const OCELLUS_ROOM = { minX, maxX, minY, maxY };

export function arenaOf(tiles: readonly Coordinate[]): ArenaConfig {
  return {
    bounds: { ...OCELLUS_ROOM, width: maxX - minX + 1, height: maxY - minY + 1 },
    walkableTiles: new Set(tiles.map(tileKey)),
    collisionMap: null,
  };
}
