import { describe, expect, it } from 'vitest';
import { isEncounterVisualEvent } from '../../../core/events/encounterVisual';
import type { GameEvent } from '../../../core/events/types';
import type { EngineAction, SimulationEngine } from '../../../core/SimulationEngine';
import { createEmptyCombatSupplies } from '../../../types/encounterLoadout';
import { createEmptyInventory } from '../../../types/inventory';
import { createDefaultStats } from '../../../types/playerState';
import type { Coordinate, SimulationState } from '../../../types/simulation';
import { createSimulationEngineForNewRun, createSimulationEngineFromRunConfig } from '../../simulationEngineFactory';
import { isInQuadrant, isUnderXarpus, XARPUS_OPEN_TILES } from '../arena';
import type { XarpusPhase } from '../commands';
import { XARPUS_FEEDING_ID, XARPUS_ID, XARPUS_SPOTS } from '../constants';
import { XARPUS_BOUNCES_KEY, XARPUS_START_KEY } from '../controls';
import { XarpusSceneObjectController } from '../sceneObjects';
import type { XarpusPublicState, XarpusQuadrant, XarpusVisuals } from '../snapshot';

const SCYTHE = 22325;
const WHIP = 4151;
const BOW_OF_FAERDHINEN = 25865;
const BESIDE_NORTH: Coordinate = [34, 38];
const FAR_SOUTH: Coordinate = [34, 29];

interface Frame {
  readonly tick: number;
  readonly state: SimulationState;
  readonly events: readonly GameEvent[];
  readonly fight: XarpusPublicState;
  readonly visuals: XarpusVisuals;
}

class Run {
  readonly frames: Frame[] = [];
  readonly engine: SimulationEngine;

  constructor(
    phase?: XarpusPhase,
    startPosition: Coordinate = FAR_SOUTH,
    encounterSeed = 7,
    bounces?: boolean,
    weapon = SCYTHE,
  ) {
    const fresh = createSimulationEngineForNewRun({
      encounterConfig: {
        kind: 'xarpus',
        mechanics: {
          infiniteHealth: true,
          ...(phase ? { [XARPUS_START_KEY]: phase } : {}),
          ...(bounces === undefined ? {} : { [XARPUS_BOUNCES_KEY]: bounces }),
        },
      },
      enableIntro: false,
      stats: createDefaultStats(),
      inventory: createEmptyInventory(),
      equipment: { weapon },
      combatSupplies: createEmptyCombatSupplies(),
      attackStylePerCategory: {},
      combatSeed: 1,
      startPosition,
    });
    const recorded = fresh.getRunConfig();
    const engine = createSimulationEngineFromRunConfig(
      { ...recorded, encounter: { ...recorded.encounter, seeds: { encounterSeed } } },
      null,
    );
    if (!engine) throw new Error('the run could not be built');
    this.engine = engine;
  }

  tick(walk?: Coordinate, ...actions: EngineAction[]): Frame {
    for (const action of actions) this.engine.applyAction(action);
    this.engine.advanceTick(walk ?? this.engine.getState().playerPosition);
    const state = this.engine.getState();
    if (state.encounter.kind !== 'xarpus') throw new Error('expected Xarpus');
    const frame = {
      tick: state.currentTick,
      state,
      events: this.engine.getLastTickEvents(),
      fight: state.encounter.state,
      visuals: state.encounter.visuals,
    };
    this.frames.push(frame);
    return frame;
  }

  until(done: (frame: Frame) => boolean, limit = 400): Frame {
    for (let i = 0; i < limit; i++) {
      const frame = this.tick();
      if (done(frame)) return frame;
    }
    throw new Error('never happened');
  }
}

const boss = (state: SimulationState) => state.npcs.find(({ id }) => id === XARPUS_ID);
const flights = (frame: Frame, spotAnimId: number) =>
  frame.events
    .filter(isEncounterVisualEvent)
    .flatMap(({ projectiles }) => projectiles)
    .filter((projectile) => projectile.spotAnimId === spotAnimId);
