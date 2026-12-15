import type { Coordinate } from '../../types/simulation';
import { TENTACLE_DISTANCE } from './constants';

const VOLLEY_TENTACLES = 7;

export interface TentacleWave {
  readonly spawnTick: number;
  /** The tile they converge on: the player's as they rise. */
  readonly target: Coordinate;
  readonly ids: readonly string[];
  /** Every tile a tentacle of the wave lashes across. */
  readonly tiles: ReadonlySet<string>;
}

const COMPASS: readonly Coordinate[] = [
  [0, 1],
  [1, 1],
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, -1],
  [-1, 0],
  [-1, 1],
];

export interface TentacleSpot {
  readonly center: Coordinate;
  /** OSRS angle towards the tile it converges on. */
  readonly facing: number;
  /** The tiles of its lash, from beside it to the tile it converges on. */
  readonly path: readonly Coordinate[];
}

/**
 * Tentacles round the player's tile on `count` of the eight compass directions. A volley's are an Awakened "X" of seven
 * (Wiki: "seven tentacles", "all but one random area"). Her other Awakened formation, six side by side after the fourth
 * special, has no known tiles and is left out (question 4).
 */
export function tentacleSpots([x, y]: Coordinate, random: () => number, count = VOLLEY_TENTACLES): TentacleSpot[] {
  const directions = COMPASS.map((_, index) => index);
  while (directions.length > count) directions.splice(Math.floor(random() * directions.length), 1);
  return directions.map((index) => {
    const [dx, dy] = COMPASS[index];
    return {
      center: [x + dx * TENTACLE_DISTANCE, y + dy * TENTACLE_DISTANCE],
      // Compass points run clockwise from north in eighths; OSRS angles clockwise from south in 2048ths.
      facing: (index * 256) % 2048,
      path: Array.from({ length: TENTACLE_DISTANCE }, (_, step): Coordinate => {
        const left = TENTACLE_DISTANCE - 1 - step;
        return [x + dx * left, y + dy * left];
      }),
    };
  });
}
