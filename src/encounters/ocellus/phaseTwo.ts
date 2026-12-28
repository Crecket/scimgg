import type { NpcActor } from '../../core/actors/NpcActor';
import type { EncounterContext } from '../../core/encounters/types';
import type { Coordinate } from '../../types/simulation';
import {
  FLOOR,
  nextClockwise,
  type OcellusQuadrant,
  QUADRANTS,
  quadrantOf,
  quadrantPortals,
  quadrantTile,
  quadrantTiles,
  safeTiles,
  sameTile,
  turnClockwise,
} from './arena';
import {
  OCELLUS_BLADE_HP,
  OCELLUS_BLADE_ID,
  OCELLUS_BLADE_STATS,
  OCELLUS_CENTER_TILE,
  OCELLUS_HP,
  OCELLUS_NPC_IDS,
  OCELLUS_P3_STATS,
  OCELLUS_SIZE,
  OCELLUS_SPOTS,
} from './constants';
import type { OcellusFight } from './fight';
import type { OcellusObject } from './snapshot';

const PORTAL_IDLE_LOC_ID = 62684;
const PORTAL_OPEN_LOC_ID = 62685;

const SCRIPT = { blade: 7, discharges: [41, 78, 109], enough: 108, bladeGone: 110, thirdForm: 116 } as const;
const TURN_TICKS = 37;
/** Ticks into a turn. */
const TURN = { fires: [15, 20, 25, 30, 35], telegraph: 4, pools: 34, portal: 39, sweep: 46 } as const;
const PATTERNS: readonly (readonly Coordinate[])[] = [
  [
    [3, 3],
    [3, 7],
    [7, 3],
    [3, 3],
    [5, 5],
  ],
  [
    [5, 5],
    [7, 5],
    [9, 3],
    [5, 5],
    [9, 5],
  ],
  [
    [1, 3],
    [7, 3],
    [11, 3],
    [7, 7],
    [5, 5],
  ],
];
const LANE_DAMAGE = [20, 25] as const;
const LANE_CYCLES_A_TILE = 6;
const LANE_TILES = 12;
const POOLS = 13;
const POOL_DAMAGE = [24, 32] as const;
const POOL_TICKS = 4;
/** One from each side. */
const SWEEP_DAMAGE = [25, 38] as const;

/** The portals: he is out of reach, and half of what the Blade takes reaches him. */
export class PhaseTwo {
  private readonly firstPattern: number;
  private quadrant: OcellusQuadrant = 'se';
  private stored = 0;
  private openLanes: { readonly quadrant: OcellusQuadrant; readonly gap: Coordinate } | null = null;
  private portalsFrom: number | null = null;

  constructor(
    private readonly fight: OcellusFight,
    private readonly onThirdForm: (tick: number) => void,
  ) {
    this.firstPattern = Math.floor(fight.random() * PATTERNS.length);
  }

  open(ctx: EncounterContext, boss: NpcActor, onBlade: (tick: number) => void): void {
    const { fight } = this;
    const start = ctx.tick;
    fight.cancel();
    fight.place(boss, OCELLUS_CENTER_TILE);
    fight.setForm(boss, OCELLUS_NPC_IDS.p2, OCELLUS_P3_STATS, OCELLUS_P3_STATS.levels.defence);
    boss.vitals = { hp: OCELLUS_HP, maxHp: OCELLUS_HP };
    boss.untargetable = true;
    fight.clip(ctx, 'secondForm');
    fight.onHim(ctx, OCELLUS_SPOTS.shieldBroken);
    fight.at(start + SCRIPT.blade, (next) => {
      next.spawnNpc(createBlade(next.tick));
      this.portalsFrom = next.tick;
      onBlade(next.tick);
      fight.say(next, 'Your time... comes...');
      fight.setFloor(
        FLOOR.filter((tile) => quadrantOf(tile) !== null),
        QUADRANTS,
      );
      fight.keepOnFloor(next);
    });
    for (let turn = 0; turn < 3; turn++) this.addTurn(start + turn * TURN_TICKS, turn);
    SCRIPT.discharges.forEach((after, i) => {
      if (i < 2) fight.at(start + after - 1, (next) => fight.onHim(next, OCELLUS_SPOTS.discharge));
      fight.at(start + after, (next, him) => {
        fight.takeFrom(next, him, this.stored * (him.vitals.hp < 0.9 * him.vitals.maxHp ? 0.25 : 0.5));
        this.stored = 0;
      });
    });
    fight.at(start + SCRIPT.enough, (next) => {
      fight.say(next, 'This... is enough...');
      fight.clip(next, 'enough');
      fight.onTiles(next, OCELLUS_SPOTS.enoughMiddle, [[31, 41]]);
    });
    fight.at(start + SCRIPT.bladeGone, (next) => {
      if (next.world.getNpc(OCELLUS_BLADE_ID)) next.despawnNpc(OCELLUS_BLADE_ID);
    });
    fight.at(start + SCRIPT.thirdForm, (next) => {
      this.portalsFrom = null;
      this.onThirdForm(next.tick);
    });
  }