const spits = (frame: Frame) => flights(frame, XARPUS_SPOTS.spit).filter(({ startHeight }) => startHeight === 400);
const splatters = (frame: Frame) => flights(frame, XARPUS_SPOTS.spit).filter(({ startHeight }) => startHeight === 0);
const hitsOf = (run: Run, source: string) => run.engine.getState().damageHistory.filter((hit) => hit.source === source);
const says = (frame: Frame, text: string) => JSON.stringify(frame.events).includes(text);

describe('Xarpus starts', () => {
  it('opens on the base phase by default: 8 ticks before he gets up, then 9 more to the first spit', () => {
    const run = new Run();
    expect(run.engine.getState().npcs).toEqual([
      expect.objectContaining({ id: XARPUS_FEEDING_ID, hp: 3750, position: [33, 34], size: 3 }),
    ]);
    const up = run.until(({ state }) => boss(state) !== undefined);
    expect(up.tick).toBe(8);
    expect(up.state.npcs).toEqual([expect.objectContaining({ hp: 3750, position: [32, 33], size: 5 })]);
    expect(run.until((frame) => spits(frame).length > 0).tick).toBe(17);
  });

  it('opens enrage at a third of his hitpoints, 8 ticks before the screech', () => {
    const run = new Run('enrage');
    expect(boss(run.engine.getState())?.hp).toBe(1250);
    expect(run.until((frame) => says(frame, 'Screeeeech!')).tick).toBe(8);
    expect(run.until(({ fight }) => fight.stare !== undefined).tick).toBe(16);
    expect(run.frames.flatMap(spits)).toEqual([]);
  });

  it('jumps between phases, clearing the floor and dropping earlier cues', () => {
    const run = new Run();
    run.until(({ visuals }) => visuals.pools.length > 3);
    const jump = run.tick(undefined, {
      type: 'encounterCommand',
      command: { encounter: 'xarpus', type: 'jump-to-phase', phase: 'enrage' },
    });
    expect(jump.visuals.pools).toEqual([]);
    expect(jump.fight.cueCutBeforeTick).toBe(jump.tick);
    expect(run.until((frame) => says(frame, 'Screeeeech!')).tick).toBe(jump.tick + 8);
    const back = run.tick(undefined, {
      type: 'encounterCommand',
      command: { encounter: 'xarpus', type: 'jump-to-phase', phase: 'exhumed' },
    });
    expect(back.state.npcs.map(({ id }) => id)).toEqual([XARPUS_FEEDING_ID]);
    expect(back.fight).toMatchObject({ stage: 1 });
  });
});

describe('Xarpus exhumed', () => {
  it('raises seven, 12 ticks apart, and heals 20 for each of their eight orbs', () => {
    const run = new Run('exhumed', [27, 28]);
    const up = run.until(({ state }) => boss(state) !== undefined);
    const rises = [...new Set(run.frames.flatMap(({ visuals }) => visuals.exhumed.map(({ spawnTick }) => spawnTick)))];
    expect(rises).toHaveLength(7);
    expect(rises[0]).toBeGreaterThanOrEqual(8);
    expect(rises[0]).toBeLessThanOrEqual(11);
    expect(rises.slice(1).map((tick, i) => tick - rises[i])).toEqual([12, 12, 12, 12, 12, 12]);
    expect(up.tick).toBe(rises[6] + 20);
    expect(run.frames.flatMap((frame) => flights(frame, XARPUS_SPOTS.orb))).toHaveLength(56);
    expect(boss(up.state)?.hp).toBe(3750 + 56 * 20);
  });

  it('gives no orb on a tick after the player ended one on it', () => {
    const run = new Run('exhumed');
    const { visuals } = run.until((frame) => frame.visuals.exhumed.length > 0);
    const [{ tile, spawnTick }] = visuals.exhumed;
    while (run.frames[run.frames.length - 1].tick < spawnTick + 11) run.tick([...tile]);
    for (const [index, frame] of run.frames.entries()) {
      const age = frame.tick - spawnTick;
      const before = run.frames[index - 1]?.state.playerPosition ?? FAR_SOUTH;
      const covered = before[0] === tile[0] && before[1] === tile[1];
      expect(flights(frame, XARPUS_SPOTS.orb), `age ${age}`).toHaveLength(age >= 3 && age <= 10 && !covered ? 1 : 0);
    }
    expect(run.frames.some(({ state }) => state.playerPosition.join() === tile.join())).toBe(true);
  });
});

