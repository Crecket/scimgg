import { z } from 'zod';
import type { NpcActor } from '../../core/actors/NpcActor';
import type { ActorId } from '../../core/actors/types';
import type { ArenaConfig } from '../../core/arena/ArenaConfig';
import { generatorDecisionRandom } from '../../core/decisionRandom';
import { ACTIVE_ENCOUNTER_OUTCOME, type EncounterOutcome } from '../../core/encounters/outcome';
import type { EncounterSnapshot } from '../../core/encounters/snapshot';
import type {
  Encounter,
  EncounterCompletionOwnership,
  EncounterContext,
  EncounterEngineContext,
  EncounterEngineRules,
  EncounterInput,
  EncounterLocInteraction,
  EncounterLocInteractionTarget,
  EncounterNpcDefeat,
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
  NYLOCAS_DEATH_SPOTANIMS,
  NYLOCAS_LIFETIME,
  NYLOCAS_PILLAR_HP_BY_SCALE,
  NYLOCAS_PILLARS,
  NYLOCAS_REMOVAL_TICKS,
  NYLOCAS_ROOM_FLOOR,
  NYLOCAS_SHIELDED_SPOTANIM,
  NYLOCAS_STYLE_AGES,
  NYLOCAS_STYLES,
  NYLOCAS_SWING_DELAY,
  type NylocasPillar,
} from '../../npcs/nylocas/constants';
import { nylocasShutsOut } from '../../npcs/nylocas/foreseenDeath';
import {
  createNylocas,
  losePillar,
  nylocasAge,
  nylocasDefinition,
  nylocasSplitTiles,
  nylocasStyleAt,
} from '../../npcs/nylocas/nylocas';
import { createNylocasPillar, nylocasPillarDefinition, nylocasPillarId } from '../../npcs/nylocas/pillars';
import {
  createVasilias,
  VASILIAS_ID,
  VASILIAS_REMOVAL_TICKS,
  vasiliasDefinition,
  vasiliasStyleAt,
} from '../../npcs/nylocas/vasilias';
import { actorVisualTarget } from '../../npcs/projectileCue';
import type { Coordinate, MechanicsConfig } from '../../types/simulation';
import { emitInstanceTimer, nextInstanceCycle } from '../instanceTimer';
import { effectiveRaidScale, RAID_SCALE_KEY } from '../raidScale';
import { NYLOCAS_ARENA } from './arena';
import {
  NYLOCAS_BARRIER,
  NYLOCAS_BARRIER_KEY,
  NYLOCAS_BOSS_DELAY,
  NYLOCAS_COLLAPSE_DAMAGE,
  NYLOCAS_COLLAPSE_DELAY,
  NYLOCAS_CORRIDOR,
  NYLOCAS_ENTRY_Y,
  NYLOCAS_KIND,
  NYLOCAS_MAX_RAID_SCALE,
  NYLOCAS_PLAYER_START,
  NYLOCAS_ROCKFALL_HEIGHT,
  NYLOCAS_ROCKFALL_SPOTANIM,
} from './constants';
import { NYLOCAS_CONTROLS, NYLOCAS_START_KEY, type NylocasStart, readNylocasStart } from './controls';
import { NYLOCAS_MAX_PARTNERS } from './players';
import { NYLOCAS_ROLE_KEY } from './roles';
import { formatRoomTime } from './roomTime';
import { NYLOCAS_CYCLE, NYLOCAS_WAVE_DELAYS, NYLOCAS_WAVES, nylocasCap } from './waves';

const seedsSchema = z.object({ encounterSeed: z.number().int().min(0).max(0xffffffff) }).strict();
const drawSeed = (): number => Math.floor(Math.random() * 0x100000000);

type Support = { hp: number; fellOn: number | null };
const standingPillars = (hp: number): Record<NylocasPillar, Support> => ({
  NW: { hp, fellOn: null },
  NE: { hp, fellOn: null },
  SW: { hp, fellOn: null },
  SE: { hp, fellOn: null },
});

/** Tiles between a player and the nearest tile of an NPC, 0 under it. */
function distanceTo(actor: NpcActor, [x, y]: Coordinate): number {
  const [left, bottom] = actor.position;
  const reach = actor.size - 1;
  return Math.max(left - x, x - (left + reach), bottom - y, y - (bottom + reach), 0);
}

/**
 * The Nylocas room, Normal Mode (docs/encounters/nylocas-facts-spec.md): the waves, then Nylocas Vasilias. The
 * run opens outside the barrier, and is lost once all four supports have fallen.
 */
