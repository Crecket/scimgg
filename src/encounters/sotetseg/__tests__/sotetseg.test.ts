import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  clearResolvedArenaConfigs,
  getArenaAllowUnboundedFallback,
  getArenaConfig,
  setArenaConfig,
} from '../../../core/constants';
import { isEncounterVisualEvent } from '../../../core/events/encounterVisual';
import type { Tile } from '../../../core/partners/view';
import { PLAYER_ACTOR_ID } from '../../../core/players/playerIds';
import { mulberry32 } from '../../../core/rng';
import type { SimulationEngine } from '../../../core/SimulationEngine';
import { offeredPartners } from '../../../hooks/partnerChoices';
import { isPartnerPresentAt } from '../../../render/core/partnerTimeline';
import type { ObjTypeLoader } from '../../../rs/config/objtype/ObjTypeLoader';
import { loadCacheLoaders, skipWithoutRealCache } from '../../../test/helpers/real-cache';
import type { MechanicsConfig } from '../../../types/simulation';
import { createPartnerEngine } from '../../partnerFight';
import { requestedPartners } from '../../partnerRoster';
import { RAID_SCALE_KEY } from '../../raidScale';
import {
  SOTETSEG_KIND,
  SOTETSEG_PORTAL_KEY,
  SOTETSEG_SPOTS,
  SOTETSEG_TELEPORT_SEQ,
  SOTETSEG_TORNADO_ID,
  sotetsegBallShare,
} from '../constants';
import { SOTETSEG_CONTROLS, SOTETSEG_MAZE_ROLE_KEY, SOTETSEG_START_KEY, SOTETSEG_TICK_EAT_KEY } from '../controls';
import { MazeFlash, mazeFlashOpacity } from '../MazeFlash';
import {
  drawMazePath,
  isInShadowRealm,
  isOnMaze,
  MAZE,
  MAZE_LAST_Y,
  mazeRow,
  toArenaTile,
  toShadowTile,
} from '../maze';
import { sotetsegCertification } from '../partner/certification';
import { mazeStep } from '../partner/mazeWalk';
import { sotetsegMelee } from '../partner/melee';
import { sotetsegPartnerStands } from '../players';
import { sotetsegInstanceTimer } from '../renderConfig';
import { SotetsegSceneObjectController } from '../sceneObjects';
import { type SotetsegMaze, sotetsegRoomTick } from '../snapshot';

const arena = getArenaConfig();
const unbounded = getArenaAllowUnboundedFallback();
beforeEach(() => clearResolvedArenaConfigs());
afterEach(() => {
  clearResolvedArenaConfigs();
  setArenaConfig(arena, unbounded);
});

const mazeOf = (engine: SimulationEngine): SotetsegMaze | undefined => {
  const { encounter } = engine.getState();
  return encounter.kind === SOTETSEG_KIND ? encounter.state.maze : undefined;
};

/** The default team in fight `seed`, the user walking where `walk` says and otherwise standing still. */
function fight(
  seed: number,
  walk: (engine: SimulationEngine) => Tile | null = () => null,
  partners = 2,
  itemStats: ObjTypeLoader | null = null,
  mechanics: Partial<MechanicsConfig> = { infiniteHealth: true },
) {
  const engine = createPartnerEngine({
    certification: sotetsegCertification,
    roleId: sotetsegMelee.id,
    seed,
    itemStats,
    mechanics,
    partners: requestedPartners(
      SOTETSEG_KIND,
      partners === 2
        ? offeredPartners(SOTETSEG_KIND)
        : Array.from({ length: partners }, (_, index) => ({ slot: index + 1, roleId: sotetsegMelee.id })),
    ),
  });
  let target: Tile = engine.playerPosition;
  const seen = { tornado: false, behind: 0 };
  let wasOut = false;
  const play = (until: () => boolean, most = 120) => {
    for (let n = 0; n < most && !until(); n++) {
      target = walk(engine) ?? target;
      engine.advanceTick([target[0], target[1]]);
      const { npcs, encounter, currentTick } = engine.getState();
      const isOut = npcs.some(({ id }) => id === SOTETSEG_TORNADO_ID);
      // It only ever comes on the room's fourth tick.
      if (isOut && !wasOut && encounter.kind === SOTETSEG_KIND)
        expect(sotetsegRoomTick(currentTick, encounter.state.roomOffset)).toBe(4);
      wasOut = isOut;
      const maze = mazeOf(engine);
      if (maze) followRows(maze.runnerId, currentTick);
      seen.tornado ||= isOut;
    }
    expect(until()).toBe(true);
  };
  /** When each player was first past a maze row, for how far the others trail the runner. */
  let passed = new Map<string, number>();
  const followRows = (runnerId: string, tick: number) => {
    const { playerPosition, partners: others = [] } = engine.getState();
    for (const { id, position } of [{ id: PLAYER_ACTOR_ID, position: playerPosition }, ...others]) {
      const reached = Math.min(MAZE.rows - 1, mazeRow(toArenaTile(position)[1]));
      for (let row = 3; row <= reached; row++) {
        const key = `${id} ${row}`;
        if (passed.has(key)) continue;
        passed.set(key, tick);
        if (id !== PLAYER_ACTOR_ID && id !== runnerId)
          seen.behind = Math.max(seen.behind, tick - (passed.get(`${runnerId} ${row}`) ?? tick));
      }
    }
  };
  /** Plays the maze that starts at `share` of his hitpoints to its end. */
  const playMaze = (share: number) => {
    engine.setBossHp(Math.floor(3000 * share));
    play(() => mazeOf(engine) !== undefined);
    const { runnerId } = mazeOf(engine)!;
    const { playerPosition, partners: others = [] } = engine.getState();
    // The runner alone is below.
    for (const { id, position } of [{ id: PLAYER_ACTOR_ID, position: playerPosition }, ...others])
      expect(isInShadowRealm(position), id).toBe(id === runnerId);
    seen.tornado = false;
    seen.behind = 0;
    passed = new Map();
    play(() => mazeOf(engine) === undefined);
    return { runnerId, tornado: seen.tornado, behind: seen.behind };
  };
  const hitsOn = (source: string) => engine.getState().damageHistory.filter((hit) => hit.source === source);
  return { engine, play, playMaze, hitsOn };
}

/** Clicks the portal, once, and stays put until it takes the user out. */
function enterPortal(engine: SimulationEngine): Tile {
  const click = { kind: 'locInteraction', key: SOTETSEG_PORTAL_KEY } as const;
  if (engine.getPendingLocInteraction() === null && engine.acceptsEncounterInput(click))
    engine.applyAction({ type: 'locInteraction', key: SOTETSEG_PORTAL_KEY });
  return engine.playerPosition;
}

