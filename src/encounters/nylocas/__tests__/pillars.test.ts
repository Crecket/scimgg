import { describe, expect, it } from 'vitest';
import type { NpcActor } from '../../../core/actors/NpcActor';
import { ENCOUNTER_VISUAL_EVENT, type EncounterVisualEvent } from '../../../core/events/encounterVisual';
import type { SimulationEngine } from '../../../core/SimulationEngine';
import { NYLOCAS_PILLARS, type NylocasPillar } from '../../../npcs/nylocas/constants';
import { nylocasDefinition } from '../../../npcs/nylocas/nylocas';
import { nylocasPillarId } from '../../../npcs/nylocas/pillars';
import { touchesPillar } from '../../../npcs/nylocas/route';
import { createEmptyCombatSupplies } from '../../../types/encounterLoadout';
import { createEmptyInventory } from '../../../types/inventory';
import { createDefaultStats } from '../../../types/playerState';
import type { SimulationState } from '../../../types/simulation';
import { createSimulationEngineForNewRun } from '../../simulationEngineFactory';
import { NYLOCAS_BARRIER_KEY, NYLOCAS_PILLAR_LOCS, NYLOCAS_ROCKFALL_SPOTANIM } from '../constants';
import type { NylocasEncounter } from '../NylocasEncounter';
import { NylocasSceneObjectController } from '../sceneObjects';

class Run {
  readonly engine: SimulationEngine;

  constructor(infiniteHealth = true) {
    this.engine = createSimulationEngineForNewRun({
      encounterConfig: { kind: 'nylocas', mechanics: { infiniteHealth } },
      enableIntro: false,
      stats: createDefaultStats(),
      inventory: createEmptyInventory(),
      equipment: {},
      combatSupplies: createEmptyCombatSupplies(),
      attackStylePerCategory: {},
      combatSeed: 7,
    });
    while (this.state.currentTick % 4 !== 0) this.tick();
    this.engine.applyAction({ type: 'locInteraction', key: NYLOCAS_BARRIER_KEY });
    this.tick();
  }

  get state(): SimulationState {
    return this.engine.getState();
  }

  get pillars() {
    const { encounter } = this.state;
    if (encounter.kind !== 'nylocas' || !encounter.state.pillars) throw new Error('expected the supports');
    return Object.fromEntries(encounter.state.pillars.map((pillar) => [pillar.key, pillar]));
  }

  tick(count = 1): void {
    for (let i = 0; i < count; i++) this.engine.advanceTick(this.state.playerPosition);
  }

  /** Leaves these supports one swing from falling. */
  weaken(...keys: readonly NylocasPillar[]): void {
    const encounter = this.engine['encounter'] as NylocasEncounter;
    for (const key of keys) encounter['pillars'][key].hp = 1;
  }

  at(pillar: NylocasPillar): NpcActor[] {
    return this.engine['worldState']
      .getAllNpcs()
      .filter(
        (npc) => nylocasDefinition.getState(npc)?.pillar === pillar && touchesPillar(npc.position, npc.size, pillar),
      );
  }

  drawn(): EncounterVisualEvent[] {
    return this.engine
      .getLastTickEvents()
      .filter((event): event is EncounterVisualEvent => event.type === ENCOUNTER_VISUAL_EVENT);
  }

  rocks() {
    return this.state.damageHistory.filter(({ source }) => source === 'Falling rocks');
  }

  untilFall(key: NylocasPillar): void {
    for (let i = 0; i < 80 && this.pillars[key].fellOn === null; i++) this.tick();
    expect(this.pillars[key].fellOn).toBe(this.state.currentTick);
  }
}

