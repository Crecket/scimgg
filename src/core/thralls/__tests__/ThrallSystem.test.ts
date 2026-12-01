import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RUNE } from '../../../data/spellRunes';
import { lobbySnapshot } from '../../../test/helpers/encounterSnapshot';
import { createZukWaveEncounter } from '../../../test/helpers/zukWave';
import type { Coordinate, MechanicsConfig } from '../../../types/simulation';
import { type NpcActor, submergeNpc } from '../../actors/NpcActor';
import type { ArenaConfig } from '../../arena/ArenaConfig';
import type { CombatSystem } from '../../combat/CombatSystem';
import { getArenaConfig, isWalkableTile, setArenaConfig } from '../../constants';
import type { EncounterOutcome } from '../../encounters/outcome';
import type {
  Encounter,
  EncounterContext,
  EncounterPlayerAttackStartedInfo,
  EnvironmentalDamage,
} from '../../encounters/types';
import { isEncounterVisualEvent } from '../../events/encounterVisual';
import { type GameEvent, isCoreEvent } from '../../events/types';
import { recordNpcLethalTransition } from '../../npcDeath';
import { type EngineAction, SimulationEngine } from '../../SimulationEngine';
import type { WorldState } from '../../WorldState';
import { createThrallActor, thrallAttackSeqId, thrallDefinition } from '../thrall';
import { BOOK_OF_THE_DEAD_ITEM_ID, getThrallVariant, THRALL_KIND_VISUALS, type ThrallKind } from '../thrallData';

/**
 * The thrall's turn, driven through the engine's real NPC band with a greater thrall placed directly by `createThrallActor` on tick 0 and the player attacking a dummy.
 */

const PLAYER_POS: Coordinate = [10, 10];
const DUMMY_POS: Coordinate = [10, 11];
const OPEN_ARENA: ArenaConfig = { bounds: null, walkableTiles: null, collisionMap: null };

let previousArena = getArenaConfig();
let previousUnboundedFallback = false;
beforeEach(() => {
  previousArena = getArenaConfig();
  previousUnboundedFallback = previousArena.walkableTiles === null && isWalkableTile(0, 0);
});
afterEach(() => {
  setArenaConfig(previousArena, previousUnboundedFallback);
});

function createDummy(id: string, position: Coordinate, hp = 1_000_000): NpcActor {
  return {
    id,
    kind: 'npc',
    role: 'npc',
    alive: true,
    position,
    previousPosition: position,
    facing: 0,
    size: 1,
    vitals: { hp, maxHp: hp },
    npcTypeId: 1,
    archetypeId: `test-${id}`,
    history: new Map(),
    combat: {
      attackSpeed: 4,
      attackRange: 1,
      attackStyle: 'melee',
      nextActionTick: 0,
      lastAttackTick: null,
      targetId: null,
      animations: { idle: null, walk: null, run: null, attack: null, death: null },
    },
  };
}

/** Inert dummies for the player and the thrall to hit; `playerHazards` deals damage to the player on a tick. */
class ThrallTestEncounter implements Encounter {
  readonly kind = 'thrall-test';
  readonly started: EncounterPlayerAttackStartedInfo[] = [];

  constructor(
    private readonly dummies: readonly NpcActor[],
    private readonly playerHazards: ReadonlyMap<number, number> = new Map(),
  ) {}

  getDefaultPlayerStart(): Coordinate {
    return PLAYER_POS;
  }
  getIntroConfig(): null {
    return null;
  }
  createNpcs(): NpcActor[] {
    return [...this.dummies];
  }
  reset(): void {}
  getSeeds(): Record<string, unknown> {
    return {};
  }
  resolveHazards(ctx: EncounterContext): EnvironmentalDamage[] {
    const damage = this.playerHazards.get(ctx.tick);
    return damage === undefined ? [] : [{ baseDamage: damage, attackType: 'typeless', source: 'ThrallTestHazard' }];
  }
  processPostTick(): EnvironmentalDamage[] {
    return [];
  }
  getOutcome(): EncounterOutcome {
    return { phase: 'active' };
  }
  getSnapshot() {
    return lobbySnapshot();
  }
  getDefaultMechanicsConfig(): Partial<MechanicsConfig> {
    return {};
  }
  getArenaConfig(): ArenaConfig {
    return OPEN_ARENA;
  }
  getNpcDamageSourceLabel(): string {
    return 'ThrallTest';
  }
  onPlayerAttackStarted(info: EncounterPlayerAttackStartedInfo): void {
    this.started.push(info);
  }
}

