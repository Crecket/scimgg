import type { NpcActor } from '../../core/actors/NpcActor';
import type { ActorId, NpcFormulaStats } from '../../core/actors/types';
import { resolveAttackRequest } from '../../core/combat/npcAttackRequest';
import { applyNpcHealing } from '../../core/combat/npcHealing';
import { chebyshevDistance } from '../../core/coordinates';
import type { EncounterContext, EncounterPartyMember } from '../../core/encounters/types';
import { PLAYER_ACTOR_ID } from '../../core/players/playerIds';
import type { Coordinate } from '../../types/simulation';
import {
  awayFrom,
  bandTiles,
  bridgeTiles,
  centerOf,
  islandTiles,
  isUnder,
  neighbours,
  type OcellusQuadrant,
  octantToward,
  QUADRANT_STANDS,
  QUADRANTS,
  sameTile,
} from './arena';
import {
  OCELLUS_BOMB_HP,
  OCELLUS_BOMB_KINDS,
  OCELLUS_BOMB_NPC_IDS,
  OCELLUS_DEFENCE_FLOORS,
  OCELLUS_EXPOSED_DEFENCE,
  OCELLUS_NPC_IDS,
  OCELLUS_P3_STATS,
  OCELLUS_SPOTS,
  type OcellusBombKind,
} from './constants';
import type { OcellusFight } from './fight';

const APPEARS = 6;
const FIRST_ATTACK = 10;
const STANDARD_TICKS = 3;
const SWEEP_TICKS = 4;
const STANDARDS_A_SWEEP = 2;
const SWEEPS_A_SPECIAL = 2;
const MELEE_MAX = 30;
/** What Protect from Melee lets through of a standard attack. */
const MELEE_PRAYED = 0.25;
const VOID_SHOT = [11, 29] as const;
const SWEEP = [22, 28] as const;
const SPIN = { hit: [14, 27], failed: [14, 30], first: 5, every: 3, rubble: 3, next: 9 } as const;
const RUBBLE = { after: 5, damage: [14, 20], lasts: 21, debris: [6, 7] } as const;
const UNTETHER = {
  float: 2,
  hits: [10, 14, 18, 22],
  cast: 4,
  damage: [12, 28],
  mark: 18,
  glow: 25,
  ground: 29,
  slam: 30,
  next: 37,
} as const;
const UNTETHER_GROUND = [34, 40] as const;
const UNTETHER_SLAM = [35, 41] as const;
const INSOLENCE = { swings: [2, 7, 12], after: 3, damage: [35, 45], lasts: 16, cracks: [6, 7], next: 20 } as const;
const OBLITERATE = { hold: 2, destroyed: 11, appears: 17, end: 18, next: 21, damage: 150 } as const;
const PHASES_AT = [0.75, 0.5, 0.25] as const;
const BOMBS = { fuse: 30, first: 84, later: [3, 51, 108], every: 48, away: [2, 5] } as const;
const SIPHON = { every: 4, heals: [12, 14] } as const;
const AFTER_SPIN = ['Await... the void...', 'Your panic... is futile...', 'The void... will take you...'] as const;
const DEBRIS_LOC_ID = 62702;
const CRACKS_LOC_ID = 62703;

const EXPOSED: NpcFormulaStats = {
  ...OCELLUS_P3_STATS,
  defensive: {
    ...OCELLUS_P3_STATS.defensive,
    rangedLight: OCELLUS_EXPOSED_DEFENCE,
    rangedStandard: OCELLUS_EXPOSED_DEFENCE,
    rangedHeavy: OCELLUS_EXPOSED_DEFENCE,
    magic: OCELLUS_EXPOSED_DEFENCE,
  },
};

type Special = 'spin' | 'untether' | 'insolence';

export interface VoidBomb {
  readonly id: ActorId;
  readonly kind: OcellusBombKind;
  readonly spawnTick: number;
}

