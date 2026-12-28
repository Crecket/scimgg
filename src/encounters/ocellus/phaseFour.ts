import type { NpcActor } from '../../core/actors/NpcActor';
import type { ActorId, NpcFormulaStats } from '../../core/actors/types';
import { applyNpcHealing } from '../../core/combat/npcHealing';
import { getPlayerEffectiveCombatParams } from '../../core/combat/weaponCombatData';
import { chebyshevDistance } from '../../core/coordinates';
import type { EncounterContext } from '../../core/encounters/types';
import { type Coordinate, PrayerType } from '../../types/simulation';
import { awayFrom, centerOf, islandTiles, type OcellusQuadrant, QUADRANT_STANDS, sameTile } from './arena';
import {
  OCELLUS_DEFENCE_FLOORS,
  OCELLUS_EXPOSED_DEFENCE,
  OCELLUS_HEAD_ICONS,
  OCELLUS_NPC_IDS,
  OCELLUS_P3_STATS,
  OCELLUS_P4_DEFENCE,
  OCELLUS_SPOTS,
} from './constants';
import type { OcellusFight } from './fight';
import type { PhaseThree } from './phaseThree';

const CYCLE_TICKS = 60;
const FIRST_CYCLE = 3;
/** Ticks into a cycle, for the half he deflects melee in and the half he deflects ranged in. */
const HALVES = [
  { from: 0, siphon: 3, chains: 6, blast: 24, soulSplitUntil: 30 },
  { from: 31, siphon: 34, chains: 37, blast: 52, soulSplitUntil: 59 },
] as const;
const RIFTS_AT = 59;
const MOST_RIFTS = 5;
const CRASHES = { after: 3, count: 6, every: 2, aimed: 2, damage: [14, 16] } as const;
const FRAGMENT = { away: 7, lasts: 19 } as const;
const BLAST = { lands: 5, prayed: [5, 10], unprayed: [40, 60] } as const;
/** Inferred from the debris and cracks of phase 3. */
const VOID_GROUND_DAMAGE = [6, 7] as const;
const BLASTS = {
  melee: { spot: OCELLUS_SPOTS.blastMelee, prayer: PrayerType.ProtectMelee },
  magic: { spot: OCELLUS_SPOTS.blastMagic, prayer: PrayerType.ProtectMagic },
  range: { spot: OCELLUS_SPOTS.blastRanged, prayer: PrayerType.ProtectRange },
} as const;
const STATS: NpcFormulaStats = {
  ...OCELLUS_P3_STATS,
  levels: { ...OCELLUS_P3_STATS.levels, defence: OCELLUS_P4_DEFENCE },
  defensive: {
    ...OCELLUS_P3_STATS.defensive,
    rangedLight: OCELLUS_EXPOSED_DEFENCE,
    rangedStandard: OCELLUS_EXPOSED_DEFENCE,
    rangedHeavy: OCELLUS_EXPOSED_DEFENCE,
    magic: OCELLUS_EXPOSED_DEFENCE,
  },
};

interface Fragment {
  readonly playerId: ActorId;
  readonly tile: Coordinate;
  readonly amount: number;
  readonly healsHimOn: number;
}

/** The enrage, on the last quadrant. */
export class PhaseFour {
  private aimed: { readonly tick: number; readonly tiles: ReadonlyMap<ActorId, Coordinate> } | null = null;
  private fragments: Fragment[] = [];
  private blasts: { readonly tick: number; readonly style: keyof typeof BLASTS }[] = [];
  /** The style he sends back, and what a hit in it costs. */
  deflects: 'melee' | 'range' | null = null;
  private quadrant: OcellusQuadrant = 'sw';

  constructor(
    private readonly fight: OcellusFight,
    /** Told who may attack again sooner. */
    private readonly onDodge: (ctx: EncounterContext, id: ActorId, ticks: number) => void,
  ) {}

