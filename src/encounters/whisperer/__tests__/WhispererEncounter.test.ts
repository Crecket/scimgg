import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { canShowNpcHealthBar } from '../../../core/actors/NpcActor';
import { getArenaAllowUnboundedFallback, getArenaConfig, setArenaConfig } from '../../../core/constants';
import type { EncounterContext } from '../../../core/encounters/types';
import { ENCOUNTER_VISUAL_EVENT, type EncounterVisualEvent } from '../../../core/events/encounterVisual';
import { isCoreEvent } from '../../../core/events/types';
import { markNpcDead } from '../../../core/npcDeath';
import { mulberry32 } from '../../../core/rng';
import { type EngineAction, SimulationEngine } from '../../../core/SimulationEngine';
import { WorldState } from '../../../core/WorldState';
import { BLACKSTONE_FRAGMENT_ITEM_ID, GLOWING_BLACKSTONE_FRAGMENT_ITEM_ID } from '../../../data/itemIds';
import { RUNE } from '../../../data/spellRunes';
import { SOUL_NPC_ID, SOUL_SHADOW_NPC_ID } from '../../../npcs/whisperer/adds';
import { ODD_FIGURE_NPC_ID, WHISPERER_ID, WHISPERER_TENTACLE_NPC_ID } from '../../../npcs/whisperer/whisperer';
import { markersInShownRegion } from '../../../render/scene/encounterRenderConfig';
import { createCollisionMap } from '../../../rs/collision/WalkabilityAnalyzer';
import { createEmptyCombatSupplies } from '../../../types/encounterLoadout';
import { createEmptyInventory } from '../../../types/inventory';
import { createDefaultStats } from '../../../types/playerState';
import { BOOLEAN_MECHANICS_KEY_SET, type Coordinate } from '../../../types/simulation';
import {
  WHISPERER_AUDIO_EVENT,
  WHISPERER_BIND_KEY,
  WHISPERER_COLUMN_OUTLINES_KEY,
  WHISPERER_TENTACLES_KEY,
  WHISPERER_VOLLEYS_KEY,
} from '../../../types/whisperer';
import { createSimulationEngineForNewRun, createSimulationEngineFromRunConfig } from '../../simulationEngineFactory';
import type { WhispererEncounterCommand } from '../commands';
import {
  BARRIER_LOC_ID,
  BARRIER_SHADOW_LOC_ID,
  BARRIER_TILES,
  BIND_LAND_TICKS,
  BIND_NEXT_VOLLEY_TICKS,
  COLUMN_LAYOUTS,
  COLUMN_TILES,
  DEATH_TICKS,
  ENRAGE_FIRST_SHOT_TICKS,
  ENRAGE_HP,
  FIRST_VOLLEY_DELAY_TICKS,
  LEECH_DAMAGE,
  SCREECH_DAMAGE,
  SCREECH_EVERY_TICKS,
  SCREECH_FIRST_TICKS,
  SCREECH_SHOT_TICKS,
  SCREECH_TILE,
  SEEDS_FAIL_HIT_TICKS,
  SEEDS_FAIL_MAX_DAMAGE,
  SEEDS_TICKS,
  SHOT_IMPACT_TICKS,
  SOULS_FAIL_DAMAGE,
  SOULS_FAIL_PRAYER,
  SOULS_FAIL_SANITY,
  SOULS_PAYOUT_TICKS,
  SPECIAL_ACTIVATION_TICKS,
  SPECIAL_HP,
  SPECIAL_SPOTANIMS,
  TENTACLE_DAMAGE,
  TENTACLE_DISTANCE,
  TENTACLE_LASH_DELAY_CYCLES,
  TENTACLE_LIFE_TICKS,
  VOLLEY_INTERVAL_TICKS,
  WHISPERER_SPOTANIMS,
  WHISPERER_TILE,
} from '../constants';
import { WHISPERER_CONTROLS, WHISPERER_START_PHASE_KEY } from '../controls';
import { WHISPERER_SETUP_NOTES, withFragment } from '../fragment';
import { WHISPERER_RENDER_CONFIG } from '../renderConfig';
import { columnHitpoints, isBehindColumn, Screech } from '../specials/screech';
import { CorruptedSeeds, SEED_PATTERNS } from '../specials/seeds';
import { dealSouls } from '../specials/souls';
import type { SpecialFight } from '../specials/special';
import { tentacleSpots } from '../tentacles';
import { volleyPattern, volleyStyles } from '../volley';
import { isInMeleeReach, protectedMeleeDamage, WhispererEncounter } from '../WhispererEncounter';
import {
  AWAKENED_CHARGE,
  AWAKENED_COLUMNS,
  AWAKENED_COVER,
  AWAKENED_INSANITY,
  AWAKENED_SCREECH_ATTACKS,
} from './fixtures/awakenedCapture';
import { playUntil } from './fixtures/playUntil';
import { RisingWhisperer } from './fixtures/risingWhisperer';
import { AWAKENED_FULL_CLEARS, AWAKENED_VITA_ONLY_CHANT, RSPROX_CHANTS } from './fixtures/rsproxCapture';
import {
  CAPTURE_CHARGE,
  CAPTURE_COVER,
  CAPTURE_FULL_DAMAGE,
  CAPTURE_MELEE,
  CAPTURE_NEXT_SPECIAL,
  CAPTURE_UNCOVERED,
} from './fixtures/whispererCapture';

let arena: ReturnType<typeof getArenaConfig>;
let unbounded: boolean;
beforeEach(() => {
  arena = getArenaConfig();
  unbounded = getArenaAllowUnboundedFallback();
  setArenaConfig({ bounds: null, collisionMap: null, walkableTiles: null }, true);
});
afterEach(() => {
  setArenaConfig(arena, unbounded);
  vi.restoreAllMocks();
});

function start(phase = 'opening', startPos?: Coordinate, infiniteHealth = true, undisturbed = false, seed = 7) {
  const encounter = undisturbed ? new WhispererEncounter(seed) : new RisingWhisperer(seed);
  const engine = new SimulationEngine({
    encounter,
    mechanics: { infiniteHealth, [WHISPERER_START_PHASE_KEY]: phase },
    ...(startPos ? { startPos } : {}),
  });
  const cues: { tick: number; cue: EncounterVisualEvent }[] = [];
  const hits: { tick: number; source: string; style: string; damage: number }[] = [];
  const advance = (ticks: number, walk?: Coordinate) => {
    for (let i = 0; i < ticks; i++) {
      engine.advanceTick(walk ?? engine.getState().playerPosition);
      const state = engine.getState();
      for (const event of engine.getLastTickEvents()) {
        if (event.type === ENCOUNTER_VISUAL_EVENT) {
          cues.push({ tick: state.currentTick, cue: event as EncounterVisualEvent });
        }
      }
      for (const hit of state.damageHistory.filter(({ tick }) => tick === state.currentTick)) {
        hits.push({ tick: state.currentTick, source: hit.source, style: hit.attackType, damage: hit.baseDamage });
      }
    }
    return engine.getState();
  };
  return { engine, encounter, cues, hits, advance };
}

const shots = (cues: ReturnType<typeof start>['cues']) =>
  cues.flatMap(({ tick, cue }) => cue.projectiles.map(({ spotAnimId }) => ({ tick, spotAnimId })));

/** Ticks from a run's start to its first Screech blast. */
function blastTick(): number {
  const run = start('screech');
  const blasted = () => run.cues.some(({ cue }) => cue.animations.some(({ clipId }) => clipId === 'screechBlast'));
  return playUntil('a Screech blast', blasted, () => run.advance(1));
}

function snapshot(engine: SimulationEngine) {
  const encounter = engine.getState().encounter;
  if (encounter.kind !== 'whisperer') throw new Error('not the Whisperer');
  return encounter;
}
const whisperer = (engine: SimulationEngine) => snapshot(engine).state;
const FRAGMENT_SLOT = 27;
const fragment = (engine: SimulationEngine) => engine.getState().inventory[FRAGMENT_SLOT]?.id;
const clickFragment = (engine: SimulationEngine) => engine.queueItemAction(FRAGMENT_SLOT);
const seeds = (engine: SimulationEngine) => snapshot(engine).visuals.seeds;
const bossOf = (engine: SimulationEngine) => engine.getState().npcs.find(({ id }) => id === WHISPERER_ID);
const setInfiniteHealth = (engine: SimulationEngine, infiniteHealth: boolean) =>
  engine.setMechanicsConfig({ ...engine.getMechanicsConfig(), infiniteHealth });
const splats = (engine: SimulationEngine, type: string) =>
  engine
    .getLastTickEvents()
    .flatMap((event) => (isCoreEvent(event, 'hitsplat_spawned') && event.hitsplatType === type ? [event] : []));
/** The share of `launchTick`'s hits she takes. */
const shareAt = (encounter: WhispererEncounter, launchTick: number) => {
  const target = new WhispererEncounter(7).createNpcs()[0];
  const hit = { target, style: 'magic', attackKind: 'magic_shadow', damage: 100, accurate: true, launchTick } as const;
  const result = encounter.getEngineRules().resolveTargetHitDamage?.(hit, {} as never);
  return result?.kind === 'damage' ? result.damage : null;
};
/** Puts the player on `tile` between ticks, as a run that ended there. */
const standOn = (engine: SimulationEngine, tile: Coordinate) => {
  const world: unknown = Reflect.get(engine, 'worldState');
  if (!(world instanceof WorldState)) throw new Error('no world');
  const player = world.getPlayer();
  if (player) player.position = [...tile];
};
/** Kills the souls of `sets` as the next tick ends, told to the encounter as the engine tells it. */
function killSouls({ encounter, advance }: ReturnType<typeof start>, sets: readonly string[]) {
  const post = encounter.processPostTick.bind(encounter);
  encounter.processPostTick = (ctx: EncounterContext) => {
    const damages = post(ctx);
    for (const soul of [...ctx.world.getNpcs()]) {
      if (!soul.id.startsWith('whisperer-soul') || !soul.alive || !sets.includes(soul.modelVariant ?? '')) continue;
      markNpcDead(soul, ctx.tick);
      encounter.onNpcDefeated({ npcId: soul.id, tick: ctx.tick }, ctx, 'encounter-owned');
    }
    return damages;
  };
  advance(1);
  encounter.processPostTick = post;
}

describe('special layouts', () => {
  it('lays out each seed pattern, one seed a tile', () => {
    expect(SEED_PATTERNS.map((pattern) => pattern.filter(({ light }) => light).length)).toEqual([12, 16, 14, 14]);
    for (const pattern of SEED_PATTERNS) {
      expect(new Set(pattern.map(({ tile }) => tile.join())).size).toBe(pattern.length);
    }
  });

  it('covers only right behind a column', () => {
    expect(isBehindColumn([31, 31], [30, 28])).toBe(true);
    expect(isBehindColumn([31, 29], [30, 28])).toBe(false);
    expect(isBehindColumn([31, 32], [30, 28])).toBe(false);
  });

  it('deals columns that always leave a short run for the next blast', () => {
    const cover = ([x, y]: Coordinate) => [0, 1, 2, 3].map((i): Coordinate => [x + (i & 1), y + 2 + (i >> 1)]);
    const blocked = new Set(
      COLUMN_TILES.flatMap(([x, y]) => [0, 1, 2, 3].map((i) => `${x + (i & 1)},${y + (i >> 1)}`)),
    );
    /** Steps between the cover of two columns, round every column as if all still stood. */
    const stepsBetween = (from: Coordinate, to: Coordinate) => {
      const goal = new Set(cover(to).map(String));
      let reached = cover(from);
      const seen = new Set(reached.map(String));
      for (let steps = 0; steps < 40; steps++) {
        if (reached.some((tile) => goal.has(String(tile)))) return steps;
        reached = reached.flatMap(([x, y]) =>
          [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ].flatMap(([dx, dy]): Coordinate[] => {
            const key = `${x + dx},${y + dy}`;
            if (seen.has(key) || blocked.has(key)) return [];
            seen.add(key);
            return [[x + dx, y + dy]];
          }),
        );
      }
      return Number.POSITIVE_INFINITY;
    };
    for (const hp of COLUMN_LAYOUTS) {
      // The weakest column that outlasts each blast; every column of 20 is gone after the first.
      const route = [40, 60, 80, 100].map((needed) => {
        expect(hp.filter((value) => value === needed)).toHaveLength(1);
        return COLUMN_TILES[hp.indexOf(needed)];
      });
      // Two tiles a tick, and a tick to react.
      for (const [index, tile] of route.slice(1).entries()) {
        expect(stepsBetween(route[index], tile)).toBeLessThanOrEqual(2 * (SCREECH_EVERY_TICKS - 1));
      }
    }
    expect(AWAKENED_COLUMNS.every((seen) => COLUMN_LAYOUTS.some((hp) => String(hp) === String(seen)))).toBe(true);
    const dealt = new Set(Array.from({ length: 40 }, mulberry32(1)).map((roll) => String(columnHitpoints(() => roll))));
    expect(dealt.size).toBe(COLUMN_LAYOUTS.length);
  });

  it('deals sixteen souls, four to each set', () => {
    const sets = dealSouls(() => 0.5);
    expect(['vita', 'oratio', 'sanitas', 'mors'].map((set) => sets.filter((dealt) => dealt === set).length)).toEqual([
      4, 4, 4, 4,
    ]);
  });
});

describe('volley patterns', () => {
  it('advances after the second and the seventh special', () => {
    expect([0, 1, 2, 6, 7, 8].map(volleyPattern)).toEqual([
      'grouped',
      'grouped',
      'sandwiched',
      'sandwiched',
      'alternating',
      'alternating',
    ]);
  });

  it('mixes five shots by pattern, either style first', () => {
    const letters = (pattern: Parameters<typeof volleyStyles>[0]) =>
      volleyStyles(pattern, 'range')
        .map((style) => (style === 'range' ? 'R' : 'M'))
        .join('');
    expect(letters('grouped')).toBe('RRMMM');
    expect(letters('sandwiched')).toBe('RMMRR');
    expect(letters('alternating')).toBe('RMRMR');
    expect(volleyStyles('grouped', 'magic')).toEqual(['magic', 'magic', 'range', 'range', 'range']);
  });
});