function greater(kind: ThrallKind) {
  const variant = getThrallVariant(`Resurrect Greater ${kind.charAt(0).toUpperCase()}${kind.slice(1)}`);
  if (!variant) throw new TypeError(`No greater ${kind} variant`);
  return variant;
}

interface FixtureOptions {
  readonly kind?: ThrallKind;
  readonly thrallPos?: Coordinate;
  readonly durationTicks?: number;
  readonly dummies?: readonly NpcActor[];
  readonly playerHazards?: ReadonlyMap<number, number>;
  readonly combatSeed?: number;
}

function fixture(options: FixtureOptions = {}) {
  const kind = options.kind ?? 'ghost';
  const variant = greater(kind);
  const dummies = options.dummies ?? [createDummy('dummy', DUMMY_POS)];
  const encounter = new ThrallTestEncounter(dummies, options.playerHazards);
  const engine = new SimulationEngine({
    encounter,
    startPos: PLAYER_POS,
    ...(options.combatSeed === undefined ? {} : { combatSeed: options.combatSeed }),
  });
  const world = Reflect.get(engine, 'worldState') as WorldState;
  const thrall = createThrallActor({
    variant,
    position: options.thrallPos ?? [10, 13],
    tick: engine.currentTick,
    durationTicks: options.durationTicks ?? 200,
    ownerId: 'player',
  });
  (Reflect.get(engine, 'spawnEncounterNpc') as (actor: NpcActor) => void).call(engine, thrall);
  const events: GameEvent[] = [];
  const positions = new Map<number, Coordinate>();
  const step = (): void => {
    engine.advanceTick(world.getPlayer()!.position);
    events.push(...engine.getLastTickEvents());
    positions.set(engine.currentTick, [...thrall.position] as Coordinate);
  };
  const runTo = (tick: number): void => {
    while (engine.currentTick < tick) step();
  };
  /** The player's attack on `targetId` starts on `tick` (queued on the tick before). */
  const playerAttacksAt = (tick: number, targetId: string): void => {
    runTo(tick - 1);
    engine.setAttackTarget(targetId);
    step();
  };
  const thrallAttackTicks = (): number[] =>
    events
      .filter((event) => isCoreEvent(event, 'attack_started') && event.sourceId === thrall.id)
      .map((event) => event.tick);
  const thrallAttacks = () =>
    events.flatMap((event) => (isCoreEvent(event, 'attack_started') && event.sourceId === thrall.id ? [event] : []));
  const playerAttackTicks = (): number[] =>
    events
      .filter((event) => isCoreEvent(event, 'attack_started') && event.sourceId === 'player')
      .map((event) => event.tick);
  const thrallHits = () => engine.getDamageHistory().filter((entry) => entry.sourceNpcTypeId === variant.npcTypeId);
  return {
    engine,
    encounter,
    world,
    thrall,
    variant,
    dummies,
    events,
    positions,
    step,
    runTo,
    playerAttacksAt,
    thrallAttackTicks,
    thrallAttacks,
    playerAttackTicks,
    thrallHits,
  };
}

describe('the thrall definition', () => {
  it('builds an untargetable, non-blocking, player-owned actor from the variant', () => {
    const variant = greater('skeleton');
    const thrall = createThrallActor({ variant, position: [3, 4], tick: 7, durationTicks: 50, ownerId: 'player' });
    expect(thrall).toMatchObject({
      id: 'thrall-7',
      kind: 'npc',
      npcTypeId: variant.npcTypeId,
      ownerId: 'player',
      untargetable: true,
      blocksNpcMovement: false,
      passThruNpcs: true,
      spawnTick: 7,
      position: [3, 4],
      combat: {
        attackSpeed: 4,
        attackStyle: 'range',
        animations: { attack: THRALL_KIND_VISUALS.skeleton.attackSeqId },
      },
    });
    expect(thrallDefinition.getState(thrall)).toEqual({
      spellName: 'Resurrect Greater Skeleton',
      expiresTick: 57,
      firstAttackTick: 11,
      lastPlayerAttackTick: null,
      playerTargetId: null,
      homeTile: [3, 4],
      wanderTo: null,
    });
  });
});