  /** A hit on the Blade, which never wears down. */
  store(blade: NpcActor, damage: number): void {
    this.stored += damage;
    blade.vitals.hp = blade.vitals.maxHp;
  }

  private addTurn(start: number, turn: number): void {
    const { fight } = this;
    const pattern = PATTERNS[(this.firstPattern + turn) % PATTERNS.length];
    fight.at(start + TURN.fires[0] - TURN.telegraph, (ctx) => {
      this.quadrant = turn === 0 ? fight.crowdedQuadrant(ctx) : nextClockwise(this.quadrant);
    });
    TURN.fires.forEach((after, i) => {
      const gap = pattern[i];
      fight.at(start + after - TURN.telegraph, () => {
        const { quadrant } = this;
        const safe = safeTiles(quadrant, gap);
        this.openLanes = { quadrant, gap };
        fight.dangers.push({
          source: 'Portal lane',
          tick: start + after + 1,
          tiles: quadrantTiles(quadrant).filter((tile) => !safe.some((other) => sameTile(other, tile))),
          damage: LANE_DAMAGE,
          attackType: 'typeless',
        });
      });
      fight.at(start + after, (ctx) => {
        this.fire(ctx, this.quadrant, gap);
        this.openLanes = null;
      });
    });
    if (turn === 2) return;
    fight.at(start + TURN.pools, (ctx) => this.pools(ctx));
    fight.at(start + TURN.portal, (ctx) => this.orangePortal(ctx, start + TURN.sweep));
  }

  private fire(ctx: EncounterContext, quadrant: OcellusQuadrant, gap: Coordinate | null): void {
    const [sideX, sideY] = quadrantTile(quadrant, 1, 1).map((at, i) => at - [31, 41][i]);
    this.fight.show(ctx.tickEvents, {
      projectiles: quadrantPortals(quadrant)
        .filter(({ border, lane }) => gap === null || lane !== (gap[border === 'row' ? 1 : 0] - 1) / 2)
        .map(({ tile: [x, y], border }) => ({
          spotAnimId: OCELLUS_SPOTS.lane,
          // Between the two rows or columns it fires over.
          sourcePosition: border === 'row' ? [x + 0.5, y] : [x, y + 0.5],
          target: {
            kind: 'tile' as const,
            position: (border === 'row' ? [x + sideX * LANE_TILES, y] : [x, y + sideY * LANE_TILES]) as Coordinate,
          },
          startDelayCycles: 0,
          endDelayCycles: LANE_CYCLES_A_TILE * LANE_TILES,
          startHeight: 60,
          endHeight: 60,
          slope: 0,
          startOffset: 0,
        })),
    });
  }

