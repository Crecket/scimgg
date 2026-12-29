import { z } from 'zod';
import type { NpcActor } from '../../core/actors/NpcActor';
import type { ActorId } from '../../core/actors/types';
import type { ArenaConfig } from '../../core/arena/ArenaConfig';
import { generatorDecisionRandom } from '../../core/decisionRandom';
import { ACTIVE_ENCOUNTER_OUTCOME, type EncounterOutcome } from '../../core/encounters/outcome';
import type { EncounterSnapshot } from '../../core/encounters/snapshot';
import type {
  Encounter,
  EncounterContext,
  EncounterEngineContext,
  EncounterEngineRules,
  EncounterInput,
  EncounterLocInteraction,
  EncounterLocInteractionTarget,
  EncounterPartyMember,
  EncounterRunStartContext,
  EncounterTickResult,
  EnvironmentalDamage,
} from '../../core/encounters/types';
import { emitEncounterVisual } from '../../core/events/encounterVisual';
import { NpcDefinitionCollection } from '../../core/npcs';
import { PLAYER_ACTOR_ID } from '../../core/players/playerIds';
import { mulberry32 } from '../../core/rng';
import {
  NYLOCAS_BURST_AGE,
  NYLOCAS_BURST_DAMAGE,
  NYLOCAS_BURST_REACH,
  NYLOCAS_LIFETIME,
  NYLOCAS_PILLARS,
  NYLOCAS_REMOVAL_TICKS,
  NYLOCAS_ROOM_FLOOR,
  NYLOCAS_SHIELDED_SPOTANIM,
  NYLOCAS_STYLE_AGES,
  NYLOCAS_STYLES,
} from '../../npcs/nylocas/constants';
import {
  createNylocas,
  nylocasAge,
  nylocasDefinition,
  nylocasSplitTiles,
  nylocasStyleAt,
} from '../../npcs/nylocas/nylocas';
import type { Coordinate, MechanicsConfig } from '../../types/simulation';
import { emitInstanceTimer, nextInstanceCycle } from '../instanceTimer';
import { effectiveRaidScale, RAID_SCALE_KEY } from '../raidScale';
import {
  NYLOCAS_BARRIER,
  NYLOCAS_BARRIER_KEY,
  NYLOCAS_BOSS_DELAY,
  NYLOCAS_CORRIDOR,
  NYLOCAS_ENTRY_Y,
  NYLOCAS_KIND,
  NYLOCAS_MAX_RAID_SCALE,
  NYLOCAS_PLAYER_START,
  NYLOCAS_ROOM,
} from './constants';
import { NYLOCAS_CONTROLS } from './controls';
import { NYLOCAS_MAX_PARTNERS } from './players';
import { NYLOCAS_ROLE_KEY } from './roles';
import { NYLOCAS_CYCLE, NYLOCAS_WAVE_DELAYS, NYLOCAS_WAVES, nylocasCap } from './waves';

const seedsSchema = z.object({ encounterSeed: z.number().int().min(0).max(0xffffffff) }).strict();
const drawSeed = (): number => Math.floor(Math.random() * 0x100000000);

/** Where a player can stand: the room's floor, and the corridor on the other side of the barrier. */
function walkableTiles(): Set<string> {
  const tiles = new Set(NYLOCAS_ROOM_FLOOR);
  const { minX, maxX, minY, maxY } = NYLOCAS_CORRIDOR;
  for (let x = minX; x <= maxX; x++) for (let y = minY; y <= maxY; y++) tiles.add(`${x},${y}`);
  return tiles;
}

/** Tiles between a player and the nearest tile of an NPC, 0 under it. */
function distanceTo(actor: NpcActor, [x, y]: Coordinate): number {
  const [left, bottom] = actor.position;
  const reach = actor.size - 1;
  return Math.max(left - x, x - (left + reach), bottom - y, y - (bottom + reach), 0);
}

/**
 * The Nylocas room's waves, Normal Mode (docs/encounters/nylocas-facts-spec.md). The run opens outside the
 * barrier. It ends when the boss would drop in: he is not in yet, and the pillars cannot fall.
 */
