import type { NpcFormulaStats } from '../../core/actors/types';
import type { Coordinate } from '../../types/simulation';

/** Sources and what is only inferred: docs/encounters/ocellus-facts-spec.md. */
export const OCELLUS_KIND = 'ocellus';
export const OCELLUS_ID = 'ocellus';
export const OCELLUS_BLADE_ID = 'ocellus_blade';

export const OCELLUS_MAP_SQUARE = { x: 64, y: 88 };
export const OCELLUS_MAP_LEVEL = 1;
export const OCELLUS_SIZE = 3;
/** The room's middle tile; the portals stand on its row and column. */
export const OCELLUS_MIDDLE: Coordinate = [31, 41];
/** His south-west tile in the middle of the room. */
export const OCELLUS_CENTER_TILE: Coordinate = [30, 40];
export const OCELLUS_START_TILE: Coordinate = [30, 37];
export const OCELLUS_PLAYER_START: Coordinate = [31, 33];

export const OCELLUS_NPC_IDS = { p1: 16674, p2: 16675, p3: 16677, blade: 16676 } as const;
export const OCELLUS_BOMB_NPC_IDS = { rift: 16678, siphon: 16679, augmenter: 16680 } as const;
export type OcellusBombKind = keyof typeof OCELLUS_BOMB_NPC_IDS;
export const OCELLUS_BOMB_KINDS = Object.keys(OCELLUS_BOMB_NPC_IDS) as OcellusBombKind[];

export const OCELLUS_P1_HP = 2500;
/** Phases 2 to 4 share it. Both are the same for one player and two. */
export const OCELLUS_HP = 5250;
export const OCELLUS_BLADE_HP = 1000;
export const OCELLUS_BOMB_HP = 44;

export const OCELLUS_CLIPS = {
  travel: 14806,
  arrive: 14807,
  gather: 14809,
  release: 14810,
  slam: 14811,
  teleportOut: 14812,
  teleportIn: 14813,
  shieldBreak: 14814,
  secondForm: 14837,
  enough: 14878,
  thirdForm: 14881,
  melee: 14842,
  voidShot: 14851,
  sweep: 14846,
  insolence: 14848,
  spin: 14869,
  spinPulse: 14870,
  spinEnd: 14871,
  untether: 14857,
  untetherFloat: 14858,
  untetherSlam: 14861,
  obliterate: 14859,
  obliterateHold: 14860,
  destroy: 14862,
  float: 14863,
  hover: 14864,
  land: 14865,
  blast: 14844,
  siphon: 14855,
  siphonEnd: 14856,
} as const;
export type OcellusClip = keyof typeof OCELLUS_CLIPS;

export const OCELLUS_SPOTS = {
  magicCast: 4228,
  magicShot: 4229,
  magicImpact: 4230,
  rangedCast: 4231,
  rangedShot: 4232,
  rangedImpact: 4233,
  crackStrike: 4260,
  slam: 4261,
  slamRing: 4262,
  teleportOut: 4266,
  teleportIn: 4267,
  release: 4307,
  shieldBroken: 4268,
  lane: 4269,
  pool: 4270,
  portalOpen: 4271,
  portal: 4272,
  portalClose: 4273,
  discharge: 4305,
  enoughMiddle: 4280,
  voidCast: 4294,
  voidShot: 4297,
  sweep: 4335,
  insolence: 4336,
  spin: 4325,
  spinCharge: 4326,
  spinBurst: 4327,
  rubble: 4346,
  untetherCast: 4293,
  untetherCastWith: 4298,
  untetherMark: 4321,
  untetherGlow: 4319,
  obliterate: 4331,
  destroy: 4333,
  siphoned: 4313,
  siphonOnHim: 4316,
  fragmentBack: 4314,
  fragmentSpawn: 4309,
  fragment: 4310,
  fragmentTaken: 4312,
  chain: 4340,
  chainCrash: 4339,
  blastMelee: 4328,
  blastMagic: 4329,
  blastRanged: 4330,
  outerVoidOpen: 4370,
  outerVoid: 4371,
  outerVoidClose: 4372,
  death: 4275,
} as const;

