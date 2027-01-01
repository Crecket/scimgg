import { beforeAll, describe, expect, it } from 'vitest';
import type { ActorId } from '../../../../core/actors/types';
import { getArenaAllowUnboundedFallback, getArenaConfig, setArenaConfig } from '../../../../core/constants';
import { isCoreEvent } from '../../../../core/events/types';
import type { PartnerTick } from '../../../../core/partners/observation';
import { type PartnerControllerInstance, partnerRole } from '../../../../core/partners/partner';
import { characterTick } from '../../../../core/partners/run';
import { type PlayerInput, PlayerInputDriver } from '../../../../core/playerInput';
import type { PartnerSetup } from '../../../../core/players/partnerSetup';
import { PLAYER_ACTOR_ID } from '../../../../core/players/playerIds';
import type { SimulationEngine } from '../../../../core/SimulationEngine';
import { getSpellCastInfo } from '../../../../data/spellCatalog';
import { nylocasLook } from '../../../../npcs/nylocas/constants';
import { nylocasAge, nylocasDefinition, nylocasStyleAt } from '../../../../npcs/nylocas/nylocas';
import { VASILIAS_ID, vasiliasDefinition } from '../../../../npcs/nylocas/vasilias';
import { loadCacheLoaders, skipWithoutRealCache } from '../../../../test/helpers/real-cache';
import { type MechanicsConfig, PrayerType } from '../../../../types/simulation';
import { createPartnerEngine } from '../../../partnerFight';
import { requestedPartners } from '../../../partnerRoster';
import { NYLOCAS_ARENA } from '../../arena';
import { NYLOCAS_BARRIER_KEY, NYLOCAS_CORRIDOR, NYLOCAS_KIND } from '../../constants';
import { NYLOCAS_START_KEY } from '../../controls';
import { NYLOCAS_ROLE_KEY, NYLOCAS_ROLES, type NylocasRole, nylocasPartnerId } from '../../roles';
import type { NylocasPublicState } from '../../snapshot';
import { NYLOCAS_WAVES } from '../../waves';
import { nylocasCertification } from '../certification';
import { isDuo, isJob, nylocasDuty } from '../duties';
import { type NylocasWeapon, weaponsOf } from '../gear';
import { Forecast } from '../ground';
import { nylocasDefaultPartners, nylocasPartners } from '../index';
import { chooseAim, TARGET_PARAMS, takesAlong } from '../targets';
import type { NylocasPartnerView, SeenNylocas } from '../view';

const WHOLE_ROOM_MS = 60_000;

interface Options {
  readonly seed?: number;
  /** The game's item stats; absent, nothing worn protects anyone. */
  readonly itemStats?: Awaited<ReturnType<typeof loadCacheLoaders>>['objTypeLoader'];
  readonly mechanics?: Readonly<Partial<MechanicsConfig>>;
  /** Plays the user's character; absent, it goes in and stands there. */
  readonly user?: NylocasRole;
  readonly change?: (setup: PartnerSetup) => PartnerSetup;
  /** What a partner is shown in place of the truth. */
  readonly shown?: (tick: PartnerTick) => PartnerTick;
}

interface Swing {
  readonly by: ActorId;
  readonly weapon: number | undefined;
  readonly matches: boolean;
  readonly spent: boolean;
}

