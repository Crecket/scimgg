import { z } from 'zod';
import type { NpcActor } from '../../core/actors/NpcActor';
import { chebyshevDistance, exactBearing } from '../../core/coordinates';
import type { EncounterCommand } from '../../core/encounters/commands';
import { ACTIVE_ENCOUNTER_OUTCOME, type EncounterOutcome } from '../../core/encounters/outcome';
import type { EncounterSnapshot } from '../../core/encounters/snapshot';
import type {
  Encounter,
  EncounterCommandContext,
  EncounterCompletionOwnership,
  EncounterContext,
  EncounterNpcDefeat,
  EncounterPlayerAttackContext,
  EncounterPlayerAttackInfo,
  EncounterPlayerAttackStartedInfo,
  EncounterRunStartContext,
  EncounterTickResult,
  EnvironmentalDamage,
} from '../../core/encounters/types';
import { emitEncounterVisual, type NpcProjectileCue } from '../../core/events/encounterVisual';
import type { TickEvents } from '../../core/events/TickEvents';
import { NPC_OVERHEAD_TEXT_CYCLES } from '../../core/events/types';
import { mulberry32 } from '../../core/rng';
import { actorVisualTarget } from '../../npcs/projectileCue';
import type { Coordinate, MechanicsConfig } from '../../types/simulation';
import { isInQuadrant, isUnderXarpus, poolRotation, tileKey, XARPUS_OPEN_TILES, xarpusPlaceholderArena } from './arena';
import type { XarpusPhase } from './commands';
import {
  XARPUS_ACID_DAMAGE,
  XARPUS_CENTER,
  XARPUS_DEATH_FORM_ID,
  XARPUS_DEATH_FORM_NPC_ID,
  XARPUS_DEATH_REMOVE_TICKS,
  XARPUS_DIRECT_SPLASH_DAMAGE,
  XARPUS_FEEDING_ID,
  XARPUS_FEEDING_MAX_HP,
  XARPUS_FEEDING_NPC_ID,
  XARPUS_FEEDING_SIZE,
  XARPUS_FEEDING_TILE,
  XARPUS_FIRST_GUANO,
  XARPUS_FIRST_SPIT,
  XARPUS_GUANO_DAMAGE,
  XARPUS_HIT_SOUND_EVENT,
  XARPUS_ID,
  XARPUS_KIND,
  XARPUS_LEAD_IN_TICKS,
  XARPUS_NPC_ID,
  XARPUS_PLAYER_START,
  XARPUS_POISON_SEVERITY,
  XARPUS_POOL_HIT_DELAY,
  XARPUS_RETALIATION_DAMAGE,
  XARPUS_SCREECH_HP,
  XARPUS_SIZE,
  XARPUS_SOUND_EVENT,
  XARPUS_SPIT_INTERVAL,
  XARPUS_SPLASH_DAMAGE,
  XARPUS_SPOTS,
  XARPUS_STARE_INTERVAL,
  XARPUS_START_HP,
  XARPUS_STATS,
  XARPUS_TILE,
  XARPUS_TWO_SPLATTERS_CHANCE,
  type XarpusSound,
} from './constants';
import { readXarpusStart, XARPUS_BOUNCES_KEY, XARPUS_CONTROLS, XARPUS_START_KEY } from './controls';
import type { XarpusQuadrant } from './snapshot';

const NO_ACTION: EncounterTickResult = { environmentalDamages: [] };
const ACTOR_IDS = [XARPUS_FEEDING_ID, XARPUS_ID, XARPUS_DEATH_FORM_ID];
/** The client angle of each stare: he turns to a far point past the corner. */
const STARE_FACING: Readonly<Record<XarpusQuadrant, number>> = { nw: 735, ne: 1280, sw: 256, se: 1825 };
const QUADRANTS = Object.keys(STARE_FACING) as XarpusQuadrant[];
const seedsSchema = z.object({ encounterSeed: z.number().int().min(0).max(0xffffffff) }).strict();

