import type { NpcActor } from '../../core/actors/NpcActor';
import type { ActorId } from '../../core/actors/types';
import { resolveAttackRequest } from '../../core/combat/npcAttackRequest';
import { applyNpcHealing } from '../../core/combat/npcHealing';
import { chebyshevDistance } from '../../core/coordinates';
import type { EncounterContext } from '../../core/encounters/types';
import type { Coordinate } from '../../types/simulation';
import {
  awayFrom,
  centerOf,
  isFloor,
  type OcellusQuadrant,
  octantToward,
  QUADRANT_STANDS,
  QUADRANTS,
  sameTile,
} from './arena';
import {
  OCELLUS_CENTER_TILE,
  OCELLUS_CRACK_SPOTS,
  OCELLUS_HEAD_ICONS,
  OCELLUS_LEAD_IN_TICKS,
  OCELLUS_P1_HP,
  OCELLUS_SPOTS,
} from './constants';
import type { OcellusFight } from './fight';

const TRAVEL_AFTER_LINE = 4;
const ATTACK_TICKS = 5;
const ATTACK_MAX = 36;
const FIRST_IS_MAGIC = 19 / 25;
const SAME_STYLE_AGAIN = 163 / 216;
const QUADRANT = { cracks: 7, every: 2, strike: 5, length: 8, slam: 18, travel: 21, lineOn: 5 } as const;
const MIDDLE_ROUND = { count: 4, ticks: 8, strikes: [4, 6], length: 6 } as const;
const RELEASE = { line: 8, blast: 10, prayer: 11, travel: 17 } as const;
const BLOCK_DAMAGE = [3, 5] as const;
const CHARGE_HEAL = [3, 5] as const;
const MISS_HEAL = 4;
const SLAM_DAMAGE = [25, 35] as const;
const SLAM_REACH = 2;
const RELEASE_DAMAGE = [17, 19] as const;
/** Inferred: how many of the middle's eight cracks may be missed before he releases more. */
const RELEASES = [
  { missed: 2, hits: 1, line: 'Death... awaits...' },
  { missed: 5, hits: 4, line: 'Eradicate...' },
  { missed: 8, hits: 8, line: 'Embrace... annihilation...' },
] as const;
const LINES = ['You... fail...', 'Pointless...', 'Unworthy...'] as const;
const THRESHOLDS = [2 / 3, 1 / 4] as const;
const WAYS: readonly Coordinate[] = [
  [0, 1],
  [1, 1],
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, -1],
  [-1, 0],
  [-1, 1],
];

/** The shield: a tour of the quadrants, and the middle of the room at two thirds and a quarter. */
export class PhaseOne {
  private readonly tour: readonly OcellusQuadrant[];
  private leg = 0;
  private nextShot = 0;
  private style: 'magic' | 'ranged' | null = null;
  private thresholds = 0;
  private missedInMiddle = 0;
  private broken = false;
  private inMiddle = false;
  praysMelee = false;
  /** Each player's healing charges, spent on their next attack. */
  readonly charges = new Map<ActorId, number>();

  constructor(
    private readonly fight: OcellusFight,
    private readonly onShieldBroken: (tick: number) => void,
  ) {
    this.tour = fight.shuffled(QUADRANTS);
  }

  open(tick: number): void {
    this.fight.at(tick + OCELLUS_LEAD_IN_TICKS, (ctx) => {
      this.fight.say(ctx, 'Now... ascension...');
      this.fight.at(ctx.tick + TRAVEL_AFTER_LINE, (next, boss) => this.travel(next, boss));
    });
  }

  /** On his turn, before what was due on it. */
  turn(ctx: EncounterContext, boss: NpcActor): void {
    if (this.broken || this.fight.walkTo === null) return;
    if (boss.vitals.hp <= THRESHOLDS[this.thresholds] * OCELLUS_P1_HP) {
      this.thresholds += 1;
      this.toMiddle(ctx, boss, (tick) => this.middle(tick));
    } else if (sameTile(boss.position, this.fight.walkTo)) {
      this.gather(ctx, boss);
    } else if (ctx.tick >= this.nextShot) {
      this.shoot(ctx, boss);
      this.nextShot = ctx.tick + ATTACK_TICKS;
    }
  }

  /** His shield is gone: whatever he was doing ends. */
  breakShield(ctx: EncounterContext, boss: NpcActor): void {
    if (this.broken) return;
    this.broken = true;
    const { fight } = this;
    fight.cancel();
    boss.untargetable = true;
    delete boss.headIcon;
    this.praysMelee = false;
    fight.say(ctx, 'You... will disappear...');
    const breaks = (tick: number) =>
      fight.at(tick, (next) => {
        fight.clip(next, 'shieldBreak');
        this.onShieldBroken(next.tick);
      });
    if (this.inMiddle) breaks(ctx.tick + 3);
    else fight.at(ctx.tick + 2, (next, him) => this.toMiddle(next, him, (tick) => breaks(tick + 2)));
  }

