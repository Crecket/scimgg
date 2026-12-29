import { describe, expect, it } from 'vitest';
import type { NpcActor } from '../../../core/actors/NpcActor';
import type { NpcDefinitionContext } from '../../../core/npcs';
import type { PendingHit } from '../../../core/WorldState';
import { nylocasDeathForeseen } from '../foreseenDeath';
import { createNylocas, nylocasDefinition } from '../nylocas';

const TICK = 100;
const WHIP = 4151;
const SCYTHE = 22325;
let sequence = 0;

/** A small one of 8 hitpoints that takes magic, but melee from age 26. */
function nylo(id: string, spawnTick = TICK - 10): NpcActor {
  return createNylocas({
    id,
    position: [30, 25],
    spawnTick,
    raidScale: 1,
    wave: 9,
    split: false,
    big: false,
    styles: ['magic', 'magic', 'magic', 'melee'],
    pillar: 'NW',
  });
}

function hit(target: string, rolledDamage: number, overrides: Partial<PendingHit> = {}): PendingHit {
  return {
    enqueueSequence: sequence++,
    sourceId: 'player',
    targetId: target,
    style: 'magic',
    attackKind: 'magic_fire',
    sourceDeathPolicy: 'persist',
    launchTick: TICK,
    impactTick: TICK + 3,
    rolledDamage,
    accuracySucceeded: true,
    ...overrides,
  };
}

/** The ids whose death is foreseen, with everyone holding this weapon. */
function foreseen(npcs: readonly NpcActor[], pendingHits: PendingHit[], weapon?: number, tick = TICK): string[] {
  const context = {
    tick,
    world: {
      pendingHits,
      getPlayerById: (id: string) => (id === 'thrall' ? null : { equipment: { weapon } }),
      getNpc: (id: string) => npcs.find((npc) => npc.id === id) ?? null,
    },
  } as unknown as NpcDefinitionContext;
  return npcs.filter((npc) => npc.alive && nylocasDeathForeseen(npc, context)).map(({ id }) => id);
}

describe("a Nylocas' foreseen death", () => {
  it('needs damage on its way that covers its hitpoints', () => {
    expect(foreseen([nylo('a')], [])).toEqual([]);
    expect(foreseen([nylo('a')], [hit('a', 7)])).toEqual([]);
    expect(foreseen([nylo('a')], [hit('a', 8)])).toEqual(['a']);
    expect(foreseen([nylo('a')], [hit('a', 8, { accuracySucceeded: false })])).toEqual([]);
  });

  it('adds up attacks and players, but not a thrall', () => {
    expect(foreseen([nylo('a')], [hit('a', 4), hit('a', 4, { sourceId: 'partner' })])).toEqual(['a']);
    expect(foreseen([nylo('a')], [hit('a', 4), hit('a', 4, { sourceId: 'thrall' })])).toEqual([]);
    expect(foreseen([nylo('a')], [hit('a', 4, { launchTick: TICK - 1 }), hit('a', 4)])).toEqual(['a']);
  });

  it('counts only hits in the style it had as they were made', () => {
    expect(foreseen([nylo('a')], [hit('a', 8, { style: 'range' })])).toEqual([]);
    const changed = nylo('a', TICK - 26);
    expect(foreseen([changed], [hit('a', 8)])).toEqual([]);
    expect(foreseen([changed], [hit('a', 8, { launchTick: TICK - 1 })])).toEqual(['a']);
  });

  it('counts nothing from a player its last wrong style shuts out, nor what lands as it bursts', () => {
    const shut = nylo('a');
    nylocasDefinition.getState(shut)?.nulledBy.push('player');
    expect(foreseen([shut], [hit('a', 8)])).toEqual([]);
    expect(foreseen([shut], [hit('a', 8, { sourceId: 'partner' })])).toEqual(['a']);

    const wrong = hit('a', 1, { style: 'range', impactTick: TICK + 1 });
    expect(foreseen([nylo('a')], [hit('a', 8), wrong])).toEqual([]);
    expect(foreseen([nylo('a')], [hit('a', 8), { ...wrong, impactTick: TICK + 5 }])).toEqual(['a']);

    const old = nylo('a', TICK - 49);
    const melee = { style: 'melee' } as const;
    expect(foreseen([old], [hit('a', 8, { ...melee, impactTick: TICK + 2 })])).toEqual(['a']);
    expect(foreseen([old], [hit('a', 8, { ...melee, impactTick: TICK + 3 })])).toEqual([]);
  });

  it('counts a barrage or a chinchompa only when it kills all it can hurt', () => {
    const pile = () => [nylo('a'), nylo('b')];
    expect(foreseen(pile(), [hit('a', 8), hit('b', 7)])).toEqual([]);
    expect(foreseen(pile(), [hit('a', 8), hit('b', 8)])).toEqual(['a', 'b']);
    // One it cannot hurt does not matter.
    const other = nylo('b', TICK - 30);
    expect(foreseen([nylo('a'), other], [hit('a', 8), hit('b', 8)])).toEqual(['a']);
    // Another player's own hit still counts beside it.
    expect(foreseen(pile(), [hit('a', 8), hit('b', 7), hit('b', 8, { sourceId: 'partner' })])).toEqual(['b']);
  });

  it('never counts a scythe, nor a melee attack that hits several', () => {
    const melee = { style: 'melee', impactTick: TICK + 1 } as const;
    const old = (id: string) => nylo(id, TICK - 30);
    expect(foreseen([old('a')], [hit('a', 8, melee)], WHIP)).toEqual(['a']);
    expect(foreseen([old('a')], [hit('a', 8, melee)], SCYTHE)).toEqual([]);
    expect(foreseen([old('a'), old('b')], [hit('a', 8, melee), hit('b', 8, melee)])).toEqual([]);
  });
});
