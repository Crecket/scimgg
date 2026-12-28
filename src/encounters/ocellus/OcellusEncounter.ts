import { z } from 'zod';
import type { NpcActor } from '../../core/actors/NpcActor';
import type { ActorId, NpcFormulaStats } from '../../core/actors/types';
import type { TargetHitParams, TargetHitResolution } from '../../core/combat/CombatSystem';
import { getPlayerEffectiveCombatParams } from '../../core/combat/weaponCombatData';
import type { EncounterCommand } from '../../core/encounters/commands';
import { ACTIVE_ENCOUNTER_OUTCOME, type EncounterOutcome } from '../../core/encounters/outcome';
import type { EncounterSnapshot } from '../../core/encounters/snapshot';
import type {
  Encounter,
  EncounterCommandContext,
  EncounterCompletionOwnership,
  EncounterContext,
  EncounterEngineContext,
  EncounterEngineRules,
  EncounterNpcDefeat,
  EncounterPlayerAttackContext,
  EncounterPlayerAttackInfo,
  EncounterPlayerAttackRef,
  EncounterPlayerAttackStartedInfo,
  EncounterRunStartContext,
  EncounterTickResult,
  EnvironmentalDamage,
  NpcMovementRequest,
} from '../../core/encounters/types';
import { reviveNpc } from '../../core/npcDeath';
import { PLAYER_ACTOR_ID } from '../../core/players/playerIds';
import { mulberry32 } from '../../core/rng';
import { applyOverloadBoost } from '../../core/statLevels';
import type { Coordinate, MechanicsConfig } from '../../types/simulation';
import { arenaOf, FLOOR, islandTiles, isOppositeTank, QUADRANT_STANDS, QUADRANTS, sameTile } from './arena';
import type { OcellusPhase } from './commands';
import {
  OCELLUS_BACKSTAB,
  OCELLUS_BLADE_ID,
  OCELLUS_CENTER_TILE,
  OCELLUS_DEATH_TICKS,
  OCELLUS_DEFENCE_FLOORS,
  OCELLUS_HEAD_ICONS,
  OCELLUS_HP,
  OCELLUS_ID,
  OCELLUS_KIND,
  OCELLUS_LEAD_IN_TICKS,
  OCELLUS_NPC_IDS,
  OCELLUS_P1_HP,
  OCELLUS_P1_STATS,
  OCELLUS_P3_STATS,
  OCELLUS_PLAYER_START,
  OCELLUS_SIZE,
  OCELLUS_SPOTS,
  OCELLUS_START_TILE,
} from './constants';
import { OCELLUS_CONTROLS, OCELLUS_START_KEY, readOcellusStart } from './controls';
import { OcellusFight } from './fight';
import { bladeObject, floorObjects } from './floorObjects';
import { PhaseFour } from './phaseFour';
import { PhaseOne } from './phaseOne';
import { PhaseThree } from './phaseThree';
import { PhaseTwo } from './phaseTwo';
import { OCELLUS_MAX_PARTNERS } from './players';

const NO_ACTION: EncounterTickResult = { environmentalDamages: [] };
const SECOND_FORM_AFTER = 7;
const RIFT_MAX_ROLL = { minimumPercent: 100, rolls: 1 } as const;
const SIPHON_KILL_HEAL = 22;
/** Inferred: an ordinary super potion's worth. */
const AUGMENTER_BOOST = { percent: 0.15, flat: 5 } as const;
const LAUNCHES_KEPT = 12;
/** Policy: where a practice start puts the player. */
const START_TILES: Readonly<Record<OcellusPhase, Coordinate>> = {
  p1: OCELLUS_PLAYER_START,
  p2: [29, 35],
  p3: [27, 35],
  p4: [27, 35],
};
const seedsSchema = z.object({ encounterSeed: z.number().int().min(0).max(0xffffffff) }).strict();
const drawSeed = (): number => Math.floor(Math.random() * 0x100000000);
const launchKey = (id: ActorId, tick: number) => `${id}:${tick}`;

/** What an attack on him was worth as it was made. */
interface Launch {
  readonly tick: number;
  readonly multiplier: number;
}

/**
 * Ocellus, the last fight of the Fractured Archive, for one player or two (docs/encounters/ocellus-facts-spec.md).
 * Hazards resolve at the start of a tick, on the tile each player ended the last one on.
 */
export class OcellusEncounter implements Encounter {
  readonly kind = OCELLUS_KIND;
  readonly maxPartners = OCELLUS_MAX_PARTNERS;
  readonly runStartMechanicsKeys = [OCELLUS_START_KEY];