  private travel(ctx: EncounterContext, boss: NpcActor): void {
    this.inMiddle = false;
    boss.headIcon = OCELLUS_HEAD_ICONS.protectMelee;
    this.praysMelee = true;
    this.fight.walkTo = QUADRANT_STANDS[this.tour[this.leg % this.tour.length]];
    this.leg += 1;
    this.fight.clip(ctx, 'travel');
    this.nextShot = ctx.tick + 1;
  }

  private shoot(ctx: EncounterContext, boss: NpcActor): void {
    const { fight } = this;
    this.style =
      this.style === null
        ? fight.random() < FIRST_IS_MAGIC
          ? 'magic'
          : 'ranged'
        : fight.random() < SAME_STYLE_AGAIN
          ? this.style
          : this.style === 'magic'
            ? 'ranged'
            : 'magic';
    const magic = this.style === 'magic';
    fight.onHim(ctx, magic ? OCELLUS_SPOTS.magicCast : OCELLUS_SPOTS.rangedCast);
    boss.combat.lastAttackTick = ctx.tick;
    for (const member of fight.standing(ctx)) {
      const near = chebyshevDistance(member.position, centerOf(boss.position)) <= 4;
      const end = near ? 95 : 125;
      fight.throwAt(ctx, boss, member, {
        spotAnimId: magic ? OCELLUS_SPOTS.magicShot : OCELLUS_SPOTS.rangedShot,
        start: 30,
        end,
        startHeight: 578,
        slope: 40,
      });
      fight.onActor(ctx, member.id, magic ? OCELLUS_SPOTS.magicImpact : OCELLUS_SPOTS.rangedImpact, end, 124);
      const request = resolveAttackRequest({
        attacker: boss,
        target: member.actor,
        plan: {
          formulaStyle: this.style,
          damageType: magic ? 'magic' : 'range',
          attackKind: magic ? 'magic_shadow' : 'range_shadow',
          impactDelayTicks: Math.floor(end / 30),
          // Policy: the colour shows only as it leaves, so the prayer counts as it lands.
          prayerCheckAt: 'impact',
          maxHit: ATTACK_MAX,
          sourceDeathPolicy: 'persist',
        },
        random: member.rollCombat,
      });
      if (request) fight.attack(request);
    }
  }

  private gather(ctx: EncounterContext, boss: NpcActor): void {
    const { fight } = this;
    const start = ctx.tick;
    fight.walkTo = null;
    delete boss.headIcon;
    this.praysMelee = false;
    fight.clip(ctx, 'gather');
    const ways = WAYS.map((way) => this.crack(boss.position, way, QUADRANT.length)).filter(
      (tiles) => tiles.length >= QUADRANT.length / 2,
    );
    let last: readonly Coordinate[] | null = null;
    for (let i = 0; i < QUADRANT.cracks; i++) {
      const tiles = fight.pick(ways.filter((way) => way !== last));
      last = tiles;
      this.addCrack(start + i * QUADRANT.every, QUADRANT.strike, tiles, 60);
    }
    fight.at(start + QUADRANT.lineOn + 5 * QUADRANT.every, (next) => fight.say(next, fight.pick(LINES)));
    this.addSlam(start + QUADRANT.slam, boss.position);
    fight.at(start + QUADRANT.travel, (next, him) => this.travel(next, him));
  }

  private toMiddle(ctx: EncounterContext, boss: NpcActor, then: (tick: number) => void): void {
    const { fight } = this;
    fight.cancel();
    fight.clip(ctx, 'teleportOut');
    fight.onHim(ctx, OCELLUS_SPOTS.teleportOut);
    delete boss.headIcon;
    this.praysMelee = false;
    fight.at(ctx.tick + 4, (next, him) => {
      this.inMiddle = true;
      fight.place(him, OCELLUS_CENTER_TILE);
      fight.clip(next, 'teleportIn');
      fight.onHim(next, OCELLUS_SPOTS.teleportIn);
      then(next.tick);
    });
  }

