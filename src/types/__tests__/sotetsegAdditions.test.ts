import { describe, expect, it } from 'vitest';
import { SOTETSEG_RENDER_CONFIG } from '../../encounters/sotetseg/renderConfig';
import { NO_SCENE_DISPLAY_EDITS } from '../sceneDisplayEdits';
import {
  DEFAULT_SOTETSEG_ADDITIONS_OPTIONS,
  parseSotetsegAdditionsOptions,
  type SotetsegAdditionsOptions,
  sotetsegDisplayEdits,
} from '../sotetsegAdditions';

const swaps = (options: Partial<SotetsegAdditionsOptions>) =>
  Object.fromEntries(sotetsegDisplayEdits({ ...DEFAULT_SOTETSEG_ADDITIONS_OPTIONS, ...options }).projectileSpotAnims);

describe('Sotetseg Additions', () => {
  it('edits nothing while off or on Default', () => {
    expect(sotetsegDisplayEdits(null)).toBe(NO_SCENE_DISPLAY_EDITS);
    expect(swaps({ projectileStyle: 'default' })).toEqual({});
  });

  it("draws his ranged orb, magic orb and ball as the chosen style's, all loaded", () => {
    // ToB QoL's `SotetsegConstants` (BSD-2, damencs/tob-qol 1dcf3174). Its CoX theme leaves the ball as it is.
    const expected = {
      inferno: { 1607: 1378, 1606: 1380, 1604: 1375 },
      toa: { 1607: 2241, 1606: 2224, 1604: 2176 },
      cox: { 1607: 1343, 1606: 1341 },
    } as const;
    for (const projectileStyle of ['inferno', 'toa', 'cox'] as const) {
      expect(swaps({ projectileStyle })).toEqual(expected[projectileStyle]);
      for (const id of Object.values(expected[projectileStyle])) {
        expect(SOTETSEG_RENDER_CONFIG.spotAnimIds).toContain(id);
      }
    }
  });

  it('leaves the ball alone when told to', () => {
    expect(swaps({ replaceDeathBall: false })).toEqual({ 1607: 1378, 1606: 1380 });
  });

  it('keeps valid stored options and defaults missing or invalid ones', () => {
    const stored = { projectileStyle: 'default', replaceDeathBall: false };
    expect(parseSotetsegAdditionsOptions(stored)).toEqual(stored);
    // The ToB style is his own orbs.
    for (const invalid of [{ projectileStyle: 'tob', replaceDeathBall: 'no' }, null, 'cox']) {
      expect(parseSotetsegAdditionsOptions(invalid)).toEqual(DEFAULT_SOTETSEG_ADDITIONS_OPTIONS);
    }
  });
});