describe('tentacles', () => {
  it('raises seven, four tiles out, each lashing onto the player’s tile and facing it', () => {
    const spots = tentacleSpots([20, 30], () => 0);
    expect(spots).toHaveLength(7);
    for (const { center, path } of spots) {
      expect(Math.max(Math.abs(center[0] - 20), Math.abs(center[1] - 30))).toBe(TENTACLE_DISTANCE);
      expect(path.at(-1)).toEqual([20, 30]);
    }
    const east = spots.find(({ center }) => center[0] === 24 && center[1] === 30);
    const south = spots.find(({ center }) => center[0] === 20 && center[1] === 26);
    expect(east?.facing).toBe(512);
    expect(south?.facing).toBe(1024);
  });
});

describe('tentacle formations', () => {
  it('raises the two rows only from the fourth special on, off the side she stands on', () => {
    const shape = (phase: string, startPos?: Coordinate) => {
      const { engine, encounter, advance } = start(phase, startPos);
      const seen = new Set<string>();
      for (let i = 0; i < 90; i++) {
        // Held at its health: no special comes.
        Object.assign(encounter, { specialsUsed: phase === 'opening' ? 3 : 4 });
        const tentacles = advance(1).npcs.filter((npc) => npc.npcTypeId === WHISPERER_TENTACLE_NPC_ID);
        if (tentacles.length === 0) continue;
        const [px, py] = engine.getState().playerPosition;
        const at = tentacles.map(({ position: [x, y] }) => [x + 1 - px, y + 1 - py]);
        if (at.some(([x, y]) => Math.abs(x) === 1 || Math.abs(y) === 1)) {
          seen.add(at.every(([, y]) => Math.abs(y) === 4) ? 'north-south' : 'east-west');
        } else seen.add('ring');
      }
      return [...seen].sort();
    };
    expect(shape('opening', [32, 43])).toEqual(['ring']);
    expect(shape('late', [32, 43])).toEqual(['north-south', 'ring']);
    expect(shape('late', [32, 37])).toEqual(['east-west', 'ring']);
  });
});

