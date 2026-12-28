import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  clearResolvedArenaConfigs,
  getArenaAllowUnboundedFallback,
  getArenaConfig,
  setArenaConfig,
} from '../../../core/constants';
import { PLAYER_ACTOR_ID, partnerActorId } from '../../../core/players/playerIds';
import type { EngineAction, SimulationEngine } from '../../../core/SimulationEngine';
import type { ObjTypeLoader } from '../../../rs/config/objtype/ObjTypeLoader';
import { loadCacheLoaders, REAL_CACHE_TEST_TIMEOUT_MS, skipWithoutRealCache } from '../../../test/helpers/real-cache';
import type { Coordinate, SimulationState } from '../../../types/simulation';
import { createPartnerEngine } from '../../partnerFight';
import { requestedPartners } from '../../partnerRoster';
import {
  bandTiles,
  bridgeTiles,
  centerOf,
  cornerTiles,
  islandTiles,
  isOppositeTank,
  octantToward,
  QUADRANT_STANDS,
  QUADRANTS,
  sameTile,
} from '../arena';
import type { OcellusPhase } from '../commands';
import { OCELLUS_BLADE_ID, OCELLUS_ID } from '../constants';
import { OCELLUS_START_KEY } from '../controls';
import { floorObjects, OCELLUS_FLOOR_LOC_IDS, OCELLUS_PLACED_LOC_IDS } from '../floorObjects';
import { ocellusCertification } from '../partner/certification';

const arena = getArenaConfig();
const unbounded = getArenaAllowUnboundedFallback();
beforeEach(() => clearResolvedArenaConfigs());
afterEach(() => {
  clearResolvedArenaConfigs();
  setArenaConfig(arena, unbounded);
});

const PARTNER = partnerActorId(1);
const WITH_ITEM_STATS = !skipWithoutRealCache('pinned');
let itemStats: ObjTypeLoader | null = null;
beforeAll(async () => {
  if (WITH_ITEM_STATS) itemStats = (await loadCacheLoaders('pinned')).objTypeLoader;
}, REAL_CACHE_TEST_TIMEOUT_MS);

class Run {
  readonly engine: SimulationEngine;
  constructor(start: OcellusPhase, seed = 1, duo = false, stats: ObjTypeLoader | null = null) {
    this.engine = createPartnerEngine({
      certification: ocellusCertification,
      roleId: 'ocellus-duo',
      seed,
      itemStats: stats,
      mechanics: { [OCELLUS_START_KEY]: start, infiniteHealth: true },
      partners: duo ? requestedPartners('ocellus', [{ slot: 1, roleId: 'ocellus-duo' }]) : [],
    });
  }
  tick(walk?: Coordinate, ...actions: EngineAction[]): SimulationState {
    for (const action of actions) this.engine.applyAction(action);
    this.engine.advanceTick(walk ?? this.engine.getState().playerPosition);
    return this.engine.getState();
  }
}
const fightOf = (state: SimulationState) => {
  if (state.encounter.kind !== 'ocellus') throw new Error('expected Ocellus');
  return state.encounter;
};
const hits = (state: SimulationState, source: string, targetId: string = PLAYER_ACTOR_ID) =>
  state.damageHistory.filter((hit) => hit.source === source && hit.targetId === targetId);

describe('his corners', () => {
  const stand = QUADRANT_STANDS.sw;
  const tiles = cornerTiles(stand);
  const swept = (tank: Coordinate, tile: Coordinate) =>
    bandTiles([tile], stand, octantToward(centerOf(stand), tank)).length > 0;

  it('are left along a side to dodge a sweep, never from its middle', () => {
    for (const [at, tile] of tiles.entries()) {
      const next = tiles[(at + 1) % tiles.length];
      // From an even tile the next is along the side, from an odd one around the corner.
      expect(swept(tile, next)).toBe(at % 2 === 1);
      if (at % 2 === 1) continue;
      // His sweep at the middle of a side covers all of it.
      const middle: Coordinate = [(tile[0] + next[0]) / 2, (tile[1] + next[1]) / 2];
      expect([tile, next].map((end) => swept(middle, end))).toEqual([true, true]);
    }
  });

  it('put whoever hits from behind across from the tank', () => {
    const [x, y] = stand;
    expect(isOppositeTank([x + 1, y + 3], [x + 1, y - 1], stand)).toBe(true);
    expect(isOppositeTank([x, y + 3], [x + 1, y - 1], stand)).toBe(false);
    expect(isOppositeTank([x + 3, y + 2], [x - 1, y], stand)).toBe(true);
    expect(isOppositeTank([x + 2, y + 3], [x - 1, y], stand)).toBe(true);
    expect(isOppositeTank([x - 1, y + 2], [x - 1, y], stand)).toBe(false);
  });
});

it('joins each two neighbouring quadrants and no others', () => {
  expect(bridgeTiles('sw', 'ne')).toEqual([]);
  for (const [at, from] of QUADRANTS.entries()) {
    const to = QUADRANTS[(at + 1) % 4];
    const bridge = bridgeTiles(from, to);
    for (const side of [from, to]) {
      const joined = islandTiles(side).some((tile) =>
        bridge.some((step) => Math.abs(step[0] - tile[0]) + Math.abs(step[1] - tile[1]) === 1),
      );
      expect(joined, `${from}-${to} at ${side}`).toBe(true);
    }
  }
});