export class NylocasEncounter implements Encounter {
  readonly kind = NYLOCAS_KIND;
  readonly maxPartners = NYLOCAS_MAX_PARTNERS;
  readonly runStartMechanicsKeys = [NYLOCAS_ROLE_KEY, NYLOCAS_START_KEY, RAID_SCALE_KEY];

  private readonly definitions = new NpcDefinitionCollection([
    nylocasDefinition.register({
      partnerRolls: (id) => this.partnerRolls.get(id),
      swingAtPillar: (pillar, tick) => this.swings.push({ pillar, lands: tick + NYLOCAS_SWING_DELAY }),
    }),
    nylocasPillarDefinition.register(undefined),
    vasiliasDefinition.register({ partnerRolls: (id) => this.partnerRolls.get(id) }),
  ]);
  private partnerRolls: ReadonlyMap<ActorId, () => number> = new Map();
  private start: NylocasStart = readNylocasStart(undefined);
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
  private pillars = standingPillars(this.pillarHp);
  /** Swings at the supports that have yet to land. */
  private swings: { readonly pillar: NylocasPillar; readonly lands: number }[] = [];
  /** The tick the boss drops in, once the waves are cleared. */
  private bossTick: number | null = null;
  /** What players take of their own hits on him in the wrong style, on the tick they land. */
  private reflected: EnvironmentalDamage[] = [];

  constructor(encounterSeed = drawSeed()) {
    this.encounterSeed = encounterSeed >>> 0;
    this.random = mulberry32(this.encounterSeed);
  }

  private get pillarHp(): number {
    return NYLOCAS_PILLAR_HP_BY_SCALE[this.raidScale - 1];
  }

  getDefaultPlayerStart(): Coordinate {
    return [...NYLOCAS_PLAYER_START];
  }

  getIntroConfig(): null {
    return null;
  }

  configureRunStart(mechanics: Readonly<Partial<MechanicsConfig>>, ctx: EncounterRunStartContext): void {
    this.start = readNylocasStart(mechanics[NYLOCAS_START_KEY]);
    this.raidScale = effectiveRaidScale(mechanics, ctx.world.getPlayers().length, NYLOCAS_MAX_RAID_SCALE);
    this.pillars = standingPillars(this.pillarHp);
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
    this.pillars = standingPillars(this.pillarHp);
    this.swings = [];
    this.bossTick = null;
    this.reflected = [];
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
    return NYLOCAS_ARENA;
  }

  getNpcDamageSourceLabel(sourceId?: string): string {
    return sourceId === VASILIAS_ID ? 'Nylocas Vasilias' : 'Nylocas';
  }

  getOutcome(): EncounterOutcome {
    return this.outcome;
  }

  acceptsBossHpChange(): boolean {
    return this.bossTick !== null && this.outcome.phase === 'active';
  }

  getSnapshot(): EncounterSnapshot {
    const { wave, alive, startTick } = this;
    return {
      kind: NYLOCAS_KIND,
      state: {
        ...{ wave, alive, cap: nylocasCap(wave), stalls: this.stalls, startTick, bossTick: this.bossTick },
        pillars: NYLOCAS_PILLARS.map((key) => ({ key, ...this.pillars[key] })),
      },
      visuals: {},
    };
  }