/** The user as a runner who never stops, and otherwise standing still. */
const sprint = (engine: SimulationEngine): Tile => {
  const maze = mazeOf(engine);
  if (maze?.runnerId !== PLAYER_ACTOR_ID) return engine.playerPosition;
  const tile = toArenaTile(engine.playerPosition);
  return tile[1] > MAZE_LAST_Y ? enterPortal(engine) : toShadowTile(mazeStep(tile, [...maze.path], true));
};

describe('the maze', () => {
  it('has one tile on every even row and a run between them on every odd one', () => {
    const random = mulberry32(1);
    for (let n = 0; n < 200; n++) {
      const path = drawMazePath(random);
      expect(path.every(isOnMaze)).toBe(true);
      expect(mazeRow(path.at(-1)![1])).toBe(MAZE.rows - 1);
      for (let row = 0; row < MAZE.rows; row += 2) expect(path.filter(([, y]) => mazeRow(y) === row)).toHaveLength(1);
      // Each step goes to a tile beside the last.
      path.slice(1).forEach(([x, y], index) => {
        expect(Math.abs(x - path[index][0]) + Math.abs(y - path[index][1])).toBe(1);
      });
    }
  });

  it('hurts whoever steps on a wrong tile two ticks later, and those within two tiles for less', () => {
    const { engine, play, hitsOn } = fight(
      1,
      (current) => {
        const maze = mazeOf(current);
        if (!maze) return current.playerPosition;
        // Beside the path's first tile.
        const first = maze.path[0][0];
        return [first + (first > MAZE.minX + 6 ? -1 : 1), MAZE.minY];
      },
      2,
      null,
      { infiniteHealth: true, [SOTETSEG_MAZE_ROLE_KEY]: 'follow' },
    );
    engine.setBossHp(1980);
    let stepped: number | null = null;
    play(() => {
      const maze = mazeOf(engine);
      const [x, y] = engine.playerPosition;
      if (maze && y === MAZE.minY && x !== maze.path[0][0]) stepped ??= engine.getState().currentTick;
      return stepped !== null && engine.getState().currentTick >= stepped + 6;
    }, 120);
    const hits = hitsOn('Sotetseg maze');
    const mine = hits.filter(({ targetId }) => targetId === PLAYER_ACTOR_ID);
    expect(mine[0].tick).toBe(stepped! + 2);
    // 99 hitpoints: 15 and a fifteenth of them, or 10 and a twentieth beside someone else's tile.
    expect(new Set(mine.map(({ baseDamage }) => baseDamage))).toEqual(new Set([21]));
    const others = hits.filter(({ targetId }) => targetId !== PLAYER_ACTOR_ID);
    expect(others.length).toBeGreaterThan(0);
    for (const { baseDamage } of others) expect(baseDamage).toBeLessThanOrEqual(15);
  });

  it('is run by the default team without a wrong tile, whoever is chosen', () => {
    const runners = new Set<string>();
    for (let seed = 1; seed <= 8; seed++) {
      // As the runner, the user takes it at a run after a moment on the third row.
      let waited = 0;
      const { playMaze, hitsOn, engine } = fight(seed, (current) => {
        const maze = mazeOf(current);
        // The teleport ended whatever walk the user was on.
        if (maze?.runnerId !== PLAYER_ACTOR_ID) return current.playerPosition;
        const known = maze.path.map(([x, y]): Tile => [x, y]);
        const tile = toArenaTile(current.playerPosition);
        if (mazeRow(tile[1]) === 2) waited += 1;
        return tile[1] > MAZE_LAST_Y ? enterPortal(current) : toShadowTile(mazeStep(tile, known, waited > 3));
      });
      for (const share of [0.66, 0.33]) {
        waited = 0;
        const { runnerId, behind } = playMaze(share);
        runners.add(runnerId);
        expect(behind, `seed ${seed}: ticks behind the runner`).toBeLessThanOrEqual(4);
        expect(behind, `seed ${seed}: the others ran it too`).toBeGreaterThan(0);
      }
      expect(hitsOn('Sotetseg maze'), `seed ${seed}`).toEqual([]);
      expect(hitsOn('Sotetseg tornado'), `seed ${seed}`).toEqual([]);
      expect(engine.getState().partners?.every(({ alive }) => alive)).toBe(true);
    }
    expect(runners.size).toBe(3);
  });

  it('has the others close behind a runner who never stops', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const { playMaze } = fight(seed, sprint);
      for (const share of [0.66, 0.33]) expect(playMaze(share).behind, `seed ${seed}`).toBeLessThanOrEqual(4);
    }
  });

  it('hurts whoever leaves the path', () => {
    const { engine, play, hitsOn } = fight(3, (current) => {
      const maze = mazeOf(current);
      if (!maze) return null;
      const x = maze.path[0][0] === MAZE.minX ? MAZE.minX + 3 : maze.path[0][0] - 1;
      return toArenaTile(current.playerPosition)[0] === current.playerPosition[0]
        ? [x, MAZE.minY]
        : toShadowTile([x, MAZE.minY]);
    });
    engine.setBossHp(1980);
    play(() => hitsOn('Sotetseg maze').some(({ targetId }) => targetId === PLAYER_ACTOR_ID));
  });
});

