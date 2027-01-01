import type { NpcSnapshot, SimulationState } from './simulation';

/** What a plugin draws on one NPC. An NPC no plugin lets be drawn gets none of it. */
export interface SceneNpcMark {
  /** Written at its feet; on NPCs that share a tile, one below another in the order given. */
  readonly label?: { readonly text: string; readonly color: string };
  /** Outlines the tiles under its model, in `#rrggbb`. */
  readonly outlineColor?: string;
}

/**
 * What an encounter plugin changes in how the scene is drawn, and nothing else: LOCs and spotanims left undrawn,
 * projectile spotanims drawn as others, hitpoints written over NPCs and the encounter's flashes left out. Collision, line of sight, timing and the replayed state
 * never read it. The plugin builds it (for example `vardorvisDisplayEdits`), so the scene needs no
 * knowledge of which encounter or plugin asked.
 */
export interface SceneDisplayEdits {
  /** LOC ids whose placements are not drawn or offered in menus; they still block as before. */
  readonly hiddenLocIds: ReadonlySet<number>;
  /** LOC ids whose footprints are outlined on the floor, drawn or not (`SceneCompositor`). */
  readonly outlinedLocIds: ReadonlySet<number>;
  /** Their outline's `#rrggbb` color. Omitted, the pillar Additions plugins' own dark one. */
  readonly outlinedLocColor?: string;
  /** Projectile spotanim id to the spotanim drawn on its flight instead. */
  readonly projectileSpotAnims: ReadonlyMap<number, number>;
  /** Spotanims left undrawn wherever they play; their sounds stay. */
  readonly hiddenSpotAnimIds?: ReadonlySet<number>;
  /** NPC types whose current hitpoints are written over them while their health bar is drawn. */
  readonly hpTextNpcTypeIds: ReadonlySet<number>;
  /** The marks on this frame's NPCs, by NPC id. Asked every frame. */
  readonly npcMarks?: (state: SimulationState) => ReadonlyMap<string, SceneNpcMark>;
  /** The `#rrggbb` an NPC's name takes in menus and over the cursor, or undefined for its usual one. */
  readonly npcMenuColor?: (npcTypeId: number) => string | undefined;
  /** Whether an NPC is left undrawn, its bars, splats and marks with it, and cannot be clicked. */
  readonly hidesNpc?: (npc: Pick<NpcSnapshot, 'npcTypeId' | 'alive' | 'deathForeseen'>) => boolean;
  /** The encounter's on-screen interface (`EncounterPresentationModule.interfaceOverlay`) leaves out the light it flashes over the view. */
  readonly hideScreenFlash: boolean;
}

const NO_IDS: ReadonlySet<number> = new Set();

export const NO_SCENE_DISPLAY_EDITS: SceneDisplayEdits = {
  hiddenLocIds: NO_IDS,
  outlinedLocIds: NO_IDS,
  projectileSpotAnims: new Map(),
  hpTextNpcTypeIds: NO_IDS,
  hideScreenFlash: false,
};

const unions = new WeakMap<ReadonlySet<number>, WeakMap<ReadonlySet<number>, ReadonlySet<number>>>();

/**
 * The LOC ids neither `pillars` nor `edits` lets draw: one of them as given when the other hides
 * nothing, else their union memoised on the two sets, so the set object holds while the choice
 * does (`LocRenderer.setHiddenLocIds`).
 */
export function hiddenSceneLocIds(
  pillars: ReadonlySet<number>,
  edits: SceneDisplayEdits | null | undefined,
): ReadonlySet<number> {
  const hidden = edits?.hiddenLocIds ?? NO_IDS;
  if (hidden.size === 0) return pillars;
  if (pillars.size === 0) return hidden;
  let byHidden = unions.get(pillars);
  if (!byHidden) {
    byHidden = new WeakMap();
    unions.set(pillars, byHidden);
  }
  let union = byHidden.get(hidden);
  if (!union) {
    union = new Set([...pillars, ...hidden]);
    byHidden.set(hidden, union);
  }
  return union;
}
