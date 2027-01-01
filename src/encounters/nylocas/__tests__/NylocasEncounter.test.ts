import { describe, expect, it } from 'vitest';
import type { NpcActor } from '../../../core/actors/NpcActor';
import { isCoreEvent } from '../../../core/events/types';
import { PLAYER_ACTOR_ID } from '../../../core/players/playerIds';
import type { SimulationEngine } from '../../../core/SimulationEngine';
import { nylocasNpcId } from '../../../npcs/nylocas/constants';
import { nylocasDefinition } from '../../../npcs/nylocas/nylocas';
import { bearingToPillar, nylocasLaneAt, touchesPillar } from '../../../npcs/nylocas/route';
import { enqueueEnginePendingHit } from '../../../test/helpers/pendingHits';
import { createEmptyCombatSupplies } from '../../../types/encounterLoadout';
import { createEmptyInventory } from '../../../types/inventory';
import { createDefaultStats } from '../../../types/playerState';
import type { Coordinate } from '../../../types/simulation';
import { createSimulationEngineForNewRun } from '../../simulationEngineFactory';
import { NYLOCAS_BARRIER_KEY } from '../constants';
import type { NylocasPublicState } from '../snapshot';
import { NYLOCAS_WAVES } from '../waves';

class Run {
  readonly engine: SimulationEngine = createSimulationEngineForNewRun({
    encounterConfig: { kind: 'nylocas', mechanics: { infiniteHealth: true } },
    enableIntro: false,
    stats: createDefaultStats(),
    inventory: createEmptyInventory(),
    equipment: {},
    combatSupplies: createEmptyCombatSupplies(),
    attackStylePerCategory: {},
    combatSeed: 7,
  });

  get room(): NylocasPublicState {
    const { encounter } = this.engine.getState();
    if (encounter.kind !== 'nylocas') throw new Error('expected the Nylocas room');
    return encounter.state;
  }

  get nylos(): NpcActor[] {
    return this.engine['worldState'].getAllNpcs().filter((actor) => nylocasDefinition.isActor(actor));
  }

  tick(count = 1): void {
    for (let i = 0; i < count; i++) this.engine.advanceTick(this.engine.getState().playerPosition);
  }

  /** Goes in on the first tick of a cycle that is `late` ticks behind. */
  enter(late = 0): number {
    while (this.engine.getState().currentTick % 4 !== late) this.tick();
    this.engine.applyAction({ type: 'locInteraction', key: NYLOCAS_BARRIER_KEY });
    this.tick();
    const { startTick } = this.room;
    if (startTick === null) throw new Error('nobody went in');
    return startTick;
  }

  /** The first Nylocas of wave 1 from this lane. */
  first(tile: Coordinate): NpcActor {
    const found = this.nylos.find(({ position }) => position[0] === tile[0] && position[1] === tile[1]);
    if (!found) throw new Error(`nothing on ${tile}`);
    return found;
  }

  /** Lands a hit, and gives whom it made glow. */
  hit(target: NpcActor, style: 'melee' | 'range' | 'magic', damage: number): readonly string[] {
    const { currentTick } = this.engine.getState();
    enqueueEnginePendingHit(this.engine, {
      sourceId: PLAYER_ACTOR_ID,
      targetId: target.id,
      rolledDamage: damage,
      accuracySucceeded: true,
      style,
      attackKind: ({ melee: 'melee_slash', range: 'range_arrow', magic: 'magic_fire' } as const)[style],
      launchTick: currentTick,
      impactTick: currentTick + 1,
    });
    this.tick();
    const glows = this.engine
      .getLastTickEvents()
      .flatMap((event) =>
        isCoreEvent(event, 'npc_graphic_applied') && event.spotAnimId === 1558 ? [event.targetId] : [],
      );
    this.tick();
    return glows;
  }
}

