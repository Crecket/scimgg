import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  clearResolvedArenaConfigs,
  getArenaAllowUnboundedFallback,
  getArenaConfig,
  setArenaConfig,
} from '../../../core/constants';
import type { Tile } from '../../../core/partners/view';
import { PLAYER_ACTOR_ID } from '../../../core/players/playerIds';
import { mulberry32 } from '../../../core/rng';
import type { SimulationEngine } from '../../../core/SimulationEngine';
import { offeredPartners } from '../../../hooks/partnerChoices';
import { isPartnerPresentAt } from '../../../render/core/partnerTimeline';
import { createPartnerEngine } from '../../partnerFight';
import { requestedPartners } from '../../partnerRoster';
import { SOTETSEG_ID, SOTETSEG_KIND, SOTETSEG_TORNADO_ID } from '../constants';
import { drawMazePath, isOnMaze, MAZE, mazeRow } from '../maze';
import { sotetsegCertification } from '../partner/certification';
import { mazeStep } from '../partner/mazeWalk';
import { sotetsegMelee } from '../partner/melee';
import type { SotetsegMaze } from '../snapshot';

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
function fight(seed: number, walk: (engine: SimulationEngine) => Tile | null = () => null, partners = 2) {
  const engine = createPartnerEngine({
    certification: sotetsegCertification,
    roleId: sotetsegMelee.id,
    seed,
    itemStats: null,
    mechanics: { infiniteHealth: true },
    partners: requestedPartners(
      SOTETSEG_KIND,
      Array.from({ length: partners }, (_, index) => ({ slot: index + 1, roleId: sotetsegMelee.id })),
    ),
  });
  let target: Tile = engine.playerPosition;
  const seen = { tornado: false };
  const play = (until: () => boolean, most = 120) => {
    for (let n = 0; n < most && !until(); n++) {
      target = walk(engine) ?? target;
      engine.advanceTick([target[0], target[1]]);
      seen.tornado ||= engine.getState().npcs.some(({ id }) => id === SOTETSEG_TORNADO_ID);
    }
    expect(until()).toBe(true);
  };
  /** Plays the maze that starts at `share` of his hitpoints to its end. */
  const playMaze = (share: number) => {
    engine.setBossHp(Math.floor(3000 * share));
    play(() => mazeOf(engine) !== undefined);
    const { runnerId } = mazeOf(engine)!;
    seen.tornado = false;
    play(() => mazeOf(engine) === undefined);
    return { runnerId, tornado: seen.tornado };
  };
  const hitsOn = (source: string) => engine.getState().damageHistory.filter((hit) => hit.source === source);
  return { engine, play, playMaze, hitsOn };
}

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
        const tile = current.playerPosition;
        if (mazeRow(tile[1]) === 2) waited += 1;
        return mazeStep(tile, known, waited > 3);
      });
      for (const share of [0.66, 0.33]) {
        waited = 0;
        const { runnerId, tornado } = playMaze(share);
        runners.add(runnerId);
        expect(tornado, `seed ${seed}: the others passed the third row`).toBe(true);
      }
      expect(hitsOn('Sotetseg maze'), `seed ${seed}`).toEqual([]);
      expect(hitsOn('Sotetseg tornado'), `seed ${seed}`).toEqual([]);
      expect(engine.getState().partners?.every(({ alive }) => alive)).toBe(true);
    }
    expect(runners.size).toBe(3);
  });

  it('hurts whoever leaves the path', () => {
    const { engine, playMaze, hitsOn } = fight(3, (current) => {
      const maze = mazeOf(current);
      if (!maze) return null;
      const x = maze.path[0][0] === MAZE.minX ? MAZE.minX + 3 : maze.path[0][0] - 1;
      return [x, MAZE.minY];
    });
    playMaze(0.66);
    expect(hitsOn('Sotetseg maze').some(({ targetId }) => targetId === PLAYER_ACTOR_ID)).toBe(true);
    expect(engine.getState().npcs.find(({ id }) => id === SOTETSEG_ID)?.untargetable).toBeFalsy();
  });
});

describe('where partners stand', () => {
  /** Where `count` partners are once the user has stood on `tile` for a while. */
  const stands = (count: number, tile: Tile) => {
    const { engine } = fight(2, () => tile, count);
    for (let n = 0; n < 40; n++) engine.advanceTick([tile[0], tile[1]]);
    return engine.getState().partners?.map(({ position }) => position);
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
});

describe('his orbs', () => {
  it('land 7 ticks after the shot, and what they split into 6 ticks later', () => {
    const { engine, play, hitsOn } = fight(4);
    const orbs = () => [...hitsOn('Sotetseg magic orb'), ...hitsOn('Sotetseg ranged orb')];
    play(() => orbs().length >= 3);
    const ticks = orbs().map(({ tick }) => tick);
    // His first attack is on tick 6, from too far away to be a melee hit.
    expect(Math.min(...ticks)).toBe(13);
    expect(ticks.filter((tick) => tick === 19)).toHaveLength(2);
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

describe('the death ball', () => {
  it('is shared by everyone beside its target', () => {
    const { play, hitsOn } = fight(5, () => [15, 37]);
    play(() => hitsOn('Sotetseg death ball').length > 0, 300);
    const hits = hitsOn('Sotetseg death ball');
    expect(hits.map(({ baseDamage }) => baseDamage)).toEqual([47, 47, 47]);
  });
});