type Tile = { readonly tile: Coordinate; readonly spawnTick: number };
type Landing = {
  readonly tile: Coordinate;
  readonly tick: number;
  readonly splatters: boolean;
};
type DueHit = { readonly tick: number; readonly damage: EnvironmentalDamage };

const center = ([x, y]: Coordinate): Coordinate => [x + 0.5, y + 0.5];
const drawSeed = (): number => Math.floor(Math.random() * 0x100000000);

function createXarpusNpc(
  form: { id: string; npcTypeId: number; position: Coordinate; size: number },
  hp: number,
  maxHp: number,
  spawnTick: number,
): NpcActor {
  return {
    ...form,
    archetypeId: 'Xarpus',
    kind: 'npc',
    role: 'boss',
    position: [...form.position],
    previousPosition: [...form.position],
    alive: true,
    facing: 0,
    history: new Map(),
    spawnTick,
    vitals: { hp, maxHp },
    formulaStats: structuredClone(XARPUS_STATS),
    alwaysShowHealthBar: true,
    combat: {
      attackSpeed: XARPUS_SPIT_INTERVAL,
      attackRange: 0,
      attackStyle: 'typeless',
      targetId: null,
      nextActionTick: 0,
      lastAttackTick: null,
      animations: { idle: null, walk: null, run: null, attack: null, death: null },
    },
  };
}

/**
 * Solo Normal Mode Xarpus (docs/encounters/xarpus-facts-spec.md). Tile hazards resolve at the start of
 * the tick from the tile the player ended the last one on, which is also what he aims at.
 */
export class XarpusEncounter implements Encounter {
  readonly kind = XARPUS_KIND;
  readonly runStartMechanicsKeys = [XARPUS_START_KEY];

  private start: XarpusPhase = readXarpusStart(undefined);
  private encounterSeed: number;
  private random: () => number;
  private outcome: EncounterOutcome = ACTIVE_ENCOUNTER_OUTCOME;
  /** The tick he gets up; null for a start that opens after it. */
  private riseTick: number | null = null;
  private firstReadTick = Number.POSITIVE_INFINITY;
  /** An enrage start's screech; otherwise his hitpoints decide it. */
  private scriptedScreechTick: number | null = null;
  private screechTick: number | null = null;
  private stare: XarpusQuadrant | null = null;
  private spitTarget: Coordinate | null = null;
  private pools = new Map<string, Tile>();
  private landings: Landing[] = [];
  /** The last tick the player or their thrall started an attack on him. */
  private lastAttackTick = Number.NEGATIVE_INFINITY;
  /** Read before anyone acts: a thrall's turn can come before or after his. */
  private attackedLastTick = false;
  private lastSpitLandingTick = Number.NEGATIVE_INFINITY;
  private firstGuanoTick = Number.NEGATIVE_INFINITY;
  private hits: DueHit[] = [];
  private tickStartHp = 0;
  private defeated = false;
  private deathFormTick: number | null = null;
  private cueCutBeforeTick: number | null = null;

  constructor(encounterSeed = drawSeed()) {
    this.encounterSeed = encounterSeed >>> 0;
    this.random = mulberry32(this.encounterSeed);
    this.open(0);
  }

  getDefaultPlayerStart(): Coordinate {
    return [...XARPUS_PLAYER_START];
  }

  getIntroConfig(): null {
    return null;
  }

  configureRunStart(mechanics: Readonly<Partial<MechanicsConfig>>, ctx: EncounterRunStartContext): void {
    const start = readXarpusStart(mechanics[XARPUS_START_KEY]);
    if (start === this.start) return;
    this.start = start;
    this.reset(this.getSeeds());
    const present = ACTOR_IDS.filter((id) => ctx.world.getNpc(id));
    if (present.length === 0) return;
    for (const id of present) ctx.despawnNpc(id);
    for (const npc of this.createNpcs()) ctx.spawnNpc(npc);
  }