/** The quadrants: one falls at each quarter of his health, and he turns to another player for each. */
export class PhaseThree {
  private quadrant: OcellusQuadrant = 'sw';
  private next = Number.POSITIVE_INFINITY;
  /** The first tick his health may end the quadrant. */
  private free = Number.POSITIVE_INFINITY;
  private standards = 0;
  private sweeps = 0;
  private specials = 0;
  private lastOther: 'untether' | 'insolence' = 'insolence';
  private destroyed = 0;
  private turns = 0;
  /** He is destroying a quadrant, and takes half damage until he is back. */
  halved = false;
  meleeImmune = false;
  /** Out of reach of the bonus for standing opposite the tank. */
  floating = false;
  private bombKinds: readonly OcellusBombKind[];
  private bombTick = Number.POSITIVE_INFINITY;
  private bombWaves: number[] = [];
  private bombCount = 0;
  bombs: VoidBomb[] = [];
  /** The spin's explosions still to come, and whether each player had an overhead up the tick before. */
  private explosions: number[] = [];
  private readonly prayedEarly = new Set<ActorId>();

  constructor(
    private readonly fight: OcellusFight,
    private readonly onEnd: (tick: number, quadrant: OcellusQuadrant) => void,
  ) {
    this.bombKinds = fight.shuffled(OCELLUS_BOMB_KINDS);
  }

  open(ctx: EncounterContext, boss: NpcActor): void {
    const { fight } = this;
    const start = ctx.tick;
    fight.cancel();
    fight.setForm(boss, OCELLUS_NPC_IDS.p3, OCELLUS_P3_STATS, OCELLUS_DEFENCE_FLOORS.p3);
    fight.clip(ctx, 'thirdForm');
    fight.at(start + 1, (next) => {
      this.setIslands(QUADRANTS);
      fight.keepOnFloor(next);
    });
    fight.at(start + APPEARS, (next, him) => this.appear(next, him, start + FIRST_ATTACK, QUADRANTS));
    this.bombTick = start + APPEARS + BOMBS.first;
  }

  get sweepTick(): number | undefined {
    if (this.sweeps >= SWEEPS_A_SPECIAL || !Number.isFinite(this.next)) return undefined;
    return this.next + (STANDARDS_A_SWEEP - this.standards) * STANDARD_TICKS;
  }
  get sweepCount(): number {
    return this.sweeps;
  }
  get stand(): OcellusQuadrant {
    return this.quadrant;
  }
  /** Phase 4 is fought here, with bombs of its own. */
  takeLast(quadrant: OcellusQuadrant): void {
    this.quadrant = quadrant;
    this.bombTick = Number.POSITIVE_INFINITY;
  }

  turn(ctx: EncounterContext, boss: NpcActor): void {
    if (ctx.tick >= this.free && boss.vitals.hp <= PHASES_AT[this.destroyed] * boss.vitals.maxHp) {
      this.obliterate(ctx);
      return;
    }
    this.advanceBombs(ctx, boss);
    // Inferred: a dead tank's turn passes to whoever is left.
    this.fight.tankId = this.fight.tank(ctx)?.id ?? this.fight.tankId;
    if (ctx.tick < this.next) return;
    if (this.sweeps >= SWEEPS_A_SPECIAL) this.special(ctx, boss);
    else if (this.standards >= STANDARDS_A_SWEEP) this.sweep(ctx, boss);
    else this.standard(ctx, boss);
  }

  /** What each explosion of the spin did, by the prayers held now and a tick ago. */
  explode(ctx: EncounterContext): void {
    const { fight } = this;
    for (const { id, actor, setProtectionPrayer } of fight.standing(ctx)) {
      if (this.explosions.includes(ctx.tick + 1)) {
        if (actor.activePrayer === null) this.prayedEarly.delete(id);
        else this.prayedEarly.add(id);
      }
      if (!this.explosions.includes(ctx.tick)) continue;
      if (this.prayedEarly.has(id)) {
        setProtectionPrayer(null);
        if (id === PLAYER_ACTOR_ID) {
          fight.tell(ctx, 'Ocellus disrupts your concentration, severing your prayer!');
        }
        fight.hurt(id, 'Void Spin', 'typeless', SPIN.failed);
      } else {
        fight.hurt(id, 'Void Spin', 'melee', SPIN.hit);
      }
    }
    this.explosions = this.explosions.filter((tick) => tick > ctx.tick);
  }