  getEngineRules(): EncounterEngineRules {
    return {
      grantsExperience: (target, style, { player, tick, world }) =>
        !nylocasShutsOut(target as NpcActor, player.id, style, { tick, pendingHits: world.pendingHits }),
      resolveTargetHitDamage: ({ target, style, damage, launchTick }, { player, tick }) => {
        const boss = vasiliasDefinition.getState(target as NpcActor);
        if (boss) {
          if (style === vasiliasStyleAt(boss, launchTick)) return { kind: 'damage', damage };
          if (damage > 0) {
            this.reflected.push({
              targetId: player.id,
              source: 'Nylocas Vasilias',
              attackType: 'typeless',
              baseDamage: damage,
            });
          }
          return { kind: 'heal', amount: damage };
        }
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
    const damages = this.fallingRocks(ctx);
    for (const npc of ctx.world.getAllNpcs()) {
      const state = nylocasDefinition.getState(npc);
      if (!state || !npc.alive) continue;
      const age = nylocasAge(npc, ctx.tick);
      if (age !== NYLOCAS_BURST_AGE) continue;
      if (state.big) {
        emitEncounterVisual(ctx.tickEvents, {
          animations: [{ actorId: npc.id, clipId: 'burst', delayCycles: 0 }],
          projectiles: [],
          graphics: [],
        });
      }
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
    if (vasiliasDefinition.isActor(actor)) {
      if (actor.death?.status === 'started' && ctx.tick >= actor.death.processTick + VASILIAS_REMOVAL_TICKS)
        ctx.despawnNpc(actor.id);
      return;
    }
    const state = nylocasDefinition.getState(actor);
    if (!state) return;
    const size = state.big ? 'big' : 'small';
    const due = actor.alive
      ? nylocasAge(actor, ctx.tick) >= NYLOCAS_LIFETIME[size]
      : actor.death?.status === 'started' && ctx.tick >= actor.death.processTick + NYLOCAS_REMOVAL_TICKS[size];
    if (!due) return;
    if (state.big) this.splitFrom.push([...actor.position]);
    else {
      const looks = NYLOCAS_DEATH_SPOTANIMS[nylocasStyleAt(state, nylocasAge(actor, ctx.tick))];
      emitEncounterVisual(ctx.tickEvents, {
        animations: [],
        projectiles: [],
        graphics: [
          {
            spotAnimId: actor.alive ? looks.burst : looks.killed,
            target: { kind: 'tile', position: [...actor.position] },
            delayCycles: 0,
            height: 0,
          },
        ],
      });
    }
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
    this.landSwings(ctx);
    this.spawnSplits(ctx);
    this.alive = ctx.world.getAllNpcs().filter((npc) => nylocasDefinition.isActor(npc)).length;
    if (this.nextWaveTick === ctx.tick) {
      if (this.alive >= nylocasCap(this.wave)) {
        this.stalls++;
        this.nextWaveTick += NYLOCAS_CYCLE;
      } else this.spawnWave(ctx);
    }
    if (this.wave === NYLOCAS_WAVES.length && this.alive === 0) {
      this.bossTick ??= nextInstanceCycle(this.lastGoneTick) + NYLOCAS_BOSS_DELAY;
      if (ctx.tick === this.bossTick) {
        ctx.spawnNpc(createVasilias(ctx.tick, this.raidScale));
        emitEncounterVisual(ctx.tickEvents, {
          animations: [{ actorId: VASILIAS_ID, clipId: 'arrive', delayCycles: 0 }],
          projectiles: [],
          graphics: [],
        });
      }
    }
    this.showPillars(ctx);
    return [];
  }

  onNpcDefeated(defeat: EncounterNpcDefeat, _ctx: EncounterContext, ownership: EncounterCompletionOwnership): void {
    if (defeat.npcId !== VASILIAS_ID || ownership !== 'encounter-owned') return;
    this.outcome = {
      phase: 'resolving',
      decisiveTick: defeat.tick,
      // The room is over on the first tick of a cycle once he is gone.
      completionTick: nextInstanceCycle(defeat.tick + VASILIAS_REMOVAL_TICKS + 1),
      primaryActorId: VASILIAS_ID,
      completionActorIds: [VASILIAS_ID],
    };
  }

  processPostTick(ctx: EncounterContext): EnvironmentalDamage[] {
    for (const targetId of this.shielded) {
      ctx.tickEvents.emit({ type: 'npc_graphic_applied', targetId, spotAnimId: NYLOCAS_SHIELDED_SPOTANIM, height: 0 });
    }
    this.shielded.clear();
    const { reflected } = this;
    this.reflected = [];
    for (const member of ctx.party) {
      if (this.passing.get(member.id) !== ctx.tick) continue;
      this.passing.delete(member.id);
      if (member.actor.alive) this.enter(member, ctx);
    }
    if (this.startTick === null) emitInstanceTimer(ctx.tickEvents, PLAYER_ACTOR_ID, ctx.tick);
    if (this.outcome.phase === 'resolving' && ctx.tick >= this.outcome.completionTick) {
      this.outcome = { ...this.outcome, phase: 'victory' };
      if (this.start === 'waves' && this.startTick !== null) {
        const time = formatRoomTime(ctx.tick - this.startTick);
        ctx.tickEvents.emit({
          type: 'game_message',
          kind: 'game',
          segments: [{ text: `Wave 'The Nylocas' (Normal Mode) complete! Duration: ${time}` }],
        });
      }
    }
    return reflected;
  }

  private enter(member: EncounterPartyMember, ctx: EncounterContext): void {
    member.walkTo([member.actor.position[0], NYLOCAS_ENTRY_Y]);
    member.bindMovementUntil(ctx.tick + 2);
    if (this.startTick !== null) return;
    this.startTick = ctx.tick;
    // Everyone else at the barrier is clicking it, so they go in on this tick too (`processPostTick`).
    for (const { id, actor } of ctx.party) {
      if (id !== member.id && actor.position[1] === NYLOCAS_CORRIDOR.minY) this.passing.set(id, ctx.tick);
    }
    for (const pillar of NYLOCAS_PILLARS) ctx.spawnNpc(createNylocasPillar(pillar, ctx.tick, this.pillarHp));
    if (this.start === 'boss') {
      this.wave = NYLOCAS_WAVES.length;
      this.lastGoneTick = ctx.tick;
      return;
    }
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
        pillar: spawn.pillar !== null && this.pillars[spawn.pillar].fellOn === null ? spawn.pillar : null,
        position: tile,
        wave: this.wave,
        split: false,
        cameAlong: `${lane}-${lane === 'south' ? tile[0] : tile[1]}`,
      });
    }
  }

