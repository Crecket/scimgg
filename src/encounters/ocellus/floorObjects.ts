import type { Coordinate } from '../../types/simulation';
import { type OcellusQuadrant, QUADRANTS } from './arena';
import { OCELLUS_MIDDLE } from './constants';
import type { OcellusObject } from './snapshot';

type Placed = readonly [locId: number, x: number, y: number, rotation: number, shape?: number];
/** A fallen piece, by its middle tile and size. */
type Fallen = readonly [locId: number, x: number, y: number, width: number, length: number];

/** As the map places them (map square 64,88, level 1; cache 2772). */
const SLABS: Readonly<Record<OcellusQuadrant, readonly Placed[]>> = {
  sw: [
    [62924, 21, 28, 0],
    [62925, 18, 31, 1],
    [62894, 22, 32, 0, 22],
    [62895, 22, 32, 0],
  ],
  nw: [
    [62924, 18, 43, 1],
    [62925, 21, 43, 2],
    [62894, 22, 50, 1, 22],
    [62895, 22, 50, 3],
  ],
  ne: [
    [62925, 33, 43, 3],
    [62926, 33, 44, 2],
    [62894, 40, 50, 2, 22],
    [62895, 40, 50, 2],
  ],
  se: [
    [62924, 33, 31, 3],
    [62925, 33, 28, 0],
    [62894, 40, 32, 3, 22],
    [62895, 40, 32, 1],
  ],
};
const ARMS: readonly Placed[] = [
  [62927, 30, 44, 2],
  [62928, 18, 40, 1],
  [62928, 34, 40, 3],
  [62950, 30, 28, 0],
  [62954, 30, 26, 0],
  [62955, 30, 40, 2],
  [62951, 31, 28, 0, 22],
];
const FALLEN_ARMS: readonly Fallen[] = [
  [62933, 31, 33, 3, 11],
  [62934, 23, 41, 11, 3],
  [62935, 31, 49, 3, 11],
  [62936, 39, 41, 11, 3],
];
const RUINS: Readonly<Record<OcellusQuadrant, readonly Fallen[]>> = {
  sw: [
    [62937, 25, 31, 9, 6],
    [62938, 21, 36, 6, 8],
    [62939, 27, 37, 8, 8],
  ],
  nw: [
    [62940, 21, 47, 6, 9],
    [62941, 26, 52, 8, 6],
    [62942, 27, 46, 8, 8],
  ],
  ne: [
    [62943, 37, 52, 9, 6],
    [62944, 42, 47, 6, 8],
    [62945, 36, 46, 8, 8],
  ],
  se: [
    [62946, 42, 35, 6, 9],
    [62947, 37, 31, 8, 6],
    [62948, 36, 37, 8, 8],
  ],
};
/** The rocks across each arm, between the two quadrants beside it. */
const ROCKS: readonly {
  readonly between: readonly [OcellusQuadrant, OcellusQuadrant];
  readonly rocks: readonly Placed[];
}[] = [
  {
    between: ['nw', 'ne'],
    rocks: [
      [62688, 31, 45, 0, 22],
      [62686, 31, 48, 0, 22],
      [62690, 31, 51, 0, 22],
    ],
  },
  {
    between: ['sw', 'nw'],
    rocks: [
      [62687, 27, 41, 0, 22],
      [62686, 24, 41, 0, 22],
      [62689, 21, 41, 0, 22],
    ],
  },
  {
    between: ['sw', 'se'],
    rocks: [
      [62690, 31, 37, 0, 22],
      [62686, 31, 34, 0, 22],
      [62688, 31, 31, 0, 22],
    ],
  },
  {
    between: ['se', 'ne'],
    rocks: [
      [62689, 35, 41, 0, 22],
      [62686, 38, 41, 0, 22],
      [62687, 41, 41, 0, 22],
    ],
  },
];
const BLADE_LOC_ID = 62707;
const BLADE_SEQ_ID = 14873;

/** What the fight places and the map does not: written out, since the cache trim finds ids by this name. */
export const OCELLUS_PLACED_LOC_IDS = [
  62686, 62687, 62688, 62689, 62690, 62933, 62934, 62935, 62936, 62937, 62938, 62939, 62940, 62941, 62942, 62943, 62944,
  62945, 62946, 62947, 62948,
];

/** Left out of the static scene, since the fight takes them away. */
export const OCELLUS_FLOOR_LOC_IDS: readonly number[] = [
  ...new Set([...QUADRANTS.flatMap((quadrant) => SLABS[quadrant]), ...ARMS].map(([locId]) => locId)),
  62706,
];

const placed = ([locId, x, y, rotation, shape = 10]: Placed): OcellusObject => ({
  locId,
  tile: [x, y],
  rotation,
  shape,
});
const fallen = ([locId, x, y, width, length]: Fallen): OcellusObject => ({
  locId,
  tile: [x - Math.floor(width / 2), y - Math.floor(length / 2)],
  rotation: 0,
  shape: 10,
});

const WHOLE: readonly OcellusObject[] = [...QUADRANTS.flatMap((quadrant) => SLABS[quadrant]), ...ARMS].map(placed);

/** The floor in one piece, or in the quadrants that are left once the arms between them have fallen. */
export function floorObjects(open: readonly OcellusQuadrant[], inPieces: boolean): readonly OcellusObject[] {
  if (!inPieces) return WHOLE;
  return [
    ...open.flatMap((quadrant) => SLABS[quadrant]).map(placed),
    ...FALLEN_ARMS.map(fallen),
    ...QUADRANTS.filter((quadrant) => !open.includes(quadrant))
      .flatMap((quadrant) => RUINS[quadrant])
      .map(fallen),
    ...ROCKS.filter(({ between }) => between.every((quadrant) => open.includes(quadrant)))
      .flatMap(({ rocks }) => rocks)
      .map(placed),
  ];
}

export const bladeObject = (startTick: number): OcellusObject => ({
  locId: BLADE_LOC_ID,
  tile: [...OCELLUS_MIDDLE] as Coordinate,
  rotation: 0,
  shape: 10,
  seqId: BLADE_SEQ_ID,
  startTick,
});
