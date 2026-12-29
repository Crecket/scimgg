import { chebyshevDistance } from '../../core/coordinates';
import type { Coordinate } from '../../types/simulation';
import {
  NYLOCAS_PILLAR_SIZE,
  NYLOCAS_PILLAR_TILES,
  NYLOCAS_ROOM_FLOOR,
  type NylocasLane,
  type NylocasPillar,
} from './constants';

/** The first tile of the room each lane leads to. */
const LANE_END = { west: 26, south: 19, east: 37 } as const;
const LANE_STEP: Readonly<Record<NylocasLane, Coordinate>> = { west: [1, 0], south: [0, 1], east: [-1, 0] };

/** The lane a south-west tile is still in, or null inside the room. */
export function nylocasLaneAt([x, y]: Coordinate): NylocasLane | null {
  if (x < LANE_END.west) return 'west';
  if (x > LANE_END.east) return 'east';
  return y < LANE_END.south ? 'south' : null;
}

/** What a big one's south-west tile heads for. A small one heads for the middle of the pillar. */
const BIG_GOAL: Readonly<Record<NylocasPillar, Coordinate>> = {
  NW: [26, 29],
  NE: [36, 29],
  SW: [26, 19],
  SE: [36, 19],
};

/**
 * How often one that would stop on the first tile takes the free tile beside it instead, by the lane and row or
 * column it came along. Splits and the lanes with no row of their own take `other`.
 */
type Neighbour = {
  readonly tile: Coordinate;
  readonly other: number;
  readonly lanes?: Readonly<Record<string, number>>;
};
const SMALL_NEIGHBOURS: Readonly<Record<string, Neighbour>> = {
  '26,28': { tile: [27, 28], other: 0.4 },
  '28,30': { tile: [28, 29], other: 0.33, lanes: { 'east-25': 0 } },
  '37,28': { tile: [36, 28], other: 0.41, lanes: { 'east-24': 0.1, 'east-25': 0.48 } },
  '35,30': { tile: [35, 29], other: 0.33, lanes: { 'west-24': 0.69, 'west-25': 0 } },
  '28,19': { tile: [28, 20], other: 0.47 },
  '26,21': { tile: [27, 21], other: 0.3, lanes: { 'west-24': 0.7 } },
  '35,19': { tile: [35, 20], other: 0.3 },
  '37,21': { tile: [36, 21], other: 0.45 },
};
const BIG_NEIGHBOURS: Readonly<Record<string, Neighbour>> = {
  '28,19': { tile: [28, 20], other: 0.43 },
  '34,19': { tile: [34, 20], other: 0.22 },
  '36,21': { tile: [35, 21], other: 0.4 },
  '26,27': { tile: [27, 27], other: 0.33 },
};

/** Every recorded big one from the east that heads for the north-west pillar steps up and back down here. */
const EAST_BIG_TO_NW: Readonly<Record<string, Coordinate>> = { '32,29': [31, 30], '31,30': [30, 29] };

const key = ([x, y]: Coordinate): string => `${x},${y}`;

function isOpen([x, y]: Coordinate, size: number): boolean {
  for (let dx = 0; dx < size; dx++) {
    for (let dy = 0; dy < size; dy++) if (!NYLOCAS_ROOM_FLOOR.has(`${x + dx},${y + dy}`)) return false;
  }
  return true;
}

/** Side by side with the pillar; a corner does not count. */
export function touchesPillar([x, y]: Coordinate, size: number, pillar: NylocasPillar): boolean {
  const [px, py] = NYLOCAS_PILLAR_TILES[pillar];
  const gapX = Math.max(px - (x + size - 1), x - (px + NYLOCAS_PILLAR_SIZE - 1), 0);
  const gapY = Math.max(py - (y + size - 1), y - (py + NYLOCAS_PILLAR_SIZE - 1), 0);
  return gapX + gapY === 1;
}

export interface NylocasRouteInput {
  readonly position: Coordinate;
  readonly size: number;
  readonly pillar: NylocasPillar;
  /** The lane and row or column it came along, as `west-24`; absent for a split. */
  readonly cameAlong?: string;
  readonly random: () => number;
}

/** Its next tile on the way to the pillar: diagonally first, then straight. Null once it has arrived. */
export function nextTileToPillar({ position, size, pillar, cameAlong, random }: NylocasRouteInput): Coordinate | null {
  if (touchesPillar(position, size, pillar)) return null;
  const big = size > 1;
  if (big && pillar === 'NW' && cameAlong?.startsWith('east')) {
    const recorded = EAST_BIG_TO_NW[key(position)];
    if (recorded) return [...recorded];
  }
  const [px, py] = NYLOCAS_PILLAR_TILES[pillar];
  const [goalX, goalY] = big ? BIG_GOAL[pillar] : [px + 1, py + 1];
  const [x, y] = position;
  const dx = Math.sign(goalX - x);
  const dy = Math.sign(goalY - y);
  const options: Coordinate[] = [
    [x + dx, y + dy],
    [x + dx, y],
    [x, y + dy],
  ];
  const next = options.find((tile) => key(tile) !== key(position) && isOpen(tile, size));
  if (!next) return null;
  const neighbour = (big ? BIG_NEIGHBOURS : SMALL_NEIGHBOURS)[key(next)];
  if (neighbour && touchesPillar(next, size, pillar) && chebyshevDistance(position, neighbour.tile) === 1) {
    const chance = (cameAlong ? neighbour.lanes?.[cameAlong] : undefined) ?? neighbour.other;
    if (random() < chance) return [...neighbour.tile];
  }
  return next;
}

export function nextTileInLane([x, y]: Coordinate, lane: NylocasLane): Coordinate {
  const [dx, dy] = LANE_STEP[lane];
  return [x + dx, y + dy];
}