describe('the thrall turn', () => {
  it('attacks on a 4-tick cadence from the tick after the player attacks, the first with no attack seq', () => {
    const f = fixture();
    f.playerAttacksAt(3, 'dummy');
    f.runTo(13);
    expect(f.playerAttackTicks()[0]).toBe(3);
    expect(f.thrallAttackTicks()).toEqual([4, 8, 12]);
    const state = thrallDefinition.getState(f.thrall)!;
    expect(f.thrallAttackTicks().map((tick) => thrallAttackSeqId(state, tick))).toEqual([null, 11101, 11101]);
  });

  it('waits for the player to attack, even after its spawn', () => {
    const f = fixture();
    f.runTo(12);
    expect(f.thrallAttackTicks()).toEqual([]);
    f.playerAttacksAt(13, 'dummy');
    f.runTo(16);
    expect(f.thrallAttackTicks()).toEqual([14]);
  });

  it.each([
    { lastPlayerAttack: 3, thrallAttacks: [4, 8, 12] },
    { lastPlayerAttack: 2, thrallAttacks: [4, 8, 12] },
    { lastPlayerAttack: 1, thrallAttacks: [4, 8] },
  ])('keeps attacking for the combat window after the last player attack at t$lastPlayerAttack', ({
    lastPlayerAttack,
    thrallAttacks,
  }) => {
    const f = fixture();
    f.playerAttacksAt(lastPlayerAttack, 'dummy');
    f.engine.setAttackTarget(null);
    f.runTo(24);
    expect(f.playerAttackTicks()).toEqual([lastPlayerAttack]);
    expect(f.thrallAttackTicks()).toEqual(thrallAttacks);
  });

  it.each([
    { kind: 'ghost', thrallPos: [10, 13], delay: 1 },
    { kind: 'skeleton', thrallPos: [10, 13], delay: 2 },
    { kind: 'zombie', thrallPos: [11, 11], delay: 1 },
  ] as const)('lands a $kind hit $delay tick(s) after its attack', ({ kind, thrallPos, delay }) => {
    const f = fixture({ kind, thrallPos: [...thrallPos] });
    f.playerAttacksAt(3, 'dummy');
    f.runTo(10);
    expect(f.thrallAttackTicks()[0]).toBe(4);
    expect(f.thrallHits()[0]).toMatchObject({ tick: 4 + delay, targetId: 'dummy', source: 'PlayerAttack' });
  });

  it('rolls 0 to its max hit on every attack, always accurate, credited to the player', () => {
    const f = fixture({ combatSeed: 12345, durationTicks: 5000 });
    f.playerAttacksAt(3, 'dummy');
    f.runTo(3 + 4 * 1000);
    const credited = f.encounter.started.filter((info) => info.via === 'thrall');
    expect(credited).toHaveLength(1000);
    expect(credited.every((info) => info.accurate && info.sourceId === f.thrall.id)).toBe(true);
    expect(new Set(credited.map((info) => info.rolledDamage))).toEqual(new Set([0, 1, 2, 3]));
    expect(new Set(f.thrallHits().map((entry) => entry.baseDamage))).toEqual(new Set([0, 1, 2, 3]));
  });

  // /w/Thrall: a uniform, always-accurate 0..max roll, so its expected hit is maxHit / 2 and the HUD's expected rate rises with its actual damage.
  it('logs each hit as a credited thrall hit expecting half its max, so actual and expected rise together', () => {
    const f = fixture({ combatSeed: 12345, durationTicks: 5000 });
    f.playerAttacksAt(3, 'dummy');
    f.runTo(3 + 4 * 1000);
    const hits = f.thrallHits();
    expect(hits).toHaveLength(1000);
    expect(
      hits.every(
        (entry) =>
          entry.source === 'PlayerAttack' &&
          entry.creditedToId === 'player' &&
          entry.via === 'thrall' &&
          entry.expectedHit === f.variant.maxHit / 2,
      ),
    ).toBe(true);
    // The sums the HUD's actual-vs-expected readout takes over the player's credited hits on its target (`hudModel.ts`).
    const credited = f.engine.getDamageHistory().filter((entry) => entry.source === 'PlayerAttack');
    const own = credited.filter((entry) => entry.via === undefined);
    expect(own.length).toBeGreaterThan(0);
    expect(own.every((entry) => entry.expectedHit !== undefined && entry.creditedToId === undefined)).toBe(true);
    const actual = hits.reduce((sum, entry) => sum + entry.effectiveDamage, 0);
    const expected = hits.reduce((sum, entry) => sum + (entry.expectedHit ?? 0), 0);
    expect(expected).toBe(1000 * (f.variant.maxHit / 2));
    expect(Math.abs(actual - expected) / expected).toBeLessThan(0.05);
  });

  it('tells the encounter of a credited attack only when the engine commits it', () => {
    const f = fixture();
    const combat = Reflect.get(f.engine, 'combatSystem') as CombatSystem;
    const commit = combat.processAttackRequest.bind(combat);
    const spy = vi
      .spyOn(combat, 'processAttackRequest')
      .mockImplementation((world, request, bridge) =>
        request.attacker.id === f.thrall.id ? false : commit(world, request, bridge),
      );
    try {
      f.playerAttacksAt(3, 'dummy');
      f.runTo(10);
      expect(spy.mock.calls.some(([, request]) => request.attacker.id === f.thrall.id)).toBe(true);
      expect(f.encounter.started.filter((info) => info.via === 'thrall')).toEqual([]);
      expect(f.thrallAttackTicks()).toEqual([]);
    } finally {
      spy.mockRestore();
    }
  });

  it('steps a zombie into melee range before it attacks', () => {
    const f = fixture({ kind: 'zombie', thrallPos: [12, 11] });
    f.playerAttacksAt(3, 'dummy');
    f.runTo(5);
    expect(f.thrallAttackTicks()).toEqual([4]);
    expect(f.positions.get(4)).toEqual([11, 11]);
  });

  // /w/Thrall: attack range 6, or 5 from the target's south or west side.
  it.each([
    { side: 'east', from: [18, 11], attackTick: 5, at: [16, 11] },
    { side: 'north', from: [10, 19], attackTick: 5, at: [10, 17] },
    { side: 'west', from: [2, 11], attackTick: 6, at: [5, 11] },
    { side: 'south', from: [10, 3], attackTick: 6, at: [10, 6] },
  ] as const)('walks a skeleton from the $side until it is in range', ({ from, attackTick, at }) => {
    const f = fixture({ kind: 'skeleton', thrallPos: [...from] });
    f.playerAttacksAt(3, 'dummy');
    f.runTo(attackTick + 1);
    expect(f.thrallAttackTicks()[0]).toBe(attackTick);
    expect(f.positions.get(attackTick)).toEqual(at);
  });

  // The player's own gate (`canInitiateAttackOnNpc`): a submerged target (a burrowed Jal-ImKot, Zulrah below the water) and an attack-locked one (Zulrah's dive) take no new thrall attack; the thrall resumes inside its combat window.
  it.each([
    { gate: 'submerged', close: (npc: NpcActor) => submergeNpc(npc, 10) },
    {
      gate: 'attack-locked',
      close: (npc: NpcActor) => {
        npc.attackBlockedUntilTick = 10;
      },
    },
  ])('holds its attack on a $gate target and resumes when the gate opens', ({ close }) => {
    const f = fixture();
    f.playerAttacksAt(3, 'dummy');
    f.engine.setAttackTarget(null);
    f.runTo(5);
    close(f.dummies[0]);
    f.runTo(20);
    expect(f.thrallAttackTicks()).toEqual([4, 10]);
    expect(f.thrallHits().map((entry) => entry.tick)).toEqual([5, 11]);
  });

  it('follows the player onto a new target', () => {
    const second = createDummy('second', [11, 10]);
    const f = fixture({ dummies: [createDummy('dummy', DUMMY_POS), second] });
    f.playerAttacksAt(3, 'dummy');
    f.engine.setAttackTarget('second');
    f.runTo(9);
    expect(f.playerAttackTicks()).toEqual([3, 7]);
    expect(f.thrallAttacks().map((event) => [event.tick, event.targetId])).toEqual([
      [4, 'dummy'],
      [8, 'second'],
    ]);
  });
});