  createNpcs(): NpcActor[] {
    return [this.createOpeningActor(0)];
  }

  reset(seeds?: Record<string, unknown>): void {
    this.encounterSeed = seedsSchema.parse(seeds ?? { encounterSeed: drawSeed() }).encounterSeed;
    this.random = mulberry32(this.encounterSeed);
    this.cueCutBeforeTick = null;
    this.open(0);
  }

  getSeeds(): { encounterSeed: number } {
    return { encounterSeed: this.encounterSeed };
  }

  getDefaultMechanicsConfig(): Partial<MechanicsConfig> {
    return XARPUS_CONTROLS.defaultMechanicsConfig;
  }

  getArenaConfig() {
    return xarpusPlaceholderArena();
  }

  getNpcDamageSourceLabel(): string {
    return 'Xarpus';
  }

  getOutcome(): EncounterOutcome {
    return this.outcome;
  }

  /** Until he gets up there is only the feeding form, which has no fight to change. */
  acceptsBossHpChange(): boolean {
    return this.riseTick === null;
  }

  getSnapshot(): EncounterSnapshot {
    const cueCut = this.cueCutBeforeTick === null ? {} : { cueCutBeforeTick: this.cueCutBeforeTick };
    const stage = this.screechTick !== null ? 3 : this.riseTick === null ? 2 : 1;
    return {
      kind: XARPUS_KIND,
      state: !this.defeated ? { stage, ...(this.stare === null ? {} : { stare: this.stare }), ...cueCut } : cueCut,
      visuals: {
        pools: [...this.pools.values()].map(({ tile, spawnTick }) => ({
          tile: [...tile],
          spawnTick,
          rotation: poolRotation(tile),
        })),
      },
    };
  }

  executeCommand(command: EncounterCommand, ctx: EncounterCommandContext) {
    if (command.encounter !== this.kind || this.outcome.phase !== 'active') return;
    if (readXarpusStart(command.phase) !== command.phase) return;
    // The replacement reuses the old ids, so nothing aimed at the old fight carries over to it.
    ctx.resetPlayerHostileTargets?.();
    for (const id of ACTOR_IDS) {
      ctx.world.removePendingHitsBySource(id);
      if (ctx.world.getNpc(id)) ctx.despawnNpc(id);
    }
    this.start = command.phase;
    this.open(ctx.tick);
    this.cueCutBeforeTick = ctx.tick;
    ctx.spawnNpc(this.createOpeningActor(ctx.tick));
    return {};
  }

  resolveHazards(ctx: EncounterContext, mechanics: Partial<MechanicsConfig>): EnvironmentalDamage[] {
    const boss = ctx.world.getNpc(XARPUS_ID);
    this.tickStartHp = boss?.vitals.hp ?? 0;
    this.attackedLastTick = this.lastAttackTick === ctx.tick - 1;
    // His life, not the outcome: a practice kill reaches onNpcDefeated only at the end of this tick.
    if (!boss?.alive) return [];
    const damages: EnvironmentalDamage[] = [];
    this.hits = this.hits.filter((hit) => {
      if (hit.tick > ctx.tick) return true;
      damages.push(hit.damage);
      return false;
    });
    this.landAcid(ctx, damages, mechanics[XARPUS_BOUNCES_KEY] !== false);
    // After the landings: acid that lands where the player just stood or ran counts as touched.
    this.stepOnPools(ctx);
    if (ctx.tick >= this.firstGuanoTick && isUnderXarpus(ctx.playerPos)) this.dropGuano(ctx);
    return damages;
  }

