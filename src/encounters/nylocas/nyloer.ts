import { NYLOCAS_BURST_AGE, type NylocasLook, type NylocasStyle, nylocasLook } from '../../npcs/nylocas/constants';
import { type NyloerOptions, nyloerDarkenPoint } from '../../types/nyloer';
import type { SceneNpcMark } from '../../types/sceneDisplayEdits';
import type { NpcSnapshot, SimulationState } from '../../types/simulation';
import { type NylocasRole, nylocasRole } from './roles';
import { NYLOCAS_CYCLE } from './waves';

/**
 * What Nyloer draws in the Nylocas room, from EIKOOT/nyloer (BSD-2-Clause) at 9b400ec733fb7d83c261affee4b8edf4feb3fb5f, under
 * `src/main/java/com/nyloer/`: the numbers (`npc/NyloerNpc.java`), their colors and order (`NyloerConfig.java`,
 * `overlays/NyloerOverlay.java`) and which go dark (`NyloerPlugin.java`). The numbers themselves are the simulation's
 * (`NpcSnapshot.spawnWave`), checked against recorded rooms.
 */
const NUMBER_COLORS: Readonly<Record<NylocasStyle, string>> = { melee: '#ffffff', range: '#00ff00', magic: '#00ffff' };
/** The same colors through Java's `Color.darker()` twice. */
const DARK_COLORS: Readonly<Record<NylocasStyle, string>> = { melee: '#7c7c7c', range: '#007c00', magic: '#007c7c' };
const SPLIT_PREFIX = 's';

/** Simulator policy: the colors of one player's Radius Markers for these NPCs. */
const OUTLINE_COLORS: Readonly<Record<NylocasStyle, string>> = {
  melee: '#ffffff',
  range: '#06ec20',
  magic: '#00fffa',
};
const AGGRESSIVE_OUTLINE_COLOR = '#ff0101';

/**
 * Whom a left click takes on a pile, last first: Nyloer's own lists for its three roles, and its custom one, melee and then
 * mage, for the Melee Freeze (`NyloerConfig.java`).
 */
const CLICK_ORDER: Readonly<Record<NylocasRole, readonly NylocasStyle[]>> = {
  mage: ['melee', 'range', 'magic'],
  freezer: ['range', 'magic', 'melee'],
  ranger: ['melee', 'magic', 'range'],
  melee: ['magic', 'range', 'melee'],
};
const ROLE_STYLES: Readonly<Record<NylocasRole, readonly NylocasStyle[]>> = {
  mage: ['magic'],
  freezer: ['melee', 'magic'],
  ranger: ['range'],
  melee: ['melee'],
};
const NAMES: Readonly<Record<NylocasStyle, string>> = {
  melee: 'nylocas ischyros',
  range: 'nylocas toxobolos',
  magic: 'nylocas hagios',
};
/** Combat levels: a small one is taken before a big one. */
const LEVELS = ['260', '162'] as const;

/** Those lists as Custom Menu Swaps rules. */
export function nyloerClickRules(role: NylocasRole): string {
  return CLICK_ORDER[role].flatMap((style) => LEVELS.map((level) => `attack,${NAMES[style]}*${level}*`)).join('\n');
}

const NO_MARKS: ReadonlyMap<string, SceneNpcMark> = new Map();

/** Keeps what the present tick alone does not show: when each wave came, and when the player last darkened by hand. */
export class NyloerMarks {
  private readonly waveTicks = new Map<number, number>();
  private currentTick = 0;
  private startTick: number | null = null;
  /** Everything that appeared up to `through` is dark from `at` on. */
  private byHand: { readonly at: number; readonly through: number } | null = null;

  /** Darkens everything in the room up to the last cycle start, as Nyloer's hotkey does. */
  darkenNow(): void {
    // Every wave comes on a cycle start, so any of them gives the cycle.
    const [wave] = this.waveTicks.values();
    if (wave === undefined) return;
    const through = this.currentTick - ((((this.currentTick - wave) % NYLOCAS_CYCLE) + NYLOCAS_CYCLE) % NYLOCAS_CYCLE);
    this.byHand = { at: this.currentTick, through };
  }

  marks(state: SimulationState, options: NyloerOptions): ReadonlyMap<string, SceneNpcMark> {
    if (state.encounter.kind !== 'nylocas') return NO_MARKS;
    const { wave, startTick } = state.encounter.state;
    this.observe(state, startTick);
    const role = ROLE_STYLES[nylocasRole(state.mechanicsConfig)];
    const marks = new Map<string, SceneNpcMark>();
    // The newest first, so its number is the top one on a shared tile.
    for (const npc of [...state.npcs].reverse()) {
      const look = nylocasLook(npc.npcTypeId);
      if (!look || !npc.alive || state.currentTick - (npc.spawnTick ?? 0) >= NYLOCAS_BURST_AGE - 1) continue;
      const dark = this.isDark(npc, options, wave);
      const label =
        options.waveNumbers && npc.spawnWave
          ? {
              text: `${npc.spawnWave.split ? SPLIT_PREFIX : ''}${npc.spawnWave.number}`,
              color: (dark ? DARK_COLORS : NUMBER_COLORS)[look.style],
            }
          : undefined;
      const outlineColor = outlineOf(look, role, options, dark);
      if (label || outlineColor) marks.set(npc.id, { ...(label && { label }), ...(outlineColor && { outlineColor }) });
    }
    return marks;
  }

  private observe({ currentTick, npcs }: SimulationState, startTick: number | null): void {
    if (startTick !== this.startTick) {
      this.waveTicks.clear();
      this.byHand = null;
      this.startTick = startTick;
    } else if (currentTick < this.currentTick) {
      // A replay moved back.
      for (const [wave, tick] of this.waveTicks) if (tick > currentTick) this.waveTicks.delete(wave);
      if (this.byHand && this.byHand.at > currentTick) this.byHand = null;
    }
    this.currentTick = currentTick;
    for (const { spawnWave, spawnTick } of npcs) {
      if (spawnWave && !spawnWave.split && spawnTick !== undefined) this.waveTicks.set(spawnWave.number, spawnTick);
    }
  }

  private isDark(npc: NpcSnapshot, options: NyloerOptions, wave: number): boolean {
    const { spawnTick, spawnWave } = npc;
    if (spawnTick === undefined || spawnWave === undefined) return false;
    if (this.byHand && spawnTick <= this.byHand.through) return true;
    const point = nyloerDarkenPoint(options);
    if (!point || wave < point.wave) return false;
    const came = this.waveTicks.get(point.wave);
    // Unseen when a replay is opened after that whole wave has gone. By number then, which leaves out the splits of its offset.
    if (came === undefined) return spawnWave.number <= point.wave;
    return this.currentTick >= came + point.offset && spawnTick <= came + point.offset;
  }
}

function outlineOf(
  { style, big, aggressive }: NylocasLook,
  role: readonly NylocasStyle[],
  options: NyloerOptions,
  dark: boolean,
): string | undefined {
  if (aggressive && options.outlineAggressive) return AGGRESSIVE_OUTLINE_COLOR;
  if (options.outline === 'off' || !(options.outline === 'big' ? big : role.includes(style))) return undefined;
  return (dark ? DARK_COLORS : OUTLINE_COLORS)[style];
}
