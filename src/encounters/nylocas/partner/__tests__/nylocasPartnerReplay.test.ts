import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearResolvedArenaConfigs,
  getArenaAllowUnboundedFallback,
  getArenaConfig,
  setArenaConfig,
} from '../../../../core/constants';
import type { PartnerSetup } from '../../../../core/players/partnerSetup';
import { ReplayRecorder } from '../../../../core/ReplayRecorder';
import type { SimulationEngine } from '../../../../core/SimulationEngine';
import { canonical, fnv1a } from '../../../../test/helpers/canonicalDigest';
import { createEmptyCombatSupplies, type EncounterLoadout } from '../../../../types/encounterLoadout';
import { createEmptyInventory } from '../../../../types/inventory';
import type { Coordinate, SimulationState } from '../../../../types/simulation';
import { createPartnerEngine } from '../../../partnerFight';
import { requestedPartners } from '../../../partnerRoster';
import { reconstructReplayPrefix } from '../../../simulationEngineFactory';
import { NYLOCAS_BARRIER_KEY, NYLOCAS_KIND } from '../../constants';
import { type NylocasRole, nylocasPartnerId } from '../../roles';
import { nylocasCertification } from '../certification';

/**
 * What the real roles do in a recorded room, held to a reviewed baseline. A recording keeps no input of a partner's, so a
 * takeover has it decide everything again: when a digest here moves, recordings made before the change can no longer be
 * taken over, and the epoch that owns the change must move with it (`docs/agent-reference.md`, "Replay compatibility").
 */

vi.setConfig({ testTimeout: 60_000 });
const arena = getArenaConfig();
const unbounded = getArenaAllowUnboundedFallback();
beforeEach(() => clearResolvedArenaConfigs());
afterEach(() => {
  clearResolvedArenaConfigs();
  setArenaConfig(arena, unbounded);
});

interface Scenario {
  readonly team: readonly NylocasRole[];
  readonly ticks: number;
  /** One hitpoint: the first hit kills it. */
  readonly frail?: boolean;
  /** The ticks worth taking over on, found in the recorded states. */
  readonly handoffs: (states: readonly SimulationState[]) => readonly number[];
}

/** Held here, as a recording holds its own: another preset changes nothing about a room already recorded. */
const CARRIED: Readonly<Record<NylocasRole, { readonly weapon: number; readonly bag: readonly number[] }>> = {
  mage: { weapon: 31113, bag: [21006, 12926, 27641, 3024, 3024, 13441, 13441] },
  freezer: { weapon: 21006, bag: [31113, 29084, 27641, 3024, 3024, 13441, 13441] },
  ranger: { weapon: 12926, bag: [20997, 11959, 31113, 23733, 3024, 3024, 13441, 13441] },
  melee: { weapon: 29084, bag: [22325, 12926, 23685, 3024, 3024, 13441, 13441] },
};
function loadoutOf(role: NylocasRole): EncounterLoadout {
  const { weapon, bag } = CARRIED[role];
  return {
    equipment: { weapon },
    inventory: createEmptyInventory().map((_, index) =>
      index < bag.length ? { id: bag[index], ...(bag[index] === 11959 ? { quantity: 200 } : {}) } : null,
    ),
    supplies: { ...createEmptyCombatSupplies(), selectedSpell: 'Ice Barrage', spellbook: 'ancient' },
  };
}

const firstWhere = (states: readonly SimulationState[], holds: (state: SimulationState) => boolean): number => {
  const tick = states.findIndex(holds);
  if (tick === -1) throw new Error('what this room is here for never happened');
  return tick;
};
const roomIn = ({ encounter }: SimulationState) => {
  if (encounter.kind !== NYLOCAS_KIND) throw new Error('not the Nylocas room');
  return encounter.state;
};
const atWave = (wave: number) => (state: SimulationState) => roomIn(state).wave === wave;
const someoneDead = ({ partners }: SimulationState) => partners?.some(({ alive }) => !alive) === true;