describe('where partners stand', () => {
  /** Where `count` partners are once the user has gone `by` a tile and then stood on `tile` for a while. */
  const stands = (count: number, tile: Tile, by: Tile = tile) => {
    const { engine } = fight(2, () => tile, count);
    for (let n = 0; n < 14; n++) engine.advanceTick([by[0], by[1]]);
    const held = new Map<string, number>();
    for (let n = 0; n < 60; n++) {
      engine.advanceTick([tile[0], tile[1]]);
      if (n < 25) continue;
      for (const { id, position } of engine.getState().partners ?? []) {
        const at = JSON.stringify([id, position]);
        held.set(at, (held.get(at) ?? 0) + 1);
      }
    }
    const most = [...held].sort((a, b) => b[1] - a[1]).map(([at]) => JSON.parse(at) as [string, Tile]);
    return Array.from({ length: count }, (_, i) => most.find(([id]) => id === `partner:${i + 1}`)?.[1]);
  };

  it('is on the corners, with one in front of his head in a team of five', () => {
    expect(stands(2, [17, 37])).toEqual([
      [12, 38],
      [13, 43],
    ]);
    expect(stands(4, [18, 38])).toEqual([
      [12, 38],
      [13, 43],
      [18, 42],
      [15, 37],
    ]);
  });

  it('is on the tile left for the user once the user takes theirs', () => {
    expect(stands(2, [12, 38])?.[0]).toEqual([17, 37]);
    expect(stands(4, [15, 37])?.[3]).toEqual([18, 38]);
  });

  it('is kept until the user is on it, and not gone back to', () => {
    const stand = (self: Tile, tile: Tile, held: [number, number] | null, isStill = true) =>
      sotetsegPartnerStands(
        [
          { id: 'partner:1', tile: self },
          { id: 'partner:2', tile: [13, 43] },
        ],
        { tile, isStill },
        new Map(held && [['partner:1', held]]),
      ).get('partner:1');
    // Beside it is not enough once it stands there, but is while it is still on its way, unless the user runs past.
    expect(stand([12, 38], [12, 37], [12, 38])).toEqual([12, 38]);
    expect(stand([14, 30], [12, 37], null)).toEqual([17, 37]);
    expect(stand([14, 30], [12, 37], null, false)).toEqual([12, 38]);
    expect(stand([12, 38], [12, 38], [12, 38])).toEqual([17, 37]);
    expect(stand([17, 37], [14, 30], [17, 37])).toEqual([17, 37]);
    expect(stand([17, 37], [17, 37], [17, 37])).toEqual([12, 38]);
  });

  it("is every tile but the user's in a team of five, whichever the user went to first", () => {
    const corners: readonly [number, number][] = [
      [12, 38],
      [13, 43],
      [18, 42],
      [15, 37],
      [18, 38],
    ];
    const ids = [1, 2, 3, 4].map((slot) => `partner:${slot}`);
    for (const first of corners)
      for (const last of corners) {
        let held: ReadonlyMap<string, [number, number]> = new Map();
        for (const tile of [first, last])
          held = sotetsegPartnerStands(
            ids.map((id) => ({ id, tile: held.get(id) ?? [15, 25] })),
            { tile, isStill: true },
            held,
          );
        expect([...held.values(), last].map(String).sort(), `${first} then ${last}`).toEqual(
          corners.map(String).sort(),
        );
      }
    // As played: in front of his head on the way in, then the first partner's corner.
    const tiles = stands(4, [12, 38], [15, 37]);
    expect(new Set(tiles.map(String))).toEqual(new Set(corners.slice(1).map(String)));
  });
});

describe('his orbs', () => {
  it('land 7 ticks after the shot, and what they split into 6 and 7 ticks later', () => {
    const { engine, play, hitsOn } = fight(4);
    const orbs = () => [...hitsOn('Sotetseg magic orb'), ...hitsOn('Sotetseg ranged orb')];
    play(() => orbs().some(({ tick }) => tick >= 20));
    const ticks = orbs().map(({ tick }) => tick);
    // His first attack is on tick 6, from too far away to be a melee hit.
    expect(Math.min(...ticks)).toBe(13);
    expect(ticks.filter((tick) => tick === 19 || tick === 20)).toEqual([19, 20]);
    expect(engine.playerPosition).toEqual([15, 20]);
  });
});

describe('the runner', () => {
  it('and the others are out of sight of each other', () => {
    const seen = new Map<string, readonly string[]>();
    for (let seed = 1; seed <= 12 && seen.size < 3; seed++) {
      const { engine, play } = fight(seed);
      engine.setBossHp(1980);
      play(() => mazeOf(engine) !== undefined);
      const { encounter, partners, currentTick } = engine.getState();
      const hidden = (partners ?? []).filter((partner) => !isPartnerPresentAt(partner, currentTick * 30, encounter));
      seen.set(
        mazeOf(engine)!.runnerId,
        hidden.map(({ id }) => id),
      );
    }
    expect(Object.fromEntries(seen)).toEqual({
      [PLAYER_ACTOR_ID]: ['partner:1', 'partner:2'],
      'partner:1': ['partner:1'],
      'partner:2': ['partner:2'],
    });
  });
});

describe('the default team', () => {
  it('is two teammates until the player saves another choice, nobody included', () => {
    expect(offeredPartners(SOTETSEG_KIND).map(({ slot }) => slot)).toEqual([1, 2]);
    expect(offeredPartners(SOTETSEG_KIND, [])).toEqual([]);
    expect(offeredPartners('xarpus')).toEqual([]);
  });
});

describe('the raid scale', () => {
  const { defaultMechanicsConfig, routeQuery } = SOTETSEG_CONTROLS;

  it('is 3 until another is chosen, and only another is in the link', () => {
    expect(defaultMechanicsConfig[RAID_SCALE_KEY]).toBe('3');
    expect(routeQuery!.write(defaultMechanicsConfig)).toBe('');
    expect(routeQuery!.write({ ...defaultMechanicsConfig, [RAID_SCALE_KEY]: '5' })).toBe('scale=5');
  });
});

describe('the death ball', () => {
  it('is shared by everyone beside its target', () => {
    const { play, hitsOn } = fight(5, () => [15, 37]);
    play(() => hitsOn('Sotetseg death ball').length > 0, 300);
    const hits = hitsOn('Sotetseg death ball');
    expect(hits.map(({ baseDamage }) => baseDamage)).toEqual([23, 23, 23]);
  });

  // Players alive, players sharing, and what each lost (docs/encounters/sotetseg-facts-spec.md, B2).
  it.each([
    [1, 1, 70],
    [2, 2, 35],
    [3, 3, 23],
    [4, 4, 17],
    [3, 2, 52],
    [4, 3, 31],
  ])('with %i alive and %i sharing does %i to each, as recorded', (alive, sharing, each) => {
    expect(sotetsegBallShare(alive, sharing)).toBe(each);
  });
});

describe('his attacks', () => {
  /** What the user's hits from `source` did, with an Elysian spirit shield on. */
  const withElysian = (source: string, count: number) => {
    const { engine, play, hitsOn } = fight(3, () => [15, 37]);
    engine['player']().equipment.shield = 12817;
    const mine = () =>
      hitsOn(source).filter(({ targetId, baseDamage }) => targetId === PLAYER_ACTOR_ID && baseDamage > 3);
    play(() => mine().length >= count, 900);
    return mine();
  };

  it('are softened by the Elysian spirit shield, orbs and the ball alike', () => {
    const balls = withElysian('Sotetseg death ball', 5);
    for (const { effectiveDamage } of balls) expect([17, 23]).toContain(effectiveDamage);
    expect(balls.some(({ effectiveDamage }) => effectiveDamage === 17)).toBe(true);

    const orbs = withElysian('Sotetseg magic orb', 6);
    for (const { baseDamage, effectiveDamage } of orbs)
      expect([baseDamage, Math.floor(baseDamage * 0.75)]).toContain(effectiveDamage);
    expect(orbs.some(({ baseDamage, effectiveDamage }) => effectiveDamage < baseDamage)).toBe(true);
  });

  it('turn protection prayers off for 5 ticks when an orb is not blocked', () => {
    const { engine, play, hitsOn } = fight(4);
    play(() => hitsOn('Sotetseg magic orb').some(({ targetId }) => targetId === PLAYER_ACTOR_ID), 300);
    expect(engine['user'].protectionPrayersDisabledUntilTick - engine.getState().currentTick).toBe(5);
  });

  it('are on the attack timer, except in a maze', () => {
    const { engine, play } = fight(4);
    const timer = () => engine.getState().npcs.find(({ id }) => id === 'sotetseg')?.attackTimer;
    engine.advanceTick([15, 20]);
    expect(timer()).toEqual({ nextAttackTick: 6, attackSpeed: 5 });
    engine.setBossHp(1980);
    play(() => mazeOf(engine) !== undefined);
    expect(timer()).toBeUndefined();
  });
});