describe("the Nylocas room's supports", () => {
  it('lose 1 of 340 hitpoints a tick after each swing, and show the four together over the room', () => {
    const run = new Run();
    const swings = new Map<number, number>();
    for (let i = 0; i < 60; i++) {
      run.tick();
      const attackers = run.drawn().flatMap(({ animations }) => animations.filter(({ clipId }) => clipId === 'attack'));
      const atPillars = new Set(NYLOCAS_PILLARS.flatMap((key) => run.at(key).map(({ id }) => id)));
      swings.set(run.state.currentTick, attackers.filter(({ actorId }) => atPillars.has(actorId)).length);
      const landed = [...swings].reduce((sum, [tick, n]) => (tick < run.state.currentTick ? sum + n : sum), 0);
      const left = NYLOCAS_PILLARS.reduce((sum, key) => sum + run.pillars[key].hp, 0);
      expect(left).toBe(1360 - landed);
      const shown = run.state.npcs.filter(({ hudName }) => hudName !== undefined);
      expect(shown.map(({ hudVitals }) => hudVitals)).toEqual([{ hp: left, maxHp: 1360 }]);
    }
    expect([...swings.values()].reduce((sum, n) => sum + n, 0)).toBeGreaterThan(20);
  });

  it('turn those bound for one on the players as it falls, and bring rocks down 3 ticks later', () => {
    const run = new Run();
    run.weaken('NE');
    while (run.at('NE').length === 0) run.tick();
    const [there] = run.at('NE');
    run.untilFall('NE');
    expect(nylocasDefinition.getState(there)).toMatchObject({ pillar: null, aggressive: true });
    expect(run.state.npcs.some(({ id }) => id === nylocasPillarId('NE'))).toBe(false);
    run.tick(2);
    const graphics = run.drawn().flatMap((event) => event.graphics.map(({ spotAnimId }) => spotAnimId));
    expect(graphics).toContain(NYLOCAS_ROCKFALL_SPOTANIM);
    expect(run.rocks()).toEqual([]);
    run.tick();
    expect(run.rocks()).toHaveLength(1);
    expect(run.rocks()[0].baseDamage).toBeGreaterThanOrEqual(25);
    expect(run.rocks()[0].baseDamage).toBeLessThanOrEqual(50);
    // Nothing goes for it any more.
    run.tick(40);
    expect(run.at('NE')).toEqual([]);
    expect(run.pillars.NE.hp).toBe(0);
  });

  it('kill everyone once all four are down', () => {
    const run = new Run(false);
    const encounter = run.engine['encounter'] as NylocasEncounter;
    for (const key of ['NW', 'SW', 'SE'] as const) Object.assign(encounter['pillars'][key], { hp: 0, fellOn: -10 });
    run.weaken('NE');
    // The last one can take a while to fall, and the user stands there unprotected.
    const user = run.engine['worldState'].getPlayer()!;
    for (let i = 0; i < 80 && run.pillars.NE.fellOn === null; i++) {
      user.vitals.hp = user.stats.hitpoints.current = 99;
      run.tick();
    }
    expect(run.pillars.NE.fellOn).toBe(run.state.currentTick);
    run.tick(2);
    expect(run.state.playerHP).toBeGreaterThan(0);
    run.tick();
    expect(run.state.playerHP).toBe(0);
  });

  it('draws a support standing, then falling, then broken, and standing for an older recording', () => {
    const controller = new NylocasSceneObjectController();
    const drawn = (currentTick: number, pillars: unknown) => {
      const state = { encounter: { kind: 'nylocas', state: { pillars } } } as unknown as SimulationState;
      const specs = controller.update({ state, currentTick } as Parameters<typeof controller.update>[0]);
      return specs.map(({ data }) => data?.locId);
    };
    const { standingLocId: standing, fallingLocId: falling, brokenLocId: broken } = NYLOCAS_PILLAR_LOCS;
    const fallen = [{ key: 'NW', hp: 0, fellOn: 100 }];
    expect(drawn(100, fallen)).toEqual([falling, standing, standing, standing]);
    expect(drawn(103, fallen)).toEqual([falling, standing, standing, standing]);
    expect(drawn(104, fallen)).toEqual([broken, standing, standing, standing]);
    expect(drawn(5, undefined)).toEqual([standing, standing, standing, standing]);
  });
});

describe('an aggressive one', () => {
  it('throws from up to 2 tiles away, and hits in melee only from beside', () => {
    const run = new Run();
    const world = run.engine['worldState'];
    const from = { melee: new Set<number>(), thrown: new Set<number>() };
    for (let i = 0; i < 400; i++) {
      run.tick();
      const [px, py] = run.state.playerPosition;
      const visuals = run.drawn();
      for (const npc of world.getAllNpcs()) {
        if (!nylocasDefinition.getState(npc)?.aggressive) continue;
        if (!visuals.some(({ animations }) => animations.some(({ actorId }) => actorId === npc.id))) continue;
        const [x, y] = npc.position;
        const reach = npc.size - 1;
        const away = Math.max(x - px, px - x - reach, y - py, py - y - reach);
        from[npc.combat.attackStyle === 'melee' ? 'melee' : 'thrown'].add(away);
      }
    }
    expect([...from.melee]).toEqual([1]);
    expect(Math.max(...from.thrown)).toBe(2);
  });
});

describe('what Nylocas show', () => {
  it('throws the recorded projectile, and leaves a graphic where a small one bursts', () => {
    const run = new Run();
    const thrown = new Set<number>();
    const left = new Set<number>();
    for (let i = 0; i < 70; i++) {
      run.tick();
      for (const { projectiles, graphics } of run.drawn()) {
        for (const { spotAnimId } of projectiles) thrown.add(spotAnimId);
        for (const { spotAnimId } of graphics) left.add(spotAnimId);
      }
    }
    // Wave 1's aggressive one is a ranged one.
    expect(thrown).toContain(1560);
    expect([...left].every((id) => id >= 1565 && id <= 1567)).toBe(true);
    expect(left.size).toBeGreaterThan(0);
  });
});
