import { afterEach, beforeEach, expect, it } from 'vitest';
import { hasAttackReach } from '../../../core/combat/distance';
import { getArenaAllowUnboundedFallback, getArenaConfig, setArenaConfig } from '../../../core/constants';
import type { Coordinate } from '../../../types/simulation';
import { NYLOCAS_ARENA } from '../arena';

let before: Parameters<typeof setArenaConfig>;
beforeEach(() => {
  before = [getArenaConfig(), getArenaAllowUnboundedFallback()];
  setArenaConfig(NYLOCAS_ARENA);
});
afterEach(() => setArenaConfig(...before));

const BOW = 10;
const SCYTHE = 1;

// All 12,755 ranged and magic attacks in the recorded rooms have a clear line on this map.
it.each<[string, Coordinate, Coordinate, number, boolean]>([
  ['down the west lane from its mouth', [26, 24], [17, 24], BOW, true],
  ['into the west lane from beside it', [28, 28], [20, 24], BOW, false],
  ['down the east lane from its mouth', [37, 25], [46, 25], BOW, true],
  ['into the east lane from beside it', [35, 21], [43, 24], BOW, false],
  ['down the south lane from its mouth', [31, 19], [31, 10], BOW, true],
  ['into the south lane from beside it', [28, 20], [31, 13], BOW, false],
  ['through a pillar', [28, 30], [26, 28], BOW, false],
  ['past a pillar', [28, 28], [26, 28], BOW, true],
  ['across the open floor', [28, 28], [35, 21], BOW, true],
  ['melee at one in the mouth of a lane', [26, 24], [25, 24], SCYTHE, true],
  ['melee at one still behind the wall across it', [25, 24], [24, 24], SCYTHE, false],
])('an attack %s', (_, from, at, range, allowed) => {
  expect(hasAttackReach(from[0], from[1], at[0], at[1], 1, range)).toBe(allowed);
});
