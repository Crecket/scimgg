import type { NpcFormulaStats } from '../../core/actors/types';
import type { NpcProjectileCue } from '../../core/events/encounterVisual';
import type { Coordinate } from '../../types/simulation';

/**
 * The Nylocas of the Theatre of Blood's waves, Normal Mode. Every timing, id and tile is sourced in
 * docs/encounters/nylocas-facts-spec.md; the simulator's own choices are in nylocas-policy.md.
 */
export type NylocasStyle = 'melee' | 'range' | 'magic';
export type NylocasLane = 'west' | 'south' | 'east';
export type NylocasPillar = 'NW' | 'NE' | 'SW' | 'SE';

export const NYLOCAS_STYLES: readonly NylocasStyle[] = ['melee', 'range', 'magic'];
export const NYLOCAS_PILLARS: readonly NylocasPillar[] = ['NW', 'NE', 'SW', 'SE'];

/** Ischyros, Toxobolos and Hagios. The aggressive ones change to an id of their own once in the room. */
const SMALL = { melee: 8342, range: 8343, magic: 8344 } as const;
const BIG = { melee: 8345, range: 8346, magic: 8347 } as const;
const AGGRESSIVE_ID_OFFSET = 6;

export function nylocasNpcId(style: NylocasStyle, big: boolean, aggressive: boolean): number {
  return (big ? BIG : SMALL)[style] + (aggressive ? AGGRESSIVE_ID_OFFSET : 0);
}

export interface NylocasLook {
  readonly style: NylocasStyle;
  readonly big: boolean;
  readonly aggressive: boolean;
}

const LOOKS: ReadonlyMap<number, NylocasLook> = new Map(
  NYLOCAS_STYLES.flatMap((style) =>
    [false, true].flatMap((big) =>
      [false, true].map((aggressive) => [nylocasNpcId(style, big, aggressive), { style, big, aggressive }] as const),
    ),
  ),
);

/** What an NPC type id says about a Nylocas, or undefined for any other NPC. */
export function nylocasLook(npcTypeId: number): NylocasLook | undefined {
  return LOOKS.get(npcTypeId);
}

export const NYLOCAS_SEQS: Readonly<
  Record<NylocasStyle, { idle: number; attack: number; death: number; explode: number }>
> = {
  magic: { idle: 7988, attack: 7990, death: 7991, explode: 7992 },
  range: { idle: 7993, attack: 8001, death: 7998, explode: 8000 },
  melee: { idle: 8002, attack: 8004, death: 8005, explode: 8006 },
};

/** By raid scale, from 1. */
export const NYLOCAS_HP_BY_SCALE: readonly { readonly small: number; readonly big: number }[] = [
  { small: 8, big: 16 },
  { small: 8, big: 16 },
  { small: 8, big: 16 },
  { small: 9, big: 19 },
  { small: 11, big: 22 },
];

/** The ages, in ticks since it appeared, at which a wave Nylocas takes its next style. */
export const NYLOCAS_STYLE_AGES = [0, 5, 7, 26] as const;

/** The age at which one nobody killed bursts, whatever its size, and the age at which it is gone. */
export const NYLOCAS_BURST_AGE = 52;
export const NYLOCAS_LIFETIME = { small: 52, big: 55 } as const;
/** The burst hits everyone who ended the tick before within this many tiles. */
export const NYLOCAS_BURST_REACH = 2;
export const NYLOCAS_BURST_DAMAGE = { small: [15, 18], big: [19, 21] } as const;
/** Ticks from the start of its death to its removal. */
export const NYLOCAS_REMOVAL_TICKS = { small: 1, big: 6 } as const;

// https://oldschool.runescape.wiki/w/Nylocas_Ischyros?oldid=15359977 and
// https://oldschool.runescape.wiki/w/Theatre_of_Blood/Strategies?oldid=15434605
export const NYLOCAS_ATTACK_SPEED = 3;
/** How far an aggressive one's ranged and magic attacks reach. Its melee needs a tile beside its target. */
export const NYLOCAS_THROW_REACH = 2;
export const NYLOCAS_MAX_HIT = { small: 17, big: 24 } as const;

/** The south-west tile of each 3 x 3 support. */
export const NYLOCAS_PILLAR_TILES: Readonly<Record<NylocasPillar, Coordinate>> = {
  NW: [25, 29],
  NE: [36, 29],
  SW: [25, 18],
  SE: [36, 18],
};
export const NYLOCAS_PILLAR_SIZE = 3;
/**
 * What a support takes before it falls, by raid scale from 1. Every swing takes 1, whatever the size or style, a
 * tick after it is made. Measured for four players, and roughly for one and two. Three have what two do (the maintainer), and
 * five 50 less than four (policy).
 */
