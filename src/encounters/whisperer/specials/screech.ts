import { getArenaConfig } from '../../../core/constants';
import { coordToStr } from '../../../core/coordinates';
import type { EncounterContext } from '../../../core/encounters/types';
import { emitEncounterVisual } from '../../../core/events/encounterVisual';
import { actorVisualTarget, npcProjectileSource } from '../../../npcs/projectileCue';
import { createColumn, showColumn } from '../../../npcs/whisperer/adds';
import type { Coordinate } from '../../../types/simulation';
import { emitWhispererAudio } from '../audioCues';
import {
  COLUMN_BLAST_DAMAGE,
  COLUMN_FALL_TICKS,
  COLUMN_HITPOINTS,
  COLUMN_TILES,
  SCREECH_BLASTS,
  SCREECH_BREATH_TICKS,
  SCREECH_DAMAGE,
  SCREECH_END_TICKS,
  SCREECH_EVERY_TICKS,
  SCREECH_FIRST_TICKS,
  SCREECH_FRAGMENT_CLOSES_TICKS,
  SCREECH_HIT_TICKS,
  SCREECH_REACH_TICKS,
  SCREECH_WAVE_STEPS,
  SPECIAL_ACTIVATION_TICKS,
  SPECIAL_SPOTANIMS,
} from '../constants';
import type { RealmChangeContext, Special, SpecialFight } from './special';

export const SCREECH_SOURCE = 'Screech';

interface Column {
  readonly id: string;
  readonly tile: Coordinate;
  hp: number;
}

/** The weakest column that outlasts each blast, the last blast's first. */
const COLUMN_ROUTE = [...COLUMN_HITPOINTS, COLUMN_BLAST_DAMAGE] as const;

/**
 * A run of columns side by side outlasts the five blasts, its strongest at one end: 100, 80, 60, 40, 20 from a random column, either way along the arc. So every next column is beside the last, and the run never wraps from one end of the arc to the other. The regular fight's recorded one: 60, 40, 40, then 20 five times, from the west. Perhaps one more 40 among the other three. Awakened's own rule is UNVERIFIED (question 8).
 */
export function columnHitpoints(random: () => number): number[] {
  const hitpoints: number[] = COLUMN_TILES.map(() => COLUMN_BLAST_DAMAGE);
  const others = COLUMN_TILES.length - COLUMN_ROUTE.length;
  const first = Math.floor(random() * (others + 1));
  const strongestFirst = random() < 0.5;
  COLUMN_ROUTE.forEach((hp, place) => {
    hitpoints[first + (strongestFirst ? place : COLUMN_ROUTE.length - 1 - place)] = hp;
  });
  if (random() < 0.5) {
    const other = Math.floor(random() * others);
    hitpoints[other < first ? other : other + COLUMN_ROUTE.length] = 40;
  }
  return hitpoints;
}

/** The 2×2 right behind a column; she screeches from the south. Inside the column is no cover (Wiki). */
export function isBehindColumn([x, y]: Coordinate, [cx, cy]: Coordinate): boolean {
  return (x === cx || x === cx + 1) && (y === cy + 2 || y === cy + 3);
}

/** Where a blast's wave runs over the water (recorded): every open tile within reach of her centre, counted in steps. */
function waveTiles([bx, by]: Coordinate): { readonly tile: Coordinate; readonly steps: number }[] {
  const walkable = getArenaConfig().walkableTiles;
  const tiles: { tile: Coordinate; steps: number }[] = [];
  for (let dx = -SCREECH_WAVE_STEPS; dx <= SCREECH_WAVE_STEPS; dx++) {
    const reach = SCREECH_WAVE_STEPS - Math.abs(dx);
    for (let dy = -reach; dy <= reach; dy++) {
      const tile: Coordinate = [bx + 1 + dx, by + 1 + dy];
      if (walkable && !walkable.has(coordToStr(tile))) continue;
      tiles.push({ tile, steps: Math.abs(dx) + Math.abs(dy) });
    }
  }
  return tiles;
}

/** Screech: five blasts, each survived only behind a column, which it breaks while the others lose 20. */
export class Screech implements Special {
  readonly kind = 'screech';
  private columns: Column[] = [];
  /** The column covering the player from the blast under way. */
  private cover: string | null = null;
  /** Ticks since the blast under way, until it has reached the player. */
  private sinceBlast: number | null = null;
  /** Broken on the last hit, standing until `COLUMN_FALL_TICKS` later. */
  private broken: string[] = [];

  start({ ctx, boss, random, shadowRealm }: SpecialFight): void {
    this.columns = columnHitpoints(random).map((hp, index) => ({
      id: `whisperer-column-${index}`,
      tile: COLUMN_TILES[index],
      hp,
    }));
    for (const { id, tile, hp } of this.columns) {
      ctx.spawnNpc(createColumn(id, tile, hp, COLUMN_HITPOINTS[0], shadowRealm, ctx.tick));
    }
    emitEncounterVisual(ctx.tickEvents, {
      animations: [{ actorId: boss.id, clipId: 'screechHold', delayCycles: 0 }],
      projectiles: [],
      graphics: this.columns.flatMap(({ tile: [x, y] }) =>
        [0, 1, 2, 3].map((corner) => ({
          spotAnimId: SPECIAL_SPOTANIMS.columnRise,
          target: { kind: 'tile' as const, position: [x + (corner & 1), y + (corner >> 1)] as Coordinate },
          delayCycles: 0,
          height: 0,
        })),
      ),
    });
  }