describe('the Nylocas room', () => {
  it('waits outside, showing the timer, until someone passes the barrier', () => {
    const run = new Run();
    const shown: string[] = [];
    for (let i = 0; i < 8; i++) {
      run.tick();
      for (const event of run.engine.getLastTickEvents()) {
        if (isCoreEvent(event, 'overhead_text')) shown.push(`${event.overheadText} ${event.overheadTextColor}`);
      }
    }
    const cycle = ['1 #ff0000', '2 #ff0000', '3 #ff0000', '0 #00ff00'];
    expect(shown).toEqual([...cycle, ...cycle]);
    expect(run.nylos).toEqual([]);
    run.enter();
    expect(run.engine.getState().playerPosition).toEqual([31, 30]);
  });

  it.each([
    [0, 4],
    [1, 7],
    [2, 6],
    [3, 5],
  ])('brings wave 1 after an entry clicked while the timer shows %i on room tick %i', (late, first) => {
    const run = new Run();
    run.enter(late);
    let ticks = 0;
    while (run.room.wave === 0) {
      run.tick();
      ticks++;
    }
    expect(ticks).toBe(first);
  });

  it('changes a wave 16 Nylocas at ages 5, 7 and 26', () => {
    const run = new Run();
    run.enter();
    while (run.room.wave < 16) {
      for (const actor of run.nylos) if (actor.alive && run.room.alive > 8) actor.spawnTick = -100;
      run.tick();
    }
    const nylo = run.first([31, 9]);
    const seen: number[] = [nylo.npcTypeId];
    for (let age = 1; age <= 26; age++) {
      run.tick();
      if (nylo.npcTypeId !== seen[seen.length - 1]) seen.push(age, nylo.npcTypeId);
    }
    const id = (style: 'melee' | 'range' | 'magic') => nylocasNpcId(style, false, false);
    expect(seen).toEqual([id('melee'), 5, id('magic'), 7, id('range'), 26, id('magic')]);
  });

  it('sends wave 1 to its pillars, and the aggressive one to the player', () => {
    const run = new Run();
    run.enter();
    run.tick(4);
    const [west, south, east] = [run.first([17, 24]), run.first([32, 9]), run.first([46, 25])];
    run.tick(30);
    expect(touchesPillar(south.position, 1, 'NE')).toBe(true);
    expect(touchesPillar(east.position, 1, 'NW')).toBe(true);
    expect(west.npcTypeId).toBe(nylocasNpcId('range', false, true));
    const [x, y] = run.engine.getState().playerPosition;
    expect(Math.max(Math.abs(west.position[0] - x), Math.abs(west.position[1] - y))).toBe(2);
  });

  it('counts the style it had when the attack was made, not when the hit lands', () => {
    const run = new Run();
    run.enter();
    while (run.room.wave < 16) {
      for (const actor of run.nylos) if (actor.alive && run.room.alive > 8) actor.spawnTick = -100;
      run.tick();
    }
    const [early, late] = run.nylos.filter(({ id }) => id === run.first([31, 9]).id || id === run.nylos.at(-1)!.id);
    run.tick(4);
    const was = [early, late].map((nylo) => nylocasDefinition.getState(nylo)!.styles[0]);
    const { currentTick } = run.engine.getState();
    const launch = (target: NpcActor, style: (typeof was)[number], launchTick: number) =>
      enqueueEnginePendingHit(run.engine, {
        ...{ sourceId: PLAYER_ACTOR_ID, targetId: target.id, rolledDamage: 1, accuracySucceeded: true, style },
        attackKind: ({ melee: 'melee_slash', range: 'range_arrow', magic: 'magic_fire' } as const)[style],
        ...{ launchTick, impactTick: currentTick + 3 },
      });
    // One attack in its old style as it still has it, and one a tick after it took the next.
    launch(early, was[0], currentTick);
    launch(late, was[1], currentTick + 1);
    const before = [early.vitals.hp, late.vitals.hp];
    run.tick(4);
    expect([early.vitals.hp, late.vitals.hp]).toEqual([before[0] - 1, before[1]]);
    expect(nylocasDefinition.getState(early)!.nulledBy).toEqual([]);
    expect(nylocasDefinition.getState(late)!.nulledBy).toEqual([PLAYER_ACTOR_ID]);
  });

  it('turns one at a pillar to the middle of it', () => {
    const run = new Run();
    run.enter();
    while (run.room.wave === 0) run.tick();
    const [nylo] = run.nylos.filter((actor) => nylocasDefinition.getState(actor)!.pillar !== null);
    const { pillar } = nylocasDefinition.getState(nylo)!;
    for (let i = 0; i < 30 && !touchesPillar(nylo.position, nylo.size, pillar!); i++) run.tick();
    run.tick(2);
    expect(nylo.facing).toBe(bearingToPillar(nylo.position, nylo.size, pillar!));
  });

  it('shuts out a player who uses the wrong style, for good', () => {
    const run = new Run();
    run.enter();
    run.tick(4);
    const south = run.first([32, 9]);
    expect(run.hit(south, 'melee', 3)).toEqual([]);
    expect(south.vitals.hp).toBe(8);
    expect(run.hit(south, 'magic', 3)).toEqual([south.id]);
    expect(south.vitals.hp).toBe(8);
    const west = run.nylos.find(({ npcTypeId }) => npcTypeId === nylocasNpcId('range', false, false))!;
    run.hit(west, 'range', 3);
    expect(west.vitals.hp).toBe(5);
  });

  it('gives no experience for an attack that cannot hurt one', () => {
    const run = new Run();
    run.enter();
    run.tick(4);
    const south = run.first([32, 9]);
    const world = run.engine['worldState'];
    const gains = (style: 'melee' | 'magic') => {
      const { currentTick: tick } = run.engine.getState();
      const player = world.getPlayerById(PLAYER_ACTOR_ID)!;
      return run.engine['encounter']!.getEngineRules!()!.grantsExperience!(south, style, { tick, player, world });
    };
    expect([gains('magic'), gains('melee')]).toEqual([true, false]);
    run.hit(south, 'melee', 3);
    expect(gains('magic')).toBe(false);
  });

  it('has a split born in a lane walk out of it, looking ahead', () => {
    const run = new Run();
    run.enter();
    while (run.room.wave < 4) run.tick();
    run.tick(2);
    const big = run.nylos.find(({ size }) => size === 2)!;
    run.hit(big, 'magic', 99);
    while (!run.nylos.some(({ spawnWave }) => spawnWave?.split)) run.tick();
    const splits = run.nylos.filter(({ spawnWave }) => spawnWave?.split);
    expect(splits.map(({ position, facing }) => [nylocasLaneAt(position), facing])).toEqual([
      ['south', 1024],
      ['south', 1024],
    ]);
    run.tick(9);
    expect(splits.map(({ position }) => nylocasLaneAt(position))).toEqual([null, null]);
  });

  it('first swings at a pillar 3 ticks after it arrives, and loses the swings that fall while it is frozen', () => {
    const run = new Run();
    run.enter();
    while (run.room.wave === 0) run.tick();
    const [nylo] = run.nylos.filter((actor) => nylocasDefinition.getState(actor)!.pillar !== null);
    const { pillar } = nylocasDefinition.getState(nylo)!;
    while (!touchesPillar(nylo.position, nylo.size, pillar!)) run.tick();
    const arrived = run.engine.getState().currentTick;
    const swings: number[] = [];
    for (let i = 1; i <= 24; i++) {
      // A barrage at 7 holds it from 8 to 19.
      if (i === 7) nylo.debuffs = { ...nylo.debuffs, boundFromTick: arrived + 8, boundUntilTick: arrived + 20 };
      run.tick();
      if (nylo.combat.lastAttackTick === run.engine.getState().currentTick) swings.push(i);
    }
    expect(swings).toEqual([3, 6, 21, 24]);
  });

  it('bursts on whoever is within 2 tiles at age 52', () => {
    const run = new Run();
    run.enter();
    run.tick(4);
    // The aggressive one stands beside the player.
    run.tick(51);
    const bursts = () => run.engine.getState().damageHistory.filter(({ source }) => source === 'Nylocas explosion');
    expect(bursts()).toEqual([]);
    run.tick();
    expect(bursts()).toHaveLength(1);
    expect(bursts()[0].baseDamage).toBeGreaterThanOrEqual(15);
    expect(bursts()[0].baseDamage).toBeLessThanOrEqual(18);
  });

  it('has the 31 waves of the game', () => {
    expect(NYLOCAS_WAVES).toHaveLength(31);
    expect(NYLOCAS_WAVES.flat()).toHaveLength(120);
  });
});