  processNpcTick(actor: NpcActor, ctx: EncounterContext): EncounterTickResult {
    if (actor.id !== XARPUS_ID || !actor.alive) return NO_ACTION;
    if (this.screechTick !== null) {
      const elapsed = ctx.tick - this.screechTick;
      if (elapsed > 0 && elapsed % XARPUS_STARE_INTERVAL === 0) {
        const choices = QUADRANTS.filter((quadrant) => quadrant !== this.stare);
        this.stare = choices[Math.floor(this.random() * choices.length)];
        actor.facing = STARE_FACING[this.stare];
      }
      return NO_ACTION;
    }
    if (this.scriptedScreechTick !== null) {
      if (ctx.tick >= this.scriptedScreechTick) this.screech(ctx);
      return NO_ACTION;
    }
    if (this.spitTarget) {
      this.spit(actor, this.spitTarget, ctx);
      this.spitTarget = null;
    }
    const sinceRead = ctx.tick - this.firstReadTick;
    if (sinceRead < 0 || sinceRead % XARPUS_SPIT_INTERVAL !== 0) return NO_ACTION;
    if (this.tickStartHp <= XARPUS_SCREECH_HP) {
      this.screech(ctx);
    } else if (!isUnderXarpus(ctx.playerPos)) {
      const [x, y] = ctx.playerPos;
      this.spitTarget = [x, y];
      actor.facing = exactBearing(x - XARPUS_CENTER[0], y - XARPUS_CENTER[1]);
    }
    return NO_ACTION;
  }

  completeNpcBand(ctx: EncounterContext): EnvironmentalDamage[] {
    if (ctx.tick === this.riseTick) {
      ctx.despawnNpc(XARPUS_FEEDING_ID);
      ctx.spawnNpc(this.createBoss(XARPUS_START_HP, ctx.tick));
      this.firstReadTick = ctx.tick + XARPUS_FIRST_SPIT - 1;
      this.firstGuanoTick = ctx.tick + XARPUS_FIRST_GUANO;
      this.riseTick = null;
    }
    this.advanceDeath(ctx);
    return [];
  }

  processPostTick(ctx: EncounterContext): EnvironmentalDamage[] {
    if (this.outcome.phase === 'resolving' && ctx.tick >= this.outcome.completionTick) {
      this.outcome = { ...this.outcome, phase: 'victory' };
    }
    return [];
  }

  onPlayerAttackStarted(info: EncounterPlayerAttackStartedInfo, ctx: EncounterPlayerAttackContext): void {
    if (info.targetId !== XARPUS_ID) return;
    this.lastAttackTick = info.tick;
    if (info.via === 'thrall' || this.stare === null) return;
    // From the tile attacked from: the player has already moved this tick, and he has already turned.
    const player = ctx.world.getPlayer();
    if (!player || !isInQuadrant(player.position, this.stare)) return;
    const distance = chebyshevDistance(player.position, XARPUS_CENTER);
    const endDelayCycles = distance <= 3 ? 25 : 30 * (distance - 3);
    emitEncounterVisual(ctx.tickEvents, {
      animations: [{ actorId: XARPUS_ID, clipId: 'spit', delayCycles: 1 }],
      projectiles: [
        {
          spotAnimId: XARPUS_SPOTS.spit,
          sourcePosition: center(XARPUS_CENTER),
          target: actorVisualTarget(player),
          startDelayCycles: 1,
          endDelayCycles,
          startHeight: 350,
          endHeight: 80,
          slope: 16,
          startOffset: 32,
        },
      ],
      graphics: [
        {
          spotAnimId: XARPUS_SPOTS.splash,
          target: { kind: 'attached', actorId: player.id },
          delayCycles: 0,
          height: 80,
        },
      ],
    });
    this.emitSound(ctx.tickEvents, 'retaliation', XARPUS_CENTER);
    ctx.tickEvents.emit({
      type: 'game_message',
      kind: 'game',
      segments: [{ text: 'Xarpus is staring in your direction and retaliates with a powerful attack!' }],
    });
    // Each hitsplat of the attack is answered, misses included, so a scythe swing takes three.
    for (let i = 0; i <= (info.additionalHits?.length ?? 0); i++) {
      this.hits.push({
        tick: info.tick + Math.floor(endDelayCycles / 30) + 1,
        damage: {
          source: 'Xarpus retaliation',
          attackType: 'typeless',
          baseDamage: [...XARPUS_RETALIATION_DAMAGE],
          hitsplatType: 'poison',
        },
      });
    }
  }

