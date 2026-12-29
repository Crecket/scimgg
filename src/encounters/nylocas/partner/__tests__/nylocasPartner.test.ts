import { beforeAll, describe, expect, it } from 'vitest';
import type { ActorId } from '../../../../core/actors/types';
import { isCoreEvent } from '../../../../core/events/types';
import type { PartnerTick } from '../../../../core/partners/observation';
import { type PartnerControllerInstance, partnerRole } from '../../../../core/partners/partner';
import { characterTick } from '../../../../core/partners/run';
import { type PlayerInput, PlayerInputDriver } from '../../../../core/playerInput';
import type { PartnerSetup } from '../../../../core/players/partnerSetup';
import { PLAYER_ACTOR_ID } from '../../../../core/players/playerIds';
import type { SimulationEngine } from '../../../../core/SimulationEngine';
import { getSpellCastInfo } from '../../../../data/spellCatalog';
import { nylocasAge, nylocasDefinition, nylocasStyleAt } from '../../../../npcs/nylocas/nylocas';
import { loadCacheLoaders, skipWithoutRealCache } from '../../../../test/helpers/real-cache';
import type { MechanicsConfig } from '../../../../types/simulation';
import { createPartnerEngine } from '../../../partnerFight';
import { requestedPartners } from '../../../partnerRoster';
import { NYLOCAS_BARRIER_KEY, NYLOCAS_CORRIDOR, NYLOCAS_KIND } from '../../constants';
import { NYLOCAS_ROLE_KEY, NYLOCAS_ROLES, type NylocasRole } from '../../roles';
import type { NylocasPublicState } from '../../snapshot';
import { nylocasCertification } from '../certification';
import { type NylocasWeapon, weaponsOf } from '../gear';
import { Forecast } from '../ground';
import { nylocasPartners } from '../index';
import { nylocasPartnerId } from '../roles';
import { chooseAim, TARGET_PARAMS } from '../targets';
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
    ...{ mechanics: { infiniteHealth: true, ...mechanics }, partners },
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
    'the %s beside %j clear the room, never in the wrong style',
    (user, team) => {
      const { engine, swings, tick } = party(team, { user });
      for (let i = 0; i < 600 && engine.getState().encounterOutcome.phase !== 'victory'; i++) tick();
      expect(engine.getState().encounterOutcome.phase).toBe('victory');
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

    it.each<[NylocasRole, readonly NylocasRole[]]>([
      ['ranger', ['mage', 'melee']],
      ['mage', ['ranger', 'melee']],
      ['melee', ['mage', 'ranger']],
    ])(
      'nobody in the trio of a %s dies',
      (user, team) => {
        for (const seed of [1, 2, 3, 4, 5]) {
          const { engine, tick } = party(team, { user, seed, itemStats });
          for (let i = 0; i < 600 && engine.getState().encounterOutcome.phase !== 'victory'; i++) tick();
          expect(engine.getState().encounterOutcome.phase, `seed ${seed}`).toBe('victory');
          expect(
            engine.getState().partners?.every(({ alive }) => alive),
            `seed ${seed}`,
          ).toBe(true);
        }
      },
      WHOLE_ROOM_MS,
    );
  });

  it(
    'carries a user who does nothing well past the first cap',
    () => {
      const { engine, tick } = party(['mage', 'melee']);
      for (let i = 0; i < 320; i++) tick();
      expect(roomOf(engine).wave).toBeGreaterThan(20);
      expect(engine.getState().partners?.every(({ alive }) => alive)).toBe(true);
    },
    WHOLE_ROOM_MS,
  );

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
    expect(nylocasPartners.defaultPartners?.({ [NYLOCAS_ROLE_KEY]: role })).toEqual(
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
    ...{ appearedOn: 90, planned: null, health: 1, shutOut: [], incoming: [], attacked: null },
    ...change,
  });
  const aim = (nylocas: readonly SeenNylocas[], weapon = BARRAGE) => {
    const self = {
      ...{ id: 'partner:1', tile: [32, 24], alive: true, nextAttackTick: 0, attackTarget: null },
      ...{ equipment: { weapon: weapon.id }, inventory: [], attackRange: weapon.attack.attackRange },
      ...{ attackSpeed: weapon.attack.attackSpeed, meleeReach: 'cardinal' },
    };
    const view = {
      tick: 100,
      wave: 10,
      self,
      party: [],
      npcs: [],
      objects: [],
      nylocas,
    } as unknown as NylocasPartnerView;
    return chooseAim(view, new Forecast(view), [weapon], [weapon.style], params)?.targetId ?? null;
  };

  it('barrages the one on the corner of a pillar, which reaches both sides', () => {
    const sides = [nylo('west', [28, 28]), nylo('corner', [28, 29]), nylo('north', [29, 30]), nylo('far', [28, 26])];
    for (const order of [sides, [...sides].reverse()]) expect(aim(order)).toBe('corner');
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

  it('leaves one that is shut out, in another style, or as good as dead', () => {
    const range = { style: 'range' } as const;
    const shutOut = nylo('shut-out', [33, 26], { ...range, shutOut: ['partner:1'] });
    expect(aim([shutOut, nylo('magic', [31, 26])], BLOWPIPE)).toBeNull();
    const dying = nylo('dying', [33, 26], { ...range, incoming: [{ by: PLAYER_ACTOR_ID, lands: 102 }] });
    expect(aim([dying, nylo('other', [31, 26], range)], BLOWPIPE)).toBe('other');
  });
});