  /** Takes off what the swings of a tick ago do. One that falls sends every Nylocas bound for it after the players. */
  private landSwings(ctx: EncounterContext): void {
    for (const { pillar, lands } of this.swings) {
      const support = this.pillars[pillar];
      if (lands > ctx.tick || support.hp === 0) continue;
      support.hp--;
      if (support.hp > 0) continue;
      support.fellOn = ctx.tick;
      ctx.despawnNpc(nylocasPillarId(pillar));
      for (const npc of ctx.world.getAllNpcs()) {
        const state = nylocasDefinition.getState(npc);
        if (state && npc.alive && state.pillar === pillar) losePillar(npc, state, ctx.tick);
      }
    }
    this.swings = this.swings.filter(({ lands }) => lands > ctx.tick);
  }

  /** What a fallen support brings down on everyone in the room. With the last one the whole roof comes. */
  private fallingRocks(ctx: EncounterContext): EnvironmentalDamage[] {
    const fell = NYLOCAS_PILLARS.flatMap((key) => this.pillars[key].fellOn ?? []);
    const last = fell.length === NYLOCAS_PILLARS.length ? Math.max(...fell) : null;
    const inside = ctx.party.filter(
      ({ actor, position }) => actor.alive && NYLOCAS_ROOM_FLOOR.has(`${position[0]},${position[1]}`),
    );
    if (fell.includes(ctx.tick - NYLOCAS_COLLAPSE_DELAY + 1)) {
      emitEncounterVisual(ctx.tickEvents, {
        animations: [],
        projectiles: [],
        graphics: inside.map(({ actor }) => ({
          spotAnimId: NYLOCAS_ROCKFALL_SPOTANIM,
          target: actorVisualTarget(actor),
          delayCycles: 0,
          height: NYLOCAS_ROCKFALL_HEIGHT,
        })),
      });
    }
    return fell
      .filter((tick) => tick + NYLOCAS_COLLAPSE_DELAY === ctx.tick)
      .flatMap((tick) =>
        inside.map(({ id, actor }) => ({
          targetId: id,
          source: 'Falling rocks',
          attackType: 'typeless' as const,
          baseDamage: tick === last ? Math.max(actor.vitals.hp, actor.vitals.maxHp) : [...NYLOCAS_COLLAPSE_DAMAGE],
        })),
      );
  }

  /** The bar on each damaged support, and until the boss comes the four together over the room. */
  private showPillars(ctx: EncounterContext): void {
    const bossCame = this.bossTick !== null && ctx.tick >= this.bossTick;
    const hp = NYLOCAS_PILLARS.reduce((sum, key) => sum + this.pillars[key].hp, 0);
    let named = bossCame;
    for (const npc of ctx.world.getAllNpcs()) {
      const pillar = nylocasPillarDefinition.getState(npc)?.pillar;
      if (pillar === undefined) continue;
      npc.vitals.hp = this.pillars[pillar].hp;
      npc.alwaysShowHealthBar = npc.vitals.hp < npc.vitals.maxHp;
      npc.hudName = named ? undefined : 'Pillars';
      npc.hudVitals = named ? undefined : { hp, maxHp: this.pillarHp * NYLOCAS_PILLARS.length };
      named = true;
    }
  }

  /** Two small ones for each big one that went, each of any style and bound for any pillar that stands. */
  private spawnSplits(ctx: EncounterContext): void {
    const standing = NYLOCAS_PILLARS.filter((key) => this.pillars[key].fellOn === null);
    for (const from of this.splitFrom) {
      for (const position of nylocasSplitTiles(from)) {
        const style = NYLOCAS_STYLES[Math.floor(this.random() * NYLOCAS_STYLES.length)];
        this.add(ctx, {
          position,
          wave: this.wave + 1,
          split: true,
          big: false,
          styles: NYLOCAS_STYLE_AGES.map(() => style),
          pillar: standing[Math.floor(this.random() * standing.length)] ?? null,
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