  private middle(tick: number): void {
    const { fight } = this;
    const first = tick + 4;
    this.missedInMiddle = 0;
    const facing = 2 * Math.floor(fight.random() * 4);
    for (let round = 0; round < MIDDLE_ROUND.count; round++) {
      const start = first + round * MIDDLE_ROUND.ticks;
      const way = WAYS[(facing + 2 * round) % WAYS.length];
      const corners = [WAYS[(facing + 2 * round + 7) % 8], WAYS[(facing + 2 * round + 1) % 8]];
      const [x, y] = centerOf(OCELLUS_CENTER_TILE);
      fight.at(start, (next, him) => {
        fight.face(him, [x + 4 * way[0], y + 4 * way[1]]);
        fight.clip(next, 'gather');
      });
      const ordered = fight.random() < 0.5 ? corners : corners.reverse();
      ordered.forEach((corner, i) => {
        const tiles = this.crack(OCELLUS_CENTER_TILE, corner, MIDDLE_ROUND.length);
        this.addCrack(start + 2 * i, MIDDLE_ROUND.strikes[i] - 2 * i, tiles, 0);
      });
      this.addSlam(start + MIDDLE_ROUND.strikes[1], OCELLUS_CENTER_TILE);
    }
    const lastRound = first + (MIDDLE_ROUND.count - 1) * MIDDLE_ROUND.ticks;
    fight.at(lastRound + RELEASE.line, (next) => {
      const release = RELEASES.find(({ missed }) => this.missedInMiddle <= missed) ?? RELEASES[2];
      fight.say(next, release.line);
      fight.at(lastRound + RELEASE.blast, (blast) => {
        fight.clip(blast, 'release');
        for (const { id } of fight.standing(blast)) fight.onActor(blast, id, OCELLUS_SPOTS.release, 39);
        for (let hit = 0; hit < release.hits; hit++) {
          fight.dangers.push({
            source: 'Ocellus release',
            tick: blast.tick + 1 + hit,
            tiles: fight.tiles,
            damage: RELEASE_DAMAGE,
            attackType: 'typeless',
          });
        }
      });
    });
    fight.at(lastRound + RELEASE.prayer, (_, him) => {
      him.headIcon = OCELLUS_HEAD_ICONS.protectMelee;
      this.praysMelee = true;
    });
    fight.at(lastRound + RELEASE.travel, (next, him) => this.travel(next, him));
  }

  /** The tiles of a crack from beside him outward, nearest first. */
  private crack(stand: Coordinate, [wayX, wayY]: Coordinate, length: number): readonly Coordinate[] {
    const [x, y] = centerOf(stand);
    return Array.from({ length }, (_, i): Coordinate => [x + wayX * (i + 2), y + wayY * (i + 2)]).filter(isFloor);
  }

  private addCrack(tick: number, strikesAfter: number, tiles: readonly Coordinate[], delayCycles: number): void {
    const { fight } = this;
    const [near] = tiles;
    const far = tiles[tiles.length - 1];
    const [flowX, flowY] = octantToward(far, near);
    const spots = OCELLUS_CRACK_SPOTS[`${flowX},${flowY}`];
    const strike = tick + strikesAfter;
    fight.at(tick, (ctx) => {
      fight.onTiles(ctx, spots[0], [far], delayCycles);
      fight.onTiles(ctx, spots[1], tiles.slice(0, -1), delayCycles);
      fight.dangers.push({
        source: 'Ocellus crack',
        tick: strike,
        tiles,
        damage: BLOCK_DAMAGE,
        attackType: 'typeless',
        block: true,
      });
    });
    fight.at(strike, (ctx, boss) => {
      fight.onTiles(ctx, spots[2], tiles);
      fight.onHim(ctx, OCELLUS_SPOTS.crackStrike);
      // The tiles held as the tick began, which the hit went by.
      const standing = fight.standing(ctx);
      const missed = standing.filter(({ position }) => !tiles.some((tile) => sameTile(tile, position)));
      for (const { id } of standing) {
        if (!missed.some((member) => member.id === id)) this.charges.set(id, (this.charges.get(id) ?? 0) + 1);
      }
      if (missed.length === standing.length) this.missedInMiddle += 1;
      applyNpcHealing(boss, MISS_HEAL * missed.length, ctx.tickEvents);
    });
  }

  private addSlam(tick: number, stand: Coordinate): void {
    const { fight } = this;
    const tiles = fight.tiles.filter((tile) => awayFrom(tile, stand) <= SLAM_REACH);
    fight.at(tick, (ctx) => {
      fight.clip(ctx, 'slam');
      fight.onHim(ctx, OCELLUS_SPOTS.slam);
      fight.onTiles(
        ctx,
        OCELLUS_SPOTS.slamRing,
        tiles.filter((tile) => awayFrom(tile, stand) > 0),
        30,
      );
    });
    // Known from the first crack on, which starts the same count every time.
    fight.dangers.push({ source: 'Ocellus slam', tick: tick + 1, tiles, damage: SLAM_DAMAGE, attackType: 'typeless' });
  }

  /** The hitpoints an attack by `id` brings back. */
  spendCharges(id: ActorId): number {
    const charges = this.charges.get(id) ?? 0;
    this.charges.delete(id);
    return Array.from({ length: charges }, () => this.fight.roll(CHARGE_HEAL)).reduce((sum, heal) => sum + heal, 0);
  }
}
