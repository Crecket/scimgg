import { describe, expect, it } from 'vitest';
import { SOTETSEG_RENDER_CONFIG } from '../../encounters/sotetseg/renderConfig';
import { NO_SCENE_DISPLAY_EDITS } from '../sceneDisplayEdits';
import {
  DEFAULT_SOTETSEG_ADDITIONS_OPTIONS,
  parseSotetsegAdditionsOptions,
  type SotetsegAdditionsOptions,
  sotetsegDisplayEdits,
  sotetsegReplacedSounds,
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

  it('hides the walls, the rocks and the white light, each on its own option', () => {
    const edits = (options: Partial<SotetsegAdditionsOptions>) => {
      const { hiddenLocIds, hideInterfaceOverlay } = sotetsegDisplayEdits({
        ...DEFAULT_SOTETSEG_ADDITIONS_OPTIONS,
        hideWalls: false,
        ...options,
      });
      return [[...hiddenLocIds].sort(), hideInterfaceOverlay];
    };
    expect(edits({})).toEqual([[], false]);
    expect(edits({ hideShadowRealmRocks: true })).toEqual([[33063, 33064, 33065], false]);
    expect(edits({ hideWhiteScreen: true })).toEqual([[], true]);
    // Boss Wall Remover's list for his room (BSD-2, Need-Femboy/SoteWallRemover 3a2cc5ff, `Bosses.java`).
    const walls = [33044, ...Array.from({ length: 14 }, (_, i) => 33046 + i)];
    expect(edits({ hideWalls: true })).toEqual([walls, false]);
    expect(edits({ hideWalls: true, hideShadowRealmRocks: true })).toEqual([[...walls, 33063, 33064, 33065], false]);
  });

  it("plays the horn for the ball's sound only while the alarm is on", () => {
    expect(sotetsegReplacedSounds(null)).toBeNull();
    expect(sotetsegReplacedSounds(DEFAULT_SOTETSEG_ADDITIONS_OPTIONS)).toBeNull();
    const alarmed = sotetsegReplacedSounds({ ...DEFAULT_SOTETSEG_ADDITIONS_OPTIONS, deathBallAlarm: true });
    expect([...(alarmed ?? [])]).toEqual([[3994, 3302]]);
  });

  it('keeps valid stored options and defaults missing or invalid ones', () => {
    const stored = {
      projectileStyle: 'default',
      replaceDeathBall: false,
      hideWalls: false,
      hideWhiteScreen: true,
      hideShadowRealmRocks: true,
      deathBallAlarm: true,
    };
    expect(parseSotetsegAdditionsOptions(stored)).toEqual(stored);
    // The ToB style is his own orbs.
    for (const invalid of [{ projectileStyle: 'tob', replaceDeathBall: 'no' }, null, 'cox']) {
      expect(parseSotetsegAdditionsOptions(invalid)).toEqual(DEFAULT_SOTETSEG_ADDITIONS_OPTIONS);
    }
  });
});