  private setIslands(open: readonly OcellusQuadrant[]): void {
    const bridges = open.flatMap((a, i) => open.slice(i + 1).flatMap((b) => bridgeTiles(a, b)));
    this.fight.setFloor([...open.flatMap(islandTiles), ...bridges], open);
  }

  private appear(ctx: EncounterContext, boss: NpcActor, firstAttack: number, among: readonly OcellusQuadrant[]): void {
    const { fight } = this;
    this.quadrant = fight.crowdedQuadrant(ctx, among);
    fight.place(boss, QUADRANT_STANDS[this.quadrant]);
    delete boss.untargetable;
    this.halved = false;
    this.standards = 0;
    this.sweeps = 0;
    this.specials = 0;
    this.lastOther = 'untether';
    if (this.destroyed === 0) this.lastOther = 'insolence';
    this.next = firstAttack;
    this.free = firstAttack;
    // The first partner takes the first quadrant, and each after it goes to the next player.
    const order = [...ctx.party.slice(1), ctx.party[0]];
    const tank = order[this.turns % order.length];
    this.turns += 1;
    fight.tankId = tank.id;
    if (ctx.party.length > 1) {
      ctx.tickEvents.emit({
        type: 'game_message',
        kind: 'game',
        segments: [{ text: tank.id === PLAYER_ACTOR_ID ? 'Ocellus turns to you.' : `Ocellus turns to ${tank.name}.` }],
      });
    }
    fight.face(boss, tank.actor.position);
  }

  private standard(ctx: EncounterContext, boss: NpcActor): void {
    const { fight } = this;
    const tank = fight.tank(ctx);
    if (!tank) return;
    fight.face(boss, tank.position);
    boss.combat.lastAttackTick = ctx.tick;
    if (isBeside(tank.position, boss.position)) {
      fight.clip(ctx, 'melee');
      const request = resolveAttackRequest({
        attacker: boss,
        target: tank.actor,
        plan: {
          formulaStyle: 'melee_slash',
          damageType: 'melee',
          attackKind: 'melee_slash',
          impactDelayTicks: 0,
          maxHit: MELEE_MAX,
          sourceDeathPolicy: 'persist',
        },
        random: tank.rollCombat,
      });
      if (request) fight.attack({ ...request, prayerReduction: { type: 'reduce', value: MELEE_PRAYED } });
    } else {
      fight.clip(ctx, 'voidShot');
      fight.onHim(ctx, OCELLUS_SPOTS.voidCast);
      fight.throwAt(ctx, boss, tank, {
        spotAnimId: OCELLUS_SPOTS.voidShot,
        start: 30,
        end: 60,
        startHeight: 435,
        slope: 16,
      });
      fight.attack({
        attackerId: boss.id,
        targetId: tank.id,
        style: 'magic',
        attackKind: 'magic_shadow',
        rolledDamage: [...VOID_SHOT],
        accuracySucceeded: true,
        impactDelayTicks: 2,
        sourceDeathPolicy: 'persist',
      });
    }
    this.standards += 1;
    this.next = ctx.tick + STANDARD_TICKS;
    this.free = ctx.tick + 2;
  }

  private sweep(ctx: EncounterContext, boss: NpcActor): void {
    const { fight } = this;
    const tank = fight.tank(ctx);
    if (!tank) return;
    fight.face(boss, tank.position);
    fight.clip(ctx, 'sweep');
    const tiles = this.band(boss, tank);
    fight.onTiles(ctx, OCELLUS_SPOTS.sweep, tiles, 15);
    fight.dangers.push({ source: 'Ocellus sweep', tick: ctx.tick + 1, tiles, damage: SWEEP, attackType: 'typeless' });
    this.standards = 0;
    this.sweeps += 1;
    this.next = ctx.tick + SWEEP_TICKS;
    this.free = ctx.tick + 2;
  }

  private band(boss: NpcActor, { position }: EncounterPartyMember): readonly Coordinate[] {
    const center = centerOf(boss.position);
    const way: Coordinate = sameTile(center, position) ? [0, -1] : octantToward(center, position);
    return bandTiles(islandTiles(this.quadrant), boss.position, way);
  }