describe('Xarpus acid', () => {
  it('spits every 4 ticks at the tile the player stood on 2 ticks before', () => {
    const run = new Run();
    const path: Coordinate[] = [
      [30, 30],
      [38, 31],
      [40, 36],
      [38, 31],
    ];
    for (let i = 0; i < 60; i++) run.tick(path[Math.floor(i / 7) % path.length]);
    const spat = run.frames.filter((frame) => spits(frame).length > 0);
    expect(spat.length).toBeGreaterThan(8);
    for (const [i, frame] of spat.entries()) {
      if (i > 0) expect(frame.tick - spat[i - 1].tick).toBe(4);
      const aimed = run.frames[frame.tick - 3];
      expect(aimed.tick).toBe(frame.tick - 2);
      expect(spits(frame)[0].target).toEqual({ kind: 'tile', position: aimed.state.playerPosition });
    }
  });

  it('spends a spit without firing it while the player is under him, and hits them there', () => {
    const run = new Run('base', [34, 36]);
    for (let i = 0; i < 40; i++) run.tick();
    expect(run.frames.flatMap(spits)).toEqual([]);
    expect(hitsOf(run, 'Under Xarpus').length).toBeGreaterThan(20);
    for (let i = 0; i < 8; i++) run.tick(FAR_SOUTH);
    const first = run.frames.find((frame) => spits(frame).length > 0);
    expect(((first?.tick ?? 0) - 17) % 4).toBe(0);
  });

  it('drops 7 to 13 on a player for one tick under him, unless he has just aimed a spit', () => {
    const stepUnderOn = (tick: number, seed: number) => {
      const run = new Run('base', [34, 32], seed);
      for (let i = 1; i <= 22; i++) run.tick(i === tick ? [34, 33] : [34, 32]);
      return hitsOf(run, 'Under Xarpus');
    };
    for (let seed = 1; seed <= 20; seed++) {
      // Tick 16 aims the first spit from where tick 15 ended.
      const hits = stepUnderOn(15, seed);
      expect(hits.map(({ tick }) => tick)).toEqual([17, 17]);
      const total = hits.reduce((sum, hit) => sum + hit.effectiveDamage, 0);
      expect(total).toBeGreaterThanOrEqual(7);
      expect(total).toBeLessThanOrEqual(13);
      expect(stepUnderOn(16, seed)).toEqual([]);
    }
  });

  it('splashes, leaves a pool, and throws one or two splatters onto uncovered floor', () => {
    const run = new Run();
    for (let i = 0; i < 250; i++) run.tick();
    const landing = run.frames.find(({ visuals }) => visuals.pools.length > 0);
    // Six tiles from his centre: spat on 17 and due 5 ticks later, but late with no hit on him.
    expect(landing?.tick).toBe(23);
    expect(landing?.visuals.pools[0].tile).toEqual(FAR_SOUTH);
    expect(landing && splatters(landing).length).toBeGreaterThan(0);
    expect(hitsOf(run, 'Xarpus acid splash')[0]?.tick).toBe(23);
    // It landed on the tile the player ended tick 22 on, so the first pool hit comes 2 ticks after that.
    expect(hitsOf(run, 'Xarpus acid pool')[0]?.tick).toBe(24);

    const counts = new Set<number>();
    const open = new Set(XARPUS_OPEN_TILES.map(String));
    for (const frame of run.frames) {
      const thrown = splatters(frame);
      if (thrown.length > 0) counts.add(thrown.length);
      const before = new Set(frame.visuals.pools.map(({ tile }) => String(tile)));
      for (const { target } of thrown) {
        if (target.kind !== 'tile') throw new Error('expected a tile');
        expect(open.has(String(target.position))).toBe(true);
        expect(before.has(String(target.position))).toBe(false);
      }
    }
    expect(counts).toEqual(new Set([1, 2]));
  });

  it('throws as many splatters into the short rows he sits on as into full ones', () => {
    let near = 0;
    let all = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const run = new Run(undefined, FAR_SOUTH, seed);
      for (let i = 0; i < 250; i++) run.tick();
      for (const { target } of run.frames.flatMap(splatters)) {
        if (target.kind !== 'tile') throw new Error('expected a tile');
        all++;
        if (Math.abs(target.position[1] - 35) <= 1) near++;
      }
    }
    // Three of 15 rows. An even draw over the floor would give 30 of 204 tiles, 15%.
    expect(near / all).toBeGreaterThan(0.175);
    expect(near / all).toBeLessThan(0.225);
  });

  it('leaves only the pools his spit lands on when bounces are off', () => {
    const run = new Run('base', FAR_SOUTH, 7, false);
    for (let i = 0; i < 80; i++) run.tick();
    expect(run.frames.flatMap(spits).length).toBeGreaterThan(5);
    expect(run.frames.flatMap(splatters)).toEqual([]);
    expect(run.frames[run.frames.length - 1].visuals.pools.map(({ tile }) => tile)).toEqual([FAR_SOUTH]);
  });

  it('hits a player who only runs across a pool', () => {
    const run = new Run();
    run.until(({ visuals }) => visuals.pools.length > 0);
    // Off the pool on [34, 29], then back across it with a two-tile run.
    run.tick([34, 28]);
    for (let i = 0; i < 4; i++) run.tick([34, 28]);
    const crossed = run.tick([34, 30]);
    expect(crossed.state.playerPosition).toEqual([34, 30]);
    run.tick([34, 30]);
    run.tick([34, 30]);
    expect(hitsOf(run, 'Xarpus acid pool').some(({ tick }) => tick === crossed.tick + 2)).toBe(true);
  });

  it('hits twice for running across one pool onto another', () => {
    const run = new Run('base', FAR_SOUTH, 7, false);
    // Spits aimed on 16 and 20 leave pools side by side; the ones after go to [38, 29].
    for (let i = 1; i <= 16; i++) run.tick(FAR_SOUTH);
    for (let i = 17; i <= 20; i++) run.tick([35, 29]);
    for (let i = 21; i <= 34; i++) run.tick([37, 29]);
    const pools = run.frames[33].visuals.pools.map(({ tile }) => String(tile));
    expect(pools).toEqual(expect.arrayContaining(['34,29', '35,29']));
    run.tick([36, 29]);
    const crossed = run.tick([34, 29]);
    expect(crossed.state.playerPosition).toEqual([34, 29]);
    run.tick([32, 29]);
    run.tick([32, 29]);
    expect(hitsOf(run, 'Xarpus acid pool').filter(({ tick }) => tick === crossed.tick + 2)).toHaveLength(2);
  });

  it('lands acid a tick late by distance and by the hits on him', () => {
    // Every spit from a standing player, with its delay and whether hits landed as he spat and as it was due.
    const delays = (tile: Coordinate, weapon: number, attackFrom = Number.POSITIVE_INFINITY) => {
      const run = new Run('base', tile, 7, false, weapon);
      const player = run.engine['worldState'].getPlayer();
      if (!player) throw new Error('expected a player');
      // No item data in this test, so the speed and range are set by hand.
      player.equipmentStats = {
        ...player.equipmentStats,
        attackSpeed: 5,
        attackRange: weapon === BOW_OF_FAERDHINEN ? 10 : 1,
      };
      for (let i = 0; i < 90; i++)
        run.tick(undefined, ...(i >= attackFrom ? [{ type: 'attackTarget' as const, targetId: XARPUS_ID }] : []));
      const hitTicks = new Set(
        run.engine
          .getState()
          .damageHistory.filter((h) => h.targetId === XARPUS_ID)
          .map((h) => h.tick),
      );
      const splashes = run.frames
        .filter((frame) =>
          frame.events
            .filter(isEncounterVisualEvent)
            .some(({ graphics }) => graphics.some(({ spotAnimId }) => spotAnimId === XARPUS_SPOTS.splash)),
        )
        .map(({ tick }) => tick);
      const distance = Math.max(Math.abs(tile[0] - 34), Math.abs(tile[1] - 35));
      return run.frames
        .filter((frame) => spits(frame).length > 0 && frame.tick < 80)
        .map(({ tick }) => {
          const due = tick + Math.max(2, distance - 1);
          expect(splashes.includes(due)).not.toBe(splashes.includes(due + 1));
          return { late: splashes.includes(due + 1), onSpit: hitTicks.has(tick), onDue: hitTicks.has(due) };
        });
    };
    for (const y of [28, 29]) expect(delays([34, y], WHIP).every(({ late }) => late)).toBe(true);
    for (const y of [30, 31]) expect(delays([34, y], WHIP).some(({ late }) => late)).toBe(false);
    // The bow keeps his four-tick rhythm, so its hits meet every spit or none, by the tick it starts on.
    const far = [8, 9].flatMap((from) => delays(FAR_SOUTH, BOW_OF_FAERDHINEN, from));
    const near = delays(BESIDE_NORTH, SCYTHE, 8);
    for (const { late, onSpit } of far) expect(late).toBe(!onSpit);
    for (const { late, onDue } of near) expect(late).toBe(!onDue);
    for (const cases of [far, near]) expect(new Set(cases.map(({ late }) => late)).size).toBe(2);
  });

  it('hits by where the player stood when the acid landed', () => {
    // The first spit is aimed on tick 16 at [34, 29] and lands on 23.
    const leaveOn = (tick: number, to: Coordinate, seed: number) => {
      const run = new Run('base', FAR_SOUTH, seed, false);
      for (let i = 1; i <= 26; i++) run.tick(i < tick ? FAR_SOUTH : to);
      const near = (source: string) => hitsOf(run, source).filter((hit) => hit.tick <= 25);
      return { splash: near('Xarpus acid splash'), pool: near('Xarpus acid pool') };
    };
    for (let seed = 1; seed <= 12; seed++) {
      // Stepping off on the landing tick is too late: the splash, then one hit from the pool under them.
      const late = leaveOn(23, [36, 29], seed);
      expect(late.splash.map(({ tick }) => tick)).toEqual([23]);
      expect(late.pool.map(({ tick }) => tick)).toEqual([24]);
      expect(late.splash[0].baseDamage).toBeGreaterThanOrEqual(5);
      expect(late.splash[0].baseDamage).toBeLessThanOrEqual(9);
      // Beside the tile: the smaller splash alone. Two tiles away: nothing.
      const beside = leaveOn(20, [35, 29], seed);
      expect(beside.splash.map(({ tick }) => tick)).toEqual([23]);
      expect(beside.pool).toEqual([]);
      expect(beside.splash[0].baseDamage).toBeGreaterThanOrEqual(3);
      expect(beside.splash[0].baseDamage).toBeLessThanOrEqual(6);
      const clear = leaveOn(22, [36, 29], seed);
      expect([...clear.splash, ...clear.pool]).toEqual([]);
    }
  });
});

