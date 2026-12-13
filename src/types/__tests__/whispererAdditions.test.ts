import { describe, expect, it } from 'vitest';
import { WHISPERER_SPOTANIMS } from '../../encounters/whisperer/constants';
import { WHISPERER_RENDER_CONFIG } from '../../encounters/whisperer/renderConfig';
import { PROJECTILE_STYLES } from '../projectileStyles';
import { NO_SCENE_DISPLAY_EDITS } from '../sceneDisplayEdits';
import {
  DEFAULT_WHISPERER_ADDITIONS_OPTIONS,
  parseWhispererAdditionsOptions,
  whispererDisplayEdits,
} from '../whispererAdditions';

describe('Whisperer Additions', () => {
  it('edits nothing while off', () => {
    expect(whispererDisplayEdits(null)).toBe(NO_SCENE_DISPLAY_EDITS);
  });

  it("draws her ranged and magic shots as the chosen style's, all loaded, and hides nothing", () => {
    // DT2 Boss Utilities' `WhispererStyle` (BSD-2, DominickCobb-rs/DT2-Boss-Failure e679234): range then magic.
    const expected = { inferno: [1378, 1380], cox: [1343, 1341], tob: [1607, 1606], toa: [2241, 2224] } as const;
    for (const { value } of PROJECTILE_STYLES) {
      const edits = whispererDisplayEdits({ projectileStyle: value });
      expect([...edits.projectileSpotAnims]).toEqual([
        [WHISPERER_SPOTANIMS.ranged, expected[value][0]],
        [WHISPERER_SPOTANIMS.magic, expected[value][1]],
      ]);
      for (const id of expected[value]) expect(WHISPERER_RENDER_CONFIG.spotAnimIds).toContain(id);
      expect(edits.hiddenLocIds.size + edits.outlinedLocIds.size).toBe(0);
      expect(whispererDisplayEdits({ projectileStyle: value })).toBe(edits);
    }
  });

  it('keeps a valid stored style and defaults an invalid one', () => {
    expect(parseWhispererAdditionsOptions({ projectileStyle: 'toa' })).toEqual({ projectileStyle: 'toa' });
    for (const stored of [{ projectileStyle: 'zuk' }, null, 'cox']) {
      expect(parseWhispererAdditionsOptions(stored)).toEqual(DEFAULT_WHISPERER_ADDITIONS_OPTIONS);
    }
  });
});
