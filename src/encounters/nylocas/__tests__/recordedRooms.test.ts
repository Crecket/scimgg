import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { NpcActor } from '../../../core/actors/NpcActor';
import { recordNpcLethalTransition } from '../../../core/npcDeath';
import type { SimulationEngine } from '../../../core/SimulationEngine';
import { nylocasDefinition, nylocasSplitTiles } from '../../../npcs/nylocas/nylocas';
import { nylocasLaneAt } from '../../../npcs/nylocas/route';
import { createEmptyCombatSupplies } from '../../../types/encounterLoadout';
import { createEmptyInventory } from '../../../types/inventory';
import { createDefaultStats } from '../../../types/playerState';
import type { Coordinate } from '../../../types/simulation';
import { createSimulationEngineForNewRun } from '../../simulationEngineFactory';
import { NYLOCAS_BARRIER_KEY } from '../constants';
import type { NylocasPublicState } from '../snapshot';

/**
 * Trio rooms from Blert (https://blert.io), in room ticks and map square tiles. A Nylocas is [spawn tick, x, y, big,
 * index of the big one it split from or -1, first tick at 0 hitpoints or -1, tick it is gone, last x, last y].
 */
type Recorded = readonly [number, number, number, number, number, number, number, number, number];
interface Room {
  readonly waves: readonly number[];
  readonly nylos: readonly Recorded[];
}
const FIXTURES = join(__dirname, 'fixtures');
const ROOMS = readdirSync(FIXTURES).map((file): [string, Room] => [
  file,
  JSON.parse(readFileSync(join(FIXTURES, file), 'utf8')),
]);

function openRun(): SimulationEngine {
  return createSimulationEngineForNewRun({
    encounterConfig: { kind: 'nylocas', mechanics: { infiniteHealth: true } },
    enableIntro: false,
    stats: createDefaultStats(),
    inventory: createEmptyInventory(),
    equipment: {},
    combatSupplies: createEmptyCombatSupplies(),
    attackStylePerCategory: {},
    combatSeed: 7,
  });
}
const roomOf = (engine: SimulationEngine): NylocasPublicState => {
  const { encounter } = engine.getState();
  if (encounter.kind !== 'nylocas') throw new Error('expected the Nylocas room');
  return encounter.state;
};
const worldOf = (engine: SimulationEngine) => engine['worldState'];
const nylosOf = (engine: SimulationEngine): NpcActor[] =>
  worldOf(engine)
    .getAllNpcs()
    .filter((actor) => nylocasDefinition.isActor(actor));

/** Kills the same Nylocas on the same ticks as the recorded room, and returns how ours went. */
function replay(room: Room) {
  const engine = openRun();
  engine.advanceTick(engine.getState().playerPosition);
  // Going in on the first tick of a cycle brings wave 1 on tick 4, and up to three ticks later when the entry misses it.
  while ((engine.getState().currentTick + room.waves[0]) % 4 !== 0) {
    engine.advanceTick(engine.getState().playerPosition);
  }
  engine.applyAction({ type: 'locInteraction', key: NYLOCAS_BARRIER_KEY });
  engine.advanceTick(engine.getState().playerPosition);
  const start = roomOf(engine).startTick;
  if (start === null) throw new Error('nobody went in');

  const waves: number[] = [];
  const ours = new Map<number, NpcActor>();
  const nylos: (number[] | undefined)[] = room.nylos.map(() => undefined);
  const wrong: string[] = [];
  const lastTiles = new Map<number, Coordinate>();
  const last = Math.max(...room.nylos.map((nylo) => nylo[6]));
  for (let tick = engine.getState().currentTick - start; tick <= last; ) {
    room.nylos.forEach(([, , , big, , zero, gone], i) => {
      const actor = ours.get(i);
      if (!actor?.alive || zero !== tick + 1) return;
      actor.vitals.hp = 0;
      const death = recordNpcLethalTransition(actor, start + zero, 'hit-queue');
      // A second hit behind the killing one brings the death forward.
      death.processTick = start + gone - (big ? 6 : 1);
      actor.deathAnimationTick = death.processTick;
    });
    const before = new Set(nylosOf(engine));
    engine.advanceTick(engine.getState().playerPosition);
    tick++;
    if (roomOf(engine).wave > waves.length) waves.push(tick);
    const now = nylosOf(engine);
    const added = now.filter((actor) => !before.has(actor));
    for (const [i, actor] of ours) {
      if (now.includes(actor) || lastTiles.has(i)) continue;
      lastTiles.set(i, actor.position);
      const [endX, endY] = room.nylos[i].slice(7);
      // Small ones were often frozen on their way in. No big one was.
      const inLane = actor.size === 2 && nylocasLaneAt([endX, endY]) !== null;
      if (inLane && (actor.position[0] !== endX || actor.position[1] !== endY)) {
        wrong.push(`${i} went on ${actor.position}, not ${endX},${endY}`);
      }
    }
    room.nylos.forEach(([spawn, x, y, big, parent], i) => {
      if (spawn !== tick) return;
      // An aggressive big one goes where the players are, so its splits are found by where ours was.
      const tiles = parent < 0 ? [[x, y]] : nylocasSplitTiles(lastTiles.get(parent) ?? [0, 0]);
      const match = added.findIndex(
        (actor) =>
          actor.size === (big ? 2 : 1) &&
          tiles.some((tile) => actor.position[0] === tile[0] && actor.position[1] === tile[1]),
      );
      if (match < 0) return;
      const [actor] = added.splice(match, 1);
      ours.set(i, actor);
      nylos[i] = [spawn, x, y, big, parent];
      // Nyloer: a split carries the next wave's number, and one born as a wave spawns counts as after it.
      const { wave, split } = nylocasDefinition.getState(actor)!;
      const next = room.waves.filter((at) => at < tick).length + 1;
      if (wave !== next || split !== parent >= 0) wrong.push(`${i}: ${wave}, not ${next}`);
    });
    for (const [i, actor] of ours) {
      if (now.includes(actor) || nylos[i]?.length !== 5) continue;
      nylos[i].push(tick);
    }
    if (added.length > 0) wrong.push(`${added.length} too many on ${tick}`);
  }
  return { waves, nylos, wrong };
}

describe('Nylocas rooms recorded in the game', () => {
  it.each(ROOMS)('spawns, numbers and removes every Nylocas as in %s', (_, room) => {
    const { waves, nylos, wrong } = replay(room);
    expect(waves).toEqual(room.waves);
    expect(wrong).toEqual([]);
    const missing = room.nylos.filter((nylo, i) => nylos[i]?.[5] !== nylo[6]);
    expect(missing).toEqual([]);
  });
});
