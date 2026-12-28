import type { NpcActor } from '../../core/actors/NpcActor';
import type { ActorId, DamageType, NpcFormulaStats } from '../../core/actors/types';
import { getArenaAllowUnboundedFallback, setArenaConfig } from '../../core/constants';
import { chebyshevDistance, exactBearing } from '../../core/coordinates';
import type {
  EncounterContext,
  EncounterPartyMember,
  EnvironmentalDamage,
  NpcAttackRequest,
} from '../../core/encounters/types';
import { type EncounterVisualBatch, emitEncounterVisual } from '../../core/events/encounterVisual';
import type { TickEvents } from '../../core/events/TickEvents';
import { NPC_OVERHEAD_TEXT_CYCLES } from '../../core/events/types';
import { PLAYER_ACTOR_ID } from '../../core/players/playerIds';
import { withStatCurrent } from '../../core/statLevels';
import type { Coordinate } from '../../types/simulation';
import {
  arenaOf,
  centerOf,
  FLOOR,
  nearestTile,
  type OcellusQuadrant,
  QUADRANTS,
  quadrantOf,
  sameTile,
  tileKey,
} from './arena';
import { OCELLUS_ID, type OcellusClip, type OcellusSource } from './constants';
import type { OcellusDanger, OcellusObject, OcellusVisuals } from './snapshot';

type Act = (ctx: EncounterContext, boss: NpcActor) => void;
type Mutable<T> = { -readonly [K in keyof T]: T[K] };
/** A stretch of ticks, the last left out. */
export type Span = readonly [from: number, until: number];

/** Tiles that hurt on every tick of `span`, and the object that shows them. */
export interface GroundHazard {
  readonly source: OcellusSource;
  readonly tiles: readonly Coordinate[];
  readonly span: Span;
  readonly damage: readonly [number, number];
  readonly locId?: number;
}

const middle = ([x, y]: Coordinate): Coordinate => [x + 0.5, y + 0.5];

/** What the four phases share: the clock of what is still to come, what hurts, and how it is shown. */
export class OcellusFight {
  private acts: { readonly tick: number; readonly run: Act }[] = [];
  dangers: OcellusDanger[] = [];
  ground: GroundHazard[] = [];
  prayers: OcellusVisuals['prayers'][number][] = [];
  goals: OcellusVisuals['goals'][number][] = [];
  chains: number[] = [];
  /** Damage decided this tick for the start of the next. */
  private due: EnvironmentalDamage[] = [];
  private attacks: NpcAttackRequest[] = [];
  /** Where he is walking, or null while he stands. */
  walkTo: Coordinate | null = null;
  /** The floor as it stands. */
  tiles: readonly Coordinate[] = FLOOR;
  open: readonly OcellusQuadrant[] = QUADRANTS;
  objects: OcellusObject[] = [];
  /** Whom he fights in phase 3. */
  tankId: ActorId = PLAYER_ACTOR_ID;

  constructor(readonly random: () => number) {}

  /** Runs `run` on his turn of `tick`. */
  at(tick: number, run: Act): void {
    this.acts.push({ tick, run });
  }

  /** Everything he had started. */
  cancel(): void {
    this.acts = [];
    this.dangers = [];
    this.prayers = [];
    this.goals = [];
    this.chains = [];
    this.walkTo = null;
  }

  act(ctx: EncounterContext, boss: NpcActor): NpcAttackRequest[] {
    // One act may add another for this same tick.
    for (let i = 0; i < this.acts.length; i++) {
      const act = this.acts[i];
      if (act.tick !== ctx.tick) continue;
      const before = this.acts;
      act.run(ctx, boss);
      if (this.acts !== before) i = -1;
    }
    this.acts = this.acts.filter(({ tick }) => tick > ctx.tick);
    return this.attacks.splice(0);
  }

  /** Drops what has been and gone. */
  forget(tick: number): void {
    this.now = tick;
    this.dangers = this.dangers.filter((danger) => danger.tick > tick);
    this.prayers = this.prayers.filter((prayer) => prayer.tick > tick);
    this.ground = this.ground.filter(({ span }) => span[1] > tick);
  }
  private now = 0;