/** A party in the room, with every attack it makes and every input its partners give. */
function party(team: readonly NylocasRole[], options: Options = {}) {
  const { seed = 5, itemStats = null, mechanics, user, change = (setup) => setup, shown = (tick) => tick } = options;
  const inputs: (readonly PlayerInput[])[][] = team.map(() => []);
  const partners = requestedPartners(
    NYLOCAS_KIND,
    team.map((role, index) => ({ slot: index + 1, roleId: nylocasPartnerId(role) })),
  )
    .map(change)
    .map(
      (setup, index): PartnerSetup => ({
        ...setup,
        createController: () => {
          const controller = setup.createController();
          return {
            observe: (tick) => controller.observe(shown(tick)),
            decide: () => {
              const decided = controller.decide();
              inputs[index].push(decided);
              return decided;
            },
          };
        },
      }),
    );
  const engine = createPartnerEngine({
    ...{ certification: nylocasCertification, roleId: nylocasPartnerId(user ?? 'ranger'), seed, itemStats },
    ...{ mechanics: { infiniteHealth: true, [NYLOCAS_ROLE_KEY]: user ?? 'ranger', ...mechanics }, partners },
  });
  const driver = new PlayerInputDriver(engine);
  const mind: PartnerControllerInstance | null = user
    ? partnerRole(nylocasPartners, nylocasPartnerId(user)).create()
    : null;
  const swings: Swing[] = [];
  const tick = (enters = true) => {
    const source = characterTick(engine, PLAYER_ACTOR_ID, driver.walkTarget);
    if (mind) {
      mind.observe(source);
      for (const input of mind.decide()) driver.apply(input);
    } else if (enters && engine.currentTick === 8) {
      driver.apply({ kind: 'action', action: { type: 'locInteraction', key: NYLOCAS_BARRIER_KEY } });
    }
    driver.advance(source.self.actor.position);
    for (const event of engine.getLastTickEvents()) {
      if (!isCoreEvent(event, 'attack_started') || engine['worldState'].getNpc(event.sourceId)) continue;
      const target = engine['worldState'].getNpc(event.targetId);
      const boss = target && vasiliasDefinition.getState(target);
      if (boss) {
        swings.push({ by: event.sourceId, weapon: event.weaponId, matches: boss.style === event.style, spent: false });
        continue;
      }
      const state = target && nylocasDefinition.getState(target);
      if (!target || !state) continue;
      swings.push({
        ...{ by: event.sourceId, weapon: event.weaponId },
        matches: nylocasStyleAt(state, nylocasAge(target, engine.currentTick)) === event.style,
        spent: state.nulledBy.includes(event.sourceId),
      });
    }
  };
  return { engine, inputs, swings, tick };
}

const roomOf = (engine: SimulationEngine): NylocasPublicState => {
  const { encounter } = engine.getState();
  if (encounter.kind !== NYLOCAS_KIND) throw new Error('expected the Nylocas room');
  return encounter.state;
};
const tilesOf = (engine: SimulationEngine) => engine.getState().partners?.map(({ position }) => position) ?? [];

describe('going in', () => {
  it('waits for the user, however long that takes, and then follows at once', () => {
    const { engine, tick } = party(['mage', 'melee']);
    for (let i = 0; i < 8; i++) tick();
    for (const [, y] of tilesOf(engine)) expect(y).toBeGreaterThanOrEqual(NYLOCAS_CORRIDOR.minY);
    expect(roomOf(engine).startTick).toBeNull();
    for (let i = 0; i < 4; i++) tick();
    expect(roomOf(engine).startTick).not.toBeNull();
    for (const [, y] of tilesOf(engine)) expect(y).toBeLessThan(NYLOCAS_CORRIDOR.minY);

    const idle = party(['mage', 'melee']);
    for (let i = 0; i < 60; i++) idle.tick(false);
    expect(roomOf(idle.engine).startTick).toBeNull();
  });
});

