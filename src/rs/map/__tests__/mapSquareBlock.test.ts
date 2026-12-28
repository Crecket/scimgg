import { describe, expect, it } from 'vitest';
import type { MapSquareData } from '../MapLoader';
import { getMapSquareBlock, locationsFromLevel, mapSquareFromLevel } from '../mapSquareBlock';

describe('getMapSquareBlock', () => {
  it('returns only the center square when the radius is omitted', () => {
    expect(getMapSquareBlock()).toEqual([{ dx: 0, dy: 0, tileOffsetX: 0, tileOffsetY: 0 }]);
  });

  it('maps only the requested relative squares to 64-tile offsets', () => {
    const block = getMapSquareBlock([
      { dx: -1, dy: 0 },
      { dx: 0, dy: -1 },
      { dx: 0, dy: 0 },
      { dx: 0, dy: 1 },
      { dx: 1, dy: 0 },
    ]);

    expect(block).toEqual([
      { dx: -1, dy: 0, tileOffsetX: -64, tileOffsetY: 0 },
      { dx: 0, dy: -1, tileOffsetX: 0, tileOffsetY: -64 },
      { dx: 0, dy: 0, tileOffsetX: 0, tileOffsetY: 0 },
      { dx: 0, dy: 1, tileOffsetX: 0, tileOffsetY: 64 },
      { dx: 1, dy: 0, tileOffsetX: 64, tileOffsetY: 0 },
    ]);
  });
});

describe('a square loaded from another of its levels', () => {
  const planes = <T>(make: (level: number) => T) => [0, 1, 2, 3].map((level) => [make(level)]);
  const square: MapSquareData = {
    mapX: 52,
    mapY: 67,
    tileHeights: planes((level) => Int32Array.of(-level * 240)),
    tileUnderlays: planes((level) => Uint16Array.of(level + 1)),
    tileOverlays: planes((level) => Int16Array.of(level + 1)),
    tileShapes: planes((level) => Uint8Array.of(level)),
    tileRotations: planes((level) => Uint8Array.of(level)),
    tileRenderFlags: planes((level) => Uint8Array.of(level)),
    tileLightOcclusions: planes((level) => Uint8Array.of(level)),
  };

  it('has that level as its level 0 and nothing above, and leaves the loaded square alone', () => {
    const moved = mapSquareFromLevel(square, 3);
    expect(moved.tileOverlays.map(([row]) => row[0])).toEqual([4, 0, 0, 0]);
    expect(moved.tileHeights[0][0][0]).toBe(-720);
    expect(square.tileOverlays.map(([row]) => row[0])).toEqual([1, 2, 3, 4]);
    expect(mapSquareFromLevel(square, 3)).toBe(moved);
    expect(mapSquareFromLevel(square)).toBe(square);
  });

  it('keeps the objects of that level only', () => {
    const loc = { id: 1, localX: 2, localY: 3, type: 10, rotation: 0 };
    const locations = [
      { ...loc, level: 0 },
      { ...loc, id: 5, level: 3 },
    ];
    expect(locationsFromLevel({ mapX: 52, mapY: 67, locations }, 3).locations).toEqual([{ ...loc, id: 5, level: 0 }]);
  });
});