describe('WhispererEncounter', () => {
  it('fires one shot a tick, five to a volley, every ten ticks', () => {
    const { cues, advance } = start();
    advance(25);
    const ticks = shots(cues).map(({ tick }) => tick);
    const first = ticks[0];
    expect(ticks).toEqual(
      [0, 1, 2, 3, 4].flatMap((i) => [first + i, first + VOLLEY_INTERVAL_TICKS + i]).sort((a, b) => a - b),
    );
    const ids = new Set(shots(cues).map(({ spotAnimId }) => spotAnimId));
    expect(ids).toEqual(new Set([WHISPERER_SPOTANIMS.ranged, WHISPERER_SPOTANIMS.magic]));
  });

  it('lands shots after their flight, raises tentacles that hit a standing player once, and removes them', () => {
    const { cues, hits, advance } = start();
    let risen: number | undefined;
    for (let i = 0; i < 18; i++) {
      const state = advance(1);
      const tentacles = state.npcs.filter((npc) => npc.npcTypeId === WHISPERER_TENTACLE_NPC_ID);
      if (tentacles.length > 0) risen ??= state.currentTick;
      if (risen !== undefined && state.currentTick >= risen + TENTACLE_LIFE_TICKS) expect(tentacles).toEqual([]);
    }
    expect(risen).toBeDefined();
    expect(hits.filter(({ source }) => source === 'Shadow tentacle')).toMatchObject([{ damage: TENTACLE_DAMAGE }]);
    const boss = hits.filter(({ source }) => source !== 'Shadow tentacle');
    expect(boss[0].tick).toBe(shots(cues)[0].tick + SHOT_IMPACT_TICKS);
  });

  it('raises its tentacles after the last of the five shots, so that they lash as it lands', () => {
    const { cues, advance } = start();
    advance(FIRST_VOLLEY_DELAY_TICKS + VOLLEY_INTERVAL_TICKS - 1);
    const rise = cues.find(({ cue }) =>
      cue.graphics.some(({ spotAnimId }) => spotAnimId === WHISPERER_SPOTANIMS.tentacleRise),
    );
    const lands = (shots(cues).at(-1)?.tick ?? 0) + SHOT_IMPACT_TICKS;
    expect(shots(cues)).toHaveLength(5);
    expect((rise?.tick ?? 0) + TENTACLE_LASH_DELAY_CYCLES / 30).toBe(lands);
  });

  it('skips the tentacles that would stand outside the arena', () => {
    const inside = Array.from({ length: 20 }, (_, x) => Array.from({ length: 20 }, (_, y) => `${21 + x},${28 + y}`));
    // Two tiles from the wall at x 40: the three tentacles to the east would stand past it.
    const { advance } = start('opening', [38, 40]);
    // After the start, which installs the encounter's own.
    setArenaConfig({ bounds: null, collisionMap: null, walkableTiles: new Set(inside.flat()) }, false);
    let xs: number[] = [];
    playUntil(
      'the tentacles',
      () => xs.length > 0,
      () => {
        xs = advance(1)
          .npcs.filter((npc) => npc.npcTypeId === WHISPERER_TENTACLE_NPC_ID)
          .map(({ position }) => position[0] + 1);
      },
    );
    expect(xs.length).toBeGreaterThanOrEqual(4);
    expect(Math.max(...xs)).toBe(38);
  });

  it('cuts a volley short to melee a player who runs beside her, the same hit on consecutive ticks', () => {
    const { cues, hits, advance } = start();
    advance(4);
    advance(8, [WHISPERER_TILE[0] + 1, WHISPERER_TILE[1] + 3]);
    const fired = shots(cues).length;
    expect(fired).toBeLessThan(5);
    const [first, second] = hits.filter(({ style }) => style === 'melee');
    expect(second).toMatchObject({ tick: first.tick + 1, damage: first.damage });
    expect(first.damage).toBeGreaterThanOrEqual(50);
    expect(first.damage).toBeLessThanOrEqual(72);
  });

  it('starts her next volley as recorded after a melee, the canceled one raising no tentacles', () => {
    const { engine, cues, hits, advance } = start();
    advance(FIRST_VOLLEY_DELAY_TICKS);
    playUntil(
      'her melee',
      () => hits.some(({ style }) => style === 'melee'),
      () => advance(1, [32, 35]),
    );
    const [{ tick }] = hits.filter(({ style }) => style === 'melee');
    cues.length = 0;
    playUntil(
      'her next volley',
      () => shots(cues).length > 0,
      () => {
        advance(1, [32, 42]);
        expect(engine.getState().npcs.some((npc) => npc.npcTypeId === WHISPERER_TENTACLE_NPC_ID)).toBe(false);
      },
    );
    expect(shots(cues)[0].tick).toBe(tick + CAPTURE_MELEE.nextVolley);
  });

  it('starts a special that is already due as recorded after a chase or the melee that ends it', () => {
    for (const [from, tile] of [
      ['bind', [32, 49]],
      ['melee', [32, 40]],
    ] as const) {
      const { engine, encounter, cues, hits, advance } = start('souls', [...tile]);
      const casts = () =>
        cues.filter(({ cue }) => cue.projectiles.some(({ spotAnimId }) => spotAnimId === SPECIAL_SPOTANIMS.bind));
      playUntil(
        "the bind's cast",
        () => casts().length !== 0,
        () => advance(1),
      );
      const cast = casts()[0].tick;
      hits.length = 0;
      // Her health is under the next mark from here on.
      Object.assign(encounter, { specialsUsed: 0 });
      playUntil(
        'a special',
        () => whisperer(engine).special !== null,
        () => advance(1),
      );
      const melees = hits.filter(({ style }) => style === 'melee');
      expect(melees, from).toHaveLength(from === 'melee' ? 2 : 0);
      const since = from === 'melee' ? melees[0].tick : cast;
      expect(CAPTURE_NEXT_SPECIAL[from], from).toContain(engine.getState().currentTick - since);
    }
  });

  it('reaches her footprint and every tile around it, the corners too', () => {
    expect(isInMeleeReach([32, 33], WHISPERER_TILE)).toBe(true);
    expect(isInMeleeReach([32, 35], WHISPERER_TILE)).toBe(true);
    const corners: Coordinate[] = [
      [30, 31],
      [34, 31],
      [30, 35],
      [34, 35],
    ];
    for (const corner of corners) {
      expect(isInMeleeReach(corner, WHISPERER_TILE)).toBe(true);
    }
    expect(isInMeleeReach([35, 35], WHISPERER_TILE)).toBe(false);
    expect(isInMeleeReach([32, 36], WHISPERER_TILE)).toBe(false);
    expect([protectedMeleeDamage(50), protectedMeleeDamage(72)]).toEqual([37, 52]);
  });

  it('heals at 0 into the enrage, and wins after the second kill', () => {
    const { engine, cues, hits, advance } = start();
    advance(12);
    engine.setBossHp(0);
    const boss = () => engine.getState().npcs.find(({ id }) => id === WHISPERER_ID);
    advance(1);
    expect(boss()).toMatchObject({ alive: false, hp: 0 });
    advance(1);
    expect(boss()).toMatchObject({ alive: true, hp: ENRAGE_HP });
    expect(engine.getLastTickEvents()).toContainEqual(expect.objectContaining({ cue: 'enrageHeal' }));
    const pulled = advance(4);
    expect(whisperer(engine)).toMatchObject({ enraged: true, shadowRealm: true });
    expect(pulled.npcs.find(({ id }) => id === WHISPERER_ID)).toMatchObject({ alive: true, hp: ENRAGE_HP });
    cues.length = 0;
    advance(9);
    const fired = shots(cues);
    expect(fired.slice(0, 4).map(({ spotAnimId }) => spotAnimId)).toEqual([
      WHISPERER_SPOTANIMS.magic,
      WHISPERER_SPOTANIMS.ranged,
      WHISPERER_SPOTANIMS.magic,
      WHISPERER_SPOTANIMS.ranged,
    ]);
    expect(fired[1].tick - fired[0].tick).toBe(2);
    const tentacles = () => engine.getState().npcs.filter((npc) => npc.npcTypeId === WHISPERER_TENTACLE_NPC_ID).length;
    expect(tentacles()).toBeGreaterThan(0);
    engine.setBossHp(0);
    const died = engine.getState().currentTick;
    hits.length = 0;
    // The tentacles already up finish, harmless, and the player leaves the Shadow Realm as she goes.
    advance(1);
    expect(tentacles()).toBeGreaterThan(0);
    const realms: [number, boolean, boolean][] = [];
    playUntil(
      'the end of her death',
      () => engine.getState().currentTick >= died + DEATH_TICKS,
      () => {
        advance(1);
        const { shadowRealm, crossing } = whisperer(engine);
        realms.push([engine.getState().currentTick - died, shadowRealm, crossing]);
      },
    );
    expect(realms.slice(-3)).toEqual([
      [DEATH_TICKS - 2, true, false],
      [DEATH_TICKS - 1, true, true],
      [DEATH_TICKS, false, false],
    ]);
    expect(tentacles()).toBe(0);
    expect(hits.filter(({ source }) => source === 'Shadow tentacle')).toEqual([]);
    expect(advance(1).encounterOutcome?.phase).toBe('victory');
  });

  it('opens in the enrage when asked', () => {
    const { engine, cues, advance } = start('enrage');
    advance(ENRAGE_FIRST_SHOT_TICKS);
    expect(whisperer(engine)).toMatchObject({ enraged: true, shadowRealm: true });
    expect(shots(cues)).toHaveLength(1);
  });

  it('screeches five times: cover saves the player and costs its column', () => {
    const [cx, cy] = COLUMN_TILES[3];
    const { engine, hits, advance } = start('screech', [cx, cy + 2], false);
    advance(FIRST_VOLLEY_DELAY_TICKS + 6);
    expect(whisperer(engine)).toMatchObject({ special: 'screech', fragmentReady: true });
    const columns = () => engine.getState().npcs.filter(({ id }) => id.startsWith('whisperer-column'));
    expect(columns()).toHaveLength(COLUMN_TILES.length);
    expect(engine.getState().npcs.find(({ id }) => id === WHISPERER_ID)?.position).toEqual(SCREECH_TILE);
    advance(14);
    expect(columns().some(({ position }) => position[0] === cx && position[1] === cy)).toBe(false);
    expect(hits).toEqual([]);
    expect(whisperer(engine)).toMatchObject({ sanity: 100, fragmentReady: false });
    advance(6);
    expect(hits).toMatchObject([{ source: 'Screech', damage: SCREECH_DAMAGE }]);
    expect(whisperer(engine).sanity).toBe(100 - SCREECH_DAMAGE);
    engine.setMechanicsConfig({ ...engine.getMechanicsConfig(), infiniteHealth: true });
    advance(30);
    expect(columns()).toEqual([]);
    expect(whisperer(engine).special).toBeNull();
  });

  it('walks the player out from behind a column before they attack her, to the tiles recorded', () => {
    const columnsOf = (run: ReturnType<typeof start>) =>
      run.engine.getState().npcs.filter(({ id }) => id.startsWith('whisperer-column'));
    AWAKENED_SCREECH_ATTACKS.forEach(({ attacks, waited, tiles }, index) => {
      /** A run at the pulse, with the columns' hitpoints as dealt in this Screech. */
      const atPulse = () => {
        // The first seeds dealing each recorded layout are 7, 1 and 12; the cap fails a lost layout rather than hanging.
        for (let seed = 1; seed <= 50; seed++) {
          const run = start('screech', [...tiles[0]], true, false, seed);
          run.encounter.refineArenaConfig({
            bounds: null,
            collisionMap: createCollisionMap(64, 64),
            walkableTiles: null,
          });
          playUntil(
            'the columns',
            () => columnsOf(run).length !== 0,
            () => run.advance(1),
          );
          if (String(columnsOf(run).map(({ hp }) => hp)) === String(AWAKENED_COLUMNS[index])) return run;
        }
        throw new Error(`no seed up to 50 deals the columns ${AWAKENED_COLUMNS[index]}`);
      };
      const run = atPulse();
      // Weapon ranges come from the game cache; a spell's 10 tiles are the recorded weapon's on Longrange.
      run.engine.setCombatSupplies({
        ...run.engine.getCombatSupplies(),
        spellbook: 'ancient',
        runePouch: { kind: 'divine', slots: [{ id: RUNE.water }, { id: RUNE.blood }, { id: RUNE.death }, null] },
      });
      for (let tick = 1; tick < tiles.length; tick++) {
        const attacking = attacks.includes(tick);
        if (attacking) {
          run.engine.applyAction({ type: 'manualCast', targetId: WHISPERER_ID, spellName: 'Ice Barrage' });
          run.advance(1);
        } else {
          run.engine.setAttackTarget(null);
          run.advance(1, [...tiles[tick]]);
        }
        const at = `screech ${index}, tick ${tick}`;
        expect(run.engine.getState().playerPosition, at).toEqual(tiles[tick]);
        if (!attacking) continue;
        const fired = run.engine.getLastTickEvents().some(({ type }) => type === 'attack_started');
        expect(fired, at).toBe(!waited.includes(tick));
      }
    });
  });

  it('draws a pack’s markers only in the realm they are in', () => {
    const { engine } = start();
    const encounter = snapshot(engine);
    const config = { ...WHISPERER_RENDER_CONFIG, terrainMapSquare: { x: 41, y: 99 } };
    const marker = { x: 1, y: 1, color: '#FFFFFF', opacity: 1 };
    const [own, overworld, shadow] = [marker, { ...marker, regionId: 10595 }, { ...marker, regionId: 9571 }];
    const shown = (shadowRealm: boolean) =>
      markersInShownRegion([own, overworld, shadow], config, {
        ...encounter,
        state: { ...encounter.state, shadowRealm },
      });
    expect(shown(false)).toEqual([own, overworld]);
    expect(shown(true)).toEqual([own, shadow]);
  });

  it('breaks the column the player stood behind as the blast’s tick ended, as recorded', () => {
    const tiles = (engine: SimulationEngine) =>
      engine
        .getState()
        .npcs.filter(({ id, hp }) => id.startsWith('whisperer-column') && hp > 0)
        .map(({ position }) => String(position));
    const blastAge = blastTick();
    const recorded = [...CAPTURE_COVER.map((seen) => ({ ...seen, before: seen.blast, shot: 1 })), ...AWAKENED_COVER];
    for (const { before, blast, next, column, shot } of recorded) {
      const run = start('screech', [...before], false);
      run.advance(blastAge - 1);
      run.advance(1, [...blast]);
      const tick = run.engine.getState().currentTick;
      expect(run.cues.at(-1)).toMatchObject({ tick });
      run.advance(shot, [...next]);
      const aimed = run.cues.filter(({ cue }) => cue.projectiles.some(({ spotAnimId }) => spotAnimId === 2471));
      expect(aimed).toMatchObject([
        { tick: tick + shot, cue: { projectiles: [{ target: { kind: 'tile', position: column } }] } },
      ]);
      expect(tiles(run.engine)).toContain(String(column));
      run.advance(SCREECH_SHOT_TICKS, [...next]);
      expect(tiles(run.engine)).not.toContain(String(column));
      expect(run.hits).toEqual([]);
    }
  });

  it('takes the sanity of a player without cover as the shot leaves and the health as it lands, as recorded', () => {
    const blastAge = blastTick();
    for (const { before, blast, next, sanity, damage } of CAPTURE_UNCOVERED) {
      const run = start('screech', [...before], false);
      run.advance(blastAge - 1);
      const tick = run.engine.getState().currentTick + 1;
      const left: number[] = [];
      for (const tile of [blast, next, next]) {
        run.advance(1, [...tile]);
        left.push(whisperer(run.engine).sanity);
      }
      expect(left.findIndex((value) => value === 100 - SCREECH_DAMAGE)).toBe(sanity);
      expect(left.at(-1)).toBe(100 - SCREECH_DAMAGE);
      expect(run.hits).toMatchObject([{ tick: tick + damage, damage: SCREECH_DAMAGE }]);
    }
  });

  it('hits a player who steps into cover only after the blast’s tick', () => {
    const run = start('screech', [35, 29], false);
    run.advance(blastTick());
    run.advance(3, [36, 29]);
    expect(run.engine.getState().playerPosition).toEqual([36, 29]);
    expect(run.hits).toMatchObject([{ source: 'Screech', damage: SCREECH_DAMAGE }]);
  });

  it('keeps a broken column’s tiles blocked until it is gone', () => {
    const special = new Screech();
    const at = (tick: number) =>
      ({
        ctx: {
          tick,
          playerPos: [33, 30],
          spawnNpc() {},
          despawnNpc() {},
          tickEvents: { emit() {} },
          world: { getNpc: () => null },
        },
        boss: { id: WHISPERER_ID, position: [...SCREECH_TILE], size: 3 },
        random: () => 0,
        shadowRealm: false,
        damages: [],
        closeFragment() {},
      }) as unknown as SpecialFight;
    special.start(at(0));
    const blocked: boolean[] = [];
    for (let age = 1; age <= SCREECH_FIRST_TICKS + 3; age++) {
      special.step(age, at(age));
      blocked.push(special.blockers().some((tile) => String(tile) === '33,28'));
    }
    expect(blocked.slice(-4)).toEqual([true, true, true, false]);
  });

  it('breaks the column the player was behind as the blast left, not the one they run to', () => {
    const { engine, cues, hits, advance } = start('screech', [33, 31], false);
    const standing = () =>
      engine
        .getState()
        .npcs.filter(({ id, hp }) => id.startsWith('whisperer-column') && hp > 0)
        .map(({ position }) => String(position));
    playUntil(
      'a Screech blast',
      () => cues.some(({ cue }) => cue.animations.some(({ clipId }) => clipId === 'screechBlast')),
      () => advance(1),
    );
    const aimed = () => cues.flatMap(({ cue }) => cue.projectiles).map(({ target }) => target);
    const before = aimed().length;
    // One tile west is behind the next column.
    advance(1, [31, 31]);
    expect(engine.getState().playerPosition).toEqual([31, 31]);
    expect(aimed().slice(before)).toEqual([{ kind: 'tile', position: [33, 28] }]);
    const next = engine.getState().npcs.find(({ position }) => String(position) === '30,28')!.hp;
    advance(1, [31, 31]);
    expect(standing()).not.toContain('33,28');
    expect(hits).toEqual([]);
    expect(next - (engine.getState().npcs.find(({ position }) => String(position) === '30,28')?.hp ?? 0)).toBe(20);
  });

  it('counts a special down on a charge bar, as recorded', () => {
    for (const { total, left, fills } of [...Object.values(CAPTURE_CHARGE), ...Object.values(AWAKENED_CHARGE)]) {
      for (const [index, fill] of fills.entries()) {
        expect(Math.abs((80 * (left - index)) / total - fill)).toBeLessThan(1);
      }
    }
    const lengths = {
      seeds: AWAKENED_CHARGE.seeds.total,
      screech: CAPTURE_CHARGE.screech.total,
      souls: AWAKENED_CHARGE.souls.total,
    };
    for (const [phase, length] of Object.entries(lengths)) {
      const { engine, advance } = start(phase, [32, 45]);
      const bar = () => bossOf(engine)?.chargeBar;
      playUntil(
        'a charge bar',
        () => bar() !== undefined,
        () => advance(1),
      );
      const startTick = engine.getState().currentTick;
      for (let index = 0; index < length; index++) {
        expect(bar(), `${phase}, tick ${index}`).toEqual({
          startTick,
          endTick: startTick + length,
          countsDown: true,
        });
        advance(1);
      }
      expect(bar(), phase).toBeUndefined();
    }
  });

  it('colors the souls by their set, in the type that shows it', () => {
    const { engine, advance } = start('souls');
    advance(FIRST_VOLLEY_DELAY_TICKS + 5);
    const souls = engine.getState().npcs.filter(({ id }) => id.startsWith('whisperer-soul'));
    const count = (variant: string) => souls.filter(({ modelVariant }) => modelVariant === variant).length;
    expect(['vita', 'oratio', 'sanitas', 'mors'].map(count)).toEqual([4, 4, 4, 4]);
    const recolored = WHISPERER_RENDER_CONFIG.preloadNpcTypes?.filter(({ recolors }) => recolors);
    expect(recolored?.map(({ npcTypeId }) => npcTypeId)).toEqual([SOUL_SHADOW_NPC_ID]);
  });

  it('gives a loadout the fragment, in the last free slot, and warns when it has none', () => {
    const anglerfish = { id: 13441 };
    const given = withFragment([...Array.from({ length: 26 }, () => anglerfish), null, anglerfish]);
    expect(given[26]).toEqual({ id: BLACKSTONE_FRAGMENT_ITEM_ID });
    expect(withFragment(given)).toEqual(given);
    const glowing = [...given];
    glowing[26] = { id: GLOWING_BLACKSTONE_FRAGMENT_ITEM_ID };
    expect(withFragment(glowing)).toEqual(given);
    const full = Array.from({ length: 28 }, () => anglerfish);
    // A full one gives up its last double, here the 28th slot, then with a lone item there the 27th.
    expect(withFragment(full)[27]).toEqual({ id: BLACKSTONE_FRAGMENT_ITEM_ID });
    const pouchLast = [...full.slice(0, 27), { id: 12791 }];
    expect(withFragment(pouchLast).slice(26)).toEqual([{ id: BLACKSTONE_FRAGMENT_ITEM_ID }, { id: 12791 }]);
    const warns = (inventory: typeof given) =>
      WHISPERER_SETUP_NOTES.some((note) => note.applies({ equipment: {}, inventory, modifiers: {} }));
    expect([full, given, createEmptyInventory()].map(warns)).toEqual([true, false, false]);
  });

  it('swaps realms on a click of the fragment, only while it glows', () => {
    const { engine, advance } = start('screech');
    expect(fragment(engine)).toBe(BLACKSTONE_FRAGMENT_ITEM_ID);
    clickFragment(engine);
    advance(1);
    expect(whisperer(engine).shadowRealm).toBe(false);
    advance(FIRST_VOLLEY_DELAY_TICKS + 5);
    expect(fragment(engine)).toBe(GLOWING_BLACKSTONE_FRAGMENT_ITEM_ID);
    for (const shadowRealm of [true, false]) {
      clickFragment(engine);
      advance(1);
      expect(whisperer(engine).shadowRealm).toBe(!shadowRealm);
      advance(1);
      expect(whisperer(engine).shadowRealm).toBe(shadowRealm);
    }
    advance(14);
    expect(whisperer(engine).fragmentReady).toBe(false);
    expect(fragment(engine)).toBe(BLACKSTONE_FRAGMENT_ITEM_ID);
  });

  it('never leaves the player behind when a special ends on the tick of the click', () => {
    const { engine, advance } = start('souls');
    // The souls are cast a tick early and pulse 3 later; the chant ends 37 ticks after the cast.
    advance(FIRST_VOLLEY_DELAY_TICKS + 3 + 31);
    playUntil(
      'the fragment closing',
      () => !whisperer(engine).fragmentReady,
      () => {
        clickFragment(engine);
        advance(1);
      },
    );
    advance(8);
    expect(whisperer(engine)).toMatchObject({ special: null, shadowRealm: false });
  });

  // When full damage is back, in ticks from the special's end, and the share on the tick before it. Pinned from the
  // recordings (question 8), apart from `SPECIAL_DAMAGE_TAIL_TICKS`.
  it.each([
    { kind: 'seeds', tail: 2, before: 40 },
    { kind: 'screech', tail: 4, before: 30 },
    { kind: 'souls', tail: 4, before: 40 },
  ] as const)('takes less during $kind and $tail ticks on, by the tick a hit was launched and the realm the player was in then', ({
    kind,
    tail,
    before,
  }) => {
    const { engine, encounter, advance } = start(kind);
    const tick = () => engine.getState().currentTick;
    playUntil(
      'a special',
      () => whisperer(engine).special !== null,
      () => advance(1),
    );
    const began = tick();
    playUntil(
      "the fragment's pulse",
      () => whisperer(engine).fragmentReady,
      () => advance(1),
    );
    clickFragment(engine);
    advance(2);
    const crossed = tick();
    expect(whisperer(engine).shadowRealm).toBe(true);
    playUntil(
      "the special's end",
      () => !whisperer(engine).special,
      () => advance(1),
    );
    const ended = tick();
    // Hits still in flight as the player leaves keep the share of the tick they were launched on.
    advance(6);
    expect(whisperer(engine).shadowRealm).toBe(false);
    for (const [launchTick, share] of [
      [began - 1, 100],
      [began, 30],
      [crossed - 1, 30],
      [crossed, 40],
      [ended - 1, 40],
      [ended, 40],
      [ended + tail - 1, before],
      [ended + tail, 100],
    ]) {
      expect(shareAt(encounter, launchTick), `launched on ${launchTick}`).toBe(share);
    }
    const recorded = kind === 'screech' ? [] : CAPTURE_FULL_DAMAGE[kind];
    for (const { launched } of recorded) expect(shareAt(encounter, ended + launched)).toBe(100);
  });

  it('keeps the reduction through a special that takes the place of the bind, inside the last one’s tail', () => {
    const { engine, encounter, advance } = start('screech');
    const tick = () => engine.getState().currentTick;
    playUntil(
      'the Screech',
      () => whisperer(engine).special === 'screech',
      () => advance(1),
    );
    const began = tick();
    // Her health is at the next mark before the bind.
    engine.setBossHp(2120);
    playUntil(
      "the special's end",
      () => !whisperer(engine).special,
      () => advance(1),
    );
    const ended = tick();
    playUntil(
      'the Soul Siphon',
      () => whisperer(engine).special === 'souls',
      () => advance(1),
    );
    expect(tick()).toBe(ended + 2);
    playUntil(
      "the fragment's pulse",
      () => whisperer(engine).fragmentReady,
      () => advance(1),
    );
    advance(3);
    clickFragment(engine);
    advance(2);
    const crossed = tick();
    advance(2);
    const share = (launchTick: number) => shareAt(encounter, launchTick);
    expect([began - 1, began, ended - 1, ended, ended + 1].map(share)).toEqual([100, 30, 30, 30, 30]);
    expect([ended + 2, ended + 3, ended + 4, ended + 5, crossed - 1].map(share)).toEqual([30, 30, 30, 30, 30]);
    expect([crossed, crossed + 1].map(share)).toEqual([40, 40]);
  });

  it('shows the column hitpoints only in the Shadow Realm', () => {
    const { engine, advance } = start('screech');
    const bars = () =>
      engine.getState().npcs.filter((npc) => npc.id.startsWith('whisperer-column') && canShowNpcHealthBar(npc, 0))
        .length;
    advance(FIRST_VOLLEY_DELAY_TICKS + 7);
    expect(bars()).toBe(0);
    clickFragment(engine);
    advance(2);
    expect(bars()).toBe(COLUMN_TILES.length);
  });

  it('drains sanity in the Shadow Realm and hurts for the light seeds left when the time runs out', () => {
    const { engine, hits, advance } = start('seeds', [32, 41], false);
    advance(FIRST_VOLLEY_DELAY_TICKS + 6);
    const light = seeds(engine).filter((seed) => seed.light);
    expect(light.length).toBeGreaterThan(0);
    clickFragment(engine);
    advance(4);
    expect(whisperer(engine)).toMatchObject({ shadowRealm: true, sanity: 96 });
    const [x, y] = light[0].tile;
    advance(8, [x, y]);
    expect(seeds(engine).some(({ tile }) => tile[0] === x && tile[1] === y)).toBe(false);
    advance(20);
    expect(hits.filter(({ source }) => source === 'Shadow leeches')).toMatchObject([{ damage: SEEDS_FAIL_MAX_DAMAGE }]);
    expect(whisperer(engine)).toMatchObject({ special: null, shadowRealm: false });
  });

  it('restores exactly 15 sanity for a clean run over the light seeds', () => {
    const run = start('seeds', [32, 45], false);
    const { engine, encounter, hits, advance } = run;
    playUntil(
      'the seeds',
      () => seeds(engine).length !== 0,
      () => advance(1),
    );
    Object.assign(encounter, { sanity: 60 });
    const light = seeds(engine).filter((seed) => seed.light);
    const restored: number[] = [];
    for (const [index, { tile }] of light.entries()) {
      expect(whisperer(engine)).toMatchObject({ special: 'seeds', sanity: 60 });
      standOn(engine, tile);
      advance(1);
      restored.push(...splats(engine, 'sanity_restore').map(({ amount }) => amount));
      expect(whisperer(engine).special === null, `seed ${index}`).toBe(index === light.length - 1);
    }
    expect(restored).toEqual([15]);
    expect(whisperer(engine).sanity).toBe(75);
    advance(4);
    expect(hits).toEqual([]);
    expect(whisperer(engine).sanity).toBe(75);
  });

  it('keeps sanity full while Infinite Health is on, and fills it when it is turned on mid-fight', () => {
    const { engine, advance } = start('seeds', [32, 41], false);
    advance(FIRST_VOLLEY_DELAY_TICKS + 6);
    clickFragment(engine);
    advance(6);
    expect(whisperer(engine)).toMatchObject({ shadowRealm: true });
    expect(whisperer(engine).sanity).toBeLessThan(100);
    engine.setMechanicsConfig({ ...engine.getMechanicsConfig(), infiniteHealth: true });
    for (let i = 0; i < 8; i++) {
      advance(1);
      expect(whisperer(engine).sanity).toBe(100);
    }
  });

  it('takes the Shadow Realm’s drain by the Infinite Health of its own tick', () => {
    const { engine, advance } = start('seeds', [32, 45], false);
    playUntil(
      "the fragment's pulse",
      () => whisperer(engine).fragmentReady,
      () => advance(1),
    );
    clickFragment(engine);
    playUntil(
      'a drain of sanity',
      () => whisperer(engine).sanity !== 100,
      () => advance(1),
    );
    // A drain every 4 ticks from here.
    expect(whisperer(engine).sanity).toBe(96);
    setInfiniteHealth(engine, true);
    advance(3);
    expect(whisperer(engine).sanity).toBe(100);
    setInfiniteHealth(engine, false);
    advance(1);
    expect(whisperer(engine).sanity).toBe(96);
    advance(3);
    setInfiniteHealth(engine, true);
    advance(1);
    expect(whisperer(engine).sanity).toBe(100);
  });

  it.each([
    { infinite: true, sanity: 100, lost: [] },
    { infinite: false, sanity: 100 - SEEDS_FAIL_MAX_DAMAGE, lost: [SEEDS_FAIL_MAX_DAMAGE] },
  ])('takes a hazard’s sanity by the Infinite Health of its own tick, turned to $infinite just before', ({
    infinite,
    sanity,
    lost,
  }) => {
    const { engine, cues, advance } = start('seeds', [32, 45], !infinite);
    const leech = ({ cue }: (typeof cues)[number]) =>
      cue.projectiles.some(({ spotAnimId }) => spotAnimId === SPECIAL_SPOTANIMS.leech);
    playUntil(
      'the leeches',
      () => cues.some(leech),
      () => advance(1),
    );
    setInfiniteHealth(engine, infinite);
    advance(SEEDS_FAIL_HIT_TICKS);
    expect(whisperer(engine).sanity).toBe(sanity);
    expect(splats(engine, 'sanity_drain').map(({ amount }) => amount)).toEqual(lost);
  });

  /** Runs to the tick the sanity runs out, the player at full hitpoints on every tick. */
  function runToEmpty(source: 'realm' | 'tentacle' | 'leech' | 'screech') {
    const phase = { realm: 'seeds', tentacle: 'opening', leech: 'seeds', screech: 'screech' }[source];
    const run = start(phase, [32, 45], false);
    const { engine, encounter } = run;
    const messages: number[] = [];
    const step = () => {
      engine.setPlayerStats(createDefaultStats());
      run.advance(1);
      for (const event of engine.getLastTickEvents()) {
        if (event.type === 'game_message' && JSON.stringify(event).includes('consume your mind')) {
          messages.push(engine.getState().currentTick);
        }
      }
    };
    if (source === 'realm') {
      playUntil(
        "the fragment's pulse",
        () => whisperer(engine).fragmentReady,
        () => step(),
      );
      clickFragment(engine);
      playUntil(
        'the crossing',
        () => whisperer(engine).shadowRealm,
        () => step(),
      );
    }
    // No more than any of the four takes at once.
    Object.assign(encounter, { sanity: source === 'realm' ? 4 : 30 });
    playUntil(
      'the sanity running out',
      () => whisperer(engine).sanity === 0,
      () => step(),
    );
    const insanity = () => run.hits.filter((hit) => hit.source === 'Insanity');
    return { ...run, step, messages, insanity, empty: engine.getState().currentTick };
  }

  it.each([
    'realm',
    'tentacle',
    'leech',
    'screech',
  ] as const)('wears the player down from the tick the sanity ran out, taken by the %s, doubling every 2 ticks', (source) => {
    const { engine, step, messages, insanity, empty, hits } = runToEmpty(source);
    if (source === 'tentacle') expect(hits.at(-1)).toMatchObject({ tick: empty, source: 'Shadow tentacle' });
    if (source === 'leech') expect(hits.at(-1)).toMatchObject({ tick: empty, source: 'Shadow leeches' });
    // Until it kills, on the fifth hit at the latest.
    playUntil(
      "the player's death",
      () => !engine.getState().isAlive,
      () => step(),
    );
    expect(messages).toEqual([empty]);
    const seen = insanity().map(({ tick, damage }) => [tick - empty, damage]);
    expect(seen.slice(0, 2)).toEqual(AWAKENED_INSANITY);
    const later = [
      [7, 40],
      [9, 80],
      [11, 160],
    ];
    // A Screech kills sooner, with its next blast.
    expect(seen.slice(2)).toEqual(source === 'screech' ? later.slice(0, 1) : later);
  });

  it('starts its count again when the sanity comes back and runs out once more', () => {
    const { engine, encounter, step, messages, insanity, empty } = runToEmpty('realm');
    for (let i = 0; i < 5; i++) step();
    expect(insanity()).toHaveLength(2);
    setInfiniteHealth(engine, true);
    step();
    setInfiniteHealth(engine, false);
    expect(whisperer(engine).sanity).toBe(100);
    Object.assign(encounter, { sanity: 4 });
    playUntil(
      'the sanity running out',
      () => whisperer(engine).sanity === 0,
      () => step(),
    );
    const again = engine.getState().currentTick;
    expect(again).toBeGreaterThan(empty + 6);
    for (let i = 0; i < 5; i++) step();
    expect(messages).toEqual([empty, again]);
    expect(insanity().map(({ tick, damage }) => [tick, damage])).toEqual([
      [empty + 3, 10],
      [empty + 5, 20],
      [again + 3, 10],
      [again + 5, 20],
    ]);
  });

  it('hurts by the light seeds left when the time runs out, up to the most', () => {
    const failWith = (left: number) => {
      const special = new CorruptedSeeds();
      const later: unknown[] = [];
      const fight = {
        ctx: { tickEvents: { emit() {} }, world: { getPlayer: () => null }, playerPos: [0, 0] },
        boss: { id: WHISPERER_ID },
        random: () => 0,
        shadowRealm: false,
        damages: [],
        hitLater: (ticks: number, { baseDamage }: { baseDamage: unknown }) => later.push([ticks, baseDamage]),
        say() {},
      };
      const as = (playerPos: readonly number[]) =>
        ({ ...fight, ctx: { ...fight.ctx, playerPos } }) as unknown as SpecialFight;
      special.start(as([0, 0]));
      const light = special.seeds().filter((seed) => seed.light);
      for (const { tile } of light.slice(left)) special.step(1, as(tile));
      expect(special.step(SEEDS_TICKS, as([0, 0]))).toBe(true);
      return later;
    };
    expect(failWith(2)).toEqual([[SEEDS_FAIL_HIT_TICKS, 2 * LEECH_DAMAGE]]);
    expect(failWith(10)).toEqual([[SEEDS_FAIL_HIT_TICKS, SEEDS_FAIL_MAX_DAMAGE]]);
  });

  it('waits as the Odd Figure until disturbed, then rises and throws the player back, as recorded', () => {
    const { engine, encounter, cues, advance } = start('opening', undefined, true, true);
    const boss = () => engine.getState().npcs.find(({ id }) => id === WHISPERER_ID);
    expect(engine.getState().playerPosition).toEqual([32, 46]);
    advance(30);
    expect(boss()).toMatchObject({ npcTypeId: 12203 });
    expect(cues).toEqual([]);
    const disturb = { kind: 'npcInteraction', targetId: WHISPERER_ID } as const;
    expect(engine.acceptsEncounterInput(disturb)).toBe(true);
    engine.applyAction({ type: 'npcInteraction', targetId: WHISPERER_ID });
    const arrived = vi.spyOn(encounter, 'onNpcInteraction');
    playUntil(
      'the player reaching her',
      () => arrived.mock.calls.length !== 0,
      () => advance(1),
    );
    const { currentTick, playerPosition } = engine.getState();
    expect(playerPosition).toEqual([32, 35]);
    const moves: unknown[] = [];
    for (let i = 0; i < 2; i++) {
      advance(1);
      for (const event of engine.getLastTickEvents()) {
        if (event.type === 'player_forced_move') moves.push([event.sequenceId, event.to]);
      }
    }
    expect(moves).toEqual([
      [827, [32, 35]],
      [9799, [32, 38]],
    ]);
    const rise = currentTick + 2;
    expect(cues).toMatchObject([{ tick: rise, cue: { animations: [{ clipId: 'emerge' }] } }]);
    advance(3);
    expect(boss()?.npcTypeId).toBe(12203);
    advance(1);
    expect(boss()?.npcTypeId).toBe(12204);
    expect(engine.acceptsEncounterInput(disturb)).toBe(false);
    advance(10);
    expect(shots(cues)[0].tick).toBe(rise + FIRST_VOLLEY_DELAY_TICKS);
  });

  it('settles a seed that comes up under the player on the next tick, as any step onto one', () => {
    const seedsUp = FIRST_VOLLEY_DELAY_TICKS + 20;
    const { dark, light } = (() => {
      const { engine, advance } = start('seeds', [32, 45], false);
      for (let i = 0; i < seedsUp && seeds(engine).length === 0; i++) advance(1);
      const tiles = (lit: boolean) => seeds(engine).filter((seed) => seed.light === lit);
      return { dark: tiles(false)[0].tile, light: tiles(true)[0].tile };
    })();
    for (const tile of [dark, light]) {
      const { engine, hits, advance } = start('seeds', [...tile], false);
      for (let i = 0; i < seedsUp && seeds(engine).length === 0; i++) advance(1);
      const { currentTick } = engine.getState();
      const stands = () => seeds(engine).some((seed) => String(seed.tile) === String(tile));
      expect(stands()).toBe(true);
      advance(1);
      expect(stands()).toBe(false);
      expect(hits.filter(({ source }) => source === 'Corrupted seed').map(({ tick }) => tick)).toEqual(
        tile === dark ? [currentTick + 1] : [],
      );
    }
  });

  it('deals 60 to 75 for a dark seed, as the Wiki has it in Awakened', () => {
    const special = new CorruptedSeeds();
    const damages: unknown[] = [];
    const as = (playerPos: readonly number[]) =>
      ({
        ctx: { tickEvents: { emit() {} }, world: { getPlayer: () => null }, playerPos },
        boss: { id: WHISPERER_ID },
        random: () => 0,
        shadowRealm: false,
        damages,
      }) as unknown as SpecialFight;
    special.start(as([0, 0]));
    special.step(1, as(special.seeds().find((seed) => !seed.light)!.tile));
    expect(damages).toEqual([{ source: 'Corrupted seed', attackType: 'typeless', baseDamage: [60, 75] }]);
  });

  it('hits for failed seeds a tick after the time runs out', () => {
    const { cues, hits, advance } = start('seeds', [32, 45], false);
    advance(FIRST_VOLLEY_DELAY_TICKS + 40);
    const leeches = cues.find(({ cue }) =>
      cue.projectiles.some(({ spotAnimId }) => spotAnimId === SPECIAL_SPOTANIMS.leech),
    );
    expect(hits.filter(({ source }) => source === 'Shadow leeches')).toMatchObject([
      { tick: leeches!.tick + SEEDS_FAIL_HIT_TICKS, damage: SEEDS_FAIL_MAX_DAMAGE },
    ]);
  });

  it('shows the sanity a hit takes as its own splat', () => {
    const { engine, advance } = start('seeds', [32, 45], false);
    const drains: number[] = [];
    for (let i = 0; i < FIRST_VOLLEY_DELAY_TICKS + 35; i++) {
      advance(1);
      for (const event of engine.getLastTickEvents()) {
        if (event.type === 'hitsplat_spawned' && event.hitsplatType === 'sanity_drain')
          drains.push(Number(event.amount));
      }
    }
    expect(drains).toEqual([SEEDS_FAIL_MAX_DAMAGE]);
  });

  it('turns with the player, and its souls face it', () => {
    const { engine, advance } = start('souls');
    const boss = () => engine.getState().npcs.find(({ id }) => id === WHISPERER_ID);
    expect(boss()).toMatchObject({ facingAngle: 1024, combatTargetId: null });
    advance(FIRST_VOLLEY_DELAY_TICKS + 5);
    const soulAt = ([x, y]: Coordinate) =>
      engine
        .getState()
        .npcs.find(({ id, position }) => id.startsWith('whisperer-soul') && position[0] === x && position[1] === y);
    // Recorded at these tiles: 1420 and 191, read while turning to its centre to the nearest unit.
    expect(Math.abs((soulAt([24, 30])?.facingAngle ?? 0) - 1420)).toBeLessThanOrEqual(1);
    expect(Math.abs((soulAt([36, 39])?.facingAngle ?? 0) - 191)).toBeLessThanOrEqual(1);
    advance(3);
    expect(boss()?.combatTargetId).toBe('player');
  });

  it('lets souls be attacked only in the Shadow Realm, and punishes a chant left standing', () => {
    const { engine, hits, advance } = start('souls');
    advance(FIRST_VOLLEY_DELAY_TICKS + 5);
    const souls = () => engine.getState().npcs.filter(({ id }) => id.startsWith('whisperer-soul'));
    expect(souls()).toHaveLength(16);
    expect(souls().every(({ untargetable, npcTypeId }) => untargetable && npcTypeId === SOUL_NPC_ID)).toBe(true);
    clickFragment(engine);
    advance(2);
    expect(souls().every(({ untargetable, npcTypeId }) => !untargetable && npcTypeId === SOUL_SHADOW_NPC_ID)).toBe(
      true,
    );
    advance(37);
    expect(hits).toMatchObject([{ source: 'Soul Siphon (Sanitas)' }, { source: 'Soul Siphon' }]);
    expect(hits[1].damage).toBeGreaterThanOrEqual(SOULS_FAIL_DAMAGE[0]);
    expect(hits[1].damage).toBeLessThanOrEqual(SOULS_FAIL_DAMAGE[1]);
    expect(souls()).toEqual([]);
    expect(whisperer(engine).shadowRealm).toBe(false);
  });

  it('pays a failed chant out on both, takes 40 prayer and names the sets left', () => {
    const { engine, cues, advance } = start('souls', undefined, false);
    advance(FIRST_VOLLEY_DELAY_TICKS + 5);
    clickFragment(engine);
    advance(2);
    const chants = () => cues.filter(({ cue }) => cue.animations.some(({ clipId }) => clipId === 'chant'));
    playUntil(
      "the third raise of the souls' arms",
      () => chants().length >= 3,
      () => advance(1),
    );
    // Every other phrase from the first one heard.
    expect(chants()[1].tick - chants()[0].tick).toBe(6);
    clickFragment(engine);
    const { points } = engine.getState().prayerState;
    let [prayer, left] = [points, points];
    let said: unknown;
    playUntil(
      'the result',
      () => said !== undefined,
      () => {
        advance(1);
        for (const event of engine.getLastTickEvents()) {
          if (event.type === 'game_message' && event.kind === 'public')
            said = [event.speaker, (event.segments as { text: string }[])[0].text];
        }
        if (said) left = engine.getState().prayerState.points;
        else prayer = engine.getState().prayerState.points;
      },
    );
    expect(prayer - left).toBe(40);
    expect(said).toEqual(['Strange Whisper', 'Sanitas Mors Vita Oratio.']);
    expect(cues.at(-1)?.cue.graphics).toMatchObject([{ spotAnimId: SPECIAL_SPOTANIMS.soulReward }]);
  });

  it('stands the nine tentacles across the entrance, blocking it, in each realm’s own object', () => {
    const open = new Set(BARRIER_TILES.map(([x, y]) => `${x},${y}`));
    const refined = new WhispererEncounter(7).refineArenaConfig({
      bounds: null,
      collisionMap: null,
      walkableTiles: open,
    });
    expect(refined.walkableTiles?.size).toBe(0);
    const { engine } = start();
    const controller = WHISPERER_RENDER_CONFIG.createSceneObjectController?.();
    const state = engine.getState();
    const drawn = (shadowRealm: boolean) => {
      const encounter = snapshot(engine);
      const shown = { ...state, encounter: { ...encounter, state: { ...encounter.state, shadowRealm } } };
      return controller?.update({ state: shown } as never).map(({ data }) => (data as { locId: number }).locId);
    };
    expect(drawn(false)).toEqual(Array(9).fill(BARRIER_LOC_ID));
    expect(drawn(true)).toEqual(Array(9).fill(BARRIER_SHADOW_LOC_ID));
  });

  it('binds the player after a special and chases them into a melee', () => {
    const { engine, hits, advance } = start('souls', [32, 42]);
    advance(FIRST_VOLLEY_DELAY_TICKS + 3 + 37);
    expect(whisperer(engine).special).toBeNull();
    advance(18);
    expect(hits.some(({ style }) => style === 'melee')).toBe(true);
    const boss = engine.getState().npcs.find(({ id }) => id === WHISPERER_ID);
    expect(boss?.position[1]).toBeGreaterThan(WHISPERER_TILE[1]);
  });

  it('holds the player for 7 ticks from the landing, to her melee, or for a tick if she is frozen by then', () => {
    const cast = (startPos: Coordinate) => {
      const run = start('souls', startPos);
      playUntil(
        "the bind's cast",
        () => shots(run.cues).some(({ spotAnimId }) => spotAnimId === SPECIAL_SPOTANIMS.bind),
        () => run.advance(1),
      );
      return run;
    };
    /** Ticks from the cast on which a player clicking to pace on the spot does not move, over the hold's longest. */
    const held = ({ engine, advance }: ReturnType<typeof start>, before: (tick: number) => void = () => {}) => {
      const stuck: number[] = [];
      for (let tick = 1; tick <= 14; tick++) {
        before(tick);
        const [x, y] = engine.getState().playerPosition;
        advance(1, [tick % 2 ? x + 1 : x - 1, y]);
        if (String(engine.getState().playerPosition) === String([x, y])) stuck.push(tick);
      }
      return stuck;
    };
    expect(held(cast([32, 47]))).toEqual([5, 6, 7, 8, 9, 10, 11]);

    const near = cast([32, 41]);
    const castTick = near.engine.getState().currentTick;
    const stuck = held(near);
    const swing = near.hits.find(({ style, tick }) => style === 'melee' && tick > castTick)?.tick ?? 0;
    // She gets there after the bind lands, and the player walks on the tick of her swing (recorded).
    expect(swing - castTick).toBeGreaterThan(BIND_LAND_TICKS);
    expect(swing - castTick).toBeLessThan(BIND_LAND_TICKS + 7);
    expect(stuck).toEqual([5, 6, 7, 8, 9, 10, 11].filter((tick) => tick < swing - castTick));

    // RSProx 3299: frozen on her way, she stops, and the bind lands all the same.
    const frozen = cast([32, 45]);
    const freeze = (tick: number) => {
      if (tick !== 3) return;
      const boss = worldBoss(frozen.engine);
      const { currentTick } = frozen.engine.getState();
      boss.debuffs = { ...boss.debuffs, boundFromTick: currentTick, boundUntilTick: currentTick + 32 };
    };
    expect(held(frozen, freeze)).toEqual([5]);
  });

  it('always takes a freeze cast on her as she chases', () => {
    const { engine, encounter, advance } = start('souls', [32, 42]);
    const lands = (spellId?: string) =>
      encounter
        .getEngineRules()
        .playerAttackAlwaysAccurate?.(
          { style: 'magic', targetId: WHISPERER_ID, ...(spellId ? { spellId } : {}) },
          {} as never,
        ) ?? false;
    advance(FIRST_VOLLEY_DELAY_TICKS + 10);
    expect(lands('Ice Barrage')).toBe(false);
    playUntil(
      "the special's end",
      () => !whisperer(engine).special,
      () => advance(1),
    );
    let ticks = 0;
    while (!lands('Ice Barrage') && ticks++ < 10) advance(1);
    expect(lands('Ice Barrage')).toBe(true);
    expect(lands('Ice Rush')).toBe(true);
    expect([lands('Blood Barrage'), lands()]).toEqual([false, false]);
  });

  it('chants on to the end after the last soul, then hits her once, a tick after the result, as recorded', () => {
    const { regular, awakened } = RSPROX_CHANTS;
    expect([regular.result - regular.end, awakened.result - awakened.end]).toEqual([
      SOULS_PAYOUT_TICKS,
      SOULS_PAYOUT_TICKS,
    ]);
    for (const { lastSoul, bossHit, damage, sanity } of AWAKENED_FULL_CLEARS) {
      const run = start('souls', [32, 45], false);
      const { engine, encounter, cues, advance } = run;
      playUntil(
        "the Soul Siphon's message",
        () => cues.some(({ cue }) => cue.animations.some(({ clipId }) => clipId === 'souls')),
        () => advance(1),
      );
      // Her clip comes with the special's message.
      const message = engine.getState().currentTick;
      const at = () => engine.getState().currentTick - message;
      advance(lastSoul - 1);
      killSouls(run, ['vita', 'oratio', 'sanitas', 'mors']);
      expect(at()).toBe(lastSoul);
      Object.assign(encounter, { sanity: 40 });
      const hp = bossOf(engine)?.hp ?? 0;
      playUntil(
        "the chant's end",
        () => at() >= RSPROX_CHANTS.awakened.end - 1,
        () => {
          advance(1);
          expect(whisperer(engine)).toMatchObject({ special: 'souls', fragmentReady: true });
          const endTick = message + RSPROX_CHANTS.awakened.end;
          expect(bossOf(engine)?.chargeBar).toEqual({
            startTick: endTick - AWAKENED_CHARGE.souls.total,
            endTick,
            countsDown: true,
          });
        },
      );
      advance(1);
      expect(whisperer(engine)).toMatchObject({ special: 'souls', fragmentReady: false });
      const resolves = () => cues.filter(({ cue }) => cue.animations.some(({ clipId }) => clipId === 'soulResolve'));
      playUntil(
        "the chant's result",
        () => at() >= RSPROX_CHANTS.awakened.result,
        () => advance(1),
      );
      expect(resolves().map(({ tick }) => tick - message)).toEqual([
        RSPROX_CHANTS.awakened.end + RSPROX_CHANTS.resolveDelayCycles / 30,
      ]);
      // The result: the sanity and the graphic on both, and nothing off her health yet.
      expect(whisperer(engine)).toMatchObject({ special: null, sanity: 40 + sanity });
      expect(cues.at(-1)?.cue.graphics.map(({ spotAnimId }) => spotAnimId)).toEqual([
        SPECIAL_SPOTANIMS.soulReward,
        SPECIAL_SPOTANIMS.soulReward,
      ]);
      expect(bossOf(engine)?.hp).toBe(hp);
      expect(splats(engine, 'damage')).toEqual([]);
      advance(1);
      expect(at()).toBe(bossHit);
      expect(bossOf(engine)?.hp).toBe(hp - damage);
      expect(splats(engine, 'damage')).toMatchObject([{ targetId: WHISPERER_ID, amount: damage, otherSource: true }]);
      advance(3);
      expect(bossOf(engine)?.hp).toBe(hp - damage);
      expect(run.hits).toEqual([]);
    }
  });

  it('leaves her a hitpoint, and drops the souls’ hit when she falls or a phase jump comes first', () => {
    const cleared = () => {
      const run = start('souls', [32, 45]);
      playUntil(
        'the souls',
        () => run.engine.getState().npcs.some(({ id }) => id.startsWith('whisperer-soul')),
        () => run.advance(1),
      );
      killSouls(run, ['vita', 'oratio', 'sanitas', 'mors']);
      playUntil(
        "the special's end",
        () => !whisperer(run.engine).special,
        () => run.advance(1),
      );
      return run;
    };
    const low = cleared();
    low.engine.setBossHp(60);
    low.advance(1);
    expect(bossOf(low.engine)?.hp).toBe(1);
    const jumped = cleared();
    jumped.engine.applyBossHpPreset(2700);
    jumped.advance(3);
    expect(bossOf(jumped.engine)?.hp).toBe(2700);
    const fallen = cleared();
    fallen.engine.setBossHp(0);
    fallen.advance(4);
    expect(bossOf(fallen.engine)?.hp).toBe(ENRAGE_HP);
  });

  it('turns each set left her way in a failed chant, as recorded with only Vita or only Sanitas killed', () => {
    const fail = (...killed: string[]) => {
      // Infinite Health would keep the sanity full.
      const run = start('souls', [32, 45], false);
      const { engine, encounter, advance } = run;
      playUntil(
        'the souls',
        () => engine.getState().npcs.some(({ id }) => id.startsWith('whisperer-soul')),
        () => advance(1),
      );
      killSouls(run, killed);
      Object.assign(encounter, { sanity: 80 });
      let before = engine.getState();
      playUntil(
        "the special's end",
        () => !whisperer(engine).special,
        () => {
          before = engine.getState();
          advance(1);
        },
      );
      const bossHp = (state: typeof before) => state.npcs.find(({ id }) => id === WHISPERER_ID)?.hp ?? 0;
      return {
        hits: run.hits.map(({ damage }) => damage),
        sanity: 80 - whisperer(engine).sanity,
        prayer: before.prayerState.points - engine.getState().prayerState.points,
        bossHeal: bossHp(engine.getState()) - bossHp(before),
      };
    };
    const large = expect.toSatisfy((hit: number) => hit >= SOULS_FAIL_DAMAGE[0] && hit <= SOULS_FAIL_DAMAGE[1]);
    const { hits, ...rest } = AWAKENED_VITA_ONLY_CHANT;
    expect(fail('vita')).toEqual({ hits: [hits[0], large], ...rest });
    expect(hits[1]).toEqual(large);
    // It still pays its own 15 sanity.
    expect(fail('sanitas')).toEqual({
      hits: [large],
      sanity: -15,
      prayer: SOULS_FAIL_PRAYER,
      // Recorded with only Sanitas killed, whatever the constant says.
      bossHeal: 100,
    });
    // Not recorded: each of the others left alone.
    expect(fail('vita', 'sanitas', 'mors')).toMatchObject({ hits: [], prayer: SOULS_FAIL_PRAYER });
    expect(fail('vita', 'sanitas', 'oratio')).toMatchObject({ hits: [large] });
    expect(fail('vita', 'oratio', 'mors')).toMatchObject({ hits: [SOULS_FAIL_SANITY], sanity: SOULS_FAIL_SANITY });
  });

  it('pays only Mors’ 50 on her with other sets left, on the result itself', () => {
    const run = start('souls', [32, 45]);
    const { engine, advance } = run;
    playUntil(
      'the souls',
      () => engine.getState().npcs.some(({ id }) => id.startsWith('whisperer-soul')),
      () => advance(1),
    );
    killSouls(run, ['mors']);
    playUntil(
      "the special's end",
      () => !whisperer(engine).special,
      () => advance(1),
    );
    expect(splats(engine, 'damage').filter(({ targetId }) => targetId === WHISPERER_ID)).toMatchObject([
      { amount: 50 },
    ]);
    const { hp } = bossOf(engine) ?? {};
    advance(2);
    expect(bossOf(engine)?.hp).toBe(hp);
  });

  it('counts the enrage from her defeat, whatever her last attack or a bind left on her clock', () => {
    const cooling = start('opening', [32, 45]);
    // A volley under way: her next attack is most of an interval off.
    playUntil(
      'her first shot',
      () => shots(cooling.cues).length !== 0,
      () => cooling.advance(1),
    );
    const bound = start('souls', [32, 45]);
    playUntil(
      "the bind's cast",
      () => shots(bound.cues).some(({ spotAnimId }) => spotAnimId === SPECIAL_SPOTANIMS.bind),
      () => bound.advance(1),
    );
    bound.advance(6);
    const held = bound.engine.getState().playerPosition;
    bound.advance(1, [40, 45]);
    expect(bound.engine.getState().playerPosition).toEqual(held);
    for (const run of [cooling, bound]) {
      const { engine, cues, advance } = run;
      const defeat = engine.getState().currentTick;
      engine.setBossHp(0);
      cues.length = 0;
      advance(5);
      const pull = cues.find(({ cue }) => cue.animations.some(({ clipId }) => clipId === 'appear'));
      expect(pull?.tick).toBe(defeat + 5);
      advance(8);
      const fired = shots(cues).filter(
        ({ spotAnimId }) => spotAnimId === WHISPERER_SPOTANIMS.magic || spotAnimId === WHISPERER_SPOTANIMS.ranged,
      );
      expect(fired.map(({ tick }) => tick - defeat)).toEqual([8, 10, 12]);
    }
    // The bind went with her.
    bound.advance(1, [40, 45]);
    expect(bound.engine.getState().playerPosition).not.toEqual(held);
  });

  it('enrages even when the health tool takes the undisturbed or rising Odd Figure to 0', () => {
    for (const disturbed of [false, true]) {
      const { engine, cues, advance } = start('opening', [32, 45], true, true);
      advance(3);
      if (disturbed) {
        engine.applyAction({ type: 'npcInteraction', targetId: WHISPERER_ID });
        const rising = () => cues.length > 0 || Reflect.get(Reflect.get(engine, 'encounter'), 'riseTick') !== null;
        playUntil(
          'her waking',
          () => rising(),
          () => advance(1),
        );
      }
      const defeat = engine.getState().currentTick;
      engine.setBossHp(0);
      advance(12, [32, 45]);
      expect(bossOf(engine)).toMatchObject({ alive: true, npcTypeId: 12204, hp: ENRAGE_HP });
      expect(whisperer(engine)).toMatchObject({ enraged: true, shadowRealm: true });
      expect(cues.some(({ cue }) => cue.animations.some(({ clipId }) => clipId === 'emerge'))).toBe(false);
      expect(shots(cues)[0].tick).toBe(defeat + ENRAGE_FIRST_SHOT_TICKS);
    }
  });

  it('puts out the fragment and her charge bar on the tick she falls', () => {
    const { engine, advance } = start('seeds', [32, 45]);
    playUntil(
      "the fragment's pulse",
      () => whisperer(engine).fragmentReady,
      () => advance(1),
    );
    expect(fragment(engine)).toBe(GLOWING_BLACKSTONE_FRAGMENT_ITEM_ID);
    expect(bossOf(engine)?.chargeBar).toBeDefined();
    engine.setBossHp(0);
    advance(1);
    expect(bossOf(engine)?.alive).toBe(false);
    expect(fragment(engine)).toBe(BLACKSTONE_FRAGMENT_ITEM_ID);
    expect(bossOf(engine)?.chargeBar).toBeUndefined();
  });

  /** A fight brought to `state`, for a preset to replace. */
  const PRACTICE_STATES = {
    sleeping() {
      const run = start('opening', [32, 45], true, true);
      run.advance(3);
      return run;
    },
    chasing() {
      const run = start('souls', [32, 49]);
      const home = String(WHISPERER_TILE);
      playUntil(
        'her first step',
        () => String(bossOf(run.engine)?.position) !== home,
        () => run.advance(1),
      );
      return run;
    },
    bound() {
      const run = start('screech', [32, 45]);
      playUntil(
        "the bind's cast",
        () => shots(run.cues).some(({ spotAnimId }) => spotAnimId === SPECIAL_SPOTANIMS.bind),
        () => run.advance(1),
      );
      run.advance(5);
      return run;
    },
    special() {
      const run = start('souls', [32, 45]);
      playUntil(
        "the fragment's pulse",
        () => whisperer(run.engine).fragmentReady,
        () => run.advance(1),
      );
      clickFragment(run.engine);
      run.advance(4);
      expect(whisperer(run.engine).shadowRealm).toBe(true);
      expect(fragment(run.engine)).toBe(GLOWING_BLACKSTONE_FRAGMENT_ITEM_ID);
      expect(run.engine.getState().npcs.length).toBeGreaterThan(1);
      return run;
    },
    tentacles() {
      const run = start('opening', [32, 45]);
      playUntil(
        'the tentacles',
        () => run.engine.getState().npcs.length !== 1,
        () => run.advance(1),
      );
      return run;
    },
    enraged() {
      const run = start('enrage', [32, 45]);
      run.advance(13);
      return run;
    },
  } as const;

  it.each(
    Object.keys(PRACTICE_STATES) as (keyof typeof PRACTICE_STATES)[],
  )('opens every practice preset on the same active fight, from %s', (state) => {
    for (const { label, hp, phase } of WHISPERER_CONTROLS.bossHpPresets ?? []) {
      const { engine, cues, hits, advance } = PRACTICE_STATES[state]();
      const from = engine.getState().playerPosition;
      const jumped = engine.getState().currentTick;
      engine.applyBossHpPreset(hp, phase);
      cues.length = 0;
      hits.length = 0;
      expect(
        engine.getState().npcs.map(({ id, npcTypeId, position }) => ({ id, npcTypeId, position })),
        label,
      ).toEqual([{ id: WHISPERER_ID, npcTypeId: 12204, position: WHISPERER_TILE }]);
      expect(whisperer(engine), label).toMatchObject({
        special: null,
        enraged: phase === 'enrage',
        shadowRealm: false,
        crossing: false,
        fragmentReady: false,
        sanity: 100,
      });
      expect(fragment(engine), label).toBe(BLACKSTONE_FRAGMENT_ITEM_ID);
      // The player is free, and nothing in flight from before lands.
      advance(1, [36, 45]);
      expect(engine.getState().playerPosition, label).not.toEqual(from);
      advance(2);
      expect(hits, label).toEqual([]);
      advance(9);
      expect(bossOf(engine)).toMatchObject({ alive: true, hp });
      const first = shots(cues).filter(
        ({ spotAnimId }) => spotAnimId === WHISPERER_SPOTANIMS.magic || spotAnimId === WHISPERER_SPOTANIMS.ranged,
      )[0]?.tick;
      const teleport = cues.find(({ cue }) => cue.animations.some(({ clipId }) => clipId === 'teleport'))?.tick;
      if (phase === 'enrage') expect(first, label).toBe(jumped + ENRAGE_FIRST_SHOT_TICKS);
      else if (label === 'Opening') expect(first, label).toBe(jumped + 1);
      else expect(teleport, label).toBe(jumped + 1);
    }
  });

  it('aims nothing from before a practice preset at the boss it puts up', () => {
    const cast: EngineAction = { type: 'manualCast', targetId: WHISPERER_ID, spellName: 'Ice Barrage' };
    const click: EngineAction = { type: 'attackTarget', targetId: WHISPERER_ID };
    for (const { action, taken } of [
      // Still queued for the next tick, or taken on the last one and holding its target.
      { action: cast, taken: false },
      { action: click, taken: false },
      { action: click, taken: true },
    ]) {
      const { engine, advance } = start('opening', [32, 40]);
      engine.setCombatSupplies({
        ...engine.getCombatSupplies(),
        spellbook: 'ancient',
        runePouch: { kind: 'divine', slots: [{ id: RUNE.water }, { id: RUNE.blood }, { id: RUNE.death }, null] },
      });
      advance(2);
      engine.applyAction(action);
      if (taken) {
        advance(1);
        expect(engine.getState().attackTarget).toBe(WHISPERER_ID);
      }
      const from = engine.getState().playerPosition;
      engine.applyBossHpPreset(2700);
      for (let i = 0; i < 6; i++) {
        advance(1);
        expect(engine.getState().attackTarget).toBeNull();
        expect(engine.getState().playerPosition).toEqual(from);
        expect(engine.getLastTickEvents()).not.toContainEqual(
          expect.objectContaining({ type: 'attack_started', sourceId: 'player' }),
        );
      }
      // A click after the jump is the player's own again.
      engine.applyAction(cast);
      advance(1);
      expect(engine.getLastTickEvents()).toContainEqual(
        expect.objectContaining({ type: 'attack_started', sourceId: 'player', spellId: 'Ice Barrage' }),
      );
    }
  });

  it('leaves no soul killed in the Shadow Realm behind on a practice preset', () => {
    const run = start('souls', [32, 45]);
    const { engine, advance } = run;
    playUntil(
      'the fragment’s pulse',
      () => whisperer(engine).fragmentReady,
      () => advance(1),
    );
    clickFragment(engine);
    advance(3);
    expect(whisperer(engine).shadowRealm).toBe(true);
    killSouls(run, ['vita']);
    expect(engine.getState().npcs.filter(({ alive }) => !alive)).toHaveLength(4);
    engine.applyBossHpPreset(2700);
    expect(engine.getState().npcs.map(({ id }) => id)).toEqual([WHISPERER_ID]);
  });

  const ACTION_STATES = {
    ...PRACTICE_STATES,
    disturbed() {
      const run = PRACTICE_STATES.sleeping();
      run.engine.applyAction({ type: 'npcInteraction', targetId: WHISPERER_ID });
      playUntil(
        'her waking',
        () => Reflect.get(run.encounter, 'riseTick') !== null,
        () => run.advance(1),
      );
      // Out of her melee's reach, which has its own test.
      standOn(run.engine, [32, 45]);
      return run;
    },
    emerging() {
      const run = start('opening', [32, 45]);
      run.advance(2);
      return run;
    },
  } as const;
  const trigger = (engine: SimulationEngine, attack: WhispererEncounterCommand['attack']) =>
    engine.applyAction({ type: 'encounterCommand', command: { encounter: 'whisperer', type: 'trigger', attack } });
  const herShots = (cues: ReturnType<typeof start>['cues']) =>
    shots(cues).filter(
      ({ spotAnimId }) => spotAnimId === WHISPERER_SPOTANIMS.magic || spotAnimId === WHISPERER_SPOTANIMS.ranged,
    );
  const teleports = (cues: ReturnType<typeof start>['cues']) =>
    cues.flatMap(({ tick, cue }) => (cue.animations.some(({ clipId }) => clipId === 'teleport') ? [tick] : []));
  const tentaclesOf = (engine: SimulationEngine) =>
    engine.getState().npcs.filter(({ npcTypeId }) => npcTypeId === WHISPERER_TENTACLE_NPC_ID);
  const worldBoss = (engine: SimulationEngine) => {
    const world: unknown = Reflect.get(engine, 'worldState');
    const boss = world instanceof WorldState ? world.getNpc(WHISPERER_ID) : null;
    if (!boss) throw new Error('no boss');
    return boss;
  };

  it('lists each of her attacks as a Practice action', () => {
    expect(WHISPERER_CONTROLS.debugActions.map(({ label }) => label)).toEqual([
      'Screech',
      'Soul Siphon',
      'Corrupted Seeds',
      'Volley',
      'Tentacles',
      'Bind',
      'Enrage',
    ]);
  });

  it.each(
    Object.keys(ACTION_STATES) as (keyof typeof ACTION_STATES)[],
  )('starts the attack of every Practice action at once, and plays it out, from %s', (state) => {
    for (const { command, label } of WHISPERER_CONTROLS.debugActions) {
      if (command.encounter !== 'whisperer') throw new Error('not hers');
      const { attack } = command;
      const { engine, encounter, cues, advance } = ACTION_STATES[state]();
      const before = whisperer(engine);
      const { hp } = worldBoss(engine).vitals;
      cues.length = 0;
      trigger(engine, attack);
      advance(1);
      const began = engine.getState().currentTick;
      expect(bossOf(engine), label).toMatchObject({ alive: true, npcTypeId: 12204 });
      expect(worldBoss(engine).vitals.hp, label).toBe(attack === 'enrage' ? ENRAGE_HP : hp);
      if (attack === 'tentacles') {
        // On top of the fight, which goes on.
        expect(tentaclesOf(engine).length, label).toBeGreaterThan(0);
        expect(whisperer(engine), label).toMatchObject({ special: before.special, enraged: before.enraged });
        advance(60);
        continue;
      }
      const special = attack === 'screech' || attack === 'souls' || attack === 'seeds' ? attack : null;
      expect(
        engine.getState().npcs.map(({ id }) => id),
        label,
      ).toEqual([WHISPERER_ID]);
      expect(whisperer(engine), label).toMatchObject({
        special,
        specialsUsed: attack === 'enrage' ? 8 : before.specialsUsed,
        enraged: attack === 'enrage',
        shadowRealm: false,
        crossing: false,
        fragmentReady: false,
      });
      expect(bossOf(engine)?.chargeBar, label).toBeUndefined();
      expect(fragment(engine), label).toBe(BLACKSTONE_FRAGMENT_ITEM_ID);
      expect(shareAt(encounter, began), label).toBe(special ? 30 : 100);
      const casts = () => shots(cues).filter(({ spotAnimId }) => spotAnimId === SPECIAL_SPOTANIMS.bind);
      if (special) {
        expect(teleports(cues), label).toEqual([began]);
        advance(SPECIAL_ACTIVATION_TICKS[special]);
        expect(whisperer(engine).fragmentReady, label).toBe(true);
        advance(1);
        expect(bossOf(engine)?.chargeBar, label).toBeDefined();
        playUntil(
          `the bind after ${label}`,
          () => casts().length > 0,
          () => advance(1),
        );
        expect(whisperer(engine), label).toMatchObject({ special: null, shadowRealm: false, fragmentReady: false });
      } else if (attack === 'volley') {
        advance(4);
        expect(
          herShots(cues).map(({ tick }) => tick - began),
          label,
        ).toEqual([0, 1, 2, 3, 4]);
      } else if (attack === 'bind') {
        expect(
          casts().map(({ tick }) => tick),
          label,
        ).toEqual([began]);
        advance(BIND_LAND_TICKS);
        const held = engine.getState().playerPosition;
        advance(1, [held[0] + 4, held[1]]);
        expect(engine.getState().playerPosition, label).toEqual(held);
      } else {
        advance(ENRAGE_FIRST_SHOT_TICKS);
        expect(whisperer(engine).shadowRealm, label).toBe(true);
        expect(
          herShots(cues).map(({ tick }) => tick - began),
          label,
        ).toEqual([ENRAGE_FIRST_SHOT_TICKS]);
      }
      advance(30);
    }
  });

  it('melees a player beside her in place of a triggered volley, the enrage’s shot or the bind’s landing', () => {
    for (const [attack, ticks] of [
      ['volley', 0],
      ['bind', 3],
      ['enrage', ENRAGE_FIRST_SHOT_TICKS],
    ] as const) {
      const { engine, cues, hits, advance } = start('opening', [32, 35]);
      advance(2);
      trigger(engine, attack);
      advance(1);
      const began = engine.getState().currentTick;
      advance(ticks + 1);
      expect(
        hits.filter(({ style }) => style === 'melee').map(({ tick }) => tick - began),
        attack,
      ).toEqual([ticks, ticks + 1]);
      expect(herShots(cues), attack).toEqual([]);
    }
  });

  it('raises one wave of tentacles on a tick, triggered or her own', () => {
    // Every tick of a volley and its own wave, and of the enrage's, which rises every four.
    for (const state of ['opening', 'enrage']) {
      const own = (engine: SimulationEngine) => tentaclesOf(engine).map(({ id }) => id.split('-').at(-2));
      const plain = start(state, [32, 45]);
      const due = playUntil(
        'her own wave',
        () => tentaclesOf(plain.engine).length > 0,
        () => plain.advance(1),
      );
      for (let at = due - 6; at <= due + 4; at++) {
        const { engine, advance } = start(state, [32, 45]);
        advance(at - 1);
        // Twice on the same tick is once.
        trigger(engine, 'tentacles');
        trigger(engine, 'tentacles');
        advance(1);
        const { npcs } = engine.getState();
        expect(new Set(npcs.map(({ id }) => id)).size).toBe(npcs.length);
        expect(own(engine)).toContain(String(at));
        // The volley's own still rises when it is due.
        if (at < due) advance(due - at);
        if (at <= due) expect(own(engine)).toContain(String(due));
        advance(20);
      }
    }
  });

  it('takes the last of two attacks triggered on a tick, and tentacles with either', () => {
    for (const order of [
      ['tentacles', 'screech', 'souls'],
      ['screech', 'tentacles', 'souls'],
      ['screech', 'souls', 'tentacles'],
    ] as const) {
      const { engine, cues, advance } = PRACTICE_STATES.special();
      cues.length = 0;
      for (const attack of order) trigger(engine, attack);
      advance(1);
      expect(whisperer(engine).special).toBe('souls');
      expect(teleports(cues)).toHaveLength(1);
      expect(tentaclesOf(engine).length).toBeGreaterThan(0);
      expect(engine.getState().npcs).toHaveLength(tentaclesOf(engine).length + 1);
      advance(60);
    }
  });

  it('leaves a special that is due for after a triggered volley or bind', () => {
    for (const attack of ['volley', 'bind'] as const) {
      const { engine, cues, advance } = start('opening', [32, 45]);
      advance(5);
      engine.setBossHp(2400);
      trigger(engine, attack);
      advance(1);
      expect(shots(cues)).toHaveLength(1);
      expect(whisperer(engine).specialsUsed).toBe(0);
      playUntil(
        'the special',
        () => teleports(cues).length > 0,
        () => advance(1),
        20,
      );
      expect(whisperer(engine).specialsUsed).toBe(1);
    }
  });

  it('thaws her for a triggered bind, so that she chases', () => {
    const { engine, advance } = start('opening', [32, 45]);
    advance(5);
    const { currentTick } = engine.getState();
    const boss = worldBoss(engine);
    boss.debuffs = { ...boss.debuffs, boundFromTick: currentTick, boundUntilTick: currentTick + 32 };
    trigger(engine, 'bind');
    advance(6);
    expect(bossOf(engine)?.position).not.toEqual(WHISPERER_TILE);
  });

  it('ignores a Practice action while she is at 0 hitpoints, and after her death', () => {
    for (const { command, label } of WHISPERER_CONTROLS.debugActions) {
      if (command.encounter !== 'whisperer') throw new Error('not hers');
      const play = (triggered: boolean) => {
        const { engine, encounter, cues, advance } = start('opening', [32, 45]);
        advance(6);
        cues.length = 0;
        const act = () => {
          if (triggered) trigger(engine, command.attack);
        };
        // Taken, but she falls on that tick, ahead of her turn: it does not wait for her heal.
        const hazards = encounter.resolveHazards.bind(encounter);
        encounter.resolveHazards = (ctx, mechanics) => {
          const damages = hazards(ctx, mechanics);
          markNpcDead(worldBoss(engine), ctx.tick);
          encounter.onNpcDefeated({ npcId: WHISPERER_ID, tick: ctx.tick }, ctx, 'encounter-owned');
          return damages;
        };
        act();
        advance(1);
        encounter.resolveHazards = hazards;
        // Refused: she is down as the tick of her heal starts.
        expect(bossOf(engine)?.alive, label).toBe(false);
        act();
        advance(12);
        expect(whisperer(engine), label).toMatchObject({ enraged: true, shadowRealm: true, special: null });
        // And from the health tool's 0 on, through her death.
        engine.setBossHp(0);
        for (let i = 0; i < DEATH_TICKS + 2; i++) {
          act();
          advance(1);
        }
        expect(engine.getEncounterOutcome().phase, label).toBe('victory');
        return cues;
      };
      expect(play(true), label).toEqual(play(false));
    }
  });

  describe('practice switches', () => {
    const SWITCHES = [WHISPERER_TENTACLES_KEY, WHISPERER_VOLLEYS_KEY, WHISPERER_BIND_KEY] as const;
    type Run = ReturnType<typeof start>;
    const flip = ({ engine }: Run, key: (typeof SWITCHES)[number], on: boolean) =>
      engine.setMechanicsConfig({ ...engine.getMechanicsConfig(), [key]: on });
    /** Plays `ticks` ticks, with `inputs` before the tick they name, and logs each tick of the fight. */
    const play = (run: Run, ticks: number, inputs: Readonly<Record<number, () => void>> = {}) => {
      const log = { waves: [] as string[], impacts: [] as number[], positions: [] as string[] };
      for (let i = 0; i < ticks; i++) {
        inputs[run.engine.getState().currentTick + 1]?.();
        run.advance(1);
        const { currentTick } = run.engine.getState();
        for (const { id, position } of tentaclesOf(run.engine)) log.waves.push(`${currentTick} ${id} ${position}`);
        log.positions.push(`${currentTick} ${bossOf(run.engine)?.position}`);
        for (const event of run.engine.getLastTickEvents()) {
          if (
            event.type === WHISPERER_AUDIO_EVENT &&
            'cue' in event &&
            /^(ranged|magic)Impact$/.test(String(event.cue))
          )
            log.impacts.push(currentTick);
        }
      }
      return { ...run, ...log, fired: herShots(run.cues), taken: run.hits.filter(({ style }) => style !== 'typeless') };
    };
    /** From 1,500 health on, a coin flip picks each volley's tentacles: the draw a skipped wave could lose. */
    const lateFight = () => {
      const run = start('opening', [32, 45]);
      run.engine.setBossHp(1500);
      return run;
    };
    const bindsOf = ({ cues }: Pick<Run, 'cues'>) =>
      shots(cues).flatMap(({ tick, spotAnimId }) => (spotAnimId === SPECIAL_SPOTANIMS.bind ? [tick] : []));
    /** The tick of the bind after the first special of a run started at it. */
    const bindTick = (phase: string) => {
      const run = start(phase, [32, 45]);
      return playUntil(
        'the bind',
        () => bindsOf(run).length > 0,
        () => run.advance(1),
      );
    };

    it('offers the three first among her mechanics, on by default', () => {
      const { mechanicsToggles, defaultMechanicsConfig } = WHISPERER_CONTROLS;
      expect(mechanicsToggles.slice(1).map(({ key, label }) => [key, label])).toEqual([
        [WHISPERER_TENTACLES_KEY, 'Tentacles'],
        [WHISPERER_VOLLEYS_KEY, 'Volleys'],
        [WHISPERER_BIND_KEY, 'Bind and chase'],
        [WHISPERER_COLUMN_OUTLINES_KEY, 'Pillar outlines'],
      ]);
      for (const key of SWITCHES) {
        expect(defaultMechanicsConfig[key]).toBe(true);
        expect(BOOLEAN_MECHANICS_KEY_SET.has(key)).toBe(true);
      }
    });

    it('leaves the Odd Figure asleep and the fight as it stands when one is switched', () => {
      for (const key of SWITCHES) {
        const asleep = PRACTICE_STATES.sleeping();
        flip(asleep, key, false);
        asleep.advance(5);
        expect(bossOf(asleep.engine)?.npcTypeId, key).toBe(ODD_FIGURE_NPC_ID);
        expect(asleep.cues, key).toEqual([]);
        const special = PRACTICE_STATES.special();
        const before = { ...snapshot(special.engine), npcs: special.engine.getState().npcs };
        flip(special, key, false);
        expect({ ...snapshot(special.engine), npcs: special.engine.getState().npcs }, key).toEqual(before);
      }
    });

    it('raises no tentacles while they are off, and keeps every other draw and tick', () => {
      const on = play(lateFight(), 100);
      const run = lateFight();
      const wave = (tick: number) => on.waves.filter((line) => line.split(' ')[1].split('-')[2] === String(tick));
      const rises = [...new Set(on.waves.map((line) => Number(line.split(' ')[1].split('-')[2])))];
      expect(rises.length).toBeGreaterThan(6);
      // Off just before the second rise, on again after the fourth: neither missed wave comes late.
      const off = play(run, 100, {
        [rises[1]]: () => flip(run, WHISPERER_TENTACLES_KEY, false),
        [rises[3] + 1]: () => flip(run, WHISPERER_TENTACLES_KEY, true),
      });
      expect(off.waves).toEqual(on.waves.filter((line) => ![1, 2, 3].some((i) => wave(rises[i]).includes(line))));
      expect(off.fired).toEqual(on.fired);
      expect(off.taken).toEqual(on.taken);
    });

    it('lets tentacles already up lash and go when they are switched off', () => {
      for (const phase of ['opening', 'enrage']) {
        const run = start(phase, [32, 45]);
        playUntil(
          'the tentacles',
          () => tentaclesOf(run.engine).length > 0,
          () => run.advance(1),
        );
        const rise = run.engine.getState().currentTick;
        flip(run, WHISPERER_TENTACLES_KEY, false);
        run.hits.length = 0;
        run.advance(TENTACLE_LIFE_TICKS - 1);
        expect(
          run.hits.filter(({ source }) => source === 'Shadow tentacle'),
          phase,
        ).toMatchObject([{ damage: TENTACLE_DAMAGE }]);
        expect(
          tentaclesOf(run.engine).every(({ id }) => id.includes(`-${rise}-`)),
          phase,
        ).toBe(true);
        run.advance(1);
        expect(tentaclesOf(run.engine), phase).toEqual([]);
      }
    });

    it('keeps the enrage’s shots without its tentacles, and its tentacles without its shots', () => {
      const on = play(start('enrage', [32, 45]), 40);
      expect(on.waves.length).toBeGreaterThan(0);
      const bare = start('enrage', [32, 45]);
      flip(bare, WHISPERER_TENTACLES_KEY, false);
      const noTentacles = play(bare, 40);
      expect(noTentacles.waves).toEqual([]);
      expect(noTentacles.fired).toEqual(on.fired);
      expect(noTentacles.taken).toEqual(on.taken);

      // Shot by shot: off for the ticks between, and the same shots as ever on either side.
      const run = start('enrage', [32, 45]);
      const [from, to] = [on.fired[3].tick, on.fired[8].tick];
      const noShots = play(run, 40, {
        [from]: () => flip(run, WHISPERER_VOLLEYS_KEY, false),
        [to]: () => flip(run, WHISPERER_VOLLEYS_KEY, true),
      });
      const kept = (tick: number) => tick < from || tick >= to;
      expect(noShots.fired).toEqual(on.fired.filter(({ tick }) => kept(tick)));
      expect(noShots.impacts).toEqual(on.impacts.filter((tick) => kept(tick - SHOT_IMPACT_TICKS)));
      expect(noShots.taken).toEqual(on.taken.filter(({ tick }) => kept(tick - SHOT_IMPACT_TICKS)));
      expect(noShots.waves).toEqual(on.waves);
    });

    it('raises a triggered wave with the tentacles off, once, on a tick of her own wave too', () => {
      const plain = play(start('opening', [32, 45]), 40);
      const due = Number(plain.waves[0].split(' ')[0]);
      for (const at of [due - 3, due]) {
        const run = start('opening', [32, 45]);
        flip(run, WHISPERER_TENTACLES_KEY, false);
        const { waves } = play(run, 40, { [at]: () => trigger(run.engine, 'tentacles') });
        expect(new Set(waves.map((line) => line.split(' ')[1].split('-')[2]))).toEqual(new Set([String(at)]));
        expect(run.engine.getMechanicsConfig()[WHISPERER_TENTACLES_KEY]).toBe(false);
      }
      // A volley brings its own shots, not its tentacles.
      const run = start('opening', [32, 45]);
      flip(run, WHISPERER_TENTACLES_KEY, false);
      expect(play(run, 40, { 5: () => trigger(run.engine, 'volley') }).waves).toEqual([]);
    });

    it('takes the switch of a volley as it starts, for all five shots', () => {
      const on = play(lateFight(), 100);
      const volleys = Array.from({ length: on.fired.length / 5 }, (_, i) => on.fired[i * 5].tick);
      expect(volleys.length).toBeGreaterThan(5);
      const run = lateFight();
      const off = play(run, 100, {
        // Off halfway through the second: it finishes. On halfway through the third: it stays silent.
        [volleys[1] + 2]: () => flip(run, WHISPERER_VOLLEYS_KEY, false),
        [volleys[2] + 2]: () => flip(run, WHISPERER_VOLLEYS_KEY, true),
      });
      const kept = (tick: number) => tick < volleys[2] || tick >= volleys[3];
      expect(off.fired).toEqual(on.fired.filter(({ tick }) => kept(tick)));
      expect(off.impacts).toEqual(on.impacts.filter((tick) => kept(tick - SHOT_IMPACT_TICKS)));
      expect(off.taken).toEqual(on.taken.filter(({ tick }) => kept(tick - SHOT_IMPACT_TICKS)));
      expect(off.waves).toEqual(on.waves);
      // Nor does she move for a shot she does not fire.
      const clips = ({ cues }: Run) =>
        cues.flatMap(({ tick, cue }) =>
          cue.animations.some(({ clipId }) => /^(magic|ranged)[AB]$/.test(clipId)) ? [tick] : [],
        );
      expect(clips(off)).toEqual(off.fired.map(({ tick }) => tick));
    });

    it('cuts a silent volley short for a melee all the same', () => {
      const chase = (on: boolean) => {
        const run = start();
        flip(run, WHISPERER_VOLLEYS_KEY, on);
        run.advance(FIRST_VOLLEY_DELAY_TICKS);
        run.advance(16, [32, 35]);
        return { ...run, melees: run.hits.filter(({ style }) => style === 'melee') };
      };
      const [on, off] = [chase(true), chase(false)];
      expect(herShots(on.cues).length).toBeGreaterThan(0);
      expect(herShots(off.cues)).toEqual([]);
      expect(on.melees.length).toBeGreaterThan(0);
      expect(off.melees).toEqual(on.melees);
    });

    it('fires one triggered volley with the volleys off, and only a silent enrage', () => {
      const run = start('opening', [32, 45]);
      flip(run, WHISPERER_VOLLEYS_KEY, false);
      const { fired } = play(run, 45, { 5: () => trigger(run.engine, 'volley') });
      expect(fired.map(({ tick }) => tick)).toEqual([5, 6, 7, 8, 9]);
      expect(run.engine.getMechanicsConfig()[WHISPERER_VOLLEYS_KEY]).toBe(false);
      const enraged = play(run, 30, { 46: () => trigger(run.engine, 'enrage') });
      expect(whisperer(run.engine)).toMatchObject({ enraged: true, shadowRealm: true });
      expect(enraged.fired).toHaveLength(5);
      expect(enraged.waves.length).toBeGreaterThan(0);
    });

    it('casts no bind while it is off, and keeps her clock as after a chase that reached no one', () => {
      for (const phase of ['screech', 'souls', 'seeds'] as const) {
        const cast = bindTick(phase);
        // `due`: a special is due from the tick after the cast on.
        const afterSpecial = (on: boolean, due: boolean) => {
          const run = start(phase, [32, 49]);
          // Off mid-special, for the bind still to come.
          const log = play(run, cast + 25, {
            [cast - 8]: () => flip(run, WHISPERER_BIND_KEY, on),
            [cast + 1]: () => due && run.engine.setBossHp(SPECIAL_HP[whisperer(run.engine).specialsUsed]),
          });
          return { ...log, run };
        };
        const [on, off] = [afterSpecial(true, false), afterSpecial(false, false)];
        expect([bindsOf(on), bindsOf(off)], phase).toEqual([[cast], []]);
        const places = ({ positions }: typeof on) => new Set(positions.slice(cast).map((line) => line.split(' ')[1]));
        expect(places(on).size, phase).toBeGreaterThan(1);
        expect(places(off).size, phase).toBe(1);
        for (const { fired } of [on, off]) expect(fired[0]?.tick, phase).toBe(cast + BIND_NEXT_VOLLEY_TICKS);
        for (const { cues } of [afterSpecial(true, true), afterSpecial(false, true)]) {
          expect(teleports(cues).at(-1), phase).toBe(cast + BIND_NEXT_VOLLEY_TICKS - 2);
        }
      }
    });

    it('holds no one, and takes no sure freeze, for a bind that is off', () => {
      const cast = bindTick('screech');
      for (const on of [true, false]) {
        const run = start('screech', [32, 45]);
        flip(run, WHISPERER_BIND_KEY, on);
        run.advance(cast + BIND_LAND_TICKS);
        const freeze = { style: 'magic', targetId: WHISPERER_ID, spellId: 'Ice Barrage' } as const;
        expect(run.encounter.getEngineRules().playerAttackAlwaysAccurate?.(freeze, {} as never)).toBe(on);
        const from = run.engine.getState().playerPosition;
        run.advance(2, [36, 45]);
        expect(String(run.engine.getState().playerPosition) === String(from)).toBe(on);
      }
    });

    it('starts a special that is due in place of a bind that is off', () => {
      const cast = bindTick('screech');
      const run = start('screech', [32, 45]);
      flip(run, WHISPERER_BIND_KEY, false);
      play(run, cast, { [cast - 3]: () => run.engine.setBossHp(SPECIAL_HP[1]) });
      expect(teleports(run.cues).at(-1)).toBe(cast);
      expect(whisperer(run.engine)).toMatchObject({ special: 'souls', specialsUsed: 2 });
    });

    it('plays out a bind already cast, casts one switched back on in time, and any that is triggered', () => {
      const cast = bindTick('screech');
      const plain = play(start('screech', [32, 45]), cast + 30);
      // In flight, then mid-chase.
      for (const at of [cast + 1, cast + 6]) {
        const run = start('screech', [32, 45]);
        const { positions, fired, taken } = play(run, cast + 30, {
          [at]: () => flip(run, WHISPERER_BIND_KEY, false),
        });
        expect({ positions, fired, taken }).toEqual({
          positions: plain.positions,
          fired: plain.fired,
          taken: plain.taken,
        });
      }
      const back = start('screech', [32, 45]);
      flip(back, WHISPERER_BIND_KEY, false);
      play(back, cast + 5, { [cast]: () => flip(back, WHISPERER_BIND_KEY, true) });
      expect(bindsOf(back)).toEqual([cast]);
      const triggered = start('opening', [32, 45]);
      flip(triggered, WHISPERER_BIND_KEY, false);
      play(triggered, 5 + BIND_LAND_TICKS, { 5: () => trigger(triggered.engine, 'bind') });
      expect(bindsOf(triggered)).toEqual([5]);
      const held = triggered.engine.getState().playerPosition;
      triggered.advance(1, [36, 45]);
      expect(triggered.engine.getState().playerPosition).toEqual(held);
      expect(triggered.engine.getMechanicsConfig()[WHISPERER_BIND_KEY]).toBe(false);
    });

    it('runs her specials, their marks, the enrage and her death with all three off', () => {
      const run = start('opening', [32, 45]);
      const { engine, cues, advance } = run;
      for (const key of SWITCHES) flip(run, key, false);
      for (const [used, hp] of SPECIAL_HP.slice(0, 3).entries()) {
        engine.setBossHp(hp);
        playUntil(
          `special ${used + 1}`,
          () => whisperer(engine).specialsUsed === used + 1,
          () => advance(1),
        );
        expect(whisperer(engine).special).not.toBeNull();
        playUntil(
          'its end',
          () => whisperer(engine).special === null,
          () => advance(1),
        );
      }
      expect(new Set(teleports(cues)).size).toBe(3);
      advance(30);
      expect(bindsOf(run)).toEqual([]);
      expect(herShots(cues)).toEqual([]);
      expect(tentaclesOf(engine)).toEqual([]);
      engine.setBossHp(0);
      advance(12);
      expect(bossOf(engine)).toMatchObject({ alive: true, hp: ENRAGE_HP });
      expect(whisperer(engine)).toMatchObject({ enraged: true, shadowRealm: true });
      engine.setBossHp(0);
      advance(DEATH_TICKS + 2);
      expect(engine.getEncounterOutcome().phase).toBe('victory');
    });
  });

  it('never regenerates hitpoints', () => {
    // Recorded: in the Awakened kill's 435 ticks only the enrage's heal raised them (RSProx archive capture 3299).
    const { engine, advance } = start('opening', [32, 45]);
    engine.setBossHp(2600);
    // The default clock would heal 1 on 102 and again on 202.
    advance(250);
    expect(bossOf(engine)?.hp).toBe(2600);
  });

  it('moves an unstarted player to the start of a changed setup, but keeps a run’s own start', () => {
    const setPhase = (engine: SimulationEngine, phase: string) =>
      engine.setMechanicsConfig({ ...engine.getMechanicsConfig(), [WHISPERER_START_PHASE_KEY]: phase });
    const { engine } = start('opening', undefined, true, true);
    expect(engine.getState().playerPosition).toEqual([32, 46]);
    setPhase(engine, 'souls');
    expect(engine.getState().playerPosition).toEqual([32, 38]);
    expect(engine.getRunConfig().bootstrap?.startPosition).toEqual([32, 38]);
    setPhase(engine, 'opening');
    expect(engine.getState().playerPosition).toEqual([32, 46]);
    // A chosen or recorded start, with its own setup applied again, as a rebuild does.
    const chosen = start('souls', [30, 44], true, true).engine;
    setPhase(chosen, 'souls');
    expect(chosen.getState().playerPosition).toEqual([30, 44]);
    // The old setup's boss, taken to 0 before the change, is not the new one's defeat.
    for (const again of [false, true]) {
      const { engine: swapped, advance } = start('opening', undefined, true, true);
      swapped.setBossHp(0);
      setPhase(swapped, 'screech');
      expect(bossOf(swapped)).toMatchObject({ alive: true, hp: 2400 });
      if (again) swapped.setBossHp(0);
      advance(3);
      expect(whisperer(swapped).enraged).toBe(again);
      expect(bossOf(swapped)).toMatchObject({ alive: true, hp: again ? ENRAGE_HP : 2400 });
      expect(swapped.getEncounterOutcome().phase).toBe('active');
    }
  });

  it('lands nothing she sent once the health tool has taken her to 0, and lets it play out', () => {
    const lash = start('opening', [32, 45], false);
    const tentacles = () => lash.engine.getState().npcs.filter((npc) => npc.npcTypeId === WHISPERER_TENTACLE_NPC_ID);
    const step = (run: typeof lash) => {
      run.engine.setPlayerStats(createDefaultStats());
      run.advance(1);
    };
    playUntil(
      'the tentacles',
      () => tentacles().length > 0,
      () => step(lash),
    );
    step(lash);
    step(lash);
    const melee = start('opening', [32, 35], false);
    playUntil(
      'her melee',
      () => melee.hits.some(({ style }) => style === 'melee'),
      () => step(melee),
    );
    const leeches = start('seeds', [32, 45], false);
    const flying = () => shots(leeches.cues).some(({ spotAnimId }) => spotAnimId === SPECIAL_SPOTANIMS.leech);
    playUntil('the leeches', flying, () => step(leeches));
    // Each lands on the very next tick.
    for (const run of [lash, melee, leeches]) {
      run.hits.length = 0;
      run.engine.setBossHp(0);
      step(run);
      expect(run.hits).toEqual([]);
      expect(whisperer(run.engine).sanity).toBe(100);
    }
    expect(tentacles().length).toBeGreaterThan(0);
    step(lash);
    expect(tentacles()).toEqual([]);

    const bind = start('screech', [32, 45]);
    const cast = () => shots(bind.cues).some(({ spotAnimId }) => spotAnimId === SPECIAL_SPOTANIMS.bind);
    playUntil("the bind's cast", cast, () => bind.advance(1));
    bind.advance(BIND_LAND_TICKS - 1);
    bind.engine.setBossHp(0);
    bind.advance(1, [40, 45]);
    expect(bind.engine.getState().playerPosition).toEqual([34, 45]);
  });

  it.each([
    { seed: 1, special: 'seeds' },
    { seed: 2, special: 'screech' },
  ])('opens on the rotation of seed $seed, in a fresh run and in its rebuild alike', ({ seed, special }) => {
    // The one draw a new run takes for its encounter seed.
    const random = vi.spyOn(Math, 'random').mockReturnValue(seed / 0x100000000);
    const fresh = createSimulationEngineForNewRun({
      encounterConfig: { kind: 'whisperer', mechanics: { infiniteHealth: true } },
      enableIntro: false,
      stats: createDefaultStats(),
      inventory: createEmptyInventory(),
      equipment: {},
      combatSupplies: createEmptyCombatSupplies(),
      attackStylePerCategory: {},
      combatSeed: 1,
    });
    random.mockRestore();
    const recorded = fresh.getRunConfig();
    expect(recorded.encounter.seeds).toEqual({ whispererSeed: seed });
    const firstSpecial = (engine: SimulationEngine) => {
      engine.applyAction({ type: 'npcInteraction', targetId: WHISPERER_ID });
      for (let i = 0; i < 20; i++) engine.advanceTick(engine.getState().playerPosition);
      engine.setBossHp(2400);
      playUntil(
        'a special',
        () => whisperer(engine).special !== null,
        () => engine.advanceTick(engine.getState().playerPosition),
      );
      return [whisperer(engine).special, engine.getState().currentTick];
    };
    const live = firstSpecial(fresh);
    const rebuilt = createSimulationEngineFromRunConfig(recorded, null);
    if (!rebuilt) throw new Error('not rebuilt');
    expect(live[0]).toBe(special);
    expect(firstSpecial(rebuilt)).toEqual(live);
  });

  it('declares every clip and graphic its cues use to the renderer', () => {
    const cues = ['opening', 'screech', 'souls', 'seeds', 'enrage'].flatMap((phase) => {
      const run = start(phase);
      run.advance(60);
      return run.cues;
    });
    const clips = new Set(
      (WHISPERER_RENDER_CONFIG.preloadNpcTypes ?? []).flatMap(({ attackClips }) => Object.keys(attackClips ?? {})),
    );
    for (const { cue } of cues) {
      for (const { clipId } of cue.animations) expect(clips).toContain(clipId);
      for (const { spotAnimId } of [...cue.projectiles, ...cue.graphics]) {
        expect(WHISPERER_RENDER_CONFIG.spotAnimIds).toContain(spotAnimId);
      }
    }
  });
});
