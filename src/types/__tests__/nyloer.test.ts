import { describe, expect, it } from 'vitest';
import { DEFAULT_NYLOER_OPTIONS as defaults, nyloerDarkenPoint, parseNyloerOptions } from '../nyloer';

describe('Nyloer options', () => {
  it("darkens at the guide's wave and tick for each boss spawn", () => {
    const point = (darkenFor: typeof defaults.darkenFor) => {
      const found = nyloerDarkenPoint({ ...defaults, darkenFor, darkenWave: 12, darkenOffset: 3 });
      return found && [found.wave, found.offset];
    };
    expect(point(defaults.darkenFor)).toEqual([28, 0]);
    expect(point('2:48.0')).toEqual([26, 0]);
    expect(point('2:50.4')).toEqual([27, 0]);
    expect(point('2:52.8')).toEqual([27, 4]);
    expect(point('2:55.2')).toEqual([28, 0]);
    expect(point('custom')).toEqual([12, 3]);
    expect(point('off')).toBeNull();
  });

  it('keeps what is valid and takes the default for the rest', () => {
    expect(parseNyloerOptions(undefined)).toEqual(defaults);
    expect(
      parseNyloerOptions({ waveNumbers: 0, darkenFor: 'custom', darkenWave: 32, darkenOffset: 4, outline: 'big' }),
    ).toEqual({ ...defaults, darkenFor: 'custom', darkenOffset: 4, outline: 'big' });
    const all = { ...defaults, darkenFor: 'off', darkenWave: 1, outline: 'off', roleFirst: false };
    expect(parseNyloerOptions(all)).toEqual(all);
  });
});