  onPlayerAttackResolved(info: EncounterPlayerAttackInfo, { tickEvents }: EncounterPlayerAttackContext): void {
    if (info.targetId !== XARPUS_ID) return;
    tickEvents.emit({ type: XARPUS_HIT_SOUND_EVENT });
  }

  onNpcDefeated(defeat: EncounterNpcDefeat, ctx: EncounterContext, ownership: EncounterCompletionOwnership): void {
    // A phase jump after a practice kill replaces him before the engine delivers the defeat.
    if (defeat.npcId !== XARPUS_ID || ctx.world.getNpc(XARPUS_ID)?.death?.killTick !== defeat.tick) return;
    this.defeated = true;
    this.landings = [];
    this.hits = [];
    this.spitTarget = null;
    this.stare = null;
    this.deathFormTick = defeat.tick + 1;
    this.emitSound(ctx.tickEvents, 'death', XARPUS_CENTER);
    // A practice kill's defeat arrives a tick late, when his death form is already due.
    this.advanceDeath(ctx);
    if (ownership !== 'encounter-owned') return;
    this.outcome = {
      phase: 'resolving',
      decisiveTick: defeat.tick,
      completionTick: defeat.tick + 1 + XARPUS_DEATH_REMOVE_TICKS,
      primaryActorId: XARPUS_ID,
      completionActorIds: [XARPUS_ID],
    };
  }

  /** Sets the clocks of a fight that opens on `tick`, from this run's start. */
  private open(tick: number): void {
    this.outcome = ACTIVE_ENCOUNTER_OUTCOME;
    this.defeated = false;
    this.pools.clear();
    this.landings = [];
    this.lastAttackTick = Number.NEGATIVE_INFINITY;
    this.lastSpitLandingTick = Number.NEGATIVE_INFINITY;
    this.firstGuanoTick = Number.NEGATIVE_INFINITY;
    this.hits = [];
    this.spitTarget = null;
    this.stare = null;
    this.screechTick = null;
    this.scriptedScreechTick = null;
    this.deathFormTick = null;
    this.riseTick = null;
    this.firstReadTick = Number.POSITIVE_INFINITY;
    if (this.start === 'enrage') this.scriptedScreechTick = tick + XARPUS_LEAD_IN_TICKS;
    else this.riseTick = tick + XARPUS_LEAD_IN_TICKS;
  }

  private createOpeningActor(tick: number): NpcActor {
    if (this.start === 'enrage') return this.createBoss(XARPUS_SCREECH_HP, tick);
    return {
      ...createXarpusNpc(
        {
          id: XARPUS_FEEDING_ID,
          npcTypeId: XARPUS_FEEDING_NPC_ID,
          position: XARPUS_FEEDING_TILE,
          size: XARPUS_FEEDING_SIZE,
        },
        XARPUS_START_HP,
        XARPUS_FEEDING_MAX_HP,
        tick,
      ),
      untargetable: true,
      healthBarWhenUntargetable: true,
    };
  }

  private createBoss(hp: number, tick: number): NpcActor {
    return createXarpusNpc(
      { id: XARPUS_ID, npcTypeId: XARPUS_NPC_ID, position: XARPUS_TILE, size: XARPUS_SIZE },
      hp,
      XARPUS_START_HP,
      tick,
    );
  }

  /** One hit for each pool the last tick ended on or ran across, so running over one onto another hits twice. */
  private stepOnPools(ctx: EncounterContext): void {
    if (this.pools.size === 0) return;
    const path = ctx.world.getPlayer()?.movementPath ?? [];
    for (const key of new Set([...path, ctx.playerPos].map(tileKey))) {
      if (!this.pools.has(key)) continue;
      this.hits.push({
        tick: ctx.tick - 1 + XARPUS_POOL_HIT_DELAY,
        damage: {
          source: 'Xarpus acid pool',
          attackType: 'typeless',
          baseDamage: [...XARPUS_ACID_DAMAGE],
          applyPoison: XARPUS_POISON_SEVERITY,
          hitsplatType: 'poison',
        },
      });
    }
  }

