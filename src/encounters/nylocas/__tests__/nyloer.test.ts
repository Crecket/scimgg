import { describe, expect, it } from 'vitest';
import type { NpcActor } from '../../../core/actors/NpcActor';
import { PLAYER_ACTOR_ID } from '../../../core/players/playerIds';
import type { SimulationEngine } from '../../../core/SimulationEngine';
import { nylocasLook, nylocasNpcId } from '../../../npcs/nylocas/constants';
import { nylocasDefinition } from '../../../npcs/nylocas/nylocas';
import { nylocasLaneAt } from '../../../npcs/nylocas/route';
import { enqueueEnginePendingHit } from '../../../test/helpers/pendingHits';
import { findCustomMenuSwapIndex, parseCustomMenuSwaps, type SwappableMenuEntry } from '../../../types/customMenuSwaps';
import { createEmptyCombatSupplies } from '../../../types/encounterLoadout';
import { createEmptyInventory } from '../../../types/inventory';
import { hidesDoomedNylo, NYLO_DEATH_INDICATORS_EDITS } from '../../../types/nyloDeathIndicators';
import { DEFAULT_NYLOER_OPTIONS, type NyloerOptions } from '../../../types/nyloer';
import { createDefaultStats } from '../../../types/playerState';
import type { NpcSnapshot, SimulationState } from '../../../types/simulation';
import { createSimulationEngineForNewRun } from '../../simulationEngineFactory';
import { NYLOCAS_BARRIER_KEY } from '../constants';
import { NyloerMarks, nyloerClickRules } from '../nyloer';
import { NYLOCAS_ROLES, type NylocasRole } from '../roles';

const OFF: NyloerOptions = {
  ...DEFAULT_NYLOER_OPTIONS,
  darkenFor: 'off',
  outline: 'off',
  outlineAggressive: false,
};

const nylosOf = ({ npcs }: SimulationState) => npcs.filter(({ npcTypeId }) => nylocasLook(npcTypeId) !== undefined);

class Room {
  readonly engine: SimulationEngine;

  constructor(role: NylocasRole = 'ranger') {
    this.engine = createSimulationEngineForNewRun({
      encounterConfig: { kind: 'nylocas', mechanics: { infiniteHealth: true, nylocasRole: role } },
      enableIntro: false,
      stats: createDefaultStats(),
      inventory: createEmptyInventory(),
      equipment: {},
      combatSupplies: createEmptyCombatSupplies(),
      attackStylePerCategory: {},
      combatSeed: 7,
    });
    this.engine.applyAction({ type: 'locInteraction', key: NYLOCAS_BARRIER_KEY });
  }

  get state(): SimulationState {
    return this.engine.getState();
  }

  get wave(): number {
    const { encounter } = this.state;
    if (encounter.kind !== 'nylocas') throw new Error('expected the Nylocas room');
    return encounter.state.wave;
  }

  get actors(): NpcActor[] {
    return this.engine['worldState'].getAllNpcs().filter((actor) => nylocasDefinition.isActor(actor));
  }

  tick(): SimulationState {
    this.engine.advanceTick(this.state.playerPosition);
    return this.state;
  }

  /** A hit in its style that kills it, landing in `delay` ticks. */
  kill(target: NpcActor, delay = 1): void {
    const { currentTick } = this.state;
    const style =
      nylocasDefinition.getState(target)?.styles[
        target.spawnTick === undefined ? 0 : styleIndex(currentTick - target.spawnTick)
      ];
    if (!style) throw new Error('no style');
    enqueueEnginePendingHit(this.engine, {
      sourceId: PLAYER_ACTOR_ID,
      targetId: target.id,
      rolledDamage: 50,
      accuracySucceeded: true,
      style,
      attackKind: ({ melee: 'melee_slash', range: 'range_arrow', magic: 'magic_fire' } as const)[style],
      launchTick: currentTick,
      impactTick: currentTick + delay,
    });
  }
}

const styleIndex = (age: number) => (age >= 26 ? 3 : age >= 7 ? 2 : age >= 5 ? 1 : 0);