  private special(ctx: EncounterContext, boss: NpcActor): void {
    let special: Special = 'spin';
    if (this.specials % 2 === 1) {
      special = this.lastOther === 'untether' ? 'insolence' : 'untether';
      this.lastOther = special;
    }
    this.specials += 1;
    this.sweeps = 0;
    this.standards = 0;
    if (special === 'spin') this.spin(ctx, boss);
    else if (special === 'untether') this.untether(ctx);
    else this.insolence(ctx);
    this.free = this.next;
  }

  private spin(ctx: EncounterContext, boss: NpcActor): void {
    const { fight } = this;
    const start = ctx.tick;
    const count = 1 + this.destroyed;
    fight.clip(ctx, 'spin');
    fight.onHim(ctx, OCELLUS_SPOTS.spin);
    this.addHit(start + 1, 'Void Spin', 'melee', SPIN.hit);
    for (let i = 0; i < count; i++) {
      const tick = start + SPIN.first + i * SPIN.every;
      this.explosions.push(tick);
      fight.prayers.push({ tick: tick - 1, style: null }, { tick, style: 'melee' });
      fight.at(tick - 2, (next) => {
        fight.clip(next, 'spinPulse');
        fight.onHim(next, OCELLUS_SPOTS.spinCharge);
      });
      fight.at(tick - 1, (next) => fight.onHim(next, OCELLUS_SPOTS.spinBurst, 20));
    }
    const drops = this.destroyed === 0 ? [SPIN.rubble] : [SPIN.rubble, 2 * SPIN.rubble];
    for (const after of drops) fight.at(start + after, (next) => this.dropRubble(next));
    this.next = start + SPIN.next + SPIN.every * this.destroyed;
    fight.at(this.next - 1, (next) => fight.clip(next, 'spinEnd'));
    if (this.specials === 1) {
      const line = AFTER_SPIN[Math.min(this.destroyed, AFTER_SPIN.length - 1)];
      fight.at(this.next - 1, (next) => fight.say(next, line));
    }
    fight.face(boss, fight.tank(ctx)?.position ?? centerOf(boss.position));
  }

  private dropRubble(ctx: EncounterContext): void {
    const { fight } = this;
    const tiles = fight.standing(ctx).map(({ position }): Coordinate => [...position]);
    const lands = ctx.tick + RUBBLE.after;
    fight.onTiles(ctx, OCELLUS_SPOTS.rubble, tiles);
    fight.dangers.push({ source: 'Rubble', tick: lands, tiles, damage: RUBBLE.damage, attackType: 'typeless' });
    fight.ground.push({
      source: 'Debris',
      tiles,
      span: [lands + 1, lands + 1 + RUBBLE.lasts],
      damage: RUBBLE.debris,
      locId: DEBRIS_LOC_ID,
    });
  }

  private untether(ctx: EncounterContext): void {
    const { fight } = this;
    const start = ctx.tick;
    fight.say(ctx, 'Untether...');
    fight.clip(ctx, 'untether');
    fight.at(start + UNTETHER.float, (next, him) => {
      this.meleeImmune = true;
      this.floating = true;
      him.formulaStats = structuredClone(EXPOSED);
      fight.clip(next, 'untetherFloat');
    });
    for (const after of UNTETHER.hits) {
      fight.at(start + after - UNTETHER.cast, (next) => {
        fight.onHim(next, OCELLUS_SPOTS.untetherCast);
        fight.onHim(next, OCELLUS_SPOTS.untetherCastWith);
      });
      this.addHit(start + after, 'Untether', 'magic', UNTETHER.damage);
    }
    const under = this.standTiles();
    const around = islandTiles(this.quadrant).filter((tile) => !isUnder(tile, QUADRANT_STANDS[this.quadrant]));
    fight.at(start + UNTETHER.mark, (next) => {
      fight.onTiles(next, OCELLUS_SPOTS.untetherMark, under);
      fight.dangers.push(
        {
          source: 'Untether',
          tick: start + UNTETHER.ground,
          tiles: around,
          damage: UNTETHER_GROUND,
          attackType: 'typeless',
        },
        {
          source: 'Untether',
          tick: start + UNTETHER.slam,
          tiles: under,
          damage: UNTETHER_SLAM,
          attackType: 'typeless',
        },
      );
    });
    fight.at(start + UNTETHER.glow, (next) => fight.onTiles(next, OCELLUS_SPOTS.untetherGlow, around));
    fight.at(start + UNTETHER.ground, (next, him) => {
      this.meleeImmune = false;
      this.floating = false;
      him.formulaStats = structuredClone(OCELLUS_P3_STATS);
      fight.clip(next, 'untetherSlam');
    });
    this.next = start + UNTETHER.next;
  }

