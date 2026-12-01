import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AudioEngine } from '../../../audio/AudioEngine';
import { coreAudioRules } from '../../../audio/coreAudioRules';
import { EventAudioPlayer } from '../../../audio/EventAudioPlayer';
import { getSpellRuneRequirement, RUNE, SPELL_LEVEL_REQUIREMENTS } from '../../../data/spellRunes';
import { lobbySnapshot } from '../../../test/helpers/encounterSnapshot';
import type { Coordinate, MechanicsConfig } from '../../../types/simulation';
import type { NpcActor } from '../../actors/NpcActor';
import type { ArenaConfig } from '../../arena/ArenaConfig';
import { getArenaConfig, isWalkableTile, setArenaConfig } from '../../constants';
import type { EncounterOutcome } from '../../encounters/outcome';
import type { Encounter } from '../../encounters/types';
import { type GameEvent, isCoreEvent } from '../../events/types';
import { SimulationEngine } from '../../SimulationEngine';
import type { WorldState } from '../../WorldState';
import { BOOK_OF_THE_DEAD_ITEM_ID, THRALL_KIND_VISUALS, THRALL_VARIANTS } from '../thrallData';

/**
 * Casting a Resurrect spell through the engine's real action path.
 */

const PLAYER_POS: Coordinate = [10, 10];
const GREATER_GHOST = 'Resurrect Greater Ghost';
const GREATER_RUNES = [RUNE.fire, RUNE.blood, RUNE.cosmic];

/** An arena of open tiles around the player, minus the blocked ones. */
function arenaWithout(blocked: readonly (readonly [number, number])[]): ArenaConfig {
  const walkable = new Set<string>();
  for (let x = 0; x < 21; x++) {
    for (let y = 0; y < 21; y++) walkable.add(`${x},${y}`);
  }
  for (const [x, y] of blocked) walkable.delete(`${x},${y}`);
  return { bounds: null, walkableTiles: walkable, collisionMap: null };
}

class CastTestEncounter implements Encounter {
  readonly kind = 'thrall-cast-test';
  constructor(
    private readonly arena: ArenaConfig,
    private readonly npcs: readonly NpcActor[],
  ) {}
  getDefaultPlayerStart(): Coordinate {
    return PLAYER_POS;
  }
  getIntroConfig(): null {
    return null;
  }
  createNpcs(): NpcActor[] {
    return [...this.npcs];
  }
  reset(): void {}
  getSeeds(): Record<string, unknown> {
    return {};
  }
  resolveHazards() {
    return [];
  }
  processPostTick() {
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
    return this.arena;
  }
  getNpcDamageSourceLabel(): string {
    return 'ThrallCastTest';
  }
}