const SCENARIOS: Readonly<Record<string, Scenario>> = {
  'a trio': {
    ...{ team: ['mage', 'melee'], ticks: 250 },
    // Outside, on the way in, and in waves with splits and with changing styles.
    handoffs: (states) => [4, 9, firstWhere(states, atWave(8)), firstWhere(states, atWave(16)) + 5],
  },
  'a party of five': {
    ...{ team: ['mage', 'freezer', 'ranger', 'melee'], ticks: 130 },
    handoffs: (states) => [firstWhere(states, atWave(6)), firstWhere(states, atWave(10)) + 3],
  },
  'a duo': {
    ...{ team: ['ranger'], ticks: 200 },
    handoffs: (states) => [firstWhere(states, atWave(5)), firstWhere(states, atWave(12)) + 2],
  },
  'one who dies': {
    ...{ team: ['ranger', 'freezer'], ticks: 200, frail: true },
    handoffs: (states) => {
      const died = firstWhere(states, someoneDead);
      return [died - 1, died];
    },
  },
};

/** Add a line under a bumped epoch; never edit one. */
const REVIEWED: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'a trio': {
    'engine=40,nylocas=1,partners=1': '3357c9b2',
    'engine=40,nylocas=2,partners=1': '8809e575',
    'engine=40,nylocas=3,partners=1': '8809e575',
    'engine=40,nylocas=3,partners=2': '8809e575',
    'engine=40,nylocas=4,partners=2': '689f74cf',
    'engine=40,nylocas=5,partners=2': '4b5c7dba',
    'engine=40,nylocas=5,partners=3': 'aca296ad',
    'engine=40,nylocas=6,partners=3': 'f5515ad7',
    'engine=40,nylocas=6,partners=4': 'f5515ad7',
    'engine=40,nylocas=6,partners=5': 'fc60aed5',
    'engine=40,nylocas=7,partners=6': 'a6bd4a52',
    'engine=40,nylocas=7,partners=7': 'd378c962',
    'engine=43,nylocas=7,partners=7': 'd378c962',
    'engine=43,nylocas=7,partners=8': 'd378c962',
    'engine=43,nylocas=8,partners=8': '74790a40',
  },
  'a party of five': {
    'engine=40,nylocas=1,partners=1': 'd18fd5b9',
    'engine=40,nylocas=2,partners=1': 'e9d4de7a',
    'engine=40,nylocas=3,partners=1': 'e9d4de7a',
    'engine=40,nylocas=3,partners=2': 'e9d4de7a',
    'engine=40,nylocas=4,partners=2': '9e039ccc',
    'engine=40,nylocas=5,partners=2': '4b8f59eb',
    'engine=40,nylocas=5,partners=3': '41fdc747',
    'engine=40,nylocas=6,partners=3': '9b8f4cb5',
    'engine=40,nylocas=6,partners=4': '9b8f4cb5',
    'engine=40,nylocas=6,partners=5': '4ef45e6c',
    'engine=40,nylocas=7,partners=6': '517a25f9',
    'engine=40,nylocas=7,partners=7': '07e0f722',
    'engine=43,nylocas=7,partners=7': '07e0f722',
    'engine=43,nylocas=7,partners=8': '07e0f722',
    'engine=43,nylocas=8,partners=8': '07e0f722',
  },
  'a duo': {
    'engine=43,nylocas=7,partners=8': 'd245d5d8',
    'engine=43,nylocas=8,partners=8': 'd245d5d8',
  },
  'one who dies': {
    'engine=40,nylocas=1,partners=1': 'ce2a1356',
    'engine=40,nylocas=2,partners=1': '2ed1a282',
    'engine=40,nylocas=3,partners=1': '2ed1a282',
    'engine=40,nylocas=3,partners=2': '2ed1a282',
    'engine=40,nylocas=4,partners=2': '2d0b01a9',
    'engine=40,nylocas=5,partners=2': 'b4974f8a',
    'engine=40,nylocas=5,partners=3': 'af1eee4f',
    'engine=40,nylocas=6,partners=3': 'e9cd0b9c',
    'engine=40,nylocas=6,partners=4': 'e9cd0b9c',
    'engine=40,nylocas=6,partners=5': '59ca484a',
    'engine=40,nylocas=7,partners=6': '8a146290',
    'engine=40,nylocas=7,partners=7': '8a146290',
    'engine=43,nylocas=7,partners=7': '8a146290',
    'engine=43,nylocas=7,partners=8': '8a146290',
    'engine=43,nylocas=8,partners=8': '5adde09a',
  },
};

