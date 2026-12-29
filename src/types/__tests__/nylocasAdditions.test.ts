import { describe, expect, it } from 'vitest';
import {
  DEFAULT_NYLOCAS_ADDITIONS_OPTIONS as defaults,
  NYLOCAS_PILLAR_LOC_IDS,
  NYLOCAS_WALL_LOC_IDS,
  NYLOCAS_WEB_LOC_IDS,
  nylocasDisplayEdits,
  parseNylocasAdditionsOptions,
} from '../nylocasAdditions';
import { NO_SCENE_DISPLAY_EDITS } from '../sceneDisplayEdits';

const none = { hidePillars: false, drawPillars: true, hideWebs: false, hideWalls: false };

describe('nylocasDisplayEdits', () => {
  it('edits nothing while off or with nothing hidden', () => {
    expect(nylocasDisplayEdits(null)).toBe(NO_SCENE_DISPLAY_EDITS);
    expect(nylocasDisplayEdits(none)).toBe(NO_SCENE_DISPLAY_EDITS);
  });

  it.each([
    ['hidePillars', NYLOCAS_PILLAR_LOC_IDS],
    ['hideWebs', NYLOCAS_WEB_LOC_IDS],
    ['hideWalls', NYLOCAS_WALL_LOC_IDS],
  ] as const)('%s hides only its own objects, the same object while the choice holds', (key, ids) => {
    const edits = nylocasDisplayEdits({ ...none, [key]: true });
    expect(edits.hiddenLocIds).toEqual(ids);
    expect(nylocasDisplayEdits({ ...none, [key]: true })).toBe(edits);
  });

  it('outlines the pillar tiles only while the pillars are hidden', () => {
    expect(nylocasDisplayEdits(defaults).outlinedLocIds).toBe(NYLOCAS_PILLAR_LOC_IDS);
    expect(nylocasDisplayEdits({ ...defaults, drawPillars: false }).outlinedLocIds.size).toBe(0);
    expect(nylocasDisplayEdits({ ...defaults, hidePillars: false }).outlinedLocIds.size).toBe(0);
  });

  it('reads stored options one by one, falling back to the defaults', () => {
    expect(parseNylocasAdditionsOptions({ hideWalls: true, hideWebs: 'no' })).toEqual({ ...defaults, hideWalls: true });
    expect(parseNylocasAdditionsOptions(null)).toEqual(defaults);
  });
});