  private landAcid(ctx: EncounterContext, damages: EnvironmentalDamage[], bounces: boolean): void {
    const due = this.landings.filter(({ tick }) => tick <= ctx.tick);
    this.landings = this.landings.filter(({ tick }) => tick > ctx.tick);
    for (const { tile, splatters } of due) {
      if (splatters) this.lastSpitLandingTick = ctx.tick;
      this.emitGraphic(ctx.tickEvents, XARPUS_SPOTS.splash, tile);
      const isNew = !this.pools.has(tileKey(tile));
      if (isNew) this.pools.set(tileKey(tile), { tile, spawnTick: ctx.tick });
      this.emitSound(ctx.tickEvents, isNew ? 'pool' : 'splash', tile);
      const distance = chebyshevDistance(tile, ctx.playerPos);
      if (distance <= 1) {
        damages.push({
          source: 'Xarpus acid splash',
          attackType: 'typeless',
          baseDamage: [...(distance === 0 ? XARPUS_DIRECT_SPLASH_DAMAGE : XARPUS_SPLASH_DAMAGE)],
          applyPoison: XARPUS_POISON_SEVERITY,
          hitsplatType: 'poison',
        });
      }
      if (splatters && bounces) this.splatter(tile, ctx);
    }
  }

  private splatter(from: Coordinate, ctx: EncounterContext): void {
    const count = this.random() < XARPUS_TWO_SPLATTERS_CHANCE ? 2 : 1;
    let uncovered = XARPUS_OPEN_TILES.filter((tile) => !this.pools.has(tileKey(tile)));
    const projectiles: NpcProjectileCue[] = [];
    for (let i = 0; i < count; i++) {
      const tile = this.drawTile(uncovered);
      if (!tile) break;
      uncovered = uncovered.filter((other) => other !== tile);
      const ticks = chebyshevDistance(from, tile) + 1;
      this.landings.push({ tile, tick: ctx.tick + ticks, splatters: false });
      projectiles.push({
        spotAnimId: XARPUS_SPOTS.spit,
        sourcePosition: center(from),
        target: { kind: 'tile', position: [...tile] },
        startDelayCycles: 15,
        endDelayCycles: 30 * ticks,
        startHeight: 0,
        endHeight: 0,
        slope: 45,
        startOffset: 32,
      });
    }
    this.emitProjectiles(ctx.tickEvents, projectiles);
  }

  private spit(actor: NpcActor, tile: Coordinate, ctx: EncounterContext): void {
    const distance = chebyshevDistance(tile, XARPUS_CENTER);
    const ticks = Math.max(2, distance - 1);
    // The projectile always arrives on time. The acid is a tick late unless, since he aimed last tick, an
    // attack on him started then or an earlier spit landed (facts spec, "Late spits").
    const onTime = this.attackedLastTick || this.lastSpitLandingTick >= ctx.tick - 1;
    this.landings.push({ tile, tick: ctx.tick + ticks + (onTime ? 0 : 1), splatters: true });
    actor.combat.lastAttackTick = ctx.tick;
    emitEncounterVisual(ctx.tickEvents, {
      animations: [{ actorId: actor.id, clipId: 'spit', delayCycles: 0 }],
      projectiles: [
        {
          spotAnimId: XARPUS_SPOTS.spit,
          sourcePosition: center(XARPUS_CENTER),
          target: { kind: 'tile', position: [...tile] },
          startDelayCycles: 30,
          endDelayCycles: 30 * ticks,
          startHeight: 400,
          endHeight: 0,
          slope: 16,
          startOffset: 32,
        },
      ],
      graphics: [],
    });
  }