describe('idle wandering', () => {
  it.each([
    1, 2, 3,
  ])('wanders a tile at a time within 2 tiles of where it rose, never during its spawn seq (seed %i)', (seed) => {
    const f = fixture({ thrallPos: [10, 13], durationTicks: 400, combatSeed: seed });
    f.runTo(300);
    const ticks = [...f.positions.keys()].sort((a, b) => a - b);
    let moves = 0;
    let previous: Coordinate = [10, 13];
    for (const tick of ticks) {
      const position = f.positions.get(tick)!;
      const step = Math.max(Math.abs(position[0] - previous[0]), Math.abs(position[1] - previous[1]));
      expect(step).toBeLessThanOrEqual(1);
      if (step === 1) {
        moves++;
        expect(tick).toBeGreaterThanOrEqual(thrallDefinition.getState(f.thrall)!.firstAttackTick);
      }
      expect(Math.max(Math.abs(position[0] - 10), Math.abs(position[1] - 13))).toBeLessThanOrEqual(2);
      previous = position;
    }
    expect(moves / ticks.length).toBeGreaterThan(0.1);
    expect(moves / ticks.length).toBeLessThan(0.45);
  });

  it('walks the same path for the same seed', () => {
    const path = (): Coordinate[] => {
      const f = fixture({ durationTicks: 200, combatSeed: 7 });
      f.runTo(120);
      return [...f.positions.values()];
    };
    expect(path()).toEqual(path());
  });

  it('stops wandering while the player fights and stands its ground on a target it cannot reach yet', () => {
    const f = fixture({ durationTicks: 400, combatSeed: 1 });
    f.playerAttacksAt(3, 'dummy');
    const dummy = f.dummies[0]!;
    submergeNpc(dummy, 40);
    const before = [...f.thrall.position];
    f.runTo(12);
    expect(f.thrall.position).toEqual(before);
  });
});