/** A floor crack's graphics by the way its energy flows, toward him: its far tip, its body, and its strike. */
export const OCELLUS_CRACK_SPOTS: Readonly<Record<string, readonly [tip: number, body: number, strike: number]>> = {
  '0,1': [4236, 4240, 4241],
  '1,0': [4237, 4242, 4243],
  '0,-1': [4238, 4244, 4245],
  '-1,0': [4239, 4246, 4247],
  '1,1': [4248, 4252, 4253],
  '1,-1': [4249, 4254, 4255],
  '-1,-1': [4250, 4256, 4257],
  '-1,1': [4251, 4258, 4259],
};

export const OCELLUS_SPOT_ANIM_IDS: readonly number[] = [
  ...Object.values(OCELLUS_SPOTS),
  ...Object.values(OCELLUS_CRACK_SPOTS).flat(),
];

/** Frames of the head icon sheet (sprite 440). */
export const OCELLUS_HEAD_ICONS = { protectMelee: 0, soulSplit: 11, deflectMelee: 15, deflectRanged: 16 } as const;

/** What ends each source of damage in the hit history. */
export type OcellusSource =
  | 'Ocellus crack'
  | 'Ocellus slam'
  | 'Ocellus release'
  | 'Portal lane'
  | 'Void pool'
  | 'Quadrant sweep'
  | 'Ocellus sweep'
  | 'Void Spin'
  | 'Rubble'
  | 'Debris'
  | 'Untether'
  | 'Insolence'
  | 'Quadrant destroyed'
  | 'Void bomb'
  | 'Soul Siphon'
  | 'Void chain'
  | 'Void Blast'
  | 'Void ground'
  | 'Deflected damage';

const demon = { attributes: ['demon'], demonbaneVulnerability: 0.8, poisonResistance: 100 } as const;

// https://oldschool.runescape.wiki/w/Ocellus?oldid=15422202
export const OCELLUS_P1_STATS: NpcFormulaStats = {
  ...demon,
  levels: { attack: 1, strength: 1, defence: 215, ranged: 250, magic: 350 },
  offensive: { atk: 0, str: 0, ranged: 150, rangedStr: 10, magic: 150, magicStr: 10 },
  defensive: { stab: 150, slash: 95, crush: 60, rangedLight: 50, rangedStandard: 135, rangedHeavy: 50, magic: 100 },
};
export const OCELLUS_BLADE_STATS: NpcFormulaStats = {
  poisonResistance: 100,
  freezeResistance: 100,
  levels: { attack: 1, strength: 1, defence: 250, ranged: 1, magic: 220 },
  offensive: { atk: 0, str: 0, ranged: 0, rangedStr: 0, magic: 0, magicStr: 0 },
  defensive: { stab: 150, slash: 120, crush: 10, rangedLight: 100, rangedStandard: 110, rangedHeavy: 80, magic: 100 },
};
export const OCELLUS_P3_STATS: NpcFormulaStats = {
  ...demon,
  levels: { attack: 325, strength: 250, defence: 250, ranged: 300, magic: 300 },
  offensive: { atk: 150, str: 10, ranged: 0, rangedStr: 0, magic: 350, magicStr: 10 },
  defensive: {
    stab: 150,
    slash: 100,
    crush: 30,
    rangedLight: 250,
    rangedStandard: 250,
    rangedHeavy: 250,
    magic: 200,
  },
};
/** His ranged and magic defence while he floats in Untether, and all through phase 4. */
export const OCELLUS_EXPOSED_DEFENCE = 100;
export const OCELLUS_P4_DEFENCE = 166;
export const OCELLUS_DEFENCE_FLOORS = { p1: 129, p3: 150 } as const;

/** Policy: the ticks a practice start leaves before he acts. */
export const OCELLUS_LEAD_IN_TICKS = 4;
export const OCELLUS_DEATH_TICKS = 14;
export const OCELLUS_BACKSTAB = 1.1;