  step(age: number, fight: SpecialFight): boolean {
    if (age === SCREECH_FRAGMENT_CLOSES_TICKS - SPECIAL_ACTIVATION_TICKS.screech) fight.closeFragment();
    const sinceFirst = age - SCREECH_FIRST_TICKS;
    const lastBlast = (SCREECH_BLASTS - 1) * SCREECH_EVERY_TICKS;
    if (sinceFirst < 0) return false;
    if (sinceFirst <= lastBlast + SCREECH_HIT_TICKS + COLUMN_FALL_TICKS) {
      const sinceBlast = sinceFirst % SCREECH_EVERY_TICKS;
      if (sinceBlast === 0 && sinceFirst <= lastBlast) this.blast(fight);
      this.sinceBlast =
        sinceFirst <= lastBlast + SCREECH_REACH_TICKS && sinceBlast <= SCREECH_REACH_TICKS ? sinceBlast : null;
      if (sinceBlast === SCREECH_HIT_TICKS) this.land(fight.ctx);
      if (sinceBlast === SCREECH_HIT_TICKS + COLUMN_FALL_TICKS) this.dropBroken(fight.ctx);
    }
    if (sinceFirst % SCREECH_EVERY_TICKS === SCREECH_BREATH_TICKS) {
      // Her next breath, and after the last blast the cast that ends it.
      const last = sinceFirst > lastBlast;
      emitEncounterVisual(fight.ctx.tickEvents, {
        animations: [{ actorId: fight.boss.id, clipId: last ? 'bind' : 'screech', delayCycles: 0 }],
        projectiles: [],
        graphics: [],
      });
    }
    return sinceFirst >= lastBlast + SCREECH_END_TICKS;
  }

  charge(age: number) {
    // Empty a tick before the first blast; the later ones show none (recorded).
    return { remaining: SCREECH_FIRST_TICKS - 1 - age, total: SCREECH_FIRST_TICKS - 1 };
  }

  private blast({ ctx, boss }: SpecialFight): void {
    const sheltered = ([x, y]: Coordinate) =>
      this.columns.some(({ tile: [cx, cy] }) => x >= cx && x <= cx + 1 && y >= cy && y <= cy + 3);
    emitWhispererAudio(ctx.tickEvents, 'screechBlast');
    emitEncounterVisual(ctx.tickEvents, {
      animations: [{ actorId: boss.id, clipId: 'screechBlast', delayCycles: 0 }],
      projectiles: [],
      graphics: [
        { spotAnimId: SPECIAL_SPOTANIMS.screech, target: actorVisualTarget(boss), delayCycles: 0, height: 125 },
        ...waveTiles(boss.position)
          .filter(({ tile }) => !sheltered(tile))
          .map(({ tile, steps }) => ({
            spotAnimId: SPECIAL_SPOTANIMS.screechWave,
            target: { kind: 'tile' as const, position: tile },
            delayCycles: 5 + 3 * Math.max(0, steps - 2),
            height: 0,
          })),
      ],
    });
  }

  /**
   * The blast takes the column the player is behind as it leaves, wherever they go next. A player not behind one yet has until it reaches them (recorded, twice); then it hits them there and then.
   */
  afterPlayer({ ctx, boss, damages }: SpecialFight): boolean {
    if (this.sinceBlast === null) return false;
    this.cover ??= this.columns.find(({ tile }) => isBehindColumn(ctx.playerPos, tile))?.id ?? null;
    if (this.sinceBlast < SCREECH_REACH_TICKS) return false;
    this.sinceBlast = null;
    const covering = this.columns.find(({ id }) => id === this.cover);
    if (!covering) {
      damages.push({ source: SCREECH_SOURCE, attackType: 'typeless', baseDamage: SCREECH_DAMAGE });
      return false;
    }
    emitEncounterVisual(ctx.tickEvents, {
      animations: [],
      projectiles: [
        {
          spotAnimId: SPECIAL_SPOTANIMS.screechColumn,
          sourcePosition: npcProjectileSource(boss),
          target: { kind: 'tile', position: covering.tile },
          startDelayCycles: 0,
          endDelayCycles: 40,
          slope: 127,
          startOffset: 128,
          startHeight: 400,
          endHeight: 40,
        },
      ],
      graphics: [],
    });
    return false;
  }

  /** The columns lose their hitpoints, the covering one all of them. */
  private land(ctx: SpecialFight['ctx']): void {
    for (const column of this.columns) {
      const lost = column.id === this.cover ? column.hp : Math.min(column.hp, COLUMN_BLAST_DAMAGE);
      column.hp -= lost;
      if (column.hp === 0) this.broken.push(column.id);
      const actor = ctx.world.getNpc(column.id);
      if (actor) actor.vitals = { ...actor.vitals, hp: column.hp };
      // Seen in both realms (Wiki, "The Whisperer - screech dodging").
      ctx.tickEvents.emit({ type: 'hitsplat_spawned', targetId: column.id, amount: lost, hitsplatType: 'damage' });
    }
    this.columns = this.columns.filter(({ hp }) => hp > 0);
    this.cover = null;
  }

  onRealmChange(shadowRealm: boolean, ctx: RealmChangeContext): void {
    for (const { id } of this.columns) {
      const actor = ctx.world.getNpc(id);
      if (actor) showColumn(actor, shadowRealm);
    }
  }

  private dropBroken(ctx: Pick<EncounterContext, 'despawnNpc'>): void {
    for (const id of this.broken) ctx.despawnNpc(id);
    this.broken = [];
  }

  clear(ctx: Pick<EncounterContext, 'despawnNpc'>): void {
    this.dropBroken(ctx);
    for (const { id } of this.columns) ctx.despawnNpc(id);
    this.columns = [];
  }

  blockers(): readonly Coordinate[] {
    return this.columns.map(({ tile }) => tile);
  }
}
