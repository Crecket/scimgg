import { WHISPERER_SPOTANIMS } from '../encounters/whisperer/constants';
import { type ProjectileStyle, parseProjectileStyle, projectileSwapsByStyle } from './projectileStyles';
import { NO_SCENE_DISPLAY_EDITS, type SceneDisplayEdits } from './sceneDisplayEdits';

/**
 * Whisperer Additions: draws her volley's ranged (2444) and magic (2445) shots as another boss's on the same flight, and
 * nothing else: each shot keeps its style, its prayer and its impact, and nothing here reaches the fight or a recording.
 * Mirrors DT2 Boss Utilities' "Whisperer projectiles" (BSD-2, DominickCobb-rs/DT2-Boss-Failure
 * e6792347a8f36bc3e70943f8ba10b478232c5172, `whispererUtils/WhispererProjectileSwapper.java`), whose `Default` style,
 * leaving them as they are, is this plugin off.
 */
export interface WhispererAdditionsOptions {
  readonly projectileStyle: ProjectileStyle;
}

/** CoX, as Vardorvis Additions starts. */
export const DEFAULT_WHISPERER_ADDITIONS_OPTIONS: WhispererAdditionsOptions = { projectileStyle: 'cox' };

const EDITS_BY_STYLE: ReadonlyMap<ProjectileStyle, SceneDisplayEdits> = new Map(
  [...projectileSwapsByStyle(WHISPERER_SPOTANIMS)].map(([style, projectileSpotAnims]) => [
    style,
    { ...NO_SCENE_DISPLAY_EDITS, projectileSpotAnims },
  ]),
);

/** What the plugin changes in the drawn scene, or nothing while it is off (`null`): the same object while the choice holds. */
export function whispererDisplayEdits(options: WhispererAdditionsOptions | null): SceneDisplayEdits {
  return (options && EDITS_BY_STYLE.get(options.projectileStyle)) ?? NO_SCENE_DISPLAY_EDITS;
}

export function parseWhispererAdditionsOptions(value: unknown): WhispererAdditionsOptions {
  const source = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  return {
    projectileStyle: parseProjectileStyle(source.projectileStyle, DEFAULT_WHISPERER_ADDITIONS_OPTIONS.projectileStyle),
  };
}
