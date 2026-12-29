import { chebyshevDistance, coordToStr } from '../../core/coordinates';
import { mulberry32 } from '../../core/rng';
import type { Coordinate } from '../../types/simulation';

/**
 * The rubble an enraged start or an "Enrage" pick opens with, as the fight's earlier Smoke Blasts would have left it.
 * Recorded (`LEVIATHAN_PATHFINDER_SPAWNS`): the rubble standing at five Awakened enrages, the ones whose pathfinder
 * came up north-east. All five share `SHARED_RUBBLE`: the players lined the spits up along the north and south edges.
 * The rest differs per fight. See docs/encounters/leviathan-policy.md#practice-options.
 */

/** Every tile from (x1, y1) to (x2, y2), a straight row or column. */
function line(x1: number, y1: number, x2 = x1, y2 = y1): Coordinate[] {
  const length = Math.max(x2 - x1, y2 - y1);
  return Array.from({ length: length + 1 }, (_, i): Coordinate => [x1 + (x2 > x1 ? i : 0), y1 + (y2 > y1 ? i : 0)]);
}

const SHARED_RUBBLE: readonly Coordinate[] = [
  ...line(25, 45),
  ...line(27, 45, 39, 45),
  ...line(41, 45),
  ...line(25, 40, 25, 43),
  ...line(24, 28),
  ...line(26, 28, 29, 28),
  ...line(41, 27),
  ...line(41, 29, 41, 32),
];

/** What each recorded enrage had besides the shared rubble. */
const RUBBLE_VARIATIONS: readonly (readonly Coordinate[])[] = [
  // 2026-11-25 13:07
  [...line(23, 31, 23, 39), ...line(26, 44)],
  // 2026-11-25 15:21
  [
    ...line(25, 39),
    ...line(26, 45),
    ...line(30, 28, 35, 28),
    ...line(32, 31),
    ...line(34, 31),
    ...line(36, 30, 36, 31),
  ],
  // 2026-11-25 16:32
  [...line(42, 28, 42, 36)],
  // 2026-11-26 15:16
  [...line(23, 31, 23, 39), ...line(42, 36, 42, 44)],
  // 2026-11-26 15:46
  [...line(23, 33, 23, 41), ...line(42, 36, 42, 44)],
];

export const ENRAGE_RUBBLE_LAYOUTS: readonly (readonly Coordinate[])[] = RUBBLE_VARIATIONS.map((variation) => [
  ...SHARED_RUBBLE,
  ...variation,
]);

/** Fewer rocks than any recorded Awakened enrage had: an "Enrage" pick then adds the layout (Policy). */
export const ENRAGE_RUBBLE_MIN = 31;

const LAYOUT_SALT = 0x5255_4242;

/**
 * The run's layout, drawn evenly from its seed, less the rocks on or beside `player`: a start or pick there is neither
 * inside a rock nor shut in behind a row of them (Policy).
 */
export function enrageRubble(seed: number, player: Coordinate): Coordinate[] {
  const layout = ENRAGE_RUBBLE_LAYOUTS[Math.floor(mulberry32(seed ^ LAYOUT_SALT)() * ENRAGE_RUBBLE_LAYOUTS.length)];
  return layout.filter((tile) => chebyshevDistance(tile, player) > 1);
}

/** Adds `rubble` to the blockers, drawn unturned as a spit's (all of it recorded so). */
export function addSpitRubble(rubble: readonly Coordinate[], blockers: Set<string>, spitBlockers: Set<string>): void {
  for (const key of rubble.map(coordToStr)) {
    if (!blockers.has(key)) spitBlockers.add(key);
    blockers.add(key);
  }
}
