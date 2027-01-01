import { afterEach, describe, expect, it } from 'vitest';
import { CollisionFlag } from '../../../../rs/collision/CollisionFlag';
import type { CollisionMap } from '../../../../rs/collision/WalkabilityAnalyzer';
import { createEmptyCombatSupplies } from '../../../../types/encounterLoadout';
import { createEmptyStats } from '../../../../types/equipmentStats';
import type { NpcActor } from '../../../actors/NpcActor';
import { setArenaConfig } from '../../../constants';
import type { EncounterEngineRules } from '../../../encounters/types';
import { TickEvents } from '../../../events/TickEvents';
import { isCoreEvent } from '../../../events/types';
import { WorldState } from '../../../WorldState';
import { CombatSystem } from '../../CombatSystem';
import {
  applyBulwarkBlock,
  BULWARK_STANCE_DELAY_TICKS,
  bulwarkStrengthBonus,
  selectShieldBashTargets,
  updateBulwarkBlock,
} from '../dinhsBulwark';
import { planFirstPartyPlayerAttack } from '../firstPartyPlayerAttack';
import { processPlayerAutoAttack } from '../PlayerAutoAttackSystem';
import { selectPlayerAttackProfile } from '../playerAttackProfileSelection';
import { applySpecialAttackEffects } from '../specialAttacks/postHitEffects';
import { baselineNpc, baselinePlayer } from './playerAttackActors';

const BULWARK = 21015;
const BLAZING_BULWARK = 28682;
const WHIP = 4151;
const PUMMEL = 0;
const BLOCK = 1;
const TICK = 10;
/** The bulwark's own bonuses (/w/Dinh's_bulwark, rev 15445034). */
const BULWARK_STATS = {
  ...createEmptyStats(),
  attackCrush: 124,
  defenceStab: 106,
  defenceSlash: 109,
  defenceCrush: 109,
  defenceMagic: -10,
  defenceRanged: 148,
  meleeStrength: 38,
  attackSpeed: 5,
};

afterEach(() => setArenaConfig({ bounds: null, walkableTiles: null, collisionMap: null }, true));

function wearer(styleIndex: number, overrides: Parameters<typeof baselinePlayer>[0] = {}) {
  return baselinePlayer({
    equipment: { weapon: BULWARK },
    equipmentStats: BULWARK_STATS,
    attackTarget: 'primary',
    selectedAttackStyleIndex: styleIndex,
    ...overrides,
  });
}

function beside(player: { position: readonly number[] }, id: string, dx: number, dy = 0, size = 1): NpcActor {
  return baselineNpc(id, [player.position[0] + dx, player.position[1] + dy], { size });
}

function attack(
  player: ReturnType<typeof wearer>,
  npcs: readonly NpcActor[],
  encounterRules?: EncounterEngineRules,
  random = () => 0,
) {
  setArenaConfig({ bounds: null, walkableTiles: null, collisionMap: null }, true);
  const world = new WorldState();
  world.tick = TICK;
  world.actors.set(player.id, player);
  for (const npc of npcs) world.actors.set(npc.id, npc);
  const tickEvents = new TickEvents();
  tickEvents.setTick(TICK);
  const combatSystem = new CombatSystem();
  processPlayerAutoAttack(player, {
    world,
    tickEvents,
    combatSystem,
    infiniteHealth: true,
    onDamageApplied: () => {},
    combatSupplies: createEmptyCombatSupplies(),
    ...(encounterRules === undefined ? {} : { encounterRules }),
    lookupItemStats: () => null,
    random,
  });
  return { world, events: tickEvents.flush(), nextAttackTick: combatSystem.getNextAttackTick(player.id) };
}