export class NylocasEncounter implements Encounter {
  readonly kind = NYLOCAS_KIND;
  readonly maxPartners = NYLOCAS_MAX_PARTNERS;
  readonly runStartMechanicsKeys = [NYLOCAS_ROLE_KEY, RAID_SCALE_KEY];

  private readonly definitions = new NpcDefinitionCollection([
    nylocasDefinition.register({ partnerRolls: (id) => this.partnerRolls.get(id) }),
  ]);
  private partnerRolls: ReadonlyMap<ActorId, () => number> = new Map();
  private raidScale = 1;
  private encounterSeed: number;
  private random: () => number;
  private outcome: EncounterOutcome = ACTIVE_ENCOUNTER_OUTCOME;
  /** The tick the first player went in. */
  private startTick: number | null = null;
  /** Players who reached the barrier walking, and go through on the next tick. */
  private passing = new Map<ActorId, number>();
  private wave = 0;
  private nextWaveTick: number | null = null;
  private stalls = 0;
  private alive = 0;
  private spawned: ActorId[] = [];
  /** The last tiles of the big ones that went this tick. */
  private splitFrom: Coordinate[] = [];
  /** Hit this tick by someone who is shut out of them. */
  private readonly shielded = new Set<ActorId>();
  private lastGoneTick = 0;

  constructor(encounterSeed = drawSeed()) {
    this.encounterSeed = encounterSeed >>> 0;
    this.random = mulberry32(this.encounterSeed);
  }

  getDefaultPlayerStart(): Coordinate {
    return [...NYLOCAS_PLAYER_START];
  }

  getIntroConfig(): null {
    return null;
  }

  configureRunStart(mechanics: Readonly<Partial<MechanicsConfig>>, ctx: EncounterRunStartContext): void {
    this.raidScale = effectiveRaidScale(mechanics, ctx.world.getPlayers().length, NYLOCAS_MAX_RAID_SCALE);
  }

  createNpcs(): NpcActor[] {
    return [];
  }

  reset(seeds?: Record<string, unknown>): void {
    this.encounterSeed = seedsSchema.parse(seeds ?? { encounterSeed: drawSeed() }).encounterSeed;
    this.random = mulberry32(this.encounterSeed);
    this.outcome = ACTIVE_ENCOUNTER_OUTCOME;
    this.startTick = null;
    this.passing.clear();
    this.wave = 0;
    this.nextWaveTick = null;
    this.stalls = 0;
    this.alive = 0;
    this.spawned = [];
    this.splitFrom = [];
    this.shielded.clear();
    this.lastGoneTick = 0;
  }

  getSeeds(): { encounterSeed: number } {
    return { encounterSeed: this.encounterSeed };
  }

  getDefaultMechanicsConfig(): Partial<MechanicsConfig> {
    return NYLOCAS_CONTROLS.defaultMechanicsConfig;
  }

  getNpcDefinitions(): NpcDefinitionCollection {
    return this.definitions;
  }

  getArenaConfig(): ArenaConfig {
    const { minX, maxX, minY, maxY } = NYLOCAS_ROOM;
    return {
      bounds: { minX, maxX, minY, maxY, width: maxX - minX + 1, height: maxY - minY + 1 },
      walkableTiles: walkableTiles(),
      collisionMap: null,
    };
  }

  getNpcDamageSourceLabel(): string {
    return 'Nylocas';
  }

  getOutcome(): EncounterOutcome {
    return this.outcome;
  }

  acceptsBossHpChange(): boolean {
    return false;
  }

  getSnapshot(): EncounterSnapshot {
    const { wave, alive, startTick } = this;
    return {
      kind: NYLOCAS_KIND,
      state: { wave, alive, cap: nylocasCap(wave), stalls: this.stalls, startTick },
      visuals: {},
    };
  }

