import type { NpcActor } from '../../core/actors/NpcActor';
import type { NpcFormulaStats } from '../../core/actors/types';
import type { Coordinate } from '../../types/simulation';

// Types and footprints verified in cache 2772 (RuneLite gameval NpcID); the Wiki names the same pairs.
export const COLUMN_SHADOW_NPC_ID = 12209;
export const COLUMN_NPC_ID = 12210;
export const SOUL_NPC_ID = 12211;
export const SOUL_SHADOW_NPC_ID = 12212;

/** Lost Souls have no monster entry on the Wiki. UNVERIFIED: 1 hitpoint, and every hit on one lands. */
const SOUL_STATS: NpcFormulaStats = {
  alwaysAccuratePlayerHit: true,
  levels: { attack: 1, strength: 1, defence: 1, ranged: 1, magic: 1 },
  offensive: { atk: 0, ranged: 0, magic: 0, str: 0, rangedStr: 0, magicStr: 0 },
  defensive: { stab: 0, slash: 0, crush: 0, rangedLight: 0, rangedStandard: 0, rangedHeavy: 0, magic: 0 },
};

function createAdd(
  id: string,
  archetypeId: string,
  npcTypeId: number,
  size: number,
  tile: Coordinate,
  hp: number,
  spawnTick: number,
): NpcActor {
  return {
    id,
    kind: 'npc',
    role: 'npc',
    npcTypeId,
    archetypeId,
    position: [...tile],
    previousPosition: [...tile],
    size,
    facing: 0,
    alive: true,
    spawnTick,
    blocksNpcMovement: false,
    passThruNpcs: true,
    history: new Map(),
    vitals: { hp, maxHp: hp },
    combat: {
      attackSpeed: 1,
      attackRange: 0,
      attackStyle: 'typeless',
      nextActionTick: 0,
      targetId: null,
      lastAttackTick: null,
      animations: { idle: null, walk: null, run: null, attack: null, death: null },
    },
  };
}

/** A Floating Column of the screech, 2×2. Its hitpoints show only in the Shadow Realm. */
export function createColumn(
  id: string,
  tile: Coordinate,
  hp: number,
  maxHp: number,
  shadowRealm: boolean,
  spawnTick: number,
): NpcActor {
  return {
    ...createAdd(id, 'whisperer-column', shadowRealm ? COLUMN_SHADOW_NPC_ID : COLUMN_NPC_ID, 2, tile, hp, spawnTick),
    vitals: { hp, maxHp },
    untargetable: true,
  };
}

/** A Lost Soul, attackable only from within the Shadow Realm. */
export function createSoul(id: string, tile: Coordinate, shadowRealm: boolean, spawnTick: number): NpcActor {
  return {
    ...createAdd(id, 'whisperer-soul', shadowRealm ? SOUL_SHADOW_NPC_ID : SOUL_NPC_ID, 1, tile, 1, spawnTick),
    formulaStats: SOUL_STATS,
    ...(shadowRealm ? {} : { untargetable: true }),
  };
}
