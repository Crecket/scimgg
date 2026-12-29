import { type NylocasStyle, nylocasLook } from '../npcs/nylocas/constants';
import { NO_SCENE_DISPLAY_EDITS, type SceneDisplayEdits } from './sceneDisplayEdits';

/**
 * Nylocas Additions: display options players use in the Nylocas room, drawn only. A hidden LOC keeps
 * its collision and line-of-sight blocking; nothing here reaches the fight. A recording carries it
 * for display (`ReplayPluginSettings`).
 *
 * The three hide options are ToB QoL's "Hide Objects" (BSD-2, damencs/tob-qol
 * 1dcf317412e5ecabfc8f2f337539d5db3c153e01, `rooms/nylocas/NylocasHandler.java`), one switch each
 * instead of a list of combinations, and Recolor menu is its option of that name. Draw pillars is Vardorvis Additions' option: it outlines the
 * pillars' tiles while they are hidden, since they still block.
 */
export interface NylocasAdditionsOptions {
  readonly hidePillars: boolean;
  /** Outlines the pillar tiles while {@link NylocasAdditionsOptions.hidePillars} hides the pillars. */
  readonly drawPillars: boolean;
  readonly hideWebs: boolean;
  readonly hideWalls: boolean;
  /** Writes a wave Nylocas in menus in the color of the style that hurts it. */
  readonly recolorMenu: boolean;
}

/** What hides once the plugin is on: what blocks the view. The walls stay as the game draws them. */
export const DEFAULT_NYLOCAS_ADDITIONS_OPTIONS: NylocasAdditionsOptions = {
  hidePillars: true,
  drawPillars: true,
  hideWebs: true,
  hideWalls: false,
  recolorMenu: true,
};

/** ToB QoL's default colors. */
const MENU_COLORS: Readonly<Record<NylocasStyle, string>> = { magic: '#00ffff', range: '#00ff00', melee: '#ffbcbc' };
const npcMenuColor = (npcTypeId: number): string | undefined => {
  const look = nylocasLook(npcTypeId);
  return look && MENU_COLORS[look.style];
};

/** ToB QoL's ids, and the support as it falls and once it is down. The others are placed in cache 2772's map square (51, 66) (`nylocasAdditions.cache.test.ts`). */
export const NYLOCAS_PILLAR_LOC_IDS: ReadonlySet<number> = new Set([32862, 32863, 32864]);
export const NYLOCAS_WEB_LOC_IDS: ReadonlySet<number> = new Set([32865, 32937, 32939]);
export const NYLOCAS_WALL_LOC_IDS: ReadonlySet<number> = new Set([32876, 32899]);

/** Light, as the ground under the pillars is black. */
const PILLAR_OUTLINE_COLOR = '#c8c8c8';

const NO_LOC_IDS: ReadonlySet<number> = new Set();
const editsCache = new Map<string, SceneDisplayEdits>();

/** What the plugin changes in the drawn scene, or nothing while it is off (`null`). The same object while the choice holds. */
export function nylocasDisplayEdits(options: NylocasAdditionsOptions | null): SceneDisplayEdits {
  if (!options) return NO_SCENE_DISPLAY_EDITS;
  const { hidePillars, drawPillars, hideWebs, hideWalls, recolorMenu } = options;
  if (!hidePillars && !hideWebs && !hideWalls && !recolorMenu) return NO_SCENE_DISPLAY_EDITS;
  const outlinePillars = hidePillars && drawPillars;
  const key = `${hidePillars}:${outlinePillars}:${hideWebs}:${hideWalls}:${recolorMenu}`;
  let edits = editsCache.get(key);
  if (!edits) {
    edits = {
      ...NO_SCENE_DISPLAY_EDITS,
      hiddenLocIds: new Set([
        ...(hidePillars ? NYLOCAS_PILLAR_LOC_IDS : []),
        ...(hideWebs ? NYLOCAS_WEB_LOC_IDS : []),
        ...(hideWalls ? NYLOCAS_WALL_LOC_IDS : []),
      ]),
      outlinedLocIds: outlinePillars ? NYLOCAS_PILLAR_LOC_IDS : NO_LOC_IDS,
      outlinedLocColor: PILLAR_OUTLINE_COLOR,
      ...(recolorMenu && { npcMenuColor }),
    };
    editsCache.set(key, edits);
  }
  return edits;
}

export function parseNylocasAdditionsOptions(value: unknown): NylocasAdditionsOptions {
  const source = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  const flag = (key: keyof NylocasAdditionsOptions) =>
    typeof source[key] === 'boolean' ? source[key] : DEFAULT_NYLOCAS_ADDITIONS_OPTIONS[key];
  return {
    hidePillars: flag('hidePillars'),
    drawPillars: flag('drawPillars'),
    hideWebs: flag('hideWebs'),
    hideWalls: flag('hideWalls'),
    recolorMenu: flag('recolorMenu'),
  };
}