  private dropGuano(ctx: EncounterContext): void {
    const drop = { spotAnimId: XARPUS_SPOTS.guano, sourcePosition: center(XARPUS_CENTER), slope: 0, startOffset: 0 };
    const target = { kind: 'tile' as const, position: [...ctx.playerPos] as Coordinate };
    this.emitProjectiles(ctx.tickEvents, [
      { ...drop, target, startDelayCycles: 0, endDelayCycles: 20, startHeight: 160, endHeight: 96 },
      { ...drop, target, startDelayCycles: 10, endDelayCycles: 30, startHeight: 150, endHeight: 96 },
    ]);
    this.emitSound(ctx.tickEvents, 'guano', ctx.playerPos);
    for (const [low, high] of XARPUS_GUANO_DAMAGE) {
      this.hits.push({
        tick: ctx.tick + 1,
        damage: { source: 'Under Xarpus', attackType: 'typeless', baseDamage: [low, high] },
      });
    }
  }

  private screech(ctx: EncounterContext): void {
    this.screechTick = ctx.tick;
    ctx.tickEvents.emit({
      type: 'overhead_text',
      anchor: { kind: 'actor', actorId: XARPUS_ID },
      overheadText: 'Screeeeech!',
      durationCycles: NPC_OVERHEAD_TEXT_CYCLES,
    });
    ctx.tickEvents.emit({
      type: 'game_message',
      kind: 'game',
      segments: [{ text: 'Xarpus begins to stare intently.' }],
    });
    this.emitSound(ctx.tickEvents, 'screech', XARPUS_CENTER);
  }

  private advanceDeath(ctx: EncounterContext): void {
    if (this.deathFormTick === null) return;
    if (ctx.tick === this.deathFormTick) {
      const facing = ctx.world.getNpc(XARPUS_ID)?.facing ?? 0;
      ctx.despawnNpc(XARPUS_ID);
      ctx.spawnNpc({
        ...createXarpusNpc(
          { id: XARPUS_DEATH_FORM_ID, npcTypeId: XARPUS_DEATH_FORM_NPC_ID, position: XARPUS_TILE, size: XARPUS_SIZE },
          1,
          1,
          ctx.tick,
        ),
        facing,
        role: 'npc',
        alwaysShowHealthBar: false,
        untargetable: true,
      });
    }
    if (ctx.tick !== this.deathFormTick + XARPUS_DEATH_REMOVE_TICKS) return;
    ctx.despawnNpc(XARPUS_DEATH_FORM_ID);
    for (const { tile } of this.pools.values()) {
      this.emitGraphic(ctx.tickEvents, XARPUS_SPOTS.poolEnd + poolRotation(tile), tile);
    }
    this.pools.clear();
    this.deathFormTick = null;
  }

  /**
   * A random row, then a random tile in it: rows with fewer tiles, such as those he sits on, draw
   * more per tile (docs/encounters/xarpus-facts-spec.md, "Splatters").
   */
  private drawTile(tiles: readonly Coordinate[]): Coordinate | null {
    if (tiles.length === 0) return null;
    const rows = [...new Set(tiles.map(([, y]) => y))];
    const row = rows[Math.floor(this.random() * rows.length)];
    const inRow = tiles.filter(([, y]) => y === row);
    return inRow[Math.floor(this.random() * inRow.length)];
  }

  private emitProjectiles(events: TickEvents, projectiles: readonly NpcProjectileCue[]): void {
    emitEncounterVisual(events, { animations: [], projectiles, graphics: [] });
  }

  private emitGraphic(events: TickEvents, spotAnimId: number, [x, y]: Coordinate): void {
    emitEncounterVisual(events, {
      animations: [],
      projectiles: [],
      graphics: [{ spotAnimId, target: { kind: 'tile', position: [x, y] }, delayCycles: 0, height: 0 }],
    });
  }

  private emitSound(events: TickEvents, sound: XarpusSound, [x, y]: Coordinate): void {
    events.emit({ type: XARPUS_SOUND_EVENT, sound, position: [x, y] });
  }
}