describe('the thrall attack cues', () => {
  const visualsOf = (events: readonly GameEvent[]) => events.filter(isEncounterVisualEvent);
  const soundsOf = (events: readonly GameEvent[]) =>
    events.flatMap((event) => (isCoreEvent(event, 'thrall_attack') ? [event] : []));

  it('plays the ghost attack clip after the first attack, with its projectile and impact graphic', () => {
    const f = fixture();
    f.playerAttacksAt(3, 'dummy');
    f.runTo(13);
    const target = { kind: 'actor', actorId: 'dummy', size: 1, position: DUMMY_POS };
    const batch = (animations: unknown[]) => ({
      tick: expect.any(Number),
      animations,
      projectiles: [
        {
          spotAnimId: 1907,
          sourcePosition: [10.5, 13.5],
          target,
          startDelayCycles: 15,
          endDelayCycles: 35,
          slope: 15,
          startOffset: 32,
          startHeight: 110,
          endHeight: 124,
        },
      ],
      graphics: [{ spotAnimId: 1908, target, delayCycles: 35, height: 96 }],
    });
    const clip = { actorId: f.thrall.id, clipId: 'attack', delayCycles: 0 };
    expect(visualsOf(f.events)).toEqual([
      expect.objectContaining({ ...batch([]), tick: 4 }),
      expect.objectContaining({ ...batch([clip]), tick: 8 }),
      expect.objectContaining({ ...batch([clip]), tick: 12 }),
    ]);
    expect(soundsOf(f.events)).toEqual(
      [4, 8, 12].map((tick) =>
        expect.objectContaining({
          tick,
          sourceId: f.thrall.id,
          targetId: 'dummy',
          kind: 'ghost',
          sourcePosition: [10, 13],
          targetPosition: DUMMY_POS,
          projectileArrivalCycles: 35,
        }),
      ),
    );
  });

  it('launches the skeleton projectile with no impact graphic', () => {
    const f = fixture({ kind: 'skeleton' });
    f.playerAttacksAt(3, 'dummy');
    f.runTo(9);
    const [, second] = visualsOf(f.events);
    expect(second).toMatchObject({
      animations: [{ actorId: f.thrall.id, clipId: 'attack', delayCycles: 0 }],
      projectiles: [
        { spotAnimId: 1906, startDelayCycles: 57, endDelayCycles: 77, slope: 15, startHeight: 100, endHeight: 124 },
      ],
      graphics: [],
    });
    expect(soundsOf(f.events)[1]).toMatchObject({ kind: 'skeleton', projectileArrivalCycles: 77 });
  });

  // A first attack straight after the spawn seq plays no seq, so it has no batch at all.
  it('swings the zombie from the tile it stepped to, with no projectile', () => {
    const f = fixture({ kind: 'zombie', thrallPos: [12, 11] });
    f.playerAttacksAt(3, 'dummy');
    f.runTo(9);
    expect(f.thrallAttackTicks()).toEqual([4, 8]);
    expect(
      visualsOf(f.events).map(({ tick, animations, projectiles, graphics }) => ({
        tick,
        animations,
        projectiles,
        graphics,
      })),
    ).toEqual([
      {
        tick: 8,
        animations: [{ actorId: f.thrall.id, clipId: 'attack', delayCycles: 0 }],
        projectiles: [],
        graphics: [],
      },
    ]);
    const [first] = soundsOf(f.events);
    expect(first).toMatchObject({ kind: 'zombie', sourcePosition: [11, 11] });
    expect(first).not.toHaveProperty('projectileArrivalCycles');
  });
});