const STYLE_COLORS = { melee: '#ffffff', range: '#00ff00', magic: '#00ffff' } as const;
const DARK = { '#ffffff': '#7c7c7c', '#00ff00': '#007c00', '#00ffff': '#007c7c' } as const;
const colorOf = ({ npcTypeId }: NpcSnapshot) => {
  const style = (['melee', 'range', 'magic'] as const).find((candidate) =>
    [false, true].some((big) => [false, true].some((aggro) => nylocasNpcId(candidate, big, aggro) === npcTypeId)),
  );
  if (!style) throw new Error(`${npcTypeId} is no Nylocas`);
  return STYLE_COLORS[style];
};

describe("Nyloer's marks", () => {
  /**
   * The plugin counts the waves as they come, and numbers by that count alone: what comes with a wave gets its number,
   * and a split the next one's, unless a wave came on that very tick.
   */
  it('numbers every Nylo of a played stretch as the plugin counts it, splits marked, in the color of its style', () => {
    const room = new Room();
    const marks = new NyloerMarks();
    const expected = new Map<string, string>();
    const splitsOnAWaveTick: string[] = [];
    let splits = 0;
    let wave = 0;
    while (wave < 14) {
      // Everything dies at a different age, so big ones split between waves and on them.
      room.actors.forEach((actor, i) => {
        if (actor.alive && nylocasLaneAt(actor.position) === null && (room.state.currentTick + i) % 3 === 0)
          room.kill(actor);
      });
      const state = room.tick();
      const waveCame = room.wave > wave;
      wave = room.wave;
      const shown = marks.marks(state, OFF);
      for (const npc of nylosOf(state)) {
        if (!expected.has(npc.id)) {
          const split = nylocasLaneAt(npc.position) === null;
          expected.set(npc.id, split ? `s${waveCame ? wave : wave + 1}` : `${wave}`);
          if (split) splits += 1;
          if (split && waveCame) splitsOnAWaveTick.push(npc.id);
        }
        if (!npc.alive) expect(shown.has(npc.id)).toBe(false);
        else expect(shown.get(npc.id)).toEqual({ label: { text: expected.get(npc.id), color: colorOf(npc) } });
      }
      // The newest first, as the plugin stacks them.
      const order = [...shown.keys()].map((id) => nylosOf(state).find((npc) => npc.id === id)?.spawnTick ?? 0);
      expect(order).toEqual([...order].sort((a, b) => b - a));
    }
    expect(splits).toBeGreaterThan(8);
    expect(splitsOnAWaveTick.length).toBeGreaterThan(0);
  });

  it('takes the number off one about to burst', () => {
    const room = new Room();
    const marks = new NyloerMarks();
    while (room.wave < 1) room.tick();
    const came = room.state.currentTick;
    const old = nylosOf(room.state).map(({ id }) => id);
    const shownOf = () => {
      const shown = marks.marks(room.state, OFF);
      return old.filter((id) => shown.has(id)).length;
    };
    while (room.state.currentTick < came + 50) room.tick();
    expect(shownOf()).toBe(old.length);
    room.tick();
    expect(shownOf()).toBe(0);
  });

  const darkIds = (shown: ReturnType<NyloerMarks['marks']>) =>
    [...shown].flatMap(([id, { label }]) =>
      label && (Object.values(DARK) as string[]).includes(label.color) ? [id] : [],
    );
  const bornBy = (state: SimulationState, tick: number) =>
    nylosOf(state)
      .filter((npc) => npc.alive && (npc.spawnTick ?? 0) <= tick)
      .map(({ id }) => id);

  it('darkens all that came up to the chosen wave and tick, from that tick on', () => {
    const room = new Room();
    const marks = new NyloerMarks();
    const options: NyloerOptions = { ...OFF, darkenFor: 'custom', darkenWave: 3, darkenOffset: 2 };
    let from = Infinity;
    while (room.state.currentTick < from + 12) {
      for (const actor of room.actors) if (actor.alive && nylocasLaneAt(actor.position) === null) room.kill(actor);
      const state = room.tick();
      if (from === Infinity && room.wave === 3) from = state.currentTick + 2;
      const dark = darkIds(marks.marks(state, options)).sort();
      expect(dark).toEqual(state.currentTick >= from ? bornBy(state, from).sort() : []);
    }
    // Opened here with that wave's own tick unseen but its Nylos still in the room.
    expect(darkIds(new NyloerMarks().marks(room.state, options)).sort()).toEqual(bornBy(room.state, from).sort());
  });

  it('darkens by hand all that came up to the last cycle start, until the replay is moved back or a new run', () => {
    const room = new Room();
    const marks = new NyloerMarks();
    while (room.wave < 2) marks.marks(room.tick(), OFF);
    const came = room.state.currentTick;
    const before = room.state;
    marks.marks(room.tick(), OFF);
    expect(darkIds(marks.marks(room.state, OFF))).toEqual([]);
    marks.darkenNow();
    expect(darkIds(marks.marks(room.state, OFF)).sort()).toEqual(bornBy(room.state, came).sort());
    while (room.wave < 3) marks.marks(room.tick(), OFF);
    expect(darkIds(marks.marks(room.state, OFF)).sort()).toEqual(bornBy(room.state, came).sort());
    expect(darkIds(marks.marks(before, OFF))).toEqual([]);
  });

  it.each([
    ['mage', ['#00fffa']],
    ['freezer', ['#00fffa', '#ffffff']],
    ['ranger', ['#06ec20']],
    ['melee', ['#ffffff']],
  ] as const)("outlines the %s's styles, and the aggressive ones red", (role, colors) => {
    const room = new Room(role);
    const options = { ...DEFAULT_NYLOER_OPTIONS, darkenFor: 'off' } as const;
    const seen = new Set<string>();
    let red = 0;
    while (room.wave < 8) {
      const state = room.tick();
      const shown = new NyloerMarks().marks(state, options);
      for (const npc of nylosOf(state)) {
        const color = shown.get(npc.id)?.outlineColor;
        const aggressive = npc.npcTypeId >= nylocasNpcId('melee', false, true);
        if (aggressive && shown.has(npc.id)) {
          expect(color).toBe('#ff0101');
          red += 1;
        } else if (color) seen.add(color);
      }
    }
    expect(red).toBeGreaterThan(0);
    expect([...seen].sort()).toEqual([...colors].sort());
  });
});