  private start: OcellusPhase = readOcellusStart(undefined);
  private encounterSeed: number;
  private outcome: EncounterOutcome = ACTIVE_ENCOUNTER_OUTCOME;
  private phase: 1 | 2 | 3 | 4 = 1;
  private fight!: OcellusFight;
  private one!: PhaseOne;
  private two!: PhaseTwo;
  private three!: PhaseThree;
  private four!: PhaseFour;
  private bladeFrom: number | null = null;
  private inPieces = false;
  private defeated = false;
  private cueCutBeforeTick: number | null = null;
  private readonly launches = new Map<string, Launch>();
  private readonly lastAttacks = new Map<ActorId, { readonly tick: number; readonly speed: number }>();
  /** Players whose next attack a dodged chain brought forward. */
  private readonly hastened = new Set<ActorId>();

  constructor(encounterSeed = drawSeed()) {
    this.encounterSeed = encounterSeed >>> 0;
    this.open(0);
  }

  getDefaultPlayerStart(): Coordinate {
    return [...OCELLUS_PLAYER_START];
  }

  getIntroConfig(): null {
    return null;
  }

  configureRunStart(mechanics: Readonly<Partial<MechanicsConfig>>, ctx: EncounterRunStartContext): void {
    const start = readOcellusStart(mechanics[OCELLUS_START_KEY]);
    if (start === this.start) return;
    this.start = start;
    this.reset(this.getSeeds());
    if (!ctx.world.getNpc(OCELLUS_ID)) return;
    ctx.despawnNpc(OCELLUS_ID);
    for (const npc of this.createNpcs()) ctx.spawnNpc(npc);
    ctx.placePlayer([...START_TILES[start]]);
  }

  createNpcs(): NpcActor[] {
    return [this.createBoss(0)];
  }

  reset(seeds?: Record<string, unknown>): void {
    this.encounterSeed = seedsSchema.parse(seeds ?? { encounterSeed: drawSeed() }).encounterSeed;
    this.cueCutBeforeTick = null;
    this.open(0);
  }

  getSeeds(): { encounterSeed: number } {
    return { encounterSeed: this.encounterSeed };
  }

  getDefaultMechanicsConfig(): Partial<MechanicsConfig> {
    return OCELLUS_CONTROLS.defaultMechanicsConfig;
  }

  getArenaConfig() {
    return arenaOf(FLOOR);
  }

  getNpcDamageSourceLabel(): string {
    return 'Ocellus';
  }

  getOutcome(): EncounterOutcome {
    return this.outcome;
  }

  acceptsBossHpChange(): boolean {
    return this.phase !== 2;
  }

  getEngineRules(): EncounterEngineRules {
    return {
      multiCombat: true,
      resolveCreditedTargetHits: true,
      resolveTargetHitDamage: (hit, ctx) => this.resolveHit(hit, ctx),
      playerDamageRoll: (attack) => (this.alwaysMaxes(attack) ? RIFT_MAX_ROLL : null),
      playerAttackAlwaysAccurate: (attack) => this.alwaysMaxes(attack),
    };
  }

  getSnapshot(): EncounterSnapshot {
    const { fight } = this;
    const cueCut = this.cueCutBeforeTick === null ? {} : { cueCutBeforeTick: this.cueCutBeforeTick };
    const sweepTick = this.phase === 3 ? this.three.sweepTick : undefined;
    return {
      kind: OCELLUS_KIND,
      state: this.defeated
        ? cueCut
        : {
            stage: this.phase,
            ...(this.phase === 3 ? { tankId: fight.tankId, quadrant: this.three.stand } : {}),
            ...(this.guard === null ? {} : { guard: this.guard }),
            ...(sweepTick === undefined ? {} : { sweepTick, sweeps: this.three.sweepCount }),
            ...cueCut,
          },
      visuals: {
        objects: [
          ...floorObjects(fight.open, this.inPieces),
          ...(this.phase === 2 ? this.two.objects() : []),
          ...(this.bladeFrom === null ? [] : [bladeObject(this.bladeFrom)]),
          ...fight.shownGround,
        ],
        dangers: [...fight.dangers],
        ground: [...fight.hurtingGround],
        goals: [...fight.goals],
        prayers: [...fight.prayers],
        chains: [...fight.chains],
        open: [...fight.open],
      },
    };
  }