describe('his body', () => {
  it('is walked around, by the user and teammates alike', () => {
    const inside = ([x, y]: readonly [number, number]) => x >= 13 && x <= 17 && y >= 38 && y <= 42;
    const corners: Tile[] = [
      [15, 37],
      [15, 43],
      [12, 40],
      [18, 40],
      [15, 40],
    ];
    const { engine } = fight(6, undefined, 4);
    const visited = new Set<string>();
    for (let n = 0; n < 200; n++) {
      const [x, y] = corners[Math.floor(n / 12) % corners.length];
      engine.advanceTick([x, y]);
      visited.add(`${engine.playerPosition}`);
      for (const { alive, movementPath, position } of engine['worldState'].getPlayers())
        if (alive) expect([...movementPath, position].filter(inside), `tick ${n}`).toEqual([]);
    }
    for (const tile of ['15,37', '15,43', '12,40', '18,40']) expect(visited).toContain(tile);
  });
});

describe('the opening', () => {
  // The bow's range is in the item stats.
  it.skipIf(skipWithoutRealCache('pinned'))('is a bow shot on the run, then the Elder maul', async () => {
    const { engine } = fight(7, undefined, 2, (await loadCacheLoaders('pinned')).objTypeLoader);
    const worn: Record<number, (number | null | undefined)[]> = {};
    const shots: [number, number][] = [];
    for (let n = 0; n < 12; n++) {
      engine.advanceTick([15, 20]);
      const { currentTick } = engine.getState();
      const { equipment, position } = engine['worldState'].getPlayers().find(({ id }) => id === 'partner:1')!;
      worn[currentTick] = [equipment.weapon, equipment.cape, equipment.body, equipment.head];
      for (const event of engine.getLastTickEvents())
        if (event.type === 'attack_started' && 'sourceId' in event && event.sourceId === 'partner:1')
          shots.push([currentTick, position[1]]);
    }
    expect(shots[0]).toEqual([4, 28]);
    // The recorded team, a tick later off the mark, first hits on ticks 10 and 11.
    expect([9, 10]).toContain(shots[1]?.[0]);
    expect(worn[5]).toEqual([20997, 28955, 13072, 11664]);
    expect(worn[6]).toEqual([21003, 24224, 13072, 11664]);
    expect(worn[7]).toEqual([21003, 24224, 30779, 11664]);
    expect(worn[8]).toEqual([21003, 24224, 30779, 28254]);
  });
});

describe('a maze start', () => {
  it.each([
    ['run', true],
    ['follow', false],
  ])('sends the team in at once, the user always to "%s"', (role, isRunner) => {
    for (let seed = 1; seed <= 6; seed++) {
      const { engine, play } = fight(seed, sprint, 2, null, {
        [SOTETSEG_START_KEY]: 'maze',
        [SOTETSEG_MAZE_ROLE_KEY]: role,
        infiniteHealth: true,
      });
      expect(engine.playerPosition).toEqual([17, 37]);
      play(() => mazeOf(engine) !== undefined, 6);
      expect(mazeOf(engine)!.runnerId === PLAYER_ACTOR_ID, `seed ${seed}`).toBe(isRunner);
      expect(isInShadowRealm(engine.playerPosition)).toBe(isRunner);
      play(() => mazeOf(engine) === undefined);
      expect(engine.getState().npcs.some(({ id }) => id === 'sotetseg')).toBe(true);
    }
  });
});

describe('a link', () => {
  const { defaultMechanicsConfig, routeQuery } = SOTETSEG_CONTROLS;

  it.each(['runner', 'follower'])('to the maze says who runs it: %s', (role) => {
    const query = `phase=maze&maze-role=${role}`;
    const read = routeQuery!.read(new URLSearchParams(query));
    expect(read).toMatchObject({ [SOTETSEG_MAZE_ROLE_KEY]: role === 'runner' ? 'run' : 'follow' });
    expect(routeQuery!.write({ ...defaultMechanicsConfig, ...read })).toBe(query);
  });
});

describe('a practice jump', () => {
  it.each([PLAYER_ACTOR_ID, 'partner'])('breaks off a maze and brings its runner back (%s)', (runs) => {
    const { engine, play } = fight(4, undefined, 2, null, {
      [SOTETSEG_MAZE_ROLE_KEY]: runs === PLAYER_ACTOR_ID ? 'run' : 'follow',
    });
    engine.setBossHp(1980);
    play(() => mazeOf(engine) !== undefined);
    const opening = SOTETSEG_CONTROLS.bossHpPresets!.find(({ phase }) => phase === 'opening')!;
    expect(engine.applyBossHpPreset(opening.hp, opening.phase)).toBe(true);
    engine.advanceTick([...engine.playerPosition]);
    expect(mazeOf(engine)).toBeUndefined();
    const { playerPosition, partners = [] } = engine.getState();
    expect([playerPosition, ...partners.map(({ position }) => position)].some(isInShadowRealm)).toBe(false);
    expect(engine['worldState'].getNpc('sotetseg')).not.toHaveProperty('untargetable');
  });

  it('ends the wait for a runner in the portal', () => {
    const { engine, play } = fight(3, sprint, 0, null, { infiniteHealth: true, [SOTETSEG_MAZE_ROLE_KEY]: 'run' });
    engine.setBossHp(1980);
    play(() => mazeOf(engine) !== undefined);
    play(() => engine.playerPosition[1] === 41);
    engine.applyBossHpPreset(3000, 'opening');
    engine.advanceTick([10, 25]);
    expect(engine.playerPosition).toEqual([10, 19]);
    engine.advanceTick([10, 25]);
    expect(engine.playerPosition).toEqual([10, 21]);
  });

  it('takes the ball in the air with it, for the teammates too', () => {
    const { engine } = fight(3);
    const ballIsUp = () => engine['encounter']['ball' as never] !== null;
    for (let n = 0; n < 200 && !ballIsUp(); n++) {
      engine.setBossHp(3000);
      engine.advanceTick([17, 37]);
    }
    expect(ballIsUp()).toBe(true);
    for (let n = 0; n < 6; n++) engine.advanceTick([17, 37]);
    engine.applyBossHpPreset(3000, 'opening');
    for (let n = 0; n < 4; n++) engine.advanceTick([17, 37]);
    expect(engine.getState().partners!.map(({ position }) => position)).not.toContainEqual([15, 37]);
  });

  it('starts each maze from its own chip, in any order', () => {
    const { engine, play } = fight(4, sprint);
    const jump = (phase: string) => {
      const chip = SOTETSEG_CONTROLS.bossHpPresets!.find((preset) => preset.phase === phase)!;
      expect(engine.applyBossHpPreset(chip.hp, chip.phase)).toBe(true);
    };
    const phaseNow = () => {
      const { encounter } = engine.getState();
      return encounter.kind === SOTETSEG_KIND ? encounter.state.phase : null;
    };
    for (const [phase, during] of [
      ['second-maze', 3],
      ['first-maze', 2],
      ['second-maze', 3],
    ] as const) {
      jump(phase);
      play(() => mazeOf(engine) !== undefined, 8);
      expect(phaseNow(), phase).toBe(during);
      play(() => mazeOf(engine) === undefined);
    }
    jump('opening');
    engine.advanceTick([15, 20]);
    expect([phaseNow(), engine['worldState'].getNpc('sotetseg')!.vitals.hp > 2700]).toEqual([1, true]);
  });
});

