import { SOTETSEG_SPOTS } from '../encounters/sotetseg/constants';
import { PROJECTILE_STYLES, type ProjectileStyle, projectileSwapsByStyle } from './projectileStyles';
import { NO_SCENE_DISPLAY_EDITS, type SceneDisplayEdits } from './sceneDisplayEdits';

/**
 * Sotetseg Additions: what is drawn at Sotetseg, and nothing that reaches the fight or a recording.
 *
 * It draws his ranged (1607) and magic (1606) orbs, and his death ball (1604), as another boss's on the same flight:
 * each keeps its prayer, its timing and its impact. It mirrors ToB QoL's "Projectile Theme" and "Themed Death Ball"
 * (BSD-2, damencs/tob-qol 1dcf317412e5ecabfc8f2f337539d5db3c153e01, `SotetsegHandler.java` and
 * `SotetsegConstants.java`), whose CoX theme has no ball. The ToB style is his own orbs, so it is not offered.
 */
/** Another boss's projectiles, or his own. */
export type SotetsegProjectileStyle = Exclude<ProjectileStyle, 'tob'> | 'default';

export interface SotetsegAdditionsOptions {
  readonly projectileStyle: SotetsegProjectileStyle;
  readonly replaceDeathBall: boolean;
}

export const DEFAULT_SOTETSEG_ADDITIONS_OPTIONS: SotetsegAdditionsOptions = {
  projectileStyle: 'inferno',
  replaceDeathBall: true,
};

export const SOTETSEG_PROJECTILE_STYLES: ReadonlyArray<{
  readonly value: SotetsegProjectileStyle;
  readonly label: string;
}> = [
  { value: 'default', label: 'Default' },
  ...PROJECTILE_STYLES.flatMap(({ value, label }) => (value === 'tob' ? [] : [{ value, label }])),
];

/** The styles with a ball of their own. */
const DEATH_BALLS: ReadonlyMap<SotetsegProjectileStyle, number> = new Map([
  ['inferno', 1375],
  ['toa', 2176],
]);

/** Every replacement, for the render config to load (and so the trimmed cache to keep). */
export const SOTETSEG_REPLACEMENT_SPOT_ANIM_IDS: readonly number[] = [
  ...PROJECTILE_STYLES.flatMap(({ value, ranged, magic }) => (value === 'tob' ? [] : [ranged, magic])),
  ...DEATH_BALLS.values(),
];

const ORB_SWAPS: ReadonlyMap<ProjectileStyle | 'default', ReadonlyMap<number, number>> = projectileSwapsByStyle({
  ranged: SOTETSEG_SPOTS.rangedOrb,
  magic: SOTETSEG_SPOTS.magicOrb,
});

/** Whether `style` has a death ball to draw his as. */
export function hasSotetsegDeathBall(style: SotetsegProjectileStyle): boolean {
  return DEATH_BALLS.has(style);
}

/** What the plugin changes in the drawn scene, or nothing while it is off (`null`). */
export function sotetsegDisplayEdits(options: SotetsegAdditionsOptions | null): SceneDisplayEdits {
  const orbs = options && ORB_SWAPS.get(options.projectileStyle);
  if (!orbs) return NO_SCENE_DISPLAY_EDITS;
  const ball = options.replaceDeathBall ? DEATH_BALLS.get(options.projectileStyle) : undefined;
  return {
    ...NO_SCENE_DISPLAY_EDITS,
    projectileSpotAnims: ball === undefined ? orbs : new Map([...orbs, [SOTETSEG_SPOTS.ball, ball]]),
  };
}

export function parseSotetsegAdditionsOptions(value: unknown): SotetsegAdditionsOptions {
  const source = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  const defaults = DEFAULT_SOTETSEG_ADDITIONS_OPTIONS;
  return {
    projectileStyle:
      SOTETSEG_PROJECTILE_STYLES.find(({ value: style }) => style === source.projectileStyle)?.value ??
      defaults.projectileStyle,
    replaceDeathBall:
      typeof source.replaceDeathBall === 'boolean' ? source.replaceDeathBall : defaults.replaceDeathBall,
  };
}
