import { exactBearing } from '../../core/coordinates';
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
 * How often one takes the other tile it can reach where as many stand on both: with nobody there, at a corner between two
 * sides of the pillar, and with both taken. From 6,500 last steps to a pillar in the recorded rooms.
 */
const OTHER_TILE = { free: 0.03, corner: 0.26, small: 0.43, big: 0.4 } as const;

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

/** Something that stands in the room: another Nylocas, by its south-west tile. */
export interface Standing {
  readonly position: Coordinate;
  readonly size: number;
}

export interface NylocasRouteInput extends Standing {
  readonly pillar: NylocasPillar;
  /** The lane and row or column it came along, as `west-24`; absent for a split. */
  readonly cameAlong?: string;
  /** The others. They walk through each other, and only avoid one another where they stop. */
  readonly others: readonly Standing[];
  readonly random: () => number;
}

const overlaps = (a: Standing, b: Standing): boolean =>
  a.position[0] < b.position[0] + b.size &&
  b.position[0] < a.position[0] + a.size &&
  a.position[1] < b.position[1] + b.size &&
  b.position[1] < a.position[1] + a.size;

/** Which side of the pillar a tile beside it is on: under or over it, or next to it. */
const isUnderOrOver = ([, y]: Coordinate, size: number, pillar: NylocasPillar): boolean => {
  const bottom = NYLOCAS_PILLAR_TILES[pillar][1];
  return y + size - 1 < bottom || y > bottom + NYLOCAS_PILLAR_SIZE - 1;
};

/** The other tile beside the pillar it could step to instead of `first`: on the same side of it, or around the corner. */
function otherTile(first: Coordinate, { position, size, pillar }: NylocasRouteInput): Coordinate | null {
  const side = isUnderOrOver(first, size, pillar);
  let around: Coordinate | null = null;
  for (let x = position[0] - 1; x <= position[0] + 1; x++) {
    for (let y = position[1] - 1; y <= position[1] + 1; y++) {
      const tile: Coordinate = [x, y];
      if (key(tile) === key(first) || !isOpen(tile, size) || !touchesPillar(tile, size, pillar)) continue;
      if (isUnderOrOver(tile, size, pillar) === side) return tile;
      around ??= tile;
    }
  }
  return around;
}

/**
 * Its next tile on the way to the pillar: diagonally first, then straight. Null once it has arrived. It ends on the first
 * tile beside the pillar if that is free, else on the other one it can reach, and on top of another only when both are
 * taken, where fewer stand.
 */
export function nextTileToPillar(input: NylocasRouteInput): Coordinate | null {
  const { position, size, pillar, cameAlong, others, random } = input;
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
  if (!touchesPillar(next, size, pillar)) return next;
  const other = otherTile(next, input);
  if (!other) return next;
  const there = (tile: Coordinate) => others.filter((one) => overlaps(one, { position: tile, size })).length;
  const [first, second] = [there(next), there(other)];
  // A big one, which covers half of the other tile anyway, mostly stays with its first where small ones stand.
  if (first !== second && !(big && first > 0)) return first < second ? next : other;
  const corner = isUnderOrOver(next, size, pillar) !== isUnderOrOver(other, size, pillar);
  const chance = first > 0 ? OTHER_TILE[big ? 'big' : 'small'] : corner ? OTHER_TILE.corner : OTHER_TILE.free;
  return random() < chance ? other : next;
}

/** From its middle to the pillar's: the way it looks while it stands there. */
export function bearingToPillar([x, y]: Coordinate, size: number, pillar: NylocasPillar): number {
  const [px, py] = NYLOCAS_PILLAR_TILES[pillar];
  const half = (NYLOCAS_PILLAR_SIZE - size) / 2;
  return exactBearing(px + half - x, py + half - y);
}

/** The way a new one looks: along its lane, or from inside the room towards its first step to the pillar. */
export function spawnBearing(position: Coordinate, size: number, pillar: NylocasPillar | null): number {
  const lane = nylocasLaneAt(position);
  if (lane) return exactBearing(...LANE_STEP[lane]);
  if (pillar === null) return 0;
  const next = nextTileToPillar({ position, size, pillar, others: [], random: () => 1 });
  return next ? exactBearing(next[0] - position[0], next[1] - position[1]) : bearingToPillar(position, size, pillar);
}

export function nextTileInLane([x, y]: Coordinate, lane: NylocasLane): Coordinate {
  const [dx, dy] = LANE_STEP[lane];
  return [x + dx, y + dy];
}
