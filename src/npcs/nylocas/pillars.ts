import type { NpcFormulaStats } from '../../core/actors/types';
import { createNpcDefinition } from '../../core/npcs';
import { NYLOCAS_PILLAR_HP, NYLOCAS_PILLAR_SIZE, NYLOCAS_PILLAR_TILES, type NylocasPillar } from './constants';

/** The unseen NPC on each support, which carries its health bar. The support itself is scenery. */
export const NYLOCAS_PILLAR_NPC_ID = 8358;

export const nylocasPillarId = (pillar: NylocasPillar): string => `nylocas-pillar-${pillar}`;

/** Only Nylocas hurt one, for a fixed amount, so none of these is ever rolled against. */
const NO_STATS: NpcFormulaStats = {
  levels: { attack: 1, strength: 1, defence: 1, ranged: 1, magic: 1 },
  offensive: { atk: 0, str: 0, ranged: 0, rangedStr: 0, magic: 0, magicStr: 0 },
  defensive: { stab: 0, slash: 0, crush: 0, rangedLight: 0, rangedStandard: 0, rangedHeavy: 0, magic: 0 },
};

export const nylocasPillarDefinition = createNpcDefinition<{ readonly pillar: NylocasPillar }, undefined>({
  id: 'nylocas-pillar',
  move: false,
});

export function createNylocasPillar(pillar: NylocasPillar, spawnTick: number) {
  const position = NYLOCAS_PILLAR_TILES[pillar];
  return nylocasPillarDefinition.createActor(
    {
      id: nylocasPillarId(pillar),
      archetypeId: 'Support',
      npcTypeId: NYLOCAS_PILLAR_NPC_ID,
      kind: 'npc',
      role: 'npc',
      size: NYLOCAS_PILLAR_SIZE,
      alive: true,
      position: [...position],
      previousPosition: [...position],
      facing: 0,
      lockedFacing: 0,
      history: new Map(),
      spawnTick,
      vitals: { hp: NYLOCAS_PILLAR_HP, maxHp: NYLOCAS_PILLAR_HP },
      hitpointRegenIntervalTicks: false,
      formulaStats: structuredClone(NO_STATS),
      untargetable: true,
      blocksNpcMovement: false,
      healthBarWhenUntargetable: true,
      combat: {
        attackSpeed: 1,
        attackRange: 0,
        attackStyle: 'typeless',
        targetId: null,
        nextActionTick: 0,
        lastAttackTick: null,
        animations: { idle: null, walk: null, run: null, attack: null, death: null },
      },
    },
    { pillar },
  );
}