describe("Dinh's bulwark on Pummel", () => {
  it('adds Strength from the worn defence, and nothing under an average of 314', () => {
    const even = (average: number) =>
      bulwarkStrengthBonus({
        defenceStab: average,
        defenceSlash: average,
        defenceCrush: average,
        defenceRanged: average,
      });
    expect(even(100)).toBe(0);
    expect(even(314)).toBe(0);
    expect(even(317)).toBe(1);
    expect(even(500)).toBe(62);
  });

  it('raises the max hit by that bonus, for the ornament too but no other weapon', () => {
    const stats = { ...BULWARK_STATS, defenceStab: 500, defenceSlash: 500, defenceCrush: 500, defenceRanged: 500 };
    const maxHit = (weapon: number, equipmentStats: typeof stats) => {
      const player = wearer(PUMMEL, { equipment: { weapon }, equipmentStats });
      const plan = planFirstPartyPlayerAttack({
        player,
        target: beside(player, 'primary', 1),
        formulaStyle: 'melee_crush',
        resources: { kind: 'none' } as never,
        attackSpeedTicks: 5,
        delivery: { style: 'melee', attackKind: 'melee_crush', impactDelayTicks: 1 },
        application: { outgoingDamageMultiplier: 1, specialAttackDamageMultiplier: 1 },
        manualCast: false,
        isSpecialAttack: false,
        standardAccuracyMode: 'single_roll',
      });
      if (plan === null || plan.kind === 'unsupported') throw new Error('no plan');
      return plan.diagnostics?.baseMaxHit;
    };
    const withBonus = maxHit(WHIP, { ...stats, meleeStrength: 38 + 62 });
    expect(maxHit(BULWARK, stats)).toBe(withBonus);
    expect(maxHit(BLAZING_BULWARK, stats)).toBe(withBonus);
    expect(maxHit(WHIP, stats)).toBeLessThan(withBonus ?? 0);
  });

  it('attacks every 5 ticks', () => {
    const player = wearer(PUMMEL);
    expect(attack(player, [beside(player, 'primary', 1)]).nextAttackTick).toBe(TICK + 5);
  });

  it('refuses a combat spell', () => {
    const player = wearer(PUMMEL, { manualCastSpell: 'Fire Bolt' });
    const { world, events } = attack(player, [beside(player, 'primary', 1)]);
    expect(world.pendingHits).toHaveLength(0);
    expect(player.manualCastSpell).toBeNull();
    expect(events.find((event) => isCoreEvent(event, 'game_message'))).toMatchObject({
      segments: [{ text: 'Your bulwark gets in the way.' }],
    });
  });
});

describe("Dinh's bulwark on Block", () => {
  it('cannot attack, and keeps an armed special', () => {
    const player = wearer(BLOCK, { isSpecialAttackActive: true });
    const { world, nextAttackTick } = attack(player, [beside(player, 'primary', 1)]);
    expect(world.pendingHits).toHaveLength(0);
    expect(nextAttackTick).toBeUndefined();
    expect(player.isSpecialAttackActive).toBe(true);
  });

  it('takes a fifth off damage from 8 ticks after it goes up, and restarts once it has come down', () => {
    const player = wearer(BLOCK);
    expect(applyBulwarkBlock(50, player, TICK)).toBe(50);
    updateBulwarkBlock(player, TICK);
    updateBulwarkBlock(player, TICK + 1);
    const ready = TICK + BULWARK_STANCE_DELAY_TICKS;
    expect(applyBulwarkBlock(50, player, ready - 1)).toBe(50);
    expect(applyBulwarkBlock(50, player, ready)).toBe(40);
    expect(applyBulwarkBlock(13, player, ready)).toBe(10);

    player.equipment = { weapon: WHIP };
    expect(applyBulwarkBlock(50, player, ready)).toBe(50);
    updateBulwarkBlock(player, ready);
    player.equipment = { weapon: BULWARK };
    updateBulwarkBlock(player, ready + 1);
    expect(applyBulwarkBlock(50, player, ready + 8)).toBe(50);
    expect(applyBulwarkBlock(50, player, ready + 9)).toBe(40);
  });
});