  getEngineRules(): EncounterEngineRules {
    return {
      resolveTargetHitDamage: ({ target, style, damage, launchTick }, { player, tick }) => {
        const state = nylocasDefinition.getState(target as NpcActor);
        if (!state) return { kind: 'damage', damage };
        // The style it had when the attack was made counts, not the one it has when the hit lands.
        const matches = style === nylocasStyleAt(state, nylocasAge(target, launchTick));
        if (state.nulledBy.includes(player.id)) this.shielded.add(target.id);
        else if (!matches) state.nulledBy.push(player.id);
        const burst = nylocasAge(target, tick) >= NYLOCAS_BURST_AGE;
        return { kind: 'damage', damage: burst || state.nulledBy.includes(player.id) ? 0 : damage };
      },
    };
  }

  acceptsInput(input: EncounterInput, { player }: EncounterEngineContext): boolean {
    return (
      input.kind === 'locInteraction' &&
      input.key === NYLOCAS_BARRIER_KEY &&
      player.alive &&
      player.position[1] >= NYLOCAS_CORRIDOR.minY &&
      !this.passing.has(player.id)
    );
  }

  getLocInteractionTargets(): readonly EncounterLocInteractionTarget[] {
    return [NYLOCAS_BARRIER];
  }

  onLocInteraction(input: EncounterLocInteraction, ctx: EncounterContext, playerId: ActorId): void {
    if (input.key !== NYLOCAS_BARRIER_KEY || this.passing.has(playerId)) return;
    const member = ctx.party.find(({ id }) => id === playerId);
    if (!member?.actor.alive || member.actor.position[1] !== NYLOCAS_CORRIDOR.minY) return;
    // Someone who has just walked up goes through a tick later.
    if (member.actor.isMoving) {
      this.passing.set(playerId, ctx.tick + 1);
      member.bindMovementUntil(ctx.tick + 2);
    } else this.enter(member, ctx);
  }

  /** Bursts reach the players where the last tick left them. */
  resolveHazards(ctx: EncounterContext): EnvironmentalDamage[] {
    const damages: EnvironmentalDamage[] = [];
    for (const npc of ctx.world.getAllNpcs()) {
      const state = nylocasDefinition.getState(npc);
      if (!state || !npc.alive) continue;
      const age = nylocasAge(npc, ctx.tick);
      if (age === NYLOCAS_BURST_AGE - 1) {
        emitEncounterVisual(ctx.tickEvents, {
          animations: [{ actorId: npc.id, clipId: 'burst', delayCycles: 0 }],
          projectiles: [],
          graphics: [],
        });
      }
      if (age !== NYLOCAS_BURST_AGE) continue;
      for (const { id, actor, position } of ctx.party) {
        if (!actor.alive || distanceTo(npc, position) > NYLOCAS_BURST_REACH) continue;
        damages.push({
          targetId: id,
          source: 'Nylocas explosion',
          attackType: 'typeless',
          baseDamage: [...NYLOCAS_BURST_DAMAGE[state.big ? 'big' : 'small']],
        });
      }
    }
    return damages;
  }

  removeNpcIfDue(actor: NpcActor, ctx: EncounterContext): void {
    const state = nylocasDefinition.getState(actor);
    if (!state) return;
    const size = state.big ? 'big' : 'small';
    const due = actor.alive
      ? nylocasAge(actor, ctx.tick) >= NYLOCAS_LIFETIME[size]
      : actor.death?.status === 'started' && ctx.tick >= actor.death.processTick + NYLOCAS_REMOVAL_TICKS[size];
    if (!due) return;
    if (state.big) this.splitFrom.push([...actor.position]);
    this.lastGoneTick = ctx.tick;
    ctx.despawnNpc(actor.id);
  }

  processNpcTick(actor: NpcActor, ctx: EncounterContext): EncounterTickResult {
    this.partnerRolls = new Map(
      ctx.party.filter(({ id }) => id !== PLAYER_ACTOR_ID).map(({ id, rollCombat }) => [id, rollCombat]),
    );
    return this.definitions.tick(actor, {
      ...ctx,
      random: this.random,
      decisions: generatorDecisionRandom(this.random),
    });
  }