describe('a kill before the teleport', () => {
  it('calls the maze off', () => {
    const { engine } = fight(1, undefined, 0);
    engine.advanceTick([15, 20]);
    engine.setBossHp(1);
    engine.advanceTick([15, 20]);
    const world = engine['worldState'];
    const boss = world.getNpc('sotetseg')!;
    expect(boss.untargetable).toBe(true);
    // An arrow that was already on its way.
    engine['combatSystem'].queuePendingHit(
      world,
      {
        sourceId: PLAYER_ACTOR_ID,
        targetId: boss.id,
        style: 'range',
        attackKind: 'ranged',
        rolledDamage: 30,
        maxDamage: 30,
        accuracySucceeded: true,
        launchTick: world.tick,
        impactTick: world.tick + 1,
        sourceDeathPolicy: 'persist',
      } as never,
      { source: world.getPlayer()!, target: boss },
    );
    for (let n = 0; n < 6; n++) engine.advanceTick([15, 20]);
    expect(engine.getState().encounterOutcome.phase).toBe('victory');
    expect([mazeOf(engine), isInShadowRealm(engine.playerPosition)]).toEqual([undefined, false]);
  });
});

describe('a runner whose team has died', () => {
  it('meets the tornado below', () => {
    const { engine, play } = fight(3, sprint, 1, null, { infiniteHealth: true, [SOTETSEG_MAZE_ROLE_KEY]: 'run' });
    engine.setBossHp(1980);
    play(() => mazeOf(engine) !== undefined);
    const partner = engine['worldState'].getPlayers().find(({ id }) => id !== PLAYER_ACTOR_ID)!;
    partner.vitals.hp = 0;
    partner.alive = false;
    const tornado = () => engine['worldState'].getNpc(SOTETSEG_TORNADO_ID);
    play(() => tornado() != null);
    expect(isInShadowRealm(tornado()!.position)).toBe(true);
  });
});

describe('a lone runner', () => {
  /** Runs both mazes and lists, tick by tick, what the Shadow Realm showed and did. */
  const runBoth = (seed: number, walk = sprint) => {
    const { engine, play } = fight(seed, walk, 0);
    const graphics: number[] = [];
    const starts: number[] = [];
    const seen: { tick: number; middle: Tile | null; row: number; wrong: number; sounds: string[] }[] = [];
    for (const share of [0.66, 0.33]) {
      engine.setBossHp(Math.floor(3000 * share));
      let started = false;
      let last = -1;
      play(() => {
        const maze = mazeOf(engine);
        const { currentTick, npcs } = engine.getState();
        if (maze && !started) starts.push(maze.startedOn);
        started ||= maze !== undefined;
        if (currentTick === last) return started && maze === undefined;
        last = currentTick;
        const events = engine.getLastTickEvents() as readonly { type: string; spotAnimId?: number; sound?: string }[];
        if (events.some(({ spotAnimId }) => spotAnimId === SOTETSEG_SPOTS.runnerChip)) graphics.push(currentTick);
        if (maze && !maze.isRunnerOut) {
          const tornado = npcs.find(({ id }) => id === SOTETSEG_TORNADO_ID);
          const sounds = events.flatMap(({ sound }) => sound ?? []);
          seen.push({
            tick: currentTick,
            middle: tornado ? toArenaTile([tornado.position[0] + 1, tornado.position[1] + 1]) : null,
            row: mazeRow(toArenaTile(engine.playerPosition)[1]),
            wrong: maze.wrong.length,
            sounds,
          });
        }
        return started && maze === undefined;
      });
    }
    const hits = (source: string) => engine.getState().damageHistory.filter((hit) => hit.source === source);
    return { graphics, starts, seen, hits };
  };

  it('is hurt on a 7-tick clock that runs on between mazes, 2 ticks after its graphic', () => {
    const { graphics, hits, starts } = runBoth(3);
    // In both mazes, which start at different places on the clock.
    expect((starts[1] - starts[0]) % 7).not.toBe(0);
    for (const start of starts) expect(graphics.some((tick) => tick >= start && tick < start + 14)).toBe(true);
    expect(new Set(graphics.map((tick) => (tick - graphics[0]) % 7))).toEqual(new Set([0]));
    const hurt = hits('Shadow Realm').map(({ tick }) => tick);
    expect(hurt.length).toBeGreaterThan(1);
    for (const tick of hurt) expect(graphics).toContain(tick - 2);
  });

  it('is hurt by a wrong tile as the others are, and sees it go off a tick after the step', () => {
    const { hits, seen } = runBoth(3, (engine) => {
      const maze = mazeOf(engine);
      if (!maze) return engine.playerPosition;
      const [x, y] = toArenaTile(engine.playerPosition);
      if (y > MAZE_LAST_Y) return enterPortal(engine);
      return toShadowTile([maze.path[0][0] === x ? (x > 14 ? x - 1 : x + 1) : x, MAZE_LAST_Y + 1]);
    });
    const wrong = seen.filter((tick) => tick.wrong > 0);
    expect(wrong.length).toBeGreaterThan(0);
    for (const { tick, sounds } of wrong) {
      expect(sounds).toContain('wrongTileBelow');
      expect(hits('Sotetseg maze').map((hit) => hit.tick)).toContain(tick + 1);
    }
  });

  it('is hit once for 45 when the tornado reaches them, and it starts over', () => {
    const { hits, seen } = runBoth(3, (engine) => {
      const maze = mazeOf(engine);
      if (!maze) return engine.playerPosition;
      const row = mazeRow(toArenaTile(engine.playerPosition)[1]);
      // Waits in the middle of the maze until caught.
      const isCaught = engine
        .getState()
        .damageHistory.some(({ source, tick }) => source === 'Sotetseg tornado' && tick > maze.startedOn);
      return row >= 6 && !isCaught ? engine.playerPosition : sprint(engine);
    });
    const caught = hits('Sotetseg tornado');
    expect(caught.map(({ baseDamage }) => baseDamage)).toEqual([45, 45]);
    const [hit] = caught;
    const middle = (tick: number) => seen.find((entry) => entry.tick === tick)?.middle;
    expect(mazeRow(middle(hit.tick - 1)![1])).toBeGreaterThan(3);
    expect(mazeRow(middle(hit.tick)![1])).toBeLessThanOrEqual(1);
  });

  it('is followed by a tornado three tiles wide whose middle is on the path, until off the maze', () => {
    const { seen } = runBoth(3);
    const out = seen.filter(({ middle }) => middle !== null);
    expect(out.length).toBeGreaterThan(0);
    for (const { middle } of out) expect(isOnMaze([...middle!])).toBe(true);
    const past = seen.filter(({ row }) => row > MAZE.rows);
    expect(past.length).toBeGreaterThan(0);
    for (const { tick, middle } of seen) {
      if (seen.some((earlier) => earlier.tick < tick && tick - earlier.tick < 5 && earlier.row >= MAZE.rows)) {
        expect(middle).toBeNull();
      }
    }
  });
});