  executeCommand(command: EncounterCommand, ctx: EncounterCommandContext) {
    if (command.encounter !== this.kind || this.outcome.phase !== 'active') return;
    if (readOcellusStart(command.phase) !== command.phase) return;
    // The replacement reuses the old ids, so nothing aimed at the old fight carries over to it.
    ctx.resetPlayerHostileTargets?.();
    for (const { id } of [...ctx.world.getNpcs()]) {
      ctx.world.removePendingHitsBySource(id);
      ctx.despawnNpc(id);
    }
    this.start = command.phase;
    this.open(ctx.tick);
    this.cueCutBeforeTick = ctx.tick;
    ctx.spawnNpc(this.createBoss(ctx.tick));
    return {};
  }

  resolveHazards(ctx: EncounterContext): EnvironmentalDamage[] {
    const boss = ctx.world.getNpc(OCELLUS_ID);
    if (!boss?.alive || this.defeated) return [];
    const { fight } = this;
    if (this.phase === 3) this.three.explode(ctx);
    if (this.phase === 4) this.four.resolve(ctx, boss);
    const damages = fight.takeDue();
    const standing = fight.standing(ctx);
    const on = (tiles: readonly Coordinate[], tile: Coordinate) => tiles.some((other) => sameTile(other, tile));
    // An eruption outside his footprint halves the slam under it a tick later.
    for (const { tick, tiles, source, damage, attackType } of fight.dangers) {
      if (tick !== ctx.tick) continue;
      for (const { id, position } of standing) {
        if (!on(tiles, position)) continue;
        const halved = source === 'Untether' && attackType === 'typeless' && this.erupted.has(id);
        damages.push({
          targetId: id,
          source,
          attackType,
          baseDamage: halved ? [Math.floor(damage[0] / 2), Math.floor(damage[1] / 2)] : [damage[0], damage[1]],
        });
        if (source === 'Untether' && attackType === 'typeless') this.erupted.add(id);
      }
    }
    if (!fight.dangers.some(({ source }) => source === 'Untether')) this.erupted.clear();
    for (const { tiles, span, source, damage } of fight.ground) {
      if (ctx.tick < span[0] || ctx.tick >= span[1]) continue;
      for (const { id, position } of standing) {
        if (on(tiles, position)) {
          damages.push({ targetId: id, source, attackType: 'typeless', baseDamage: [damage[0], damage[1]] });
        }
      }
    }
    fight.forget(ctx.tick);
    return damages;
  }
  private readonly erupted = new Set<ActorId>();

  moveNpc(actor: NpcActor): NpcMovementRequest[] {
    const to = this.fight.walkTo;
    if (actor.id !== OCELLUS_ID || !actor.alive || to === null || sameTile(actor.position, to)) return [];
    const dx = to[0] - actor.position[0];
    const dy = to[1] - actor.position[1];
    // Straight until the rest is diagonal.
    const stepX = Math.abs(dx) >= Math.abs(dy) ? Math.sign(dx) : 0;
    const stepY = Math.abs(dy) >= Math.abs(dx) ? Math.sign(dy) : 0;
    return [{ npcId: actor.id, path: [[actor.position[0] + stepX, actor.position[1] + stepY]] }];
  }

  processNpcTick(actor: NpcActor, ctx: EncounterContext): EncounterTickResult {
    if (actor.id !== OCELLUS_ID || !actor.alive) return NO_ACTION;
    if (this.phase === 1) {
      if (actor.vitals.hp <= 1) this.one.breakShield(ctx, actor);
      this.one.turn(ctx, actor);
    } else if (this.phase === 3) this.three.turn(ctx, actor);
    else if (this.phase === 4) this.three.advanceBombs(ctx, actor);
    const attacks = this.fight.act(ctx, actor);
    return { environmentalDamages: [], npcAttacks: attacks };
  }

  processPostTick(ctx: EncounterContext): EnvironmentalDamage[] {
    if (this.outcome.phase === 'resolving' && ctx.tick >= this.outcome.completionTick) {
      this.outcome = { ...this.outcome, phase: 'victory' };
    }
    return [];
  }

  onPlayerAttackStarted(info: EncounterPlayerAttackStartedInfo, ctx: EncounterPlayerAttackContext): void {
    const player = ctx.world.getPlayerById(info.sourceId);
    if (!player || info.via === 'thrall') return;
    const { attackSpeed: speed } = getPlayerEffectiveCombatParams(player);
    const last = this.lastAttacks.get(player.id);
    this.lastAttacks.set(player.id, { tick: info.tick, speed });
    // The max hit falls by as much as the dodge took off the wait.
    let multiplier = this.hastened.delete(player.id) && last ? Math.min(1, (info.tick - last.tick) / last.speed) : 1;
    if (info.targetId !== OCELLUS_ID) return;
    const boss = ctx.world.getNpc(OCELLUS_ID);
    if (!boss) return;
    if (this.phase === 1) this.fight.healPlayer(ctx, player.id, this.one.spendCharges(player.id));
    const tank = ctx.world.getPlayerById(this.fight.tankId);
    if (
      this.phase === 3 &&
      !this.three.floating &&
      tank?.alive &&
      tank.id !== player.id &&
      isOppositeTank(player.position, tank.position, boss.position)
    ) {
      multiplier *= OCELLUS_BACKSTAB;
    }
    for (const [key, { tick }] of this.launches) if (tick < info.tick - LAUNCHES_KEPT) this.launches.delete(key);
    if (multiplier !== 1) this.launches.set(launchKey(player.id, info.tick), { tick: info.tick, multiplier });
  }

