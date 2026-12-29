import { SOTETSEG_ALARM_SOUND_ID, SOTETSEG_SOUNDS, SOTETSEG_SPOTS } from '../encounters/sotetseg/constants';
import { PROJECTILE_STYLES, type ProjectileStyle, projectileSwapsByStyle } from './projectileStyles';
import { NO_SCENE_DISPLAY_EDITS, type SceneDisplayEdits } from './sceneDisplayEdits';

/**
 * Sotetseg Additions: what is drawn and heard at Sotetseg, and nothing that reaches the fight.
 *
 * All but the walls mirror ToB QoL (BSD-2, damencs/tob-qol 1dcf317412e5ecabfc8f2f337539d5db3c153e01,
 * `SotetsegHandler.java` and `SotetsegConstants.java`):
 *
 * - Projectile style draws his ranged (1607) and magic (1606) orbs, and Replace death ball his ball (1604), as another
 *   boss's on the same flight: each keeps its prayer, its timing and its impact. The CoX style has no ball, and the ToB
 *   style is his own orbs, so it is not offered.
 * - Hide white screen leaves out the light as a maze begins, and Hide Shadow Realm rocks the rocks around the runner's.
 * - Death ball alarm plays the Barbarian Assault horn for the ball's sound. ToB QoL plays a clip of its own.
 *
 * Hide walls leaves out the arena's curved wall, as Boss Wall Remover does (BSD-2, Need-Femboy/SoteWallRemover
 * 3a2cc5ffccc491e5703c7b3363a11f374e96babc, `Bosses.java`). Walls and rocks still block as before.
 */
/** Another boss's projectiles, or his own. */
export type SotetsegProjectileStyle = Exclude<ProjectileStyle, 'tob'> | 'default';

export interface SotetsegAdditionsOptions {
  readonly projectileStyle: SotetsegProjectileStyle;
  readonly replaceDeathBall: boolean;
  readonly hideWalls: boolean;
  readonly hideWhiteScreen: boolean;
  readonly hideShadowRealmRocks: boolean;
  readonly deathBallAlarm: boolean;
}

/** As those plugins start, but for a style, so that switching this one on shows something. */
export const DEFAULT_SOTETSEG_ADDITIONS_OPTIONS: SotetsegAdditionsOptions = {
  projectileStyle: 'inferno',
  replaceDeathBall: true,
  hideWalls: true,
  hideWhiteScreen: false,
  hideShadowRealmRocks: false,
  deathBallAlarm: false,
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

export const SOTETSEG_WALL_LOC_IDS: ReadonlySet<number> = new Set([
  33044, 33046, 33047, 33048, 33049, 33050, 33051, 33052, 33053, 33054, 33055, 33056, 33057, 33058, 33059,
]);
export const SOTETSEG_ROCK_LOC_IDS: ReadonlySet<number> = new Set([33063, 33064, 33065]);

/** His ball's sound, and the horn that takes its place. */
const DEATH_BALL_ALARM: ReadonlyMap<number, number> = new Map([[SOTETSEG_SOUNDS.ball.id, SOTETSEG_ALARM_SOUND_ID]]);

/** Whether `style` has a death ball to draw his as. */
export function hasSotetsegDeathBall(style: SotetsegProjectileStyle): boolean {
  return DEATH_BALLS.has(style);
}

/** What the plugin changes in the drawn scene, or nothing while it is off (`null`). */
export function sotetsegDisplayEdits(options: SotetsegAdditionsOptions | null): SceneDisplayEdits {
  if (!options) return NO_SCENE_DISPLAY_EDITS;
  const { projectileStyle, replaceDeathBall, hideWalls, hideWhiteScreen, hideShadowRealmRocks } = options;
  const ball = replaceDeathBall ? DEATH_BALLS.get(projectileStyle) : undefined;
  return {
    ...NO_SCENE_DISPLAY_EDITS,
    hiddenLocIds: new Set([
      ...(hideWalls ? SOTETSEG_WALL_LOC_IDS : []),
      ...(hideShadowRealmRocks ? SOTETSEG_ROCK_LOC_IDS : []),
    ]),
    projectileSpotAnims: new Map([
      ...(ORB_SWAPS.get(projectileStyle) ?? []),
      ...(ball === undefined ? [] : [[SOTETSEG_SPOTS.ball, ball] as const]),
    ]),
    hideInterfaceOverlay: hideWhiteScreen,
  };
}

/** The sounds the plugin plays others for, or null for none. */
export function sotetsegReplacedSounds(options: SotetsegAdditionsOptions | null): ReadonlyMap<number, number> | null {
  return options?.deathBallAlarm ? DEATH_BALL_ALARM : null;
}

export function parseSotetsegAdditionsOptions(value: unknown): SotetsegAdditionsOptions {
  const source = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  const defaults = DEFAULT_SOTETSEG_ADDITIONS_OPTIONS;
  const flag = (key: Exclude<keyof SotetsegAdditionsOptions, 'projectileStyle'>) => {
    const stored = source[key];
    return typeof stored === 'boolean' ? stored : defaults[key];
  };
  return {
    projectileStyle:
      SOTETSEG_PROJECTILE_STYLES.find(({ value: style }) => style === source.projectileStyle)?.value ??
      defaults.projectileStyle,
    replaceDeathBall: flag('replaceDeathBall'),
    hideWalls: flag('hideWalls'),
    hideWhiteScreen: flag('hideWhiteScreen'),
    hideShadowRealmRocks: flag('hideShadowRealmRocks'),
    deathBallAlarm: flag('deathBallAlarm'),
  };
}
