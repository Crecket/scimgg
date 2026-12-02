import { describe, expect, it } from 'vitest';
import { isInsidePathfinderArea, PATHFINDER_ID } from '../../../encounters/leviathan/pathfinder';
import type { Coordinate } from '../../../types/simulation';
import { PATHFINDER_GLOW, pathfinderAreaBounds, pathfinderAreaEdges, pathfinderGlow } from '../leviathanSceneBuilder';

describe('pathfinder area outline', () => {
  it('bounds exactly the tiles the mechanic counts as inside', () => {
    const position: Coordinate = [26, 41];
    const centre: Coordinate = [27, 42];
    const [[minX, minY], [maxX, maxY]] = pathfinderAreaBounds(position);
    expect([maxX - minX + 1, maxY - minY + 1]).toEqual([7, 7]);
    for (let x = minX - 2; x <= maxX + 2; x++) {
      for (let y = minY - 2; y <= maxY + 2; y++) {
        const outlined = x >= minX && x <= maxX && y >= minY && y <= maxY;
        expect(outlined, `${x},${y}`).toBe(isInsidePathfinderArea(centre, [x, y]));
      }
    }
  });

  it('draws a closed square on the outer tile corners', () => {
    expect(pathfinderAreaEdges([10, 20])).toEqual([
      [
        [8, 18],
        [15, 18],
      ],
      [
        [15, 18],
        [15, 25],
      ],
      [
        [15, 25],
        [8, 25],
      ],
      [
        [8, 25],
        [8, 18],
      ],
    ]);
  });
});

describe('pathfinder glow', () => {
  const pathfinder = { id: PATHFINDER_ID, alive: true, position: [26, 41] as Coordinate };
  const state = (playerPosition: Coordinate, npcs = [pathfinder]) =>
    ({ npcs, playerPosition }) as unknown as Parameters<typeof pathfinderGlow>[0];

  it("glows the recorded tint on a player inside the live pathfinder's area, edge included", () => {
    expect(pathfinderGlow(state([27, 42]))).toBe(PATHFINDER_GLOW);
    expect(pathfinderGlow(state([30, 45]))).toBe(PATHFINDER_GLOW);
    expect(PATHFINDER_GLOW).toEqual([9, 7, 70, 70]);
  });

  it('has no glow outside its area, or with no pathfinder up', () => {
    expect(pathfinderGlow(state([31, 42]))).toBeNull();
    expect(pathfinderGlow(state([27, 42], []))).toBeNull();
    expect(pathfinderGlow(state([27, 42], [{ ...pathfinder, alive: false }]))).toBeNull();
  });
});