  completeNpcBand(ctx: EncounterContext): EnvironmentalDamage[] {
    this.spawnSplits(ctx);
    this.alive = ctx.world.getAllNpcs().filter((npc) => nylocasDefinition.isActor(npc)).length;
    if (this.nextWaveTick === ctx.tick) {
      if (this.alive >= nylocasCap(this.wave)) {
        this.stalls++;
        this.nextWaveTick += NYLOCAS_CYCLE;
      } else this.spawnWave(ctx);
    }
    if (this.wave === NYLOCAS_WAVES.length && this.alive === 0 && this.outcome.phase === 'active') {
      this.outcome = {
        phase: 'resolving',
        decisiveTick: ctx.tick,
        completionTick: nextInstanceCycle(this.lastGoneTick) + NYLOCAS_BOSS_DELAY,
        primaryActorId: this.spawned[this.spawned.length - 1],
        completionActorIds: this.spawned,
      };
    }
    return [];
  }

  processPostTick(ctx: EncounterContext): EnvironmentalDamage[] {
    for (const targetId of this.shielded) {
      ctx.tickEvents.emit({ type: 'npc_graphic_applied', targetId, spotAnimId: NYLOCAS_SHIELDED_SPOTANIM, height: 0 });
    }
    this.shielded.clear();
    for (const member of ctx.party) {
      if (this.passing.get(member.id) !== ctx.tick) continue;
      this.passing.delete(member.id);
      if (member.actor.alive) this.enter(member, ctx);
    }
    if (this.startTick === null) emitInstanceTimer(ctx.tickEvents, PLAYER_ACTOR_ID, ctx.tick);
    if (this.outcome.phase === 'resolving' && ctx.tick >= this.outcome.completionTick) {
      this.outcome = { ...this.outcome, phase: 'victory' };
    }
    return [];
  }

  private enter(member: EncounterPartyMember, ctx: EncounterContext): void {
    member.walkTo([member.actor.position[0], NYLOCAS_ENTRY_Y]);
    member.bindMovementUntil(ctx.tick + 2);
    if (this.startTick !== null) return;
    this.startTick = ctx.tick;
    // The first wave comes on the second cycle start, so going in on the first tick of one is quickest.
    this.nextWaveTick = nextInstanceCycle(ctx.tick) + NYLOCAS_CYCLE;
  }

  private spawnWave(ctx: EncounterContext): void {
    const spawns = NYLOCAS_WAVES[this.wave];
    this.wave++;
    this.nextWaveTick = this.wave < NYLOCAS_WAVES.length ? ctx.tick + NYLOCAS_WAVE_DELAYS[this.wave - 1] : null;
    for (const { lane, tile, ...spawn } of spawns) {
      this.add(ctx, {
        ...spawn,
        position: tile,
        wave: this.wave,
        split: false,
        cameAlong: `${lane}-${lane === 'south' ? tile[0] : tile[1]}`,
      });
    }
  }

  /** Two small ones for each big one that went, each of any style and bound for any pillar. */
  private spawnSplits(ctx: EncounterContext): void {
    for (const from of this.splitFrom) {
      for (const position of nylocasSplitTiles(from)) {
        const style = NYLOCAS_STYLES[Math.floor(this.random() * NYLOCAS_STYLES.length)];
        this.add(ctx, {
          position,
          wave: this.wave + 1,
          split: true,
          big: false,
          styles: NYLOCAS_STYLE_AGES.map(() => style),
          pillar: NYLOCAS_PILLARS[Math.floor(this.random() * NYLOCAS_PILLARS.length)],
        });
      }
    }
    this.splitFrom = [];
  }

  private add(
    ctx: EncounterContext,
    options: Omit<Parameters<typeof createNylocas>[0], 'id' | 'spawnTick' | 'raidScale'>,
  ): void {
    const id = `nylocas-${this.spawned.length + 1}`;
    this.spawned.push(id);
    ctx.spawnNpc(createNylocas({ ...options, id, spawnTick: ctx.tick, raidScale: this.raidScale }));
    this.alive++;
  }
}