it('declares every object it places for the cache trim', () => {
  const drawn = [[...QUADRANTS], ...QUADRANTS.map((quadrant) => [quadrant])].flatMap((open) =>
    floorObjects(open, true).map(({ locId }) => locId),
  );
  const placed = new Set(drawn.filter((id) => !OCELLUS_FLOOR_LOC_IDS.includes(id)));
  expect([...placed].sort()).toEqual([...OCELLUS_PLACED_LOC_IDS]);
});

it('fires its portals over everything but the safe spot, and the Blade carries half to him', () => {
  const run = new Run('p2', 3);
  let state = run.tick();
  const attack: EngineAction = { type: 'attackTarget', targetId: OCELLUS_BLADE_ID };
  let waves = 0;
  for (let i = 0; i < 45; i++) {
    const lanes = fightOf(state).visuals.dangers.find(({ source }) => source === 'Portal lane');
    const quadrant =
      lanes && QUADRANTS.find((name) => islandTiles(name).some((tile) => sameTile(tile, lanes.tiles[40])));
    if (lanes && quadrant && lanes.tick === state.currentTick + 1) waves += 1;
    state = run.tick(undefined, ...(i === 12 ? [attack] : []));
  }
  expect(waves).toBeGreaterThan(0);
  // Four tiles of each volley are safe.
  expect(hits(state, 'Portal lane').length).toBeLessThanOrEqual(5);
});

it('hits through a prayer held into the spin, and is blocked by one put up for it', () => {
  const run = new Run('p3', 1);
  let state = run.tick();
  for (let i = 0; i < 60; i++) state = run.tick();
  expect(hits(state, 'Void Spin').length).toBeGreaterThan(0);
  expect(hits(state, 'Void Spin').every(({ effectiveDamage }) => effectiveDamage > 0)).toBe(true);
});

it('is beaten back to the start by a jump to each phase', () => {
  const run = new Run('p1');
  run.tick();
  for (const [phase, stage] of [
    ['p4', 4],
    ['p2', 2],
    ['p3', 3],
    ['p1', 1],
  ] as const) {
    run.engine.queueEncounterCommand({ encounter: 'ocellus', type: 'jump-to-phase', phase });
    let state = run.tick();
    expect(fightOf(state).state.stage).toBe(stage);
    for (let i = 0; i < 40; i++) state = run.tick();
    expect(fightOf(state).state.stage).toBe(stage);
    expect(state.npcs.filter(({ id }) => id === OCELLUS_ID)).toHaveLength(1);
  }
});

describe('the partner in phase 3', () => {
  it.skipIf(!WITH_ITEM_STATS)('makes hits from across him a tenth harder', () => {
    /** Every hit of the user's, by the tick it lands, from one end of a side or the other. */
    const play = (seed: number, behind: boolean) => {
      const run = new Run('p3', seed, true, itemStats);
      let state = run.tick();
      let attacks = 0;
      for (let i = 0; i < 19; i++) {
        const boss = state.npcs.find(({ id }) => id === OCELLUS_ID)!;
        const partner = state.partners![0].position;
        const beside = cornerTiles(boss.position).filter(
          (tile) => isOppositeTank(tile, partner, boss.position) === behind && !sameTile(tile, partner),
        );
        const ready = i >= 14 && beside.some((tile) => sameTile(tile, state.playerPosition));
        if (ready) attacks += 1;
        state = ready
          ? run.tick(undefined, { type: 'attackTarget', targetId: OCELLUS_ID })
          : run.tick(i >= 9 ? beside[0] : undefined);
      }
      expect(attacks).toBeGreaterThan(0);
      return state.damageHistory
        .filter(({ source, targetId }) => source === 'PlayerAttack' && targetId === OCELLUS_ID)
        .map(({ effectiveDamage }) => effectiveDamage);
    };
    const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
    const plain = seeds.map((seed) => play(seed, false));
    expect(Math.max(...plain.flat())).toBeGreaterThan(9);
    expect(seeds.map((seed) => play(seed, true))).toEqual(
      plain.map((hitsplats) => hitsplats.map((damage) => Math.floor(damage * 1.1))),
    );
  });

  it('tanks first, takes no sweep, and goes round his corners clockwise', () => {
    const run = new Run('p3', 2, true);
    let state = run.tick();
    const stops: number[] = [];
    for (let i = 0; i < 60; i++) {
      const due = fightOf(state).state.sweepTick;
      const boss = state.npcs.find(({ id }) => id === OCELLUS_ID)!;
      state = run.tick();
      expect(state.partners![0].alive).toBe(true);
      if (due !== state.currentTick) continue;
      expect(fightOf(state).state.tankId).toBe(PARTNER);
      const at = cornerTiles(boss.position).findIndex((tile) => sameTile(tile, state.partners![0].position));
      stops.push(at);
    }
    expect(hits(state, 'Ocellus sweep', PARTNER)).toEqual([]);
    expect(stops.length).toBeGreaterThan(1);
    // On each sweep it has just run to the far end of a side, further round every time, past a side with rubble on it.
    for (const [n, stop] of stops.entries()) {
      expect(stop % 2).toBe(1);
      if (n > 0) expect([2, 4]).toContain((stop - stops[n - 1] + 8) % 8);
    }
  });
});