function start({ team, frail = false }: Scenario): SimulationEngine {
  const partners = requestedPartners(
    NYLOCAS_KIND,
    team.map((role, index) => ({ slot: index + 1, roleId: nylocasPartnerId(role) })),
  ).map(
    (setup, index): PartnerSetup => ({
      ...setup,
      loadout: loadoutOf(team[index]),
      ...(frail ? { stats: { ...setup.stats, hitpoints: { current: 1, max: 1 } } } : {}),
    }),
  );
  return createPartnerEngine({
    ...{ certification: nylocasCertification, roleId: nylocasPartnerId('melee'), seed: 11, itemStats: null },
    // The user's alone: it stands in the room and must not end the run.
    ...{ mechanics: { infiniteHealth: true }, partners },
  });
}

/** Once in, the user walks a little. */
const USER_WALKS: Readonly<Record<number, Coordinate>> = { 20: [30, 24], 60: [35, 27], 110: [28, 22] };
const ENTERS_ON = 8;

function playOn(engine: SimulationEngine, ticks: number, walk: Coordinate, recorder?: ReplayRecorder): string[] {
  const trace: string[] = [];
  let input = walk;
  while (engine.currentTick < ticks) {
    if (engine.currentTick === ENTERS_ON) {
      const action = { type: 'locInteraction', key: NYLOCAS_BARRIER_KEY } as const;
      engine.applyAction(action);
      recorder?.recordAction(action);
    }
    input = USER_WALKS[engine.currentTick + 1] ?? input;
    engine.advanceTick(input);
    recorder?.recordFrame(engine.currentTick, input, engine.getState(), engine.getLastTickEvents());
    trace.push(canonical({ state: engine.getState(), events: engine.getLastTickEvents() }));
  }
  return trace;
}

/** Gameplay alone, so that a change to how a tick looks moves no digest. */
function gameplay(state: SimulationState): unknown {
  const { wave, alive, stalls } = roomIn(state);
  return {
    tick: state.currentTick,
    user: [state.playerPosition, state.playerHP],
    partners: state.partners?.map(({ hp, alive: lives, position, activePrayer, attackTarget }) => ({
      ...{ hp, lives, position, activePrayer, attackTarget },
    })),
    npcs: state.npcs.map((npc) => [npc.id, npc.hp, npc.position]),
    room: [wave, alive, stalls],
  };
}

describe.each(Object.keys(SCENARIOS))('a recorded room: %s', (name) => {
  const scenario = SCENARIOS[name];

  it('goes as it always has, and goes on the same when taken over', () => {
    const engine = start(scenario);
    const opening = engine.playerPosition;
    const recorder = new ReplayRecorder();
    recorder.startRun(engine.getRunConfig());
    recorder.recordFrame(0, opening, engine.getState(), []);
    const trace = playOn(engine, scenario.ticks, opening, recorder);
    // As a file holds it.
    const data = JSON.parse(JSON.stringify(recorder.exportData())) as ReturnType<ReplayRecorder['exportData']>;
    const loaded = new ReplayRecorder();
    loaded.load(data);
    const runConfig = loaded.getRunConfig();
    if (runConfig === null) throw new Error('the run was recorded without its configuration');
    const frames = loaded.getReconstructionFrames();

    for (const tick of scenario.handoffs(frames.map(({ state }) => state))) {
      const rebuilt = reconstructReplayPrefix(runConfig, frames, tick, null);
      if (rebuilt === null) throw new Error(`tick ${tick} could not be taken over`);
      rebuilt.releaseReplayTakeoverLimits();
      const { input } = frames[tick];
      const continued = playOn(rebuilt, scenario.ticks, [input[0], input[1]]);
      // By index: a whole tick's text says nothing a reader can use.
      expect(continued.findIndex((line, index) => line !== trace[tick + index])).toBe(-1);
      expect(continued).toHaveLength(scenario.ticks - tick);
    }

    const { version, encounterVersion, partnerVersion } = runConfig.bootstrap ?? {};
    const digest = fnv1a(canonical(frames.map(({ state }) => gameplay(state))));
    const epoch = `engine=${version},nylocas=${encounterVersion},partners=${partnerVersion}`;
    expect(REVIEWED[name][epoch], epoch).toBe(digest);
  });
});