  private standTiles(): readonly Coordinate[] {
    const stand = QUADRANT_STANDS[this.quadrant];
    return islandTiles(this.quadrant).filter((tile) => isUnder(tile, stand));
  }

  private insolence(ctx: EncounterContext): void {
    const { fight } = this;
    const start = ctx.tick;
    fight.say(ctx, 'Insolence...');
    INSOLENCE.swings.forEach((after, i) => {
      fight.at(start + after, (next, him) => {
        // In turn, from the tank on.
        const standing = fight.standing(next);
        const tank = Math.max(
          0,
          standing.findIndex(({ id }) => id === fight.tankId),
        );
        const target = standing[(tank + i) % standing.length];
        if (!target) return;
        fight.face(him, target.position);
        fight.clip(next, 'insolence');
        const tiles = this.band(him, target);
        const lands = next.tick + INSOLENCE.after;
        fight.onTiles(next, OCELLUS_SPOTS.insolence, tiles);
        fight.dangers.push({
          source: 'Insolence',
          tick: lands,
          tiles,
          damage: INSOLENCE.damage,
          attackType: 'typeless',
        });
        fight.ground.push({
          source: 'Insolence',
          tiles,
          span: [lands + 1, lands + 1 + INSOLENCE.lasts],
          damage: INSOLENCE.cracks,
          locId: CRACKS_LOC_ID,
        });
      });
    });
    this.next = start + INSOLENCE.next;
  }

  /** A hit on everyone that only a prayer answers. */
  private addHit(
    tick: number,
    source: 'Void Spin' | 'Untether',
    style: 'melee' | 'magic',
    damage: readonly [number, number],
  ): void {
    this.fight.prayers.push({ tick, style });
    this.fight.at(tick - 1, () => {
      this.fight.dangers.push({ source, tick, tiles: this.fight.tiles, damage, attackType: style });
    });
  }

  private obliterate(ctx: EncounterContext): void {
    const { fight } = this;
    const start = ctx.tick;
    const doomed = this.quadrant;
    fight.cancel();
    this.explosions = [];
    this.meleeImmune = false;
    this.floating = false;
    this.halved = true;
    this.next = Number.POSITIVE_INFINITY;
    this.free = Number.POSITIVE_INFINITY;
    this.bombTick = Number.POSITIVE_INFINITY;
    this.bombWaves = [];
    this.destroyed += 1;
    const last = this.destroyed === PHASES_AT.length;
    fight.clip(ctx, 'obliterate');
    fight.onHim(ctx, OCELLUS_SPOTS.obliterate);
    fight.say(ctx, last ? 'Run... It matters not...' : 'Obliteration...');
    fight.dangers.push({
      source: 'Quadrant destroyed',
      tick: start + OBLITERATE.destroyed,
      tiles: islandTiles(doomed),
      damage: [OBLITERATE.damage, OBLITERATE.damage],
      attackType: 'typeless',
    });
    fight.at(start + OBLITERATE.hold, (next, him) => {
      him.formulaStats = structuredClone(OCELLUS_P3_STATS);
      fight.clip(next, 'obliterateHold');
    });
    const left = fight.open.filter((quadrant) => quadrant !== doomed);
    fight.at(start + OBLITERATE.destroyed, (next, him) => {
      fight.clip(next, 'destroy');
      fight.onHim(next, OCELLUS_SPOTS.destroy);
      fight.say(next, 'This end... comes...');
      him.untargetable = true;
      this.clearBombs(next);
      fight.ground = [];
      this.setIslands(left);
      fight.keepOnFloor(next);
    });
    const among = neighbours(doomed).filter((quadrant) => left.includes(quadrant));
    fight.at(start + OBLITERATE.appears, (next, him) => {
      this.appear(next, him, start + OBLITERATE.next, among);
      if (last) this.next = Number.POSITIVE_INFINITY;
      if (last) this.free = Number.POSITIVE_INFINITY;
      const [first, ...rest] = BOMBS.later;
      this.bombTick = next.tick + first;
      this.bombWaves = rest.map((after) => next.tick + after);
    });
    if (last) {
      fight.at(start + OBLITERATE.end, (next) => {
        fight.say(next, 'End...');
        this.bombTick = Number.POSITIVE_INFINITY;
        this.onEnd(next.tick, this.quadrant);
      });
    }
  }