  open(ctx: EncounterContext, boss: NpcActor, quadrant: OcellusQuadrant, bombs: PhaseThree): void {
    this.fight.cancel();
    this.fight.ground = [];
    const { fight } = this;
    this.quadrant = quadrant;
    bombs.takeLast(quadrant);
    fight.setForm(boss, OCELLUS_NPC_IDS.p3, STATS, OCELLUS_DEFENCE_FLOORS.p3);
    fight.place(boss, QUADRANT_STANDS[quadrant]);
    delete boss.untargetable;
    fight.setFloor(islandTiles(quadrant), [quadrant]);
    fight.keepOnFloor(ctx);
    this.addCycle(ctx.tick + FIRST_CYCLE, 0, bombs);
  }

  private addCycle(start: number, cycle: number, bombs: PhaseThree): void {
    const { fight } = this;
    HALVES.forEach((half, i) => {
      const melee = i === 0;
      fight.at(start + half.from, (ctx, boss) => {
        this.deflects = melee ? 'melee' : 'range';
        boss.headIcon = melee ? OCELLUS_HEAD_ICONS.deflectMelee : OCELLUS_HEAD_ICONS.deflectRanged;
        if (melee) fight.clip(ctx, 'float');
        else this.openVoid(ctx, boss, start + half.blast);
      });
      fight.at(start + half.siphon, (ctx, boss) => {
        fight.clip(ctx, melee ? 'hover' : 'siphon');
        fight.onHim(ctx, OCELLUS_SPOTS.siphonOnHim);
        this.siphon(ctx, boss, start + half.chains);
      });
      fight.at(start + half.chains, (ctx) => {
        for (const { id } of fight.standing(ctx)) fight.onActor(ctx, id, OCELLUS_SPOTS.chain);
      });
      for (let crash = 0; crash < CRASHES.count; crash++) {
        const tick = start + half.chains + CRASHES.after + crash * CRASHES.every;
        fight.at(start + half.siphon, () => fight.chains.push(tick));
        // The tiles held at the end of two ticks before, as this turn sees them.
        fight.at(tick - CRASHES.aimed + 1, (ctx) => {
          this.aimed = {
            tick,
            tiles: new Map(fight.standing(ctx).map(({ id, position }) => [id, [...position] as Coordinate])),
          };
        });
        fight.at(tick, (ctx) => fight.onTiles(ctx, OCELLUS_SPOTS.chainCrash, this.crashedOn));
      }
      if (melee) fight.at(start + half.blast - 3, (ctx) => fight.clip(ctx, 'land'));
      else fight.at(start + half.blast - 2, (ctx) => fight.clip(ctx, 'siphonEnd'));
      fight.at(start + half.blast, (ctx) => this.blast(ctx));
      fight.at(start + half.blast + 1, (_, boss) => {
        this.deflects = null;
        boss.headIcon = OCELLUS_HEAD_ICONS.soulSplit;
      });
      fight.at(start + half.soulSplitUntil, (_, boss) => {
        delete boss.headIcon;
      });
    });
    fight.at(start + RIFTS_AT, (ctx, boss) => bombs.spawnBombs(ctx, boss, 'rift', Math.min(MOST_RIFTS, 2 + cycle)));
    fight.at(start + CYCLE_TICKS - 1, () => this.addCycle(start + CYCLE_TICKS, cycle + 1, bombs));
  }

  private crashedOn: readonly Coordinate[] = [];