  get hurtingGround(): OcellusVisuals['ground'] {
    return this.ground.map(({ tiles, span: [from, until] }) => ({ tiles, from, until }));
  }
  get shownGround(): readonly OcellusObject[] {
    return this.ground.flatMap(({ locId, tiles, span }) =>
      locId === undefined || span[0] > this.now + 1
        ? []
        : tiles.map((tile) => ({ locId, tile, rotation: 0, shape: 10, startTick: span[0] })),
    );
  }

  attack(request: NpcAttackRequest): void {
    this.attacks.push(request);
  }

  /** The party on its feet. */
  standing(ctx: EncounterContext): readonly EncounterPartyMember[] {
    return ctx.party.filter(({ actor }) => actor.alive);
  }

  tank(ctx: EncounterContext): EncounterPartyMember | undefined {
    const standing = this.standing(ctx);
    return standing.find(({ id }) => id === this.tankId) ?? standing[0];
  }

  /** The quadrant most of the party is in, the user's when even; a player between two counts for the nearer. */
  crowdedQuadrant(ctx: EncounterContext, among: readonly OcellusQuadrant[] = QUADRANTS): OcellusQuadrant {
    const votes = this.standing(ctx).map(({ actor }) => {
      const own = quadrantOf(actor.position);
      if (own !== null && among.includes(own)) return own;
      const tiles = FLOOR.filter((tile) => among.includes(quadrantOf(tile)!));
      return quadrantOf(nearestTile(tiles, actor.position))!;
    });
    return votes.reduce(
      (best, vote) =>
        votes.filter((other) => other === vote).length > votes.filter((other) => other === best).length ? vote : best,
      votes[0] ?? among[0],
    );
  }

  hurt(targetId: ActorId, source: OcellusSource, attackType: DamageType, [low, high]: readonly [number, number]): void {
    this.due.push({ targetId, source, attackType, baseDamage: [low, high] });
  }

  takeDue(): EnvironmentalDamage[] {
    return this.due.splice(0);
  }

  roll([low, high]: readonly [number, number]): number {
    return low + Math.floor(this.random() * (high - low + 1));
  }

  pick<T>(from: readonly T[]): T {
    return from[Math.floor(this.random() * from.length)];
  }

  shuffled<T>(from: readonly T[]): T[] {
    const left = [...from];
    return from.map(() => left.splice(Math.floor(this.random() * left.length), 1)[0]);
  }

  /** Replaces the floor, and puts whoever no longer has any on the nearest that is left. */
  setFloor(tiles: readonly Coordinate[], open: readonly OcellusQuadrant[]): void {
    this.tiles = tiles;
    this.open = open;
    setArenaConfig(arenaOf(tiles), getArenaAllowUnboundedFallback());
  }

  keepOnFloor(ctx: EncounterContext): void {
    const keys = new Set(this.tiles.map(tileKey));
    for (const member of this.standing(ctx)) {
      if (keys.has(tileKey(member.actor.position))) continue;
      member.teleport([...nearestTile(this.tiles, member.actor.position)], member.actor.facing);
    }
  }

  show(events: TickEvents, batch: Partial<EncounterVisualBatch>): void {
    emitEncounterVisual(events, { animations: [], projectiles: [], graphics: [], ...batch });
  }

  clip(ctx: EncounterContext, clipId: OcellusClip): void {
    this.show(ctx.tickEvents, { animations: [{ actorId: OCELLUS_ID, clipId, delayCycles: 0 }] });
  }

  onHim(ctx: EncounterContext, spotAnimId: number, delayCycles = 0, height = 0): void {
    this.onActor(ctx, OCELLUS_ID, spotAnimId, delayCycles, height);
  }

  onActor(ctx: EncounterContext, actorId: ActorId, spotAnimId: number, delayCycles = 0, height = 0): void {
    this.show(ctx.tickEvents, {
      graphics: [{ spotAnimId, target: { kind: 'attached', actorId }, delayCycles, height }],
    });
  }