describe('the way out', () => {
  it.each([
    [2, [11, 39]],
    [0, [10, 19]],
  ])('is straight ahead, two ticks in front of the portal and one in it, with %i partners', (partners, back) => {
    const { engine, play } = fight(3, sprint, partners, null, {
      infiniteHealth: true,
      [SOTETSEG_MAZE_ROLE_KEY]: 'run',
    });
    engine.setBossHp(1980);
    play(() => mazeOf(engine) !== undefined);
    play(() => engine.playerPosition[1] === 41);
    const [x] = engine.playerPosition;
    const tiles = Array.from({ length: 4 }, () => {
      engine.advanceTick([15, 25]);
      return engine.playerPosition;
    });
    // A walk clicked meanwhile does not get in the way.
    expect(tiles).toEqual([[x, 41], [x, 42], back, back]);
  });

  it('cannot be walked into', () => {
    const { engine, play } = fight(3, () => [96, 42], 0, null, {
      infiniteHealth: true,
      [SOTETSEG_MAZE_ROLE_KEY]: 'run',
    });
    engine.setBossHp(1980);
    play(() => mazeOf(engine) !== undefined);
    play(() => engine.playerPosition[1] === 41);
    for (let n = 0; n < 5; n++) engine.advanceTick([96, 42]);
    expect(engine.playerPosition).toEqual([96, 41]);
  });
});

describe('the end of a maze', () => {
  it('comes with the room clock once the runner is out, wherever the others are', () => {
    const waits = new Set<number>();
    for (let seed = 1; seed <= 40 && waits.size < 4; seed++) {
      const { engine, play } = fight(seed, sprint, 2, null, { infiniteHealth: true, [SOTETSEG_MAZE_ROLE_KEY]: 'run' });
      engine.setBossHp(1980);
      play(() => mazeOf(engine) !== undefined);
      play(() => !isInShadowRealm(engine.playerPosition));
      const back = engine.getState().currentTick;
      expect(engine.playerPosition).toEqual([11, 39]);
      play(() => mazeOf(engine) === undefined, 4);
      const { currentTick, encounter } = engine.getState();
      if (encounter.kind !== SOTETSEG_KIND) throw new Error('not Sotetseg');
      expect(sotetsegRoomTick(currentTick, encounter.state.roomOffset)).toBe(4);
      waits.add(currentTick - back);
      const boss = engine['worldState'].getNpc('sotetseg')!;
      play(
        () =>
          boss.combat.lastAttackTick! > back || engine['worldState'].getNpc('sotetseg')!.combat.lastAttackTick! > back,
        3,
      );
      expect(engine['worldState'].getNpc('sotetseg')!.combat.lastAttackTick).toBe(currentTick + 1);
    }
    expect([...waits].sort()).toEqual([0, 1, 2, 3]);
  });
});

describe('the instance timer', () => {
  it('counts 0 to 3 during a maze, green on 3, and is not there before or after', () => {
    const { engine, play } = fight(4, sprint, 0);
    const timer = () => sotetsegInstanceTimer(engine.getState());
    play(() => engine.getState().currentTick > 3);
    expect(timer()).toBeNull();
    engine.setBossHp(1980);
    play(() => mazeOf(engine) !== undefined);
    const shown = Array.from({ length: 8 }, () => {
      const now = timer()!;
      engine.advanceTick([...engine.playerPosition]);
      return now;
    });
    const first = Number(shown[0].text);
    expect(shown.map(({ text }) => Number(text))).toEqual(shown.map((_, n) => (first + n) % 4));
    for (const { text, color } of shown) expect(color).toBe(text === '3' ? '#00ff00' : '#ff0000');
    play(() => mazeOf(engine) === undefined);
    expect(timer()).toBeNull();
  });
});

describe('the maze floor', () => {
  it('is light without a maze and dark during one, with red where the runner stands', () => {
    const { engine, play } = fight(4, () => null, 2, null, {
      infiniteHealth: true,
      [SOTETSEG_MAZE_ROLE_KEY]: 'follow',
    });
    const controller = new SotetsegSceneObjectController();
    const floor = () => {
      const count: Record<number, number> = {};
      const context = { state: engine.getState() } as Parameters<typeof controller.update>[0];
      for (const { data } of controller.update(context)) count[data!.locId] = (count[data!.locId] ?? 0) + 1;
      return count;
    };
    expect(floor()).toEqual({ 33033: 210 });
    engine.setBossHp(1980);
    play(() => mazeOf(engine) !== undefined);
    expect(floor()).toEqual({ 33034: 210 });
    play(() => mazeOf(engine)?.lit != null);
    expect(floor()).toEqual({ 33034: 209, 33035: 1 });
    play(() => mazeOf(engine) === undefined);
    expect(floor()).toEqual({ 33033: 210 });
  });
});