  /** The hits and pick-ups of the tiles held as the tick began. */
  resolve(ctx: EncounterContext, boss: NpcActor): void {
    const { fight } = this;
    if (this.aimed?.tick === ctx.tick) {
      const { tiles } = this.aimed;
      this.crashedOn = [...tiles.values()];
      for (const { id, actor, position } of fight.standing(ctx)) {
        const tile = tiles.get(id);
        if (this.crashedOn.some((crashed) => sameTile(crashed, position))) {
          fight.hurt(id, 'Void chain', 'typeless', CRASHES.damage);
        } else if (tile && chebyshevDistance(tile, position) === 1) {
          this.onDodge(ctx, id, Math.min(3, getPlayerEffectiveCombatParams(actor).attackSpeed - 2));
        }
      }
      this.aimed = null;
      fight.chains = fight.chains.filter((tick) => tick > ctx.tick);
    }
    this.fragments = this.fragments.filter((fragment) => {
      const { playerId, tile, amount, healsHimOn } = fragment;
      const owner = fight.standing(ctx).find(({ id }) => id === playerId);
      if (owner && sameTile(owner.position, tile)) {
        fight.healPlayer(ctx, playerId, amount);
        fight.onTiles(ctx, OCELLUS_SPOTS.fragmentTaken, [tile]);
        fight.onActor(ctx, playerId, OCELLUS_SPOTS.fragmentBack);
        return false;
      }
      if (ctx.tick < healsHimOn) return true;
      applyNpcHealing(boss, amount, ctx.tickEvents);
      fight.onTiles(ctx, OCELLUS_SPOTS.fragmentTaken, [tile]);
      return false;
    });
    fight.goals = this.fragments.map(({ tile, playerId }) => ({ tile, playerId }));
    this.blasts = this.blasts.filter(({ tick, style }) => {
      if (tick > ctx.tick) return true;
      for (const { id, actor } of fight.standing(ctx)) {
        const prayed = actor.activePrayer === BLASTS[style].prayer;
        const damage = fight.roll(prayed ? BLAST.prayed : BLAST.unprayed);
        fight.hurt(id, 'Void Blast', 'typeless', [damage, damage]);
        if (!prayed) applyNpcHealing(boss, damage, ctx.tickEvents);
      }
      return false;
    });
  }

  private siphon(ctx: EncounterContext, boss: NpcActor, pickUpFrom: number): void {
    const { fight } = this;
    const taken = fight.standing(ctx).map(({ id, actor }) => {
      const amount = Math.floor(actor.vitals.hp / 2);
      fight.hurt(id, 'Soul Siphon', 'typeless', [amount, amount]);
      fight.onActor(ctx, id, OCELLUS_SPOTS.siphoned);
      return { playerId: id, amount };
    });
    // Within reach of his ring while everything else is void.
    const ring = this.deflects === 'range';
    const tiles = islandTiles(this.quadrant).filter((tile) => {
      const away = awayFrom(tile, boss.position);
      return ring ? away === 1 : away >= 1;
    });
    fight.at(pickUpFrom, (next) => {
      for (const { playerId, amount } of taken) {
        const owner = fight.standing(next).find(({ id }) => id === playerId);
        if (!owner) continue;
        const tile = fight.farTile(tiles, owner.position, FRAGMENT.away);
        this.fragments.push({ playerId, tile, amount, healsHimOn: next.tick + FRAGMENT.lasts });
        fight.onTiles(next, OCELLUS_SPOTS.fragmentSpawn, [tile]);
      }
    });
    for (let tick = pickUpFrom + 1; tick < pickUpFrom + FRAGMENT.lasts; tick += 1) {
      fight.at(tick, (next) =>
        fight.onTiles(
          next,
          OCELLUS_SPOTS.fragment,
          this.fragments.map(({ tile }) => tile),
        ),
      );
    }
  }

  private openVoid(ctx: EncounterContext, boss: NpcActor, until: number): void {
    const { fight } = this;
    const middle = centerOf(boss.position);
    fight.onTiles(ctx, OCELLUS_SPOTS.outerVoidOpen, [middle]);
    for (let tick = ctx.tick + 1; tick < until; tick++) {
      fight.at(tick, (next) => fight.onTiles(next, OCELLUS_SPOTS.outerVoid, [middle]));
    }
    fight.at(until, (next) => fight.onTiles(next, OCELLUS_SPOTS.outerVoidClose, [middle]));
    fight.ground.push({
      source: 'Void ground',
      tiles: islandTiles(this.quadrant).filter((tile) => awayFrom(tile, boss.position) > 1),
      // Policy: three ticks to reach the ring.
      span: [ctx.tick + 3, until],
      damage: VOID_GROUND_DAMAGE,
    });
  }

  private blast(ctx: EncounterContext): void {
    const { fight } = this;
    const style = fight.pick(['melee', 'magic', 'range'] as const);
    const lands = ctx.tick + BLAST.lands;
    fight.clip(ctx, 'blast');
    fight.onHim(ctx, BLASTS[style].spot);
    this.blasts.push({ tick: lands, style });
    fight.prayers.push({ tick: lands, style });
  }

  /** He is dead: nothing more lands. */
  stop(): void {
    this.blasts = [];
    this.fragments = [];
    this.aimed = null;
  }
}