describe("Nyloer's left click", () => {
  it.each(
    NYLOCAS_ROLES.map(({ role }) => role),
  )("takes the %s's own style first, a small one before a big one", (role) => {
    const first = { mage: 'Hagios', freezer: 'Ischyros', ranger: 'Toxobolos', melee: 'Ischyros' }[role];
    const pile = ['Hagios', 'Ischyros', 'Toxobolos'].flatMap((name) =>
      [260, 162].map((level) => ({ action: 'Attack', target: `Nylocas ${name}  (level-${level})` })),
    );
    const entries: SwappableMenuEntry[] = [...pile, { action: 'Walk here' }];
    const swaps = parseCustomMenuSwaps(nyloerClickRules(role));
    expect(entries[findCustomMenuSwapIndex(entries, swaps)]?.target).toBe(`Nylocas ${first}  (level-162)`);
    const bigOnly = entries.filter(({ target }) => !target?.includes('162'));
    expect(bigOnly[findCustomMenuSwapIndex(bigOnly, swaps)]?.target).toBe(`Nylocas ${first}  (level-260)`);
  });
});

describe('Nylo Death Indicators', () => {
  it('hides a Nylo from the tick its killing hit is made until it is gone, and changes nothing in the room', () => {
    const room = new Room();
    while (room.wave < 1) room.tick();
    const target = room.actors[0];
    const snapshot = () => nylosOf(room.state).find(({ id }) => id === target.id);
    const hidden = () => {
      const npc = snapshot();
      return npc && hidesDoomedNylo(npc);
    };
    room.tick();
    expect(hidden()).toBe(false);
    room.kill(target, 3);
    const hp = target.vitals.hp;
    expect(hidden()).toBe(true);
    expect([snapshot()?.alive, snapshot()?.hp]).toEqual([true, hp]);
    for (let i = 0; i < 10 && snapshot(); i++) {
      expect(hidden()).toBe(true);
      room.tick();
    }
    expect(snapshot()).toBeUndefined();
    expect(nylosOf(room.state).some(hidesDoomedNylo)).toBe(false);
  });

  it('hides the graphic of every small one that dies or bursts, and no other', () => {
    expect([...NYLO_DEATH_INDICATORS_EDITS.hiddenSpotAnimIds].sort()).toEqual([1562, 1563, 1564, 1565, 1566, 1567]);
  });
});