describe('a teammate up close', () => {
  /** Plays `ticks` of a melee start with both teammates' hitpoints held at `hp`: his melees on them, and their swings. */
  async function upClose(hp: number | null, ticks: number) {
    const { objTypeLoader } = await loadCacheLoaders('pinned');
    const { engine } = fight(5, sprint, 2, objTypeLoader, { [SOTETSEG_START_KEY]: 'melee' });
    const swings = new Map<string, number[]>([
      ['partner:1', []],
      ['partner:2', []],
    ]);
    const melees: number[] = [];
    for (let n = 0; n < ticks; n++) {
      for (const { id, vitals } of engine['worldState'].getPlayers())
        if (id === PLAYER_ACTOR_ID) vitals.hp = 99;
        else if (hp !== null) vitals.hp = hp;
      engine.advanceTick([...engine.playerPosition]);
      const { currentTick } = engine.getState();
      const events = engine.getLastTickEvents();
      const isMelee = events
        .filter(isEncounterVisualEvent)
        .some(({ animations }) => animations.some(({ clipId }) => clipId === 'melee'));
      if (isMelee && engine['worldState'].getNpc('sotetseg')!.combat.targetId !== PLAYER_ACTOR_ID)
        melees.push(currentTick);
      for (const event of events)
        if (event.type === 'attack_started') swings.get(String(event.sourceId))?.push(currentTick);
    }
    return { engine, melees, swings };
  }

  it.skipIf(skipWithoutRealCache('pinned')).each([
    ['takes his melee while it cannot kill', 99, true],
    ['steps back from it once it can', 23, false],
  ])('%s, without losing an attack', async (_, hp, isHit) => {
    const { melees, swings } = await upClose(hp, 55);
    expect(melees.length > 0).toBe(isHit);
    for (const [id, ticks] of swings) {
      // From the Scythe's first swing to the ball.
      const steady = ticks.filter((tick) => tick >= 16);
      expect(steady.length, id).toBeGreaterThanOrEqual(8);
      expect(
        steady.slice(1).every((tick, index) => tick - steady[index] === 5),
        `${id}: ${steady}`,
      ).toBe(true);
    }
  });

  it.skipIf(skipWithoutRealCache('pinned'))('starts boosted and drinks nothing for it', async () => {
    const { engine } = await upClose(null, 8);
    for (const { id, vitals, stats } of engine['worldState'].getPlayers()) {
      if (id === PLAYER_ACTOR_ID) continue;
      expect(vitals.hp, id).toBe(99);
      expect([stats.attack, stats.strength, stats.defence, stats.ranged].map(({ current }) => current)).toEqual([
        118, 118, 118, 112,
      ]);
    }
  });

  it('eats up in the maze', () => {
    const { engine, play } = fight(5, sprint);
    const food = () =>
      engine['worldState']
        .getPlayers()
        .filter(({ id }) => id !== PLAYER_ACTOR_ID)
        .map(({ inventory }) => inventory.filter((item) => item?.id === 385).length);
    engine.setBossHp(1980);
    play(() => mazeOf(engine) !== undefined);
    for (const { id, vitals } of engine['worldState'].getPlayers()) if (id !== PLAYER_ACTOR_ID) vitals.hp = 50;
    const before = food();
    play(() => mazeOf(engine) === undefined);
    food().forEach((left, index) => {
      expect(left).toBeLessThan(before[index]);
    });
  });
});

describe('a melee start', () => {
  it.each(['melee', 'maze'])('has the teammates in melee before the fight, for the %s start', (start) => {
    const worn = (engine: SimulationEngine) =>
      engine['worldState'].getPlayers().find(({ id }) => id === 'partner:1')!.equipment;
    const { engine } = fight(7, undefined, 2, null, { [SOTETSEG_START_KEY]: start });
    expect(worn(engine)).toMatchObject({ weapon: 22325, head: 28254, body: 30779, legs: 30781 });
    // The start chosen again before the fight.
    engine.setMechanicsConfig({ [SOTETSEG_START_KEY]: 'range' });
    expect(worn(engine)).toMatchObject({ weapon: 20997, head: 11664, body: 13072, legs: 13073 });
    engine.setMechanicsConfig({ [SOTETSEG_START_KEY]: start });
    expect(worn(engine)).toMatchObject({ weapon: 22325, head: 28254 });
  });

  it('has the teammates run in with melee on and never shoot', () => {
    const { engine, play } = fight(7, undefined, 2, null, { [SOTETSEG_START_KEY]: 'melee', infiniteHealth: true });
    let hits = 0;
    play(() => {
      const partner = engine['worldState'].getPlayers().find(({ id }) => id === 'partner:2')!;
      if (engine.getState().currentTick >= 2) expect(partner.equipment.weapon).toBe(22325);
      hits += engine
        .getLastTickEvents()
        .filter((event) => event.type === 'attack_started' && event.sourceId === 'partner:2').length;
      return hits > 1;
    }, 40);
  });
});

describe('his eyes', () => {
  it('are on a living player in the arena, and on the entrance from a maze until his first attack after it', () => {
    const { engine } = fight(3, sprint);
    let turnedAway = 0;
    let looksAway = false;
    for (let n = 0; n < 160; n++) {
      if (n === 40) engine.setBossHp(1980);
      const [x, y] = sprint(engine);
      engine.advanceTick([x, y]);
      const boss = engine['worldState'].getNpc('sotetseg')!;
      const target = engine['worldState'].getPlayers().find(({ id }) => id === boss.combat.targetId);
      if (boss.untargetable) looksAway = true;
      else if (boss.combat.lastAttackTick === engine.getState().currentTick) looksAway = false;
      if (looksAway) {
        turnedAway += 1;
        expect([boss.combat.targetId, boss.facing], `tick ${n}`).toEqual([null, 0]);
      } else expect(target?.alive && !isInShadowRealm(target.position), `tick ${n}`).toBe(true);
    }
    expect(turnedAway).toBeGreaterThan(10);
  });
});

describe('the teleport to a maze', () => {
  it('is played by the whole team, three ticks before they are moved', () => {
    const { engine, play } = fight(2);
    engine.setBossHp(1980);
    const casters = () =>
      engine
        .getLastTickEvents()
        .flatMap((event) =>
          event.type === 'player_graphic_applied' &&
          event.sequenceId === SOTETSEG_TELEPORT_SEQ &&
          event.spotAnimId === undefined
            ? [event.actorId ?? PLAYER_ACTOR_ID]
            : [],
        );
    play(() => casters().length > 0, 10);
    expect(casters()).toEqual([PLAYER_ACTOR_ID, 'partner:1', 'partner:2']);
    const { currentTick } = engine.getState();
    play(() => mazeOf(engine) !== undefined, 5);
    expect(mazeOf(engine)!.startedOn).toBe(currentTick + 3);
  });
});

/** What the overlay lays over the view: each layer's opacity. */
function shownLayers(props: unknown): Record<string, number> {
  const box = MazeFlash(props as Parameters<typeof MazeFlash>[0]);
  const layers = [box?.props.children ?? []].flat().filter(Boolean);
  return Object.fromEntries(layers.map(({ props: layer }) => [layer['data-testid'], layer.style.opacity]));
}