  get bombKind(): OcellusBombKind {
    return this.bombKinds[this.destroyed % this.bombKinds.length];
  }

  /** Policy: one for each player. */
  spawnBombs(ctx: EncounterContext, boss: NpcActor, kind: OcellusBombKind, count: number): void {
    const { fight } = this;
    const [near, far] = BOMBS.away;
    const free = islandTiles(this.quadrant).filter((tile) => {
      const away = awayFrom(tile, boss.position);
      return away >= near && away <= far && !fight.standing(ctx).some(({ position }) => sameTile(position, tile));
    });
    for (const tile of fight.shuffled(free).slice(0, count)) {
      this.bombCount += 1;
      const id = `ocellus_bomb_${this.bombCount}`;
      this.bombs.push({ id, kind, spawnTick: ctx.tick });
      ctx.spawnNpc(createBomb(id, kind, tile, ctx.tick));
    }
  }

  advanceBombs(ctx: EncounterContext, boss: NpcActor): void {
    if (ctx.tick === this.bombTick) {
      this.spawnBombs(ctx, boss, this.bombKind, ctx.party.length);
      this.bombTick = this.bombWaves.shift() ?? ctx.tick + BOMBS.every;
    }
    this.bombs = this.bombs.filter(({ id, kind, spawnTick }) => {
      const bomb = ctx.world.getNpc(id);
      if (!bomb?.alive) return false;
      const age = ctx.tick - spawnTick;
      if (age >= BOMBS.fuse) {
        const damage = bomb.vitals.hp;
        for (const member of this.fight.standing(ctx)) {
          this.fight.hurt(member.id, 'Void bomb', 'typeless', [damage, damage]);
        }
        ctx.despawnNpc(id);
        return false;
      }
      if (kind === 'siphon' && age > 0 && age % SIPHON.every === 0) {
        applyNpcHealing(boss, this.fight.roll(SIPHON.heals), ctx.tickEvents);
      }
      return true;
    });
  }

  clearBombs(ctx: Pick<EncounterContext, 'world' | 'despawnNpc'>): void {
    for (const { id } of this.bombs) if (ctx.world.getNpc(id)) ctx.despawnNpc(id);
    this.bombs = [];
  }
}

function isBeside([x, y]: Coordinate, stand: Coordinate): boolean {
  if (awayFrom([x, y], stand) !== 1) return false;
  const [centerX, centerY] = centerOf(stand);
  return (
    chebyshevDistance([x, y], [centerX, centerY]) === 2 && Math.min(Math.abs(x - centerX), Math.abs(y - centerY)) < 2
  );
}

function createBomb(id: ActorId, kind: OcellusBombKind, tile: Coordinate, tick: number): NpcActor {
  return {
    id,
    npcTypeId: OCELLUS_BOMB_NPC_IDS[kind],
    archetypeId: 'Void bomb',
    kind: 'npc',
    role: 'minion',
    size: 1,
    position: [...tile],
    previousPosition: [...tile],
    alive: true,
    facing: 0,
    history: new Map(),
    spawnTick: tick,
    vitals: { hp: OCELLUS_BOMB_HP, maxHp: OCELLUS_BOMB_HP },
    // https://oldschool.runescape.wiki/w/Void_Siphon?oldid=15420155
    formulaStats: {
      poisonResistance: 100,
      freezeResistance: 100,
      levels: { attack: 1, strength: 1, defence: 175, ranged: 1, magic: 300 },
      offensive: { atk: 0, str: 0, ranged: 0, rangedStr: 0, magic: 0, magicStr: 0 },
      defensive: { stab: 50, slash: 50, crush: 50, rangedLight: 0, rangedStandard: 0, rangedHeavy: 0, magic: 0 },
    },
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