describe('fighting', () => {
  it.each<[NylocasRole, readonly NylocasRole[]]>([
    ['ranger', ['mage', 'melee']],
    ['mage', ['ranger', 'melee']],
    ['melee', ['mage', 'ranger']],
    ['freezer', ['mage', 'ranger']],
    ['ranger', ['mage', 'freezer', 'melee', 'melee']],
  ])(
    'the %s beside %j clear the waves, never in the wrong style',
    (user, team) => {
      const { engine, swings, tick } = party(team, { user });
      // Without item stats the boss takes too long: the rooms below are played to his death.
      for (let i = 0; i < 600 && roomOf(engine).bossTick === null; i++) tick();
      expect(roomOf(engine).bossTick).not.toBeNull();
      expect(swings.filter(({ matches }) => !matches)).toEqual([]);
      // A clump can shut a player out of one it cannot see it does, but rarely.
      expect(swings.filter(({ spent }) => spent).length).toBeLessThan(swings.length / 20);
      for (let slot = 1; slot <= team.length; slot++) {
        expect(swings.filter(({ by }) => by === `partner:${slot}`).length).toBeGreaterThan(30);
      }
    },
    WHOLE_ROOM_MS,
  );

  describe.skipIf(skipWithoutRealCache('pinned'))("on the game's item stats", () => {
    let itemStats: Options['itemStats'];
    beforeAll(async () => {
      itemStats = (await loadCacheLoaders('pinned')).objTypeLoader;
    }, 120_000);

    it(
      'carry a user who does nothing into the last waves',
      () => {
        const { engine, tick } = party(['mage', 'melee'], { itemStats });
        for (let i = 0; i < 320; i++) tick();
        expect(roomOf(engine).wave).toBeGreaterThan(28);
        expect(engine.getState().partners?.every(({ alive }) => alive)).toBe(true);
      },
      WHOLE_ROOM_MS,
    );

    it.each<[NylocasRole, readonly NylocasRole[]]>([
      ['ranger', ['mage', 'melee']],
      ['mage', ['ranger', 'melee']],
      ['melee', ['mage', 'ranger']],
      ['freezer', ['mage', 'ranger']],
    ])(
      'nobody in the trio of a %s dies, waves and boss',
      (user, team) => {
        for (const seed of [1, 2, 3, 4, 5]) {
          const { engine, tick } = party(team, { user, seed, itemStats });
          for (let i = 0; i < 900 && engine.getState().encounterOutcome.phase !== 'victory'; i++) tick();
          expect(engine.getState().encounterOutcome.phase, `seed ${seed}`).toBe('victory');
          expect(
            engine.getState().partners?.every(({ alive }) => alive),
            `seed ${seed}`,
          ).toBe(true);
        }
      },
      WHOLE_ROOM_MS,
    );

    it('opens on the boss with a special attack, and has one crossbow shot after a surge potion', () => {
      const mechanics = { [NYLOCAS_START_KEY]: 'boss' };
      const { engine, tick } = party(['mage', 'melee'], { user: 'ranger', mechanics, itemStats });
      const specials = new Map<string, number[]>();
      for (let i = 0; i < 450 && engine.getState().encounterOutcome.phase !== 'victory'; i++) {
        tick();
        for (const event of engine.getLastTickEvents()) {
          if (!isCoreEvent(event, 'attack_started') || event.targetId !== VASILIAS_ID) continue;
          // Neither the godsword, the claws nor the crossbow is ever swung or fired without its special attack.
          expect([11804, 13652, 26374].includes(event.weaponId ?? 0)).toBe(event.usingSpecialAttack === true);
          if (event.usingSpecialAttack)
            specials.set(event.sourceId, [...(specials.get(event.sourceId) ?? []), event.weaponId!]);
        }
      }
      expect([...specials.values()].sort()).toEqual([
        [11804, 26374],
        [13652, 26374],
        [13652, 26374],
      ]);
    });
  });

  it('keep up with the boss: his style, the right overhead, and nothing on the tick he changes', () => {
    const { engine, swings, tick } = party(['mage', 'melee'], {
      user: 'ranger',
      mechanics: { [NYLOCAS_START_KEY]: 'boss' },
    });
    const overhead = { melee: PrayerType.ProtectMelee, range: PrayerType.ProtectRange, magic: PrayerType.ProtectMagic };
    let landed = 0;
    let unprayed = 0;
    for (let i = 0; i < 450 && engine.getState().encounterOutcome.phase !== 'victory'; i++) {
      tick();
      const boss = engine['worldState'].getNpc(VASILIAS_ID);
      const state = boss && vasiliasDefinition.getState(boss);
      if (!state) continue;
      for (const event of engine.getLastTickEvents()) {
        if (!isCoreEvent(event, 'attack_started')) continue;
        if (event.targetId === VASILIAS_ID) expect(engine.currentTick).not.toBe(state.changedOn);
        if (event.sourceId !== VASILIAS_ID) continue;
        landed++;
        if (engine['worldState'].getPlayerById(event.targetId)?.activePrayer !== overhead[state.style]) unprayed++;
      }
    }
    expect(engine.getState().encounterOutcome.phase).toBe('victory');
    expect(swings.length).toBeGreaterThan(40);
    expect(swings.filter(({ matches }) => !matches)).toEqual([]);
    expect(landed).toBeGreaterThan(10);
    expect(unprayed).toBe(0);
  });

  it(
    'goes on without a weapon, a style or a partner that is gone',
    () => {
      const bare = party(['ranger', 'melee'], {
        change: (setup) =>
          setup.slot === 1
            ? {
                ...setup,
                loadout: { ...setup.loadout, inventory: setup.loadout.inventory.map(() => null) },
              }
            : { ...setup, stats: { ...setup.stats, hitpoints: { current: 1, max: 1 } } },
      });
      for (let i = 0; i < 260; i++) bare.tick();
      const held = bare.engine.getCharacterState('partner:1').actor.equipment.weapon;
      const own = bare.swings.filter(({ by }) => by === 'partner:1');
      expect(new Set(own.map(({ weapon }) => weapon))).toEqual(new Set([held]));
      expect(own.length).toBeGreaterThan(10);
      expect(bare.engine.getState().partners?.[1].alive).toBe(false);
      expect(roomOf(bare.engine).wave).toBeGreaterThan(12);
    },
    WHOLE_ROOM_MS,
  );
});