  onPlayerAttackResolved(info: EncounterPlayerAttackInfo, ctx: EncounterPlayerAttackContext): void {
    const target = ctx.world.getNpc(info.targetId);
    if (!target) return;
    if (target.id === OCELLUS_BLADE_ID) {
      this.two.store(target, info.effectiveDamage);
      return;
    }
    const bomb = this.three.bombs.find(({ id }) => id === target.id);
    if (!bomb || info.hpBefore <= 0 || info.hpAfter > 0) return;
    // Thralls are the user's.
    const killer = ctx.world.getPlayerById(info.via === 'thrall' ? PLAYER_ACTOR_ID : info.sourceId);
    if (!killer?.alive) return;
    if (bomb.kind === 'rift') ctx.resetPlayerAttackDelay();
    else if (bomb.kind === 'siphon') this.fight.healPlayer(ctx, killer.id, SIPHON_KILL_HEAL);
    else killer.stats = applyOverloadBoost(killer.stats, AUGMENTER_BOOST.percent, AUGMENTER_BOOST.flat);
  }

  onNpcDefeated(defeat: EncounterNpcDefeat, ctx: EncounterContext, ownership: EncounterCompletionOwnership): void {
    const boss = ctx.world.getNpc(OCELLUS_ID);
    // A phase jump after a practice kill replaces him before the engine delivers the defeat.
    if (defeat.npcId !== OCELLUS_ID || !boss || boss.death?.killTick !== defeat.tick) return;
    if (ownership === 'encounter-owned' && this.phase !== 4) {
      // Only what no rule sees, such as a burn, gets past the last hitpoint of an earlier phase.
      reviveNpc(boss);
      boss.vitals = { ...boss.vitals, hp: 1 };
      return;
    }
    this.defeated = true;
    this.fight.cancel();
    this.fight.ground = [];
    this.three.clearBombs(ctx);
    this.four.stop();
    delete boss.headIcon;
    this.fight.onHim(ctx, OCELLUS_SPOTS.death);
    if (ownership !== 'encounter-owned') return;
    this.outcome = {
      phase: 'resolving',
      decisiveTick: defeat.tick,
      completionTick: defeat.tick + OCELLUS_DEATH_TICKS,
      primaryActorId: OCELLUS_ID,
      completionActorIds: [OCELLUS_ID],
    };
  }

  private get guard(): 'melee' | 'range' | null {
    if (this.phase === 1) return this.one.praysMelee ? 'melee' : null;
    if (this.phase === 3) return this.three.meleeImmune ? 'melee' : null;
    return this.phase === 4 ? this.four.deflects : null;
  }

  private alwaysMaxes({ targetId, style }: EncounterPlayerAttackRef): boolean {
    const kind = this.three.bombs.find(({ id }) => id === targetId)?.kind;
    return kind === 'rift' || (kind === 'siphon' && style === 'range') || (kind === 'augmenter' && style === 'magic');
  }

  private resolveHit(hit: TargetHitParams, { player }: EncounterEngineContext): TargetHitResolution {
    const { target, style, via, launchTick } = hit;
    let { damage } = hit;
    if (target.id !== OCELLUS_ID) return { kind: 'damage', damage };
    const melee = style === 'melee';
    if (
      melee &&
      (target.headIcon === OCELLUS_HEAD_ICONS.protectMelee || (this.phase === 3 && this.three.meleeImmune))
    ) {
      return { kind: 'damage', damage: 0 };
    }
    if (via === undefined) damage *= this.launches.get(launchKey(player.id, launchTick))?.multiplier ?? 1;
    if (this.phase === 3 && this.three.halved) damage /= 2;
    damage = Math.floor(damage);
    if (this.phase !== 4) return { kind: 'damage', damage: Math.min(damage, Math.max(0, target.vitals.hp - 1)) };
    if (style === this.four.deflects) {
      if (damage > 0) this.fight.hurt(player.id, 'Deflected damage', 'typeless', [damage, damage]);
      return { kind: 'damage', damage: 0 };
    }
    return { kind: 'damage', damage };
  }