  onTiles(
    ctx: EncounterContext,
    spotAnimId: number,
    tiles: readonly Coordinate[],
    delay: number | ((tile: Coordinate) => number) = 0,
  ): void {
    this.show(ctx.tickEvents, {
      graphics: tiles.map((tile) => ({
        spotAnimId,
        target: { kind: 'tile', position: [...tile] },
        delayCycles: typeof delay === 'number' ? delay : delay(tile),
        height: 0,
      })),
    });
  }

  /** Something thrown from his middle at a player, that lands `endCycles` on. */
  throwAt(
    ctx: EncounterContext,
    boss: NpcActor,
    { id, actor }: EncounterPartyMember,
    flight: { spotAnimId: number; start: number; end: number; startHeight: number; slope: number },
  ): void {
    this.show(ctx.tickEvents, {
      projectiles: [
        {
          spotAnimId: flight.spotAnimId,
          sourcePosition: middle(centerOf(boss.position)),
          target: { kind: 'actor', actorId: id, size: 1, position: [...actor.position] },
          startDelayCycles: flight.start,
          endDelayCycles: flight.end,
          startHeight: flight.startHeight,
          endHeight: 124,
          slope: flight.slope,
          startOffset: 0,
        },
      ],
    });
  }

  say(ctx: EncounterContext, overheadText: string): void {
    ctx.tickEvents.emit({
      type: 'overhead_text',
      anchor: { kind: 'actor', actorId: OCELLUS_ID },
      overheadText,
      durationCycles: NPC_OVERHEAD_TEXT_CYCLES,
    });
  }

  tell(ctx: EncounterContext, text: string): void {
    ctx.tickEvents.emit({ type: 'game_message', kind: 'game', segments: [{ text, color: '#ff3045' }] });
  }

  face(boss: NpcActor, to: Coordinate): void {
    const [x, y] = centerOf(boss.position);
    if (!sameTile([x, y], to)) boss.facing = exactBearing(to[0] - x, to[1] - y);
  }

  /** Puts him somewhere else at once, without a slide. */
  place(boss: NpcActor, to: Coordinate): void {
    boss.position = [...to];
    boss.previousPosition = [...to];
  }

  setForm(boss: NpcActor, npcTypeId: number, stats: NpcFormulaStats, defenceDrainFloor: number): void {
    boss.npcTypeId = npcTypeId;
    boss.formulaStats = structuredClone(stats) as Mutable<NpcFormulaStats>;
    boss.defenceDrainFloor = defenceDrainFloor;
    boss.debuffs = {};
  }

  /** Gives a player back up to `amount` hitpoints, never past their own level. */
  healPlayer({ world, tickEvents }: Pick<EncounterContext, 'world' | 'tickEvents'>, id: ActorId, amount: number): void {
    const player = world.getPlayerById(id);
    const healed = player?.alive ? Math.min(amount, player.vitals.maxHp - player.vitals.hp) : 0;
    if (!player || healed <= 0) return;
    player.vitals.hp += healed;
    // The engine keeps the level and the hitpoints equal.
    player.stats = withStatCurrent(player.stats, 'hitpoints', player.vitals.hp);
    tickEvents.emit({ type: 'hitsplat_spawned', targetId: id, amount: healed, hitsplatType: 'heal' });
  }

  /** Takes hitpoints from him outside an attack, never the last one. */
  takeFrom(ctx: EncounterContext, boss: NpcActor, amount: number): void {
    const dealt = Math.min(Math.floor(amount), boss.vitals.hp - 1);
    if (dealt <= 0) return;
    boss.vitals = { ...boss.vitals, hp: boss.vitals.hp - dealt };
    ctx.tickEvents.emit({ type: 'hitsplat_spawned', targetId: boss.id, amount: dealt, hitsplatType: 'damage' });
  }

  farTile(tiles: readonly Coordinate[], from: Coordinate, distance: number): Coordinate {
    const off = (tile: Coordinate) => Math.abs(chebyshevDistance(tile, from) - distance);
    const best = Math.min(...tiles.map(off));
    return this.pick(tiles.filter((tile) => off(tile) === best));
  }
}