describe('what no partner is told', () => {
  it(
    'is the seed, health without a bar, targets, and what is on its way',
    () => {
      const mislead = (source: PartnerTick): PartnerTick => {
        const { state, events } = source;
        const hit = new Set(events.flatMap((event) => (isCoreEvent(event, 'hit_applied') ? [event.targetId] : [])));
        return {
          ...source,
          state: {
            ...state,
            npcs: state.npcs.map((npc) => (hit.has(npc.id) ? npc : { ...npc, hp: 1 })),
            pendingHits: [],
            partners: state.partners?.map((partner) => ({
              ...partner,
              hp: 1,
              attackTarget: 'nobody',
              activePrayer: null,
            })),
          } as typeof state,
        };
      };
      const [honest, misled] = [undefined, mislead].map((shown) => {
        const run = party(['mage', 'ranger', 'melee'], shown ? { shown } : {});
        for (let i = 0; i < 160; i++) run.tick();
        return run.inputs;
      });
      expect(misled).toEqual(honest);
      expect(honest.flat(2).length).toBeGreaterThan(100);
    },
    WHOLE_ROOM_MS,
  );
});

describe('the default party', () => {
  it.each<[NylocasRole, readonly NylocasRole[]]>([
    ['mage', ['ranger', 'melee']],
    ['ranger', ['mage', 'melee']],
    ['melee', ['mage', 'ranger']],
    ['freezer', ['mage', 'ranger']],
  ])('fills in around the %s', (role, expected) => {
    expect(nylocasDefaultPartners({ [NYLOCAS_ROLE_KEY]: role })).toEqual(
      expected.map((other, index) => ({ slot: index + 1, roleId: nylocasPartnerId(other) })),
    );
  });

  it('gives every role a weapon of its own style and room for an off-hand', () => {
    for (const { role } of NYLOCAS_ROLES) {
      const { loadout } = partnerRole(nylocasPartners, nylocasPartnerId(role));
      const styles = new Set(weaponsOf(loadout, true).map(({ style }) => style));
      const own = { mage: ['magic'], freezer: ['magic', 'melee'], ranger: ['range'], melee: ['melee'] } as const;
      for (const style of own[role]) expect(styles, role).toContain(style);
      expect(loadout.inventory.filter((item) => item === null).length).toBeGreaterThanOrEqual(1);
      if (role === 'mage' || role === 'freezer') {
        expect(getSpellCastInfo(loadout.supplies.selectedSpell ?? '')?.multiTarget, role).toBeDefined();
      }
    }
  });
});