describe('thrall removal', () => {
  it('lands a hit launched the tick before the thrall times out', () => {
    const f = fixture({ kind: 'skeleton', durationTicks: 5 });
    f.playerAttacksAt(3, 'dummy');
    f.engine.setAttackTarget(null);
    f.runTo(8);
    expect(f.thrallAttackTicks()).toEqual([4]);
    expect(f.world.getNpc(f.thrall.id)).toBeNull();
    expect(f.thrallHits()).toEqual([expect.objectContaining({ tick: 6, targetId: 'dummy' })]);
  });

  it('lands a late hit on a target that died first as a 0-HP impact with no reward', () => {
    const f = fixture({ kind: 'skeleton', durationTicks: 5 });
    const dummy = f.dummies[0];
    const player = f.world.getPlayer()!;
    f.playerAttacksAt(3, 'dummy');
    f.engine.setAttackTarget(null);
    f.runTo(4);
    expect(f.thrallAttackTicks()).toEqual([4]);
    player.combatTimers = { ...player.combatTimers, deathChargeActiveTicks: 50, deathChargeProcsRemaining: 1 };
    dummy.vitals.hp = 0;
    recordNpcLethalTransition(dummy, 4, 'hit-queue');
    f.runTo(8);
    expect(f.thrallHits()).toEqual([expect.objectContaining({ tick: 6, hpBefore: 0, hpAfter: 0, effectiveDamage: 0 })]);
    expect(player.combatTimers.deathChargeProcsRemaining).toBe(1);
    expect(f.events.filter((event) => isCoreEvent(event, 'death_charge_proc'))).toEqual([]);
    expect(f.events.filter((event) => isCoreEvent(event, 'actor_died'))).toEqual([]);
  });

  it('times out at its expiry tick without dying, then returns to the grave a tick later', () => {
    const f = fixture({ kind: 'skeleton', durationTicks: 20 });
    f.runTo(19);
    expect(f.world.getNpc(f.thrall.id)).toBe(f.thrall);
    f.runTo(21);
    expect(f.world.getNpc(f.thrall.id)).toBeNull();
    expect(f.thrall.alive).toBe(true);
    expect(f.thrall.death).toBeUndefined();
    const about = f.events.filter(
      (event) =>
        (isCoreEvent(event, 'actor_died') || isCoreEvent(event, 'actor_despawned')) && event.actorId === f.thrall.id,
    );
    expect(about).toEqual([expect.objectContaining({ type: 'actor_despawned', tick: 20 })]);
    const messages = f.events.filter((event) => isCoreEvent(event, 'game_message'));
    expect(messages).toEqual([
      expect.objectContaining({
        tick: 21,
        kind: 'game',
        segments: [{ text: 'Your greater skeletal thrall returns to the grave.' }],
      }),
    ]);
    // Sound 5054 is to play from this event; its audio rule is not wired yet (it needs the id in the trimmed cache).
    const expired = f.events.filter((event) => isCoreEvent(event, 'status_effect_expired'));
    expect(expired).toEqual([expect.objectContaining({ tick: 21, effect: 'thrall' })]);
  });

  it('is removed when the player dies', () => {
    const f = fixture({ playerHazards: new Map([[6, 500]]) });
    f.runTo(6);
    expect(f.world.getPlayer()!.alive).toBe(false);
    expect(f.world.getNpc(f.thrall.id)).toBeNull();
    expect(f.events.filter((event) => isCoreEvent(event, 'actor_died') && event.actorId === f.thrall.id)).toEqual([]);
  });

  it.each([
    // A live thrall goes with the old run.
    { label: 'while the thrall is out', resetAfter: 3, durationTicks: 200 },
    // Reset on the expiry tick: the thrall is gone and its grave notice is due next tick.
    { label: 'on the tick the thrall times out', resetAfter: 20, durationTicks: 20 },
  ])('leaves nothing of the thrall in the new run when the encounter resets $label', ({
    resetAfter,
    durationTicks,
  }) => {
    const f = fixture({ durationTicks });
    f.runTo(resetAfter);
    if (durationTicks === resetAfter) {
      expect(f.world.getNpc(f.thrall.id)).toBeNull();
      expect(
        f.events.filter((event) => isCoreEvent(event, 'actor_despawned') && event.actorId === f.thrall.id),
      ).toEqual([expect.objectContaining({ tick: resetAfter })]);
    }
    f.engine.reset();
    // The new run's opening events, flushed by the reset itself.
    const before = f.events.length;
    f.events.push(...f.engine.getLastTickEvents());
    expect(f.world.getOwnedNpcs()).toEqual([]);
    f.runTo(40);
    const newRun = f.events.slice(before);
    expect(newRun.filter((event) => isCoreEvent(event, 'actor_despawned'))).toEqual([]);
    expect(newRun.filter((event) => isCoreEvent(event, 'game_message'))).toEqual([]);
    expect(newRun.filter((event) => isCoreEvent(event, 'status_effect_expired'))).toEqual([]);
  });
});