function dummy(position: Coordinate): NpcActor {
  return {
    id: 'dummy',
    kind: 'npc',
    role: 'npc',
    alive: true,
    position,
    previousPosition: position,
    facing: 0,
    size: 1,
    vitals: { hp: 1_000_000, maxHp: 1_000_000 },
    npcTypeId: 1,
    archetypeId: 'test-dummy',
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

interface Options {
  readonly blocked?: readonly (readonly [number, number])[];
  readonly mca?: boolean;
  readonly book?: 'inventory' | 'equipment' | 'none';
  readonly spellbook?: 'arceuus' | 'standard';
  readonly runes?: readonly number[];
  readonly magic?: number;
  readonly prayer?: number;
}

function fixture(options: Options = {}) {
  const encounter = new CastTestEncounter(arenaWithout(options.blocked ?? []), [dummy([10, 14])]);
  const engine = new SimulationEngine({ encounter, startPos: PLAYER_POS });
  engine.setMechanicsConfig({ masterCombatAchievements: options.mca ?? false });
  const world = Reflect.get(engine, 'worldState') as WorldState;
  const player = world.getPlayer()!;
  const book = options.book ?? 'inventory';
  engine.setInventory([
    ...(options.runes ?? GREATER_RUNES).map((id) => ({ id })),
    ...(book === 'inventory' ? [{ id: BOOK_OF_THE_DEAD_ITEM_ID }] : []),
  ]);
  if (book === 'equipment') engine.setEquipment({ shield: BOOK_OF_THE_DEAD_ITEM_ID });
  engine.setCombatSupplies({ ...player.combatSupplies, spellbook: options.spellbook ?? 'arceuus' });
  player.stats.magic = { current: options.magic ?? 99, max: 99 };
  const prayer = options.prayer ?? 50;
  player.prayerState = { ...player.prayerState, points: prayer };
  player.stats.prayer.current = prayer;
  const events: GameEvent[] = [];
  const step = (): void => {
    engine.advanceTick(world.getPlayer()!.position);
    events.push(...engine.getLastTickEvents());
  };
  const runTo = (tick: number): void => {
    while (engine.currentTick < tick) step();
  };
  const thralls = () => world.getOwnedNpcs('player');
  const cast = (spellName = GREATER_GHOST): void => engine.applyAction({ type: 'castThrall', spellName });
  return { engine, world, player, events, step, runTo, thralls, cast };
}

let previousArena = getArenaConfig();
let previousUnboundedFallback = false;
beforeEach(() => {
  previousArena = getArenaConfig();
  previousUnboundedFallback = previousArena.walkableTiles === null && isWalkableTile(0, 0);
});
afterEach(() => {
  setArenaConfig(previousArena, previousUnboundedFallback);
});

describe('casting a thrall', () => {
  it('spends the prayer points and spawns the greater ghost south of the player', () => {
    const f = fixture();
    f.cast();
    f.step();

    expect(f.player.prayerState.points).toBe(44);
    expect(f.player.stats.prayer.current).toBe(44);
    const [thrall] = f.thralls();
    expect(thrall).toMatchObject({ npcTypeId: 10880, position: [10, 9], ownerId: 'player' });
    const cast = f.events.find((event) => isCoreEvent(event, 'spell_self_cast'));
    expect(cast).toMatchObject({ animationId: 8973, spotAnimId: 1873 });
  });

  it('plays the cast cues: spawn spotanim 1903 and sounds 5063 + 5054', () => {
    const f = fixture();
    f.cast();
    f.step();
    const [thrall] = f.thralls();
    expect(f.events.filter((event) => isCoreEvent(event, 'npc_graphic_applied'))).toEqual([
      expect.objectContaining({ targetId: thrall.id, spotAnimId: 1903 }),
    ]);
    const audio = { play: vi.fn() };
    new EventAudioPlayer(audio as unknown as AudioEngine, coreAudioRules).onEvents(f.events, [...f.player.position]);
    expect(audio.play.mock.calls.map(([id]) => id)).toEqual([5063, 5054]);
  });

  it.each(
    THRALL_VARIANTS.filter((variant) => variant.tier === 'greater'),
  )('plays the spawn graphic on the new $kind thrall', ({ spellName, kind }) => {
    const f = fixture();
    f.cast(spellName);
    f.step();
    const [thrall] = f.thralls();
    expect(f.events.filter((event) => isCoreEvent(event, 'npc_graphic_applied'))).toEqual([
      expect.objectContaining({
        targetId: thrall.id,
        spotAnimId: THRALL_KIND_VISUALS[kind].spawnSpotAnimId,
        height: 0,
      }),
    ]);
  });

  it.each([
    ['one tile south', [], [10, 9]],
    ['west when south is blocked', [[10, 9]], [9, 10]],
    [
      'north when south and west are blocked',
      [
        [10, 9],
        [9, 10],
      ],
      [10, 11],
    ],
    [
      'east after S, W, N',
      [
        [10, 9],
        [9, 10],
        [10, 11],
      ],
      [11, 10],
    ],
    [
      'south-west after the four sides',
      [
        [10, 9],
        [9, 10],
        [10, 11],
        [11, 10],
      ],
      [9, 9],
    ],
    [
      'south-east after SW',
      [
        [10, 9],
        [9, 10],
        [10, 11],
        [11, 10],
        [9, 9],
      ],
      [11, 9],
    ],
    [
      'north-west after SE',
      [
        [10, 9],
        [9, 10],
        [10, 11],
        [11, 10],
        [9, 9],
        [11, 9],
      ],
      [9, 11],
    ],
    [
      'north-east last',
      [
        [10, 9],
        [9, 10],
        [10, 11],
        [11, 10],
        [9, 9],
        [11, 9],
        [9, 11],
      ],
      [11, 11],
    ],
  ] as const)('spawns %s', (_name, blocked, expected) => {
    const f = fixture({ blocked });
    f.cast();
    expect(f.thralls()[0].position).toEqual(expected);
  });

  it.each([
    ['99 Magic', 99, false, 99],
    ['99 Magic with the Master rewards', 99, true, 198],
    ['104 boosted Magic', 104, false, 104],
    ['104 boosted Magic with the Master rewards', 104, true, 208],
  ])('lasts the current Magic level in ticks at %s', (_name, magic, mca, duration) => {
    const f = fixture({ magic, mca });
    f.runTo(5);
    const castTick = f.engine.currentTick;
    f.cast();
    const state = f.thralls()[0] as NpcActor & { state: { expiresTick: number } };
    expect(state.state.expiresTick).toBe(castTick + duration);
  });

  it('defaults the Master Combat Achievements toggle on', async () => {
    const { mergeMechanicsConfig, GLOBAL_PLAYER_TOGGLES } = await import('../../../types/simulation');
    expect(mergeMechanicsConfig().masterCombatAchievements).toBe(true);
    expect(GLOBAL_PLAYER_TOGGLES).toContainEqual(
      expect.objectContaining({ key: 'masterCombatAchievements', label: 'Master Combat Achievements' }),
    );
  });

  it('accepts the Book of the Dead equipped as well as carried', () => {
    const f = fixture({ book: 'equipment' });
    f.cast();
    expect(f.thralls()).toHaveLength(1);
  });

  it('recasts after the cooldown: the old thrall goes the same tick with its grave message', () => {
    const f = fixture();
    f.cast();
    f.step();
    const first = f.thralls()[0];
    f.runTo(f.engine.currentTick + 16);
    f.events.length = 0;
    f.cast();
    f.step();

    expect(f.world.getNpc(first.id)).toBeNull();
    expect(f.thralls()).toHaveLength(1);
    expect(f.thralls()[0].id).not.toBe(first.id);
    expect(f.events.some((event) => isCoreEvent(event, 'actor_despawned') && event.actorId === first.id)).toBe(true);
    const message = f.events.find((event) => isCoreEvent(event, 'game_message'));
    expect(message).toMatchObject({ segments: [{ text: 'Your greater ghostly thrall returns to the grave.' }] });
    expect(f.player.prayerState.points).toBe(38);
  });

  it('shares one 16-tick cooldown across all nine spells', () => {
    const f = fixture();
    f.cast();
    expect(f.player.combatTimers.resurrectCooldownTicks).toBe(16);
    f.runTo(f.engine.currentTick + 16);
    expect(f.player.combatTimers.resurrectCooldownTicks).toBe(0);
  });

  describe('a failed cast changes nothing', () => {
    function expectRefused(f: ReturnType<typeof fixture>, setup: () => void, spell = GREATER_GHOST): void {
      f.cast();
      f.step();
      setup();
      const before = { prayer: f.player.prayerState.points, thrall: f.thralls()[0]?.id };
      f.events.length = 0;
      f.cast(spell);
      f.step();
      expect(f.player.prayerState.points).toBe(before.prayer);
      expect(f.thralls().map((t) => t.id)).toEqual(before.thrall === undefined ? [] : [before.thrall]);
      expect(f.events.some((event) => isCoreEvent(event, 'spell_self_cast'))).toBe(false);
    }

    it('during the cooldown', () => {
      const f = fixture();
      f.cast();
      f.runTo(f.engine.currentTick + 15);
      const id = f.thralls()[0].id;
      const points = f.player.prayerState.points;
      f.cast();
      expect(f.thralls().map((t) => t.id)).toEqual([id]);
      expect(f.player.prayerState.points).toBe(points);
    });

    it('without the Book of the Dead', () => {
      const f = fixture({ book: 'none' });
      f.cast();
      expect(f.thralls()).toHaveLength(0);
      expect(f.player.prayerState.points).toBe(50);
      expect(f.player.combatTimers.resurrectCooldownTicks).toBe(0);
    });

    it('with 5 prayer for a greater thrall (cost 6)', () => {
      const f = fixture({ prayer: 5 });
      f.cast();
      expect(f.thralls()).toHaveLength(0);
      expect(f.player.prayerState.points).toBe(5);
      expect(f.player.combatTimers.resurrectCooldownTicks).toBe(0);
    });

    it('on another spellbook', () => {
      const f = fixture({ spellbook: 'standard' });
      f.cast();
      expect(f.thralls()).toHaveLength(0);
      expect(f.player.prayerState.points).toBe(50);
    });

    it('at Magic 75 for a greater thrall', () => {
      const f = fixture({ magic: 75 });
      f.cast();
      expect(f.thralls()).toHaveLength(0);
      expect(f.player.prayerState.points).toBe(50);
    });

    it('without the runes', () => {
      const f = fixture({ runes: [] });
      f.cast();
      expect(f.thralls()).toHaveLength(0);
      expect(f.player.prayerState.points).toBe(50);
    });

    it('leaves the old thrall standing when a recast is refused for the Book of the Dead', () => {
      const f = fixture();
      expectRefused(f, () => {
        f.engine.setInventory([...GREATER_RUNES.map((id) => ({ id }))]);
        f.player.combatTimers = { ...f.player.combatTimers, resurrectCooldownTicks: 0 };
      });
    });

    it('leaves the old thrall standing when a recast is refused for prayer', () => {
      const f = fixture();
      expectRefused(f, () => {
        f.player.prayerState = { ...f.player.prayerState, points: 5 };
        f.player.stats.prayer.current = 5;
        f.player.combatTimers = { ...f.player.combatTimers, resurrectCooldownTicks: 0 };
      });
    });

    it('ignores a name that is not a Resurrect spell', () => {
      const f = fixture();
      f.cast('Death Charge');
      expect(f.thralls()).toHaveLength(0);
      expect(f.player.prayerState.points).toBe(50);
    });
  });

  it('does not reset the attack timer or the target', () => {
    const f = fixture();
    f.engine.setAttackTarget('dummy');
    f.runTo(f.engine.currentTick + 3);
    const before = structuredClone({
      attackTarget: f.player.attackTarget,
      cooldownTracks: f.player.cooldownTracks,
      autoAttackPause: f.player.autoAttackPause,
    });
    f.cast();
    expect(f.thralls()).toHaveLength(1);
    expect({
      attackTarget: f.player.attackTarget,
      cooldownTracks: f.player.cooldownTracks,
      autoAttackPause: f.player.autoAttackPause,
    }).toEqual(before);
    expect(before.attackTarget).toBe('dummy');
  });

  // /w/Thrall: Magic 38 / 57 / 76 and 2 / 4 / 6 prayer points for the lesser / superior / greater tier.
  it.each(THRALL_VARIANTS)('casts $spellName at Magic $magicLevel for $prayerCost prayer, spawning NPC $npcTypeId', ({
    spellName,
    magicLevel,
    prayerCost,
    npcTypeId,
  }) => {
    expect(SPELL_LEVEL_REQUIREMENTS[spellName]).toBe(magicLevel);
    const runes = getSpellRuneRequirement(spellName) ?? [];
    const short = fixture({ runes, magic: magicLevel - 1 });
    short.cast(spellName);
    short.step();
    expect(short.thralls()).toEqual([]);
    expect(short.player.prayerState.points).toBe(50);

    const f = fixture({ runes, magic: magicLevel });
    f.cast(spellName);
    f.step();
    expect(f.player.prayerState.points).toBe(50 - prayerCost);
    expect(f.thralls()).toEqual([expect.objectContaining({ npcTypeId, ownerId: 'player' })]);
  });
});