describe('sharing the room', () => {
  it('names someone for every spawn of every wave', () => {
    NYLOCAS_WAVES.forEach((spawns, index) => {
      const own = { magic: 'mage', range: 'ranger', melee: 'melee' } as const;
      spawns.forEach(({ styles }, spawn) => {
        const duty = nylocasDuty(index + 1, spawn);
        // From wave 10 on the guide also sends roles outside their own style.
        if (index < 9 && duty.parts.length > 0) {
          expect(
            duty.parts.map(({ part }) => part),
            `wave ${index + 1}, spawn ${spawn}`,
          ).toContain(own[styles[0]]);
        }
      });
      expect(nylocasDuty(index + 1, spawns.length)).toBeUndefined();
    });
  });

  it('gives whoever plays beside only a ranger both the magic and the melee ones', () => {
    const jobsOf = (role: NylocasRole, wave: number) =>
      NYLOCAS_WAVES[wave - 1].flatMap((spawn, index) => {
        const roles = { [PLAYER_ACTOR_ID]: role, 'partner:1': role === 'ranger' ? 'mage' : 'ranger' };
        const seat = (id: string) => ({ id, alive: true });
        const view = { self: seat(PLAYER_ACTOR_ID), party: [seat('partner:1')], roles };
        const planned = { ...spawn, wave, duty: nylocasDuty(wave, index, true) };
        return isJob(view as unknown as NylocasPartnerView, { big: spawn.big, planned }) ? [index] : [];
      });
    for (const role of ['mage', 'melee', 'freezer'] as const) expect(jobsOf(role, 5), role).toEqual([0, 1]);
    expect(jobsOf('ranger', 5)).toEqual([2]);
    // All three big ones of wave 17 are let go.
    expect([...jobsOf('mage', 17), ...jobsOf('ranger', 17)]).toEqual([]);
    expect(isDuo(['mage', 'ranger'])).toBe(true);
    expect(isDuo(['mage', 'melee'])).toBe(false);
    expect(isDuo(['mage', 'ranger', 'melee'])).toBe(false);
  });

  it('splits the lanes between two Melees, and has the Melee Freeze of five be a second Mage', () => {
    const roles = {
      ...{ [PLAYER_ACTOR_ID]: 'mage', 'partner:1': 'ranger', 'partner:2': 'melee', 'partner:3': 'freezer' },
      ...{ 'partner:4': 'melee' },
    } as const;
    const ids = Object.keys(roles) as (keyof typeof roles)[];
    const whose = (wave: number, index: number, members = ids) =>
      members.filter((id) => {
        const seat = (member: string) => ({ id: member, alive: true });
        const view = { self: seat(id), party: members.filter((other) => other !== id).map(seat), roles };
        const spawn = NYLOCAS_WAVES[wave - 1][index];
        const planned = { ...spawn, wave, duty: nylocasDuty(wave, index) };
        return isJob(view as unknown as NylocasPartnerView, { big: spawn.big, planned });
      });
    // Wave 7's east melee one, wave 9's west one, wave 13's west magic one, wave 16's east one and wave 24's big one.
    expect(whose(7, 0)).toEqual(['partner:4']);
    expect(whose(9, 2)).toEqual(['partner:2']);
    expect(whose(13, 4)).toEqual([PLAYER_ACTOR_ID]);
    expect(whose(16, 0)).toEqual(['partner:3']);
    expect(whose(24, 1)).toEqual([PLAYER_ACTOR_ID, 'partner:3']);
    const four = ids.slice(0, 4);
    expect(whose(7, 0, four)).toEqual(['partner:3']);
    expect(whose(24, 1, four)).toEqual([PLAYER_ACTOR_ID]);

    const worn = (team: readonly NylocasRole[]) =>
      requestedPartners(
        'nylocas',
        team.map((role, index) => ({ slot: index + 1, roleId: nylocasPartnerId(role) })),
      ).map(({ loadout }) => loadout);
    const [mage, , , freezer] = worn(['mage', 'ranger', 'melee', 'freezer']);
    expect(freezer).toEqual(mage);
    expect(worn(['mage', 'ranger', 'freezer'])[2]).not.toEqual(mage);
  });

  it(
    'keeps off what a teammate is killing, and off what is shown dead',
    () => {
      const { engine, tick } = party(['mage', 'melee'], { user: 'ranger' });
      const by = new Map<ActorId, Set<ActorId>>();
      let onDead = 0;
      let dead = new Set<ActorId>();
      for (let i = 0; i < 900 && engine.getState().encounterOutcome.phase !== 'victory'; i++) {
        tick();
        const small = new Set(
          engine.getState().npcs.flatMap(({ id, npcTypeId }) => (nylocasLook(npcTypeId)?.big === false ? [id] : [])),
        );
        for (const event of engine.getLastTickEvents()) {
          if (!isCoreEvent(event, 'attack_started') || !small.has(event.targetId) || small.has(event.sourceId))
            continue;
          by.set(event.targetId, (by.get(event.targetId) ?? new Set()).add(event.sourceId));
          if (dead.has(event.targetId)) onDead++;
        }
        dead = new Set(engine.getState().npcs.flatMap(({ id, deathForeseen }) => (deathForeseen ? [id] : [])));
      }
      expect(onDead).toBe(0);
      // 10% in the 40 fast trios.
      expect([...by.values()].filter(({ size }) => size > 1).length / by.size).toBeLessThan(0.15);
    },
    WHOLE_ROOM_MS,
  );
});