describe('a thrall in the Zuk wave', () => {
  afterEach(() => {
    setArenaConfig(OPEN_ARENA, true);
  });

  it("does not hold up the wave's defeat", () => {
    const encounter = createZukWaveEncounter(7);
    const engine = new SimulationEngine({ encounter, combatRandom: () => 0.5 });
    engine.setMechanicsConfig({ infiniteHealth: true, zukAttacks: false });
    const world = Reflect.get(engine, 'worldState') as WorldState;
    const player = world.getPlayer()!;
    const thrall = createThrallActor({
      variant: greater('ghost'),
      position: [player.position[0], player.position[1] - 1],
      tick: engine.currentTick,
      durationTicks: 200,
      ownerId: 'player',
    });
    (Reflect.get(engine, 'spawnEncounterNpc') as (actor: NpcActor) => void).call(engine, thrall);
    const events: GameEvent[] = [];
    const advance = (until: number): void => {
      while (engine.currentTick < until) {
        engine.advanceTick(engine.getState().playerPosition);
        events.push(...engine.getLastTickEvents());
      }
    };
    advance(2);
    engine.setBossHp(1);
    const zuk = world.getNpc('zuk')!;
    engine['combatSystem'].processAttackRequest(
      world,
      {
        attacker: player,
        target: zuk,
        attack: {
          style: 'range',
          attackKind: 'range_arrow',
          rolledDamage: 1,
          accuracySucceeded: true,
          impactDelayTicks: 1,
        },
      },
      engine['buildCombatBridge']({ enablePendingHits: true }),
    );
    advance(9);
    expect(engine.getEncounterOutcome()).toMatchObject({ phase: 'victory', completionActorIds: ['zuk'] });
    expect(world.getNpc(thrall.id)).toBe(thrall);
    expect(events.filter((event) => isCoreEvent(event, 'actor_died') && event.actorId === thrall.id)).toEqual([]);
  });
});