export const NYLOCAS_PILLAR_HP_BY_SCALE = [340, 290, 290, 190, 140] as const;
export const NYLOCAS_SWING_DELAY = 1;

/** The room's cross of floor, as rows of [first y, last y, first x, last x]. */
const FLOOR_ROWS = [
  [28, 30, 28, 35],
  [21, 28, 26, 37],
  [24, 25, 25, 38],
  [19, 20, 28, 35],
  [18, 18, 31, 32],
] as const;

export const NYLOCAS_ROOM_FLOOR: ReadonlySet<string> = new Set(
  FLOOR_ROWS.flatMap(([minY, maxY, minX, maxX]) =>
    Array.from({ length: maxY - minY + 1 }, (_, j) =>
      Array.from({ length: maxX - minX + 1 }, (_, i) => `${minX + i},${minY + j}`),
    ).flat(),
  ),
);

/** An Ice Barrage of 32 ticks holds one for 12: 66 of 66 that were iced in a lane of Blert's rooms and lived walked on then. */
const NYLOCAS_FREEZE_RESISTANCE = 60;

/** Both sizes have the same levels in every style. Magic strength is the Wiki's, though each attack states its own max hit. */
export const NYLOCAS_STATS: Readonly<Record<'small' | 'big', NpcFormulaStats>> = {
  small: {
    levels: { attack: 200, strength: 160, defence: 1, ranged: 200, magic: 1 },
    offensive: { atk: 0, str: 0, ranged: 0, rangedStr: -15, magic: 1073, magicStr: 928 },
    defensive: { stab: 0, slash: 0, crush: 0, rangedLight: 0, rangedStandard: 0, rangedHeavy: 0, magic: 0 },
    elementalWeakness: { element: 'fire', percent: 15 },
    poisonResistance: 100,
    freezeResistance: NYLOCAS_FREEZE_RESISTANCE,
  },
  big: {
    levels: { attack: 250, strength: 230, defence: 20, ranged: 250, magic: 20 },
    offensive: { atk: 0, str: 0, ranged: 0, rangedStr: 0, magic: 500, magicStr: 500 },
    defensive: { stab: 0, slash: 0, crush: 0, rangedLight: 0, rangedStandard: 0, rangedHeavy: 0, magic: 0 },
    elementalWeakness: { element: 'fire', percent: 15 },
    poisonResistance: 100,
    freezeResistance: NYLOCAS_FREEZE_RESISTANCE,
  },
};

/**
 * The glow on one that is hit again by a player who is shut out of it. That it shows then is the maintainer's report; the id is
 * `TOB_NYLOCAS_SHIELDED` in RuneLite's `runelite-api/src/main/java/net/runelite/api/gameval/SpotanimID.java`.
 */
export const NYLOCAS_SHIELDED_SPOTANIM = 1558;

/** On the tile of a small one as it goes. A big one has an animation instead. */
export const NYLOCAS_DEATH_SPOTANIMS: Readonly<
  Record<NylocasStyle, { readonly killed: number; readonly burst: number }>
> = {
  melee: { killed: 1562, burst: 1565 },
  range: { killed: 1563, burst: 1566 },
  magic: { killed: 1564, burst: 1567 },
};

type Flight = Pick<
  NpcProjectileCue,
  'spotAnimId' | 'startDelayCycles' | 'endDelayCycles' | 'startHeight' | 'endHeight' | 'slope' | 'startOffset'
>;
const RANGED_FLIGHT = { startDelayCycles: 39, endDelayCycles: 59, startHeight: 32, endHeight: 64 } as const;
const MAGIC_FLIGHT = { startDelayCycles: 25, endDelayCycles: 45, startHeight: 50, endHeight: 64 } as const;
/** What an aggressive one and the boss throw at a player. */
export const NYLOCAS_PROJECTILES: Readonly<Record<'nylocas' | 'boss', Readonly<Record<'range' | 'magic', Flight>>>> = {
  nylocas: {
    range: { spotAnimId: 1560, ...RANGED_FLIGHT, slope: 16, startOffset: 48 },
    magic: { spotAnimId: 1609, ...MAGIC_FLIGHT, slope: 24, startOffset: 24 },
  },
  boss: {
    range: { spotAnimId: 1561, ...RANGED_FLIGHT, slope: 16, startOffset: 48 },
    magic: { spotAnimId: 1610, ...MAGIC_FLIGHT, slope: 24, startOffset: 24 },
  },
};