  /** Sets up the fight that opens on `tick`, from this run's start. */
  private open(tick: number): void {
    this.outcome = ACTIVE_ENCOUNTER_OUTCOME;
    this.defeated = false;
    this.bladeFrom = null;
    this.inPieces = false;
    this.launches.clear();
    this.lastAttacks.clear();
    this.hastened.clear();
    this.erupted.clear();
    const fight = new OcellusFight(mulberry32(this.encounterSeed));
    this.fight = fight;
    this.phase = Number(this.start[1]) as 1 | 2 | 3 | 4;
    this.one = new PhaseOne(fight, (broken) =>
      fight.at(broken + SECOND_FORM_AFTER, (ctx, boss) => {
        this.phase = 2;
        this.openTwo(ctx, boss);
      }),
    );
    this.two = new PhaseTwo(fight, (thirdForm) =>
      fight.at(thirdForm, (ctx, boss) => {
        this.phase = 3;
        this.bladeFrom = null;
        this.openThree(ctx, boss);
      }),
    );
    this.three = new PhaseThree(fight, (end, quadrant) =>
      fight.at(end, (ctx, boss) => {
        this.phase = 4;
        this.four.open(ctx, boss, quadrant, this.three);
      }),
    );
    this.four = new PhaseFour(fight, (ctx, id, ticks) => {
      if (ticks <= 0) return;
      this.hastened.add(id);
      ctx.grantNextAttackSpeedup(id, ticks);
    });
    const opens = tick + OCELLUS_LEAD_IN_TICKS;
    // The floor is the engine's by now, so an earlier fight's gives way on the first turn.
    if (this.start !== 'p4') fight.at(tick + 1, () => fight.setFloor(FLOOR, QUADRANTS));
    if (this.start === 'p1') this.one.open(tick);
    else if (this.start === 'p2') fight.at(opens, (ctx, boss) => this.openTwo(ctx, boss));
    else if (this.start === 'p3') fight.at(opens, (ctx, boss) => this.openThree(ctx, boss));
    else {
      this.inPieces = true;
      fight.open = ['sw'];
      fight.at(tick + 1, (ctx) => {
        fight.setFloor(islandTiles('sw'), ['sw']);
        fight.keepOnFloor(ctx);
      });
      fight.at(opens, (ctx, boss) => this.four.open(ctx, boss, 'sw', this.three));
    }
  }

  private openTwo(ctx: EncounterContext, boss: NpcActor): void {
    this.two.open(ctx, boss, (tick) => {
      this.bladeFrom = tick;
    });
  }

  private openThree(ctx: EncounterContext, boss: NpcActor): void {
    this.three.open(ctx, boss);
    this.fight.at(ctx.tick + 1, () => {
      this.inPieces = true;
    });
  }

  private createBoss(tick: number): NpcActor {
    const { start } = this;
    const first = start === 'p1';
    const maxHp = first ? OCELLUS_P1_HP : OCELLUS_HP;
    const position = first ? OCELLUS_START_TILE : start === 'p4' ? QUADRANT_STANDS.sw : OCELLUS_CENTER_TILE;
    const stats: NpcFormulaStats = first ? OCELLUS_P1_STATS : OCELLUS_P3_STATS;
    return {
      id: OCELLUS_ID,
      npcTypeId: first ? OCELLUS_NPC_IDS.p1 : start === 'p4' ? OCELLUS_NPC_IDS.p3 : OCELLUS_NPC_IDS.p2,
      archetypeId: 'Ocellus',
      kind: 'npc',
      role: 'boss',
      size: OCELLUS_SIZE,
      position: [...position],
      previousPosition: [...position],
      alive: true,
      facing: 0,
      history: new Map(),
      spawnTick: tick,
      vitals: { hp: start === 'p4' ? Math.floor(maxHp / 4) : maxHp, maxHp },
      formulaStats: structuredClone(stats),
      defenceDrainFloor: first ? OCELLUS_DEFENCE_FLOORS.p1 : OCELLUS_DEFENCE_FLOORS.p3,
      alwaysShowHealthBar: true,
      healthBarWhenUntargetable: true,
      ...(first ? {} : { untargetable: true as const }),
      combat: {
        attackSpeed: 5,
        attackRange: 10,
        attackStyle: 'typeless',
        targetId: null,
        nextActionTick: 0,
        lastAttackTick: null,
        animations: { idle: null, walk: null, run: null, attack: null, death: null },
      },
    };
  }
}