/**
 * Determinism of the thrall's turn under re-simulation. The production takeover path (`reconstructReplayPrefix` from a saved run config, with the player walking) is covered by `replayCompatibility.test.ts`, which can reach the encounter factory.
 */
describe('re-simulating recorded inputs with a thrall out', () => {
  interface Recorded {
    readonly input: Coordinate;
    readonly actions: readonly EngineAction[];
  }

  const SCRIPT: Readonly<Record<number, EngineAction[]>> = {
    1: [{ type: 'castThrall', spellName: 'Resurrect Greater Ghost' }],
    3: [{ type: 'attackTarget', targetId: 'dummy' }],
  };
  const TICKS = 30;

  function build() {
    const encounter = new ThrallTestEncounter([createDummy('dummy', DUMMY_POS)]);
    const engine = new SimulationEngine({ encounter, startPos: PLAYER_POS, combatSeed: 0x7a11 });
    const world = Reflect.get(engine, 'worldState') as WorldState;
    const player = world.getPlayer()!;
    engine.setInventory([RUNE.fire, RUNE.blood, RUNE.cosmic, BOOK_OF_THE_DEAD_ITEM_ID].map((id) => ({ id })));
    engine.setCombatSupplies({ ...player.combatSupplies, spellbook: 'arceuus' });
    return { engine, world };
  }

  /** What a replay must reproduce each tick: the thrall's place, the hits dealt, and the target's HP. */
  function observe(engine: SimulationEngine, world: WorldState): string {
    const thrall = world.getOwnedNpcs('player')[0];
    return JSON.stringify({
      tick: engine.currentTick,
      thrall: thrall ? { position: thrall.position, target: thrall.combat.targetId } : null,
      hits: engine
        .getDamageHistory()
        .filter((hit) => hit.tick === engine.currentTick)
        .map((hit) => ({
          source: hit.source,
          npc: hit.sourceNpcTypeId,
          target: hit.targetId,
          dealt: hit.effectiveDamage,
          hpAfter: hit.hpAfter,
        })),
      targetHp: world.getNpc('dummy')!.vitals.hp,
    });
  }

  function record(): { frames: Recorded[]; observed: string[] } {
    const { engine, world } = build();
    const frames: Recorded[] = [];
    const observed: string[] = [];
    for (let tick = 1; tick <= TICKS; tick++) {
      const actions = SCRIPT[tick] ?? [];
      const input = engine.getState().playerPosition;
      for (const action of actions) engine.applyAction(action);
      engine.advanceTick(input);
      frames.push({ input, actions });
      observed.push(observe(engine, world));
    }
    return { frames, observed };
  }

  /** Re-simulates the recorded inputs through `throughTick`, as takeover does, then lets `live` run on. */
  function reconstruct(frames: readonly Recorded[], throughTick: number): string[] {
    const { engine, world } = build();
    const observed: string[] = [];
    for (let tick = 1; tick <= TICKS; tick++) {
      const frame = frames[tick - 1];
      const actions = tick <= throughTick ? frame.actions : (SCRIPT[tick] ?? []);
      for (const action of actions) engine.applyAction(action);
      engine.advanceTick(frame.input);
      observed.push(observe(engine, world));
    }
    return observed;
  }

  it('rebuilds the same thrall position, hit splats and target HP on every tick from the recorded inputs', () => {
    const { frames, observed } = record();
    const parsed = observed.map((entry) => JSON.parse(entry));
    expect(parsed[TICKS - 1].thrall, 'the thrall is still out').not.toBeNull();
    expect(
      parsed.some((entry) => entry.hits.some((hit: { npc: number | undefined }) => hit.npc !== undefined)),
      'the thrall landed a hit',
    ).toBe(true);
    expect(parsed[TICKS - 1].targetHp).toBeLessThan(1_000_000);
    expect(reconstruct(frames, TICKS)).toEqual(observed);
  });

  it('re-simulating the first 15 ticks and then running the scripted inputs live gives the same run', () => {
    const { frames, observed } = record();
    expect(reconstruct(frames, 15)).toEqual(observed);
  });
});