describe('the light as a maze begins', () => {
  it.each([
    [PLAYER_ACTOR_ID, false, { 'shadow-realm-dark': 105 / 255 }],
    [PLAYER_ACTOR_ID, true, {}],
    ['partner:1', false, {}],
  ])('gives way to the dark of the Shadow Realm for the runner alone (%s, out: %s)', (runnerId, isRunnerOut, shown) => {
    const maze = { runnerId, startedOn: 4, path: [], lit: null, wrong: [], isRunnerOut };
    const props = {
      snapshot: { kind: SOTETSEG_KIND, state: { phase: 2, roomOffset: 0, maze }, visuals: {} },
      cycle: 7 * 30,
      viewSize: { width: 10, height: 10 },
    };
    expect(shownLayers(props)).toEqual(shown);
    // The plugin's option is for the light alone.
    expect(shownLayers({ ...props, hideFlash: true })).toEqual(shown);
  });

  it('is full as the team is moved and gone 2 ticks later', () => {
    expect([-1, 0, 15, 60].map(mazeFlashOpacity)).toEqual([0, 1, 1, 0]);
  });

  it.each([PLAYER_ACTOR_ID, 'partner:1'])('is over the view whether or not the user runs (%s)', (runnerId) => {
    const maze = { runnerId, startedOn: 4, path: [], lit: null, wrong: [], isRunnerOut: false };
    const props = {
      snapshot: { kind: SOTETSEG_KIND, state: { phase: 2, roomOffset: 0, maze }, visuals: {} },
      cycle: 4 * 30,
      viewSize: { width: 10, height: 10 },
    };
    expect(shownLayers(props)).toEqual({ 'maze-light': 1 });
    expect(shownLayers({ ...props, hideFlash: true })).toEqual({});
  });
});

describe('the spec orders', () => {
  it('are 1/2 and 2/3 for the two teammates, which leaves 1/3 for the user', () => {
    const { engine, play, playMaze } = fight(5, sprint);
    const specs: string[] = [];
    let phase = 1;
    const isDone = (ticks: number) => {
      const until = engine.getState().currentTick + ticks;
      return () => {
        for (const event of engine.getLastTickEvents())
          if (event.type === 'attack_started' && event.usingSpecialAttack === true)
            specs.push(`${event.sourceId} ${phase}`);
        return engine.getState().currentTick >= until;
      };
    };
    play(isDone(40));
    for (const share of [0.66, 0.33]) {
      playMaze(share);
      phase += 1;
      play(isDone(40));
    }
    expect([...specs].sort()).toEqual(['partner:1 1', 'partner:1 2', 'partner:2 2', 'partner:2 3']);
  });
});

describe('a ball a Phoenix necklace goes off before', () => {
  /** The user alone, at 40 hitpoints and hit for 35 on the tick `early` ticks before the ball lands. */
  const hitBefore = (early: number) => {
    const { engine, play, hitsOn } = fight(1, undefined, 0, null, {});
    const world = engine['worldState'];
    const player = world.getPlayer()!;
    const ball = () => engine['encounter']['ball' as never] as { lands: number } | null;
    play(() => {
      const { currentTick } = engine.getState();
      const lands = ball()?.lands ?? Infinity;
      if (currentTick < lands - early) player.vitals.hp = 99;
      if (currentTick === lands - early - 1) {
        player.vitals.hp = 40;
        player.equipment = { ...player.equipment, amulet: 11090 };
        engine['combatSystem'].queuePendingHit(
          world,
          {
            sourceId: 'sotetseg',
            targetId: player.id,
            style: 'typeless',
            attackKind: 'typeless',
            rolledDamage: 35,
            maxDamage: 35,
            accuracySucceeded: true,
            launchTick: currentTick,
            impactTick: currentTick + 1,
            sourceDeathPolicy: 'persist',
          } as never,
          { source: world.getNpc('sotetseg')!, target: player },
        );
      }
      return hitsOn('Sotetseg death ball').length > 0;
    }, 300);
    return { hit: hitsOn('Sotetseg death ball')[0], player };
  };

  it('is survived when the necklace heals on the tick before it lands', () => {
    const { hit, player } = hitBefore(1);
    // Left on 5, healed 29, and hit for the 5.
    expect([hit.hpBefore, hit.hpAfter, player.alive]).toEqual([34, 29, true]);
    expect(player.equipment.amulet).toBeUndefined();
  });

  it('is not when it heals any earlier, and the necklace takes nothing out of the air', () => {
    const { hit, player } = hitBefore(3);
    expect([hit.hpBefore, hit.hpAfter, player.alive]).toEqual([34, 0, false]);
  });
});

describe('a ball that is tick eaten', () => {
  it('leaves the team on their corners and whoever it is for alive', () => {
    const targets = new Set<string>();
    for (let seed = 1; seed <= 10; seed++) {
      const { engine, play, hitsOn } = fight(seed, undefined, 2, null, { [SOTETSEG_TICK_EAT_KEY]: true });
      const player = engine['worldState'].getPlayer()!;
      const balls = () => hitsOn('Sotetseg death ball');
      const ballAttack = () =>
        engine
          .getLastTickEvents()
          .filter(isEncounterVisualEvent)
          .some(({ projectiles }) => projectiles.some(({ spotAnimId }) => spotAnimId === SOTETSEG_SPOTS.ball));
      let thrown: number | null = null;
      play(() => {
        // Only the ball matters here: everyone is kept topped up until it is about to land.
        if (thrown === null || engine.getState().currentTick < thrown + 15)
          for (const actor of engine['worldState'].getPlayers()) if (actor.alive) actor.vitals.hp = 99;
        if (ballAttack()) thrown = engine.getState().currentTick;
        if (thrown !== null && engine.getState().currentTick === thrown + 15) {
          player.equipment = { ...player.equipment, amulet: 11090 };
          // His head bobs: the cue.
          const rest = player.inventory.findIndex((item) => item?.id === 4417);
          engine.applyAction({ type: 'itemAction', inventoryIndex: rest });
        }
        return balls().length > 0;
      }, 200);
      expect(balls()).toHaveLength(1);
      const [{ tick, targetId, hpAfter }] = balls();
      expect(tick).toBe(thrown! + 16);
      targets.add(targetId === PLAYER_ACTOR_ID ? 'user' : 'teammate');
      expect(hpAfter, `seed ${seed}`).toBeGreaterThan(0);
      if (targetId === PLAYER_ACTOR_ID) {
        // The rest's 5, then the necklace's 29.
        expect(hpAfter).toBe(5);
        expect([player.vitals.hp, player.equipment.amulet]).toEqual([34, undefined]);
      }
    }
    expect(targets.size).toBe(2);
  });
});