describe('Shield Bash', () => {
  const armed = () => wearer(PUMMEL, { isSpecialAttackActive: true });

  it('hits the clicked target twice and the others around the player once, a tick after the swing', () => {
    const player = armed();
    const npcs = [
      beside(player, 'near', -5, 5),
      beside(player, 'primary', 1),
      beside(player, 'far', 6),
      beside(player, 'large', -8, 0, 4),
    ];
    const { world } = attack(player, npcs);
    const hits = world.pendingHits.map(({ targetId, impactTick }) => [targetId, impactTick]);
    expect(hits).toHaveLength(4);
    expect(hits.filter(([id]) => id === 'primary')).toHaveLength(2);
    expect(hits).toEqual(
      expect.arrayContaining([
        ['near', TICK + 1],
        ['large', TICK + 1],
      ]),
    );
    expect(hits.every(([, tick]) => tick === TICK + 1)).toBe(true);
    expect(player.specialAttack.energy).toBe(50);

    const drains = world.pendingHits.filter((hit) =>
      hit.postHitEffects?.some(({ effect }) => effect === 'drain_highest_offensive'),
    );
    expect(drains.map((hit) => hit.targetId).sort()).toEqual(['large', 'near', 'primary']);
  });

  it('hits its target once, and no one else, outside multicombat', () => {
    const player = armed();
    const { world } = attack(player, [beside(player, 'primary', 1), beside(player, 'near', 2)], { multiCombat: false });
    expect(world.pendingHits.map((hit) => hit.targetId)).toEqual(['primary']);
  });

  it('stops at 10 targets, the clicked one among them', () => {
    const player = armed();
    const npcs = Array.from({ length: 15 }, (_, index) => beside(player, `npc-${index}`, 2));
    const primary = beside(player, 'primary', 1);
    expect(selectShieldBashTargets(player.position, primary, [...npcs, primary], () => true)).toHaveLength(8);
  });

  it('takes the eastern ones first in a crowd', () => {
    const player = armed();
    const npcs = Array.from({ length: 10 }, (_, index) => beside(player, `npc-${index}`, index - 5));
    const chosen = selectShieldBashTargets(player.position, beside(player, 'primary', 0, 1), npcs, () => true);
    expect(chosen.map((npc) => npc.id)).toEqual([
      'npc-9',
      'npc-8',
      'npc-7',
      'npc-6',
      'npc-5',
      'npc-4',
      'npc-3',
      'npc-2',
    ]);
  });

  it('does not reach behind a wall', () => {
    const player = armed();
    const [x, y] = player.position;
    const collisionMap = {
      getFlag: (tileX: number, tileY: number) =>
        tileX === x + 2 && tileY === y ? CollisionFlag.OBJECT_PROJECTILE_BLOCKER : 0,
    } as CollisionMap;
    setArenaConfig({ bounds: null, walkableTiles: null, collisionMap }, true);
    const npcs = [beside(player, 'behind', 3), beside(player, 'open', -3)];
    const chosen = selectShieldBashTargets(player.position, beside(player, 'primary', 0, 1), npcs, () => true);
    expect(chosen.map((npc) => npc.id)).toEqual(['open']);
  });

  it('has 20% more accuracy and no more damage', () => {
    expect(selectPlayerAttackProfile({ weaponId: BULWARK, targetSize: 1, isSpecialAttack: true })).toEqual({
      kind: 'singleHit',
      maxHit: { kind: 'base' },
      hit: {
        accuracy: { kind: 'standard', attackRollStages: [{ numerator: 6, denominator: 5 }] },
        damage: { kind: 'uniformToMaxHit' },
      },
    });
  });

  it.each([
    {
      levels: { attack: 200, strength: 200, ranged: 200, magic: 200 },
      drained: { attackDrain: 10, strengthDrain: 10 },
    },
    { levels: { attack: 100, strength: 200, ranged: 200, magic: 200 }, drained: { strengthDrain: 10 } },
    { levels: { attack: 1, strength: 1, ranged: 200, magic: 200 }, drained: { rangedDrain: 10 } },
    { levels: { attack: 1, strength: 1, ranged: 1, magic: 210 }, drained: { magicDrain: 10 } },
  ])('drains 5% of the highest offensive stat: $drained', ({ levels, drained }) => {
    const player = armed();
    const npc = beside(player, 'primary', 1);
    if (npc.formulaStats === undefined) throw new Error('fixture needs stats');
    npc.formulaStats = { ...npc.formulaStats, levels: { ...npc.formulaStats.levels, ...levels } };
    applySpecialAttackEffects(player, npc, 5, [{ effect: 'drain_highest_offensive', percent: 5 }], TICK);
    expect(npc.debuffs).toEqual(drained);
  });
});