  private pools(ctx: EncounterContext): void {
    const { fight } = this;
    const all = fight.shuffled(quadrantTiles(this.quadrant));
    const underfoot = fight
      .standing(ctx)
      .map(({ position }) => position)
      .filter((tile) => quadrantOf(tile) === this.quadrant);
    const tiles = [...underfoot, ...all].slice(0, POOLS);
    fight.onTiles(ctx, OCELLUS_SPOTS.pool, tiles);
    fight.dangers.push({
      source: 'Void pool',
      tick: ctx.tick + POOL_TICKS,
      tiles,
      damage: POOL_DAMAGE,
      attackType: 'typeless',
    });
  }

  private orangePortal(ctx: EncounterContext, closes: number): void {
    const { fight } = this;
    const from = this.quadrant;
    const tile = quadrantTile(from, fight.roll([5, 9]), fight.roll([4, 6]));
    fight.onTiles(ctx, OCELLUS_SPOTS.portalOpen, [tile]);
    fight.goals = [{ tile }];
    const travellers = (next: EncounterContext) => {
      for (const member of fight.standing(next)) {
        if (sameTile(member.position, tile)) member.teleport(turnClockwise(tile), member.actor.facing);
      }
    };
    for (let tick = ctx.tick + 1; tick < closes; tick++) {
      fight.at(tick, (next) => {
        fight.onTiles(next, OCELLUS_SPOTS.portal, [tile]);
        travellers(next);
      });
    }
    fight.dangers.push(
      ...[0, 1].map(() => ({
        source: 'Quadrant sweep' as const,
        tick: closes + 1,
        tiles: quadrantTiles(from),
        damage: SWEEP_DAMAGE,
        attackType: 'typeless' as const,
      })),
    );
    fight.at(closes, (next) => {
      travellers(next);
      fight.goals = [];
      fight.onTiles(next, OCELLUS_SPOTS.portalClose, [tile]);
      this.fire(next, from, null);
    });
  }

  objects(): readonly OcellusObject[] {
    if (this.portalsFrom === null) return [];
    return QUADRANTS.flatMap((quadrant) =>
      quadrantPortals(quadrant).flatMap(({ tile: [x, y], rotation, border, lane }): OcellusObject[] => {
        // Two quadrants share each border: its portals open for either.
        const open =
          this.openLanes !== null &&
          this.openLanes.quadrant === quadrant &&
          lane !== (this.openLanes.gap[border === 'row' ? 1 : 0] - 1) / 2;
        // Drawn once, by the quadrant that is being fired on or else the one before it.
        const neighbour = QUADRANTS.find(
          (other) => other !== quadrant && quadrantPortals(other).some((portal) => sameTile(portal.tile, [x, y])),
        );
        const mine =
          this.openLanes?.quadrant === quadrant ||
          (this.openLanes?.quadrant !== neighbour && QUADRANTS.indexOf(quadrant) < QUADRANTS.indexOf(neighbour!));
        if (!mine) return [];
        return [
          {
            locId: open ? PORTAL_OPEN_LOC_ID : PORTAL_IDLE_LOC_ID,
            tile: border === 'row' ? [x, y - 1] : [x - 1, y],
            rotation,
            shape: 10,
          },
        ];
      }),
    );
  }
}

function createBlade(tick: number): NpcActor {
  return {
    id: OCELLUS_BLADE_ID,
    npcTypeId: OCELLUS_NPC_IDS.blade,
    archetypeId: 'The Blade',
    kind: 'npc',
    role: 'minion',
    size: OCELLUS_SIZE,
    position: [...OCELLUS_CENTER_TILE],
    previousPosition: [...OCELLUS_CENTER_TILE],
    alive: true,
    facing: 0,
    history: new Map(),
    spawnTick: tick,
    vitals: { hp: OCELLUS_BLADE_HP, maxHp: OCELLUS_BLADE_HP },
    formulaStats: structuredClone(OCELLUS_BLADE_STATS),
    immuneToRecoil: true,
    combat: {
      attackSpeed: 5,
      attackRange: 0,
      attackStyle: 'typeless',
      targetId: null,
      nextActionTick: 0,
      lastAttackTick: null,
      animations: { idle: null, walk: null, run: null, attack: null, death: null },
    },
  };
}
