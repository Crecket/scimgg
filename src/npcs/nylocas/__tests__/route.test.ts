import { describe, expect, it } from 'vitest';
import type { Coordinate } from '../../../types/simulation';
import { bearingToPillar, nextTileToPillar, type Standing, spawnBearing } from '../route';

const small = (x: number, y: number): Standing => ({ position: [x, y], size: 1 });
/** The last step of a small one coming to the north-west pillar from the west lane. */
const lastStep = (others: readonly Standing[], random: number): Coordinate | null =>
  nextTileToPillar({ position: [26, 27], size: 1, pillar: 'NW', others, random: () => random });

describe('where a Nylocas stops at its pillar', () => {
  it('takes its first tile while that is free, whoever stands on the one beside it', () => {
    expect(lastStep([], 0.5)).toEqual([26, 28]);
    expect(lastStep([small(27, 28)], 0)).toEqual([26, 28]);
  });

  it('takes the free one beside it instead of stepping onto another', () => {
    expect(lastStep([small(26, 28)], 0.99)).toEqual([27, 28]);
  });

  it('steps onto another only once both are taken, where fewer stand', () => {
    expect(lastStep([small(26, 28), small(27, 28)], 0.99)).toEqual([26, 28]);
    expect(lastStep([small(26, 28), small(27, 28)], 0)).toEqual([27, 28]);
    expect(lastStep([small(26, 28), small(26, 28), small(27, 28)], 0.99)).toEqual([27, 28]);
  });

  it('walks through the others on the way', () => {
    const position: Coordinate = [30, 25];
    const next = nextTileToPillar({ position, size: 1, pillar: 'NW', others: [small(29, 26)], random: () => 0 });
    expect(next).toEqual([29, 26]);
  });
});

it.each<[string, Coordinate, number]>([
  ['the west lane', [17, 24], 1536],
  ['the south lane', [31, 9], 1024],
  ['the east lane', [46, 25], 512],
  ['a lane, as a split', [32, 16], 1024],
  ['inside the room, as a split', [30, 25], 768],
])('a new one in %s looks where it goes', (_, tile, angle) => {
  expect(spawnBearing(tile, 1, 'NW')).toBe(angle);
});

// Read off a recording: `20261229-143250-region-13122.jsonl`.
it.each<[Coordinate, number, 'NW' | 'NE' | 'SW' | 'SE', number]>([
  [[36, 28], 1, 'NE', 1175],
  [[35, 30], 1, 'NE', 1536],
  [[28, 29], 1, 'NW', 663],
  [[34, 29], 2, 'NE', 1472],
  [[37, 21], 1, 'SE', 0],
  [[27, 21], 1, 'SW', 151],
])('one on %s of size %i looks at the middle of the %s pillar', (tile, size, pillar, angle) => {
  expect(Math.abs(bearingToPillar(tile, size, pillar) - angle)).toBeLessThanOrEqual(1);
});