describe('Xarpus stare', () => {
  const opposite: Readonly<Record<XarpusQuadrant, Coordinate>> = {
    nw: [38, 32],
    ne: [30, 32],
    sw: [38, 38],
    se: [30, 38],
  };

  it('turns every 8 ticks and never to the same quadrant twice in a row', () => {
    const run = new Run('enrage');
    for (let i = 0; i < 200; i++) run.tick();
    const stares = run.frames.filter(({ tick }) => tick >= 16 && tick % 8 === 0).map(({ fight }) => fight.stare);
    expect(stares).toHaveLength(24);
    for (const [i, stare] of stares.entries()) if (i > 0) expect(stare).not.toBe(stares[i - 1]);
    expect(new Set(stares).size).toBe(4);
    expect(hitsOf(run, 'Xarpus retaliation')).toEqual([]);
  });

  it('answers an attack from the stared quadrant only', () => {
    const run = new Run('enrage', BESIDE_NORTH);
    for (let i = 0; i < 120; i++) run.tick(undefined, { type: 'attackTarget', targetId: XARPUS_ID });
    const answered = run.frames.filter((frame) => says(frame, 'retaliates with a powerful attack'));
    expect(answered.length).toBeGreaterThan(0);
    for (const { fight, tick } of answered) {
      expect(fight.stare?.[0]).toBe('n');
      expect(hitsOf(run, 'Xarpus retaliation').some((hit) => hit.tick === tick + 1)).toBe(true);
    }
    for (const { baseDamage } of hitsOf(run, 'Xarpus retaliation')) {
      expect(baseDamage).toBeGreaterThanOrEqual(50);
      expect(baseDamage).toBeLessThanOrEqual(76);
    }
    for (const [stare, tile] of Object.entries(opposite)) {
      expect(isInQuadrant(tile, stare as XarpusQuadrant)).toBe(false);
      expect(isInQuadrant([34, 35], stare as XarpusQuadrant)).toBe(true);
    }
  });

  it.each([
    ['whip', WHIP, 1],
    ['scythe', SCYTHE, 3],
  ])('answers every hitsplat of a %s attack', (_, weapon, hitsplats) => {
    const run = new Run('enrage', BESIDE_NORTH, 7, undefined, weapon);
    for (let i = 0; i < 80; i++) run.tick(undefined, { type: 'attackTarget', targetId: XARPUS_ID });
    const answered = run.frames.slice(0, -1).filter((frame) => says(frame, 'retaliates with a powerful attack'));
    expect(answered.length).toBeGreaterThan(0);
    for (const { tick } of answered)
      expect(hitsOf(run, 'Xarpus retaliation').filter((hit) => hit.tick === tick + 1)).toHaveLength(hitsplats);
  });

  it('dies into his death form, clears the floor and ends in victory', () => {
    const run = new Run('base', BESIDE_NORTH);
    const attack: EngineAction = { type: 'attackTarget', targetId: XARPUS_ID };
    run.until(({ state }) => boss(state) !== undefined);
    run.tick(undefined, { type: 'setBossHp', hp: 100 });
    let killed: Frame | undefined;
    for (let i = 0; i < 1500 && run.engine.getState().encounterOutcome.phase !== 'victory'; i++) {
      const frame = run.tick(undefined, attack);
      if (!killed && boss(frame.state)?.alive === false) killed = frame;
    }
    expect(run.frames.some((frame) => says(frame, 'Xarpus begins to stare intently.'))).toBe(true);
    const last = run.frames[run.frames.length - 1];
    expect(last.state.encounterOutcome).toMatchObject({ phase: 'victory', primaryActorId: XARPUS_ID });
    expect(last.tick).toBe((killed?.tick ?? 0) + 4);
    expect(last.visuals.pools).toEqual([]);
    expect(last.state.npcs).toEqual([]);
  });
});

describe('Xarpus floor', () => {
  it('keeps his four corner tiles open and the rest of his 5 by 5 closed', () => {
    expect(XARPUS_OPEN_TILES).toHaveLength(204);
    expect(isUnderXarpus([32, 33])).toBe(false);
    expect(isUnderXarpus([33, 33])).toBe(true);
  });

  it('draws each exhumed and pool as a floor object on level 1', () => {
    const run = new Run();
    const { state } = run.until(({ visuals }) => visuals.pools.length > 0);
    const specs = new XarpusSceneObjectController().update({ state } as never);
    expect(specs[0]).toMatchObject({
      id: 'xarpus-pool-34-29-23',
      classification: 'groundDecal',
      data: { locId: 32744, modelType: 22, rotation: 0, level: 1 },
    });
  });
});