describe('whom to attack', () => {
  const BARRAGE: NylocasWeapon = {
    ...{ id: 21006, style: 'magic', kills: { small: 0.8, big: 0.6 }, clump: true },
    attack: { attackRange: 10, attackSpeed: 5, meleeReach: 'cardinal' },
  };
  const BLOWPIPE: NylocasWeapon = {
    ...{ id: 12926, style: 'range', kills: { small: 0.73, big: 0.47 } },
    attack: { attackRange: 5, attackSpeed: 2, meleeReach: 'cardinal' },
  };
  const params = Object.fromEntries(Object.entries(TARGET_PARAMS).map(([key, spec]) => [key, spec.default])) as {
    [K in keyof typeof TARGET_PARAMS]: number;
  };
  const nylo = (id: string, tile: readonly [number, number], change: Partial<SeenNylocas> = {}): SeenNylocas => ({
    ...{ id, tile, before: tile, style: 'magic', big: false, aggressive: false, clickable: true },
    ...{ appearedOn: 90, planned: null, health: 1, shutOut: [], incoming: [] },
    ...{ expires: false, foreseen: false, lastHit: null },
    ...change,
  });
  const AYAK: NylocasWeapon = {
    ...{ id: 31113, style: 'magic', kills: { small: 0.75, big: 0.5 } },
    attack: { attackRange: 8, attackSpeed: 3, meleeReach: 'cardinal' },
  };
  const selfOn = (tile: readonly [number, number], weapon: NylocasWeapon) =>
    ({
      ...{ id: 'partner:1', tile, alive: true, nextAttackTick: 0, attackTarget: null },
      ...{ equipment: { weapon: weapon.id }, inventory: [], attackRange: weapon.attack.attackRange },
      ...{ attackSpeed: weapon.attack.attackSpeed, meleeReach: 'cardinal' },
    }) as unknown as NylocasPartnerView['self'];
  const aimWith = (
    nylocas: readonly SeenNylocas[],
    weapons: readonly NylocasWeapon[],
    change: Partial<NylocasPartnerView> = {},
  ) => {
    const [weapon] = weapons;
    const self = selfOn([32, 24], weapon);
    const view = {
      tick: 100,
      wave: 10,
      self,
      party: [],
      roles: {},
      npcs: [],
      objects: [],
      coming: [],
      idle: [],
      nylocas,
      ...change,
    } as unknown as NylocasPartnerView;
    return chooseAim(view, new Forecast(view), weapons, [weapon.style], params);
  };
  const aim = (nylocas: readonly SeenNylocas[], weapon = BARRAGE, change: Partial<NylocasPartnerView> = {}) =>
    aimWith(nylocas, [weapon], change)?.targetId ?? null;

  it('barrages the one on the corner of a pillar, which reaches both sides', () => {
    const sides = [nylo('west', [28, 28]), nylo('corner', [28, 29]), nylo('north', [29, 30]), nylo('far', [28, 26])];
    for (const order of [sides, [...sides].reverse()]) expect(aim(order)).toBe('corner');
  });

  it('barrages two together and never one, whatever stands beside it', () => {
    const casts = { ...BARRAGE, casts: true } as const;
    const two = [nylo('a', [30, 20]), nylo('b', [31, 20])];
    expect(aimWith(two, [casts, AYAK])?.weapon.id).toBe(BARRAGE.id);
    expect(aimWith([two[0]], [casts, AYAK])?.weapon.id).toBe(AYAK.id);
    const others = [nylo('c', [31, 20], { style: 'melee' }), nylo('d', [30, 21], { style: 'range' })];
    expect(aimWith([two[0], ...others], [casts, AYAK])?.weapon.id).toBe(AYAK.id);
  });

  it('goes for an aggressive one first, then the newest small one, and leaves one about to burst', () => {
    const range = { style: 'range' } as const;
    const old = nylo('old', [33, 26], { ...range, appearedOn: 65 });
    const fresh = nylo('fresh', [31, 26], { ...range, appearedOn: 98 });
    const big = nylo('big', [30, 22], { ...range, appearedOn: 98, big: true });
    const angry = nylo('angry', [34, 22], { ...range, aggressive: true });
    expect(aim([old, big, fresh, angry], BLOWPIPE)).toBe('angry');
    expect(aim([old, big, fresh], BLOWPIPE)).toBe('fresh');
    expect(aim([old, big], BLOWPIPE)).toBe('big');
    expect(aim([nylo('bursting', [33, 26], { ...range, appearedOn: 50 })], BLOWPIPE)).toBeNull();
  });

  it("leaves a teammate's own to them while there is one of its own, and helps when there is not", () => {
    const team = { party: [{ id: PLAYER_ACTOR_ID, tile: [32, 26], alive: true }] } as const;
    const roles = { 'partner:1': 'ranger', [PLAYER_ACTOR_ID]: 'ranger' } as const;
    const theirs = nylo('theirs', [32, 27], { style: 'range' });
    const own = nylo('own', [32, 21], { style: 'range' });
    expect(aim([theirs, own], BLOWPIPE, { ...team, roles })).toBe('own');
    expect(aim([theirs], BLOWPIPE, { ...team, roles })).toBe('theirs');
    const nearly = nylo('own', [32, 20], { style: 'range', appearedOn: 65 });
    expect(aim([theirs, nearly], BLOWPIPE, { ...team, roles })).toBe('own');
    expect(aim([theirs, nearly], BLOWPIPE, { ...team, roles, idle: [PLAYER_ACTOR_ID] })).toBe('theirs');
    const unfinished = nylo('own', [32, 21], { style: 'range', lastHit: { by: PLAYER_ACTOR_ID, tick: 98 } });
    expect(aim([unfinished, nylo('free', [32, 20], { style: 'range' })], BLOWPIPE, { ...team, roles })).toBe('free');
    expect(aim([nylo('dead', [32, 23], { style: 'range', foreseen: true })], BLOWPIPE)).toBeNull();
  });

  it('hits something of another style on the way to its target, and then goes on to that', () => {
    const blades: NylocasWeapon = {
      ...{ id: 29084, style: 'melee', kills: { small: 0.91, big: 0.67 } },
      attack: { attackRange: 1, attackSpeed: 4, meleeReach: 'cardinal' },
    };
    const team = { party: [{ id: PLAYER_ACTOR_ID, tile: [30, 20], alive: true }] } as const;
    const roles = { 'partner:1': 'melee', [PLAYER_ACTOR_ID]: 'ranger' } as const;
    // Three ticks' run away.
    const own = nylo('own', [30, 28], { style: 'melee', aggressive: true });
    const theirs = nylo('theirs', [33, 26], { style: 'range' });
    const nearer = nylo('nearer', [30, 21], { style: 'range' });
    const chosen = (nylocas: readonly SeenNylocas[], self: readonly [number, number] = [36, 24]) => {
      const aimed = aimWith(nylocas, [blades, BLOWPIPE], { ...team, roles, self: selfOn(self, blades) });
      return [aimed?.targetId, aimed?.near];
    };
    expect(chosen([own, nearer, theirs])).toEqual(['theirs', [30, 28]]);
    // Theirs is what the teammate goes for next.
    expect(chosen([own, theirs])).toEqual(['own', [30, 28]]);
    // An unhurt big one has room for both.
    expect(chosen([own, { ...theirs, big: true }])).toEqual(['theirs', [30, 28]]);
    expect(chosen([own, { ...theirs, big: true, health: 0.5 }])).toEqual(['own', [30, 28]]);
    expect(chosen([own, nearer, theirs], [31, 28])).toEqual(['own', [30, 28]]);
  });

  it('goes for what the guide gives it before what is nearer, and doubles up where the guide does', () => {
    const roles = { 'partner:1': 'melee', [PLAYER_ACTOR_ID]: 'mage' } as const;
    const team = { party: [{ id: PLAYER_ACTOR_ID, tile: [31, 18], alive: true }], roles } as const;
    const planned = (wave: number, index: number) => ({
      planned: { ...NYLOCAS_WAVES[wave - 1][index], wave, duty: nylocasDuty(wave, index) },
    });
    const split = nylo('split', [33, 24], { big: true });
    // Wave 4's big magic one is the Mage's and the Melee's, wave 5's small one only the Mage's.
    const both = nylo('both', [31, 17], { big: true, ...planned(4, 1) });
    expect(aim([split, both], AYAK, team)).toBe('both');
    expect(aim([split, nylo('mages', [31, 17], planned(5, 0))], AYAK, team)).toBe('split');
  });

  it('gets ready for what the next wave brings it, and leaves one alone until the guide says', () => {
    const roles = { 'partner:1': 'mage' } as const;
    const next = (wave: number, index: number, appearedOn: number): SeenNylocas => {
      const spawn = NYLOCAS_WAVES[wave - 1][index];
      return nylo('next', spawn.tile, {
        ...{ big: spawn.big, style: spawn.styles[0], clickable: false, appearedOn, before: null },
        planned: { ...spawn, wave, duty: nylocasDuty(wave, index) },
      });
    };
    const coming = [next(4, 1, 102)];
    expect(aimWith([], [AYAK], { roles, coming })).toMatchObject({ targetId: null, near: [31, 10] });
    // There is time for a hit before it comes, though not with something slower.
    // Soon to burst by itself.
    const filler = nylo('filler', [33, 24], { appearedOn: 65 });
    expect(aimWith([filler], [AYAK], { roles, coming: [next(4, 1, 103)] })).toMatchObject({
      ...{ targetId: 'filler', near: [31, 10] },
    });
    // Wave 19's splits would hold back wave 20.
    const held = (appearedOn: number) => ({ ...next(19, 0, appearedOn), clickable: true });
    expect(aimWith([held(99)], [AYAK], { roles })?.targetId).toBe('next');
    expect(nylocasDuty(19, 0).from).toBe(3);
  });

  it('stays where it is while it can shoot what it wants from there', () => {
    const far = nylo('far', [28, 24], { style: 'range' });
    expect(aimWith([far], [BLOWPIPE])?.near).toEqual([32, 24]);
    expect(aimWith([nylo('further', [26, 21], { style: 'range' })], [BLOWPIPE])?.near).toEqual([26, 21]);
  });

  it('leaves a small one that bursts in time by itself for a newer one', () => {
    const old = nylo('old', [32, 26], { style: 'range', expires: true });
    expect(aim([old, nylo('new', [32, 20], { style: 'range' })], BLOWPIPE)).toBe('new');
    expect(aim([old], BLOWPIPE)).toBe('old');
  });

  it('takes old ones too when the room is about to hold back a wave', () => {
    const old = nylo('old', [32, 26], { style: 'range', expires: true });
    const newer = nylo('new', [32, 16], { style: 'range' });
    const others = Array.from({ length: 21 }, (_, i) => nylo(`other${i}`, [20, 20]));
    expect(aim([old, newer], BLOWPIPE, { wave: 29 })).toBe('new');
    expect(aim([old, newer, ...others], BLOWPIPE, { wave: 29 })).toBe('old');
    expect(aim([old, newer, ...others], BLOWPIPE, { wave: 31 })).toBe('new');
    // Three ticks' run away: the old one costs nothing.
    expect(aim([old, nylo('new', [32, 14], { style: 'range' })], BLOWPIPE, { wave: 29 })).toBe('old');
  });

  it('swings a Scythe at a pair, from the side that reaches both', () => {
    const scythe: NylocasWeapon = {
      ...{ id: 22325, style: 'melee', kills: { small: 0.79, big: 0.83 }, sweeps: true },
      attack: { attackRange: 1, attackSpeed: 5, meleeReach: 'cardinal' },
    };
    const melee = { style: 'melee' } as const;
    const pair = [nylo('alone', [32, 25], melee), nylo('north', [30, 25], melee), nylo('south', [30, 24], melee)];
    expect(['north', 'south']).toContain(aim(pair, scythe));
    const at = (x: number, y: number, big = false) => ({ at: [x, y] as const, big });
    expect(takesAlong([31, 25], at(30, 25), at(30, 24))).toBe(true);
    expect(takesAlong([30, 26], at(30, 25), at(30, 24))).toBe(false);
    expect(takesAlong([31, 26], at(30, 25), at(30, 24))).toBe(false);
    // One beside a big one, from the near half of it only.
    expect(takesAlong([32, 24], at(30, 24, true), at(31, 23))).toBe(true);
    expect(takesAlong([32, 25], at(30, 24, true), at(31, 23))).toBe(false);
  });

  it('swings at two that walk in from inside the room, as melee does not cross the mouth of a lane', () => {
    const before = getArenaConfig();
    const unbounded = getArenaAllowUnboundedFallback();
    setArenaConfig(NYLOCAS_ARENA);
    try {
      const at = (x: number, y: number) => ({ at: [x, y] as const, big: false });
      expect(takesAlong([31, 18], at(31, 17), at(32, 17))).toBe(false);
      expect(takesAlong([31, 19], at(31, 18), at(32, 18))).toBe(true);
    } finally {
      setArenaConfig(before, unbounded);
    }
  });

  it('leaves one that is shut out, in another style, or as good as dead', () => {
    const range = { style: 'range' } as const;
    const shutOut = nylo('shut-out', [33, 26], { ...range, shutOut: ['partner:1'] });
    expect(aim([shutOut, nylo('magic', [31, 26])], BLOWPIPE)).toBeNull();
    const dying = nylo('dying', [33, 26], { ...range, incoming: [{ by: PLAYER_ACTOR_ID, lands: 102 }] });
    expect(aim([dying, nylo('other', [31, 26], range)], BLOWPIPE)).toBe('other');
  });
});
