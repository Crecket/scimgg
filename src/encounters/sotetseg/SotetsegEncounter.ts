import { z } from 'zod';
import type { NpcActor } from '../../core/actors/NpcActor';
import type { ActorId } from '../../core/actors/types';
import { chebyshevDistanceToRect } from '../../core/combat/chebyshevDistance';
import { didPrayCorrectly } from '../../core/combat/damageCalculation';
import { resolveAttackRequest } from '../../core/combat/npcAttackRequest';
import { chebyshevDistance, exactBearing } from '../../core/coordinates';
import { ACTIVE_ENCOUNTER_OUTCOME, type EncounterOutcome } from '../../core/encounters/outcome';
import type { EncounterSnapshot } from '../../core/encounters/snapshot';
import type {
  Encounter,
  EncounterCommandContext,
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
  ImmediateNpcImpact,
  NpcMovementRequest,
} from '../../core/encounters/types';
import { emitEncounterVisual } from '../../core/events/encounterVisual';
import { createNpcDefinition, NpcDefinitionCollection } from '../../core/npcs';
import { PLAYER_ACTOR_ID } from '../../core/players/playerIds';
import { mulberry32 } from '../../core/rng';
import { actorVisualTarget, npcProjectileSource } from '../../npcs/projectileCue';
import type { Coordinate, MechanicsConfig, NpcAttackTimer } from '../../types/simulation';
import { effectiveRaidScale, RAID_SCALE_KEY } from '../raidScale';
import { sotetsegPlaceholderArena } from './arena';
import {
  SOTETSEG_ATTACK_SPEED,
  SOTETSEG_BALL_FLIGHT,
  SOTETSEG_BALL_MESSAGE_COLOR,
  SOTETSEG_BALL_RECOVERY,
  SOTETSEG_BALL_SHOT,
  SOTETSEG_BOUNDS,
  SOTETSEG_DEFENCE_FLOOR,
  SOTETSEG_FIRST_ATTACK,
  SOTETSEG_HP_BY_SCALE,
  SOTETSEG_ID,
  SOTETSEG_KIND,
  SOTETSEG_LOC_INTERACTIONS,
  SOTETSEG_MAX_RAID_SCALE,
  SOTETSEG_MAZE_RECOVERY,
  SOTETSEG_MAZE_SHARES,
  SOTETSEG_MAZE_TELEPORT,
  SOTETSEG_MELEE_CHANCE,
  SOTETSEG_MELEE_MAX_HIT,
  SOTETSEG_NPC_ID,
  SOTETSEG_ORB_FLIGHT,
  SOTETSEG_ORB_MAX_HIT,
  SOTETSEG_ORB_SHOT,
  SOTETSEG_ORBS_BEFORE_BALL,
  SOTETSEG_PORTAL_DELAY,
  SOTETSEG_PORTAL_KEY,
  SOTETSEG_PRAYER_LOCKOUT,
  SOTETSEG_RICOCHET_FLIGHT,
  SOTETSEG_ROOM_CYCLE,
  SOTETSEG_RUNNER_CHIP_DAMAGE,
  SOTETSEG_RUNNER_CHIP_DELAY,
  SOTETSEG_RUNNER_CHIP_INTERVAL,
  SOTETSEG_RUNNER_RETURN,
  SOTETSEG_RUNNER_START,
  SOTETSEG_SIZE,
  SOTETSEG_SOUND_EVENT,
  SOTETSEG_SPOTS,
  SOTETSEG_STATS,
  SOTETSEG_TEAM_START,
  SOTETSEG_TELEPORT_SEQ,
  SOTETSEG_TILE,
  SOTETSEG_TORNADO_DAMAGE,
  SOTETSEG_TORNADO_ID,
  SOTETSEG_TORNADO_NPC_ID,
  SOTETSEG_TORNADO_SIZE,
  SOTETSEG_WRONG_TILE_REACH,
  type SotetsegSound,
  sotetsegBallShare,
  sotetsegWrongTileDamage,
  sotetsegWrongTileSplash,
} from './constants';
import {
  readSotetsegMazeRole,
  readSotetsegStart,
  SOTETSEG_CONTROLS,
  SOTETSEG_MAZE_ROLE_KEY,
  SOTETSEG_PRACTICE_PHASES,
  SOTETSEG_START_KEY,
  type SotetsegMazeRole,
  type SotetsegStart,
} from './controls';
import { drawMazePath, isInShadowRealm, isOnMaze, MAZE, mazeRow, toArenaTile, toShadowTile } from './maze';
import { SOTETSEG_MAX_PARTNERS, sotetsegPlayerStart } from './players';
import { type SotetsegMaze, sotetsegRoomTick } from './snapshot';

const NO_ACTION: EncounterTickResult = { environmentalDamages: [] };
/** Towards the entrance. */
const FACING_SOUTH = 0;
const FACING_NORTH = 1024;
const FACING_EAST = 1536;
const DEATH_TICKS = 4;
const seedsSchema = z.object({ encounterSeed: z.number().int().min(0).max(0xffffffff) }).strict();
const drawSeed = (): number => Math.floor(Math.random() * 0x100000000);
const key = ([x, y]: Coordinate): string => `${x},${y}`;

type OrbStyle = 'magic' | 'range';
type Orb = {
  readonly style: OrbStyle;
  readonly targetId: ActorId;
  readonly lands: number;
  /** His own shot splits as it lands; what it splits into does not. */
  readonly splits: boolean;
};
type Ball = { readonly targetId: ActorId; readonly lands: number; readonly hpBefore: Map<ActorId, number> };
type Maze = SotetsegMaze & {
  readonly safe: ReadonlySet<string>;
  /** The partners out of the user's sight: the runner, or everyone else when the user runs. */
  readonly hidden: readonly ActorId[];
  readonly isAlone: boolean;
  /** The tornado is in the Shadow Realm, after the only player left. */
  readonly isTornadoBelow: boolean;
  /** The tick the runner steps into the portal on, once they are in front of it. */
  readonly leavesOn: number | null;
  /** Who the last tick's wrong tiles still hurt, and by which rule. */
  readonly pending: readonly WrongTileHit[];
};
/** From the tornado's south-west tile to its middle one. */
const TORNADO_REACH = (SOTETSEG_TORNADO_SIZE - 1) / 2;
const middleOf = ([x, y]: readonly [number, number]): Coordinate => [x + TORNADO_REACH, y + TORNADO_REACH];
type WrongTileHit = { readonly targetId: ActorId; readonly damage: (hp: number) => number };

/** He keeps his own clock, so the attack timer asks the fight for it. */
const definition = createNpcDefinition<Record<string, never>, { attackTimer(): NpcAttackTimer | null }>({
  id: SOTETSEG_ID,
  move: false,
  attackTimer: ({ actor, config }) => (actor.alive ? config.attackTimer() : null),
});

function createNpc(form: {
  id: string;
  npcTypeId: number;
  position: Coordinate;
  size: number;
  hp: number;
  role: 'boss' | 'npc';
  tick: number;
}): NpcActor {
  const { hp, tick, ...rest } = form;
  return {
    ...rest,
    archetypeId: 'Sotetseg',
    kind: 'npc',
    position: [...form.position],
    previousPosition: [...form.position],
    alive: true,
    facing: 0,
    history: new Map(),
    spawnTick: tick,
    vitals: { hp, maxHp: hp },
    combat: {
      attackSpeed: SOTETSEG_ATTACK_SPEED,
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
 * Normal Mode Sotetseg (docs/encounters/sotetseg-facts-spec.md). The chosen runner goes through the Shadow Realm's copy
 * of the maze. The maze is kept in the arena's tiles for both.
 */
export class SotetsegEncounter implements Encounter {
  readonly kind = SOTETSEG_KIND;
  readonly maxPartners = SOTETSEG_MAX_PARTNERS;
  readonly runStartMechanicsKeys = [SOTETSEG_START_KEY, RAID_SCALE_KEY];

  private raidScale = 1;
  private start: SotetsegStart = 'range';
  private mazeRole: SotetsegMazeRole = 'random';
  private encounterSeed: number;
  private random: () => number;
  private outcome: EncounterOutcome = ACTIVE_ENCOUNTER_OUTCOME;
  private nextAttack = SOTETSEG_FIRST_ATTACK;
  private orbsShot = 0;
  private orbs: Orb[] = [];
  private ball: Ball | null = null;
  private mazesBegun = 0;
  private teleportOn: number | null = null;
  private maze: Maze | null = null;
  /** The tick of the last practice jump. */
  private jumpedOn: number | null = null;
  /** The runner of a maze that was broken off, to be brought back up on the next tick. */
  private strandedRunner: ActorId | null = null;
  /** From a maze's teleport to his first attack after it he stays turned to the entrance. */
  private looksAway = false;
  /** The tornado's place on the path. */
  private tornadoAt = 0;
  private readonly definitions = new NpcDefinitionCollection([
    definition.register({
      attackTimer: () =>
        this.teleportOn === null && this.maze === null
          ? { nextAttackTick: this.nextAttack, attackSpeed: SOTETSEG_ATTACK_SPEED }
          : null,
    }),
  ]);
  /** What names the hit being dealt, while it is one of his projectiles. */
  private landing: string | null = null;
  /** The room is older than the fight, so where its cycle is differs from run to run. */
  private roomOffset: number;
  /** The same for the clock of the runner's damage. */
  private chipOffset: number;

  constructor(encounterSeed = drawSeed()) {
    this.encounterSeed = encounterSeed >>> 0;
    this.random = mulberry32(this.encounterSeed);
    this.roomOffset = this.drawRoomOffset();
    this.chipOffset = this.drawChipOffset();
  }

  getDefaultPlayerStart(mechanics: Readonly<Partial<MechanicsConfig>>): Coordinate {
    return sotetsegPlayerStart(mechanics);
  }

  getIntroConfig(): null {
    return null;
  }

  configureRunStart(mechanics: Readonly<Partial<MechanicsConfig>>, ctx: EncounterRunStartContext): void {
    // The run's partners are in the world before it is set up.
    const raidScale = effectiveRaidScale(mechanics, ctx.world.getPlayers().length, SOTETSEG_MAX_RAID_SCALE);
    const start = readSotetsegStart(mechanics[SOTETSEG_START_KEY]);
    if (raidScale === this.raidScale && start === this.start) return;
    const movesPlayer = (start === 'maze') !== (this.start === 'maze');
    this.raidScale = raidScale;
    this.start = start;
    if (!ctx.world.getNpc(SOTETSEG_ID)) return;
    ctx.despawnNpc(SOTETSEG_ID);
    if (movesPlayer) ctx.placePlayer(this.getDefaultPlayerStart(mechanics));
    for (const npc of this.createNpcs()) ctx.spawnNpc(npc);
  }

  createNpcs(): NpcActor[] {
    const maxHp = SOTETSEG_HP_BY_SCALE[this.raidScale - 1];
    // A maze start opens at the hitpoints that set the first one off.
    const hp = this.start === 'maze' ? Math.floor(maxHp * SOTETSEG_MAZE_SHARES[0]) : maxHp;
    return [
      definition.createActor(
        {
          ...createNpc({
            id: SOTETSEG_ID,
            npcTypeId: SOTETSEG_NPC_ID,
            position: SOTETSEG_TILE,
            size: SOTETSEG_SIZE,
            hp: maxHp,
            role: 'boss',
            tick: 0,
          }),
          vitals: { hp, maxHp },
          formulaStats: structuredClone(SOTETSEG_STATS),
          defenceDrainFloor: SOTETSEG_DEFENCE_FLOOR,
          alwaysShowHealthBar: true,
        },
        {},
      ),
    ];
  }

  reset(seeds?: Record<string, unknown>): void {
    this.encounterSeed = seedsSchema.parse(seeds ?? { encounterSeed: drawSeed() }).encounterSeed;
    this.random = mulberry32(this.encounterSeed);
    this.roomOffset = this.drawRoomOffset();
    this.chipOffset = this.drawChipOffset();
    this.outcome = ACTIVE_ENCOUNTER_OUTCOME;
    this.nextAttack = SOTETSEG_FIRST_ATTACK;
    this.orbsShot = 0;
    this.orbs = [];
    this.ball = null;
    this.mazesBegun = 0;
    this.teleportOn = null;
    this.maze = null;
    this.jumpedOn = null;
    this.strandedRunner = null;
    this.looksAway = false;
    this.tornadoAt = 0;
  }

  getSeeds(): { encounterSeed: number } {
    return { encounterSeed: this.encounterSeed };
  }

  getDefaultMechanicsConfig(): Partial<MechanicsConfig> {
    return SOTETSEG_CONTROLS.defaultMechanicsConfig;
  }

  getArenaConfig() {
    return sotetsegPlaceholderArena();
  }

  getEngineRules(): EncounterEngineRules {
    return {
      playerPathObstacle: ({ world }) => (world.getNpc(SOTETSEG_ID)?.alive ? SOTETSEG_BOUNDS : undefined),
    };
  }

  getNpcDefinitions(): NpcDefinitionCollection {
    return this.definitions;
  }

  getNpcDamageSourceLabel(): string {
    return this.landing ?? 'Sotetseg';
  }

  getOutcome(): EncounterOutcome {
    return this.outcome;
  }

  /** His hitpoints decide when a maze starts, so they are left alone during one. */
  acceptsBossHpChange(): boolean {
    return this.teleportOn === null;
  }

  /** Dragged back up past a maze, he owes it again. */
  syncBossHp(_hp: number, ctx: Pick<EncounterContext, 'world'>): void {
    const boss = ctx.world.getNpc(SOTETSEG_ID);
    if (boss) this.mazesBegun = Math.min(this.mazesBegun, this.mazesDue(boss));
  }

  /** A practice jump: his attacks start over at that phase, with nothing left in the air. */
  enterBossHpPhase(_hp: number, ctx: Omit<EncounterCommandContext, 'playerPos'>, phase?: string): void {
    const boss = ctx.world.getNpc(SOTETSEG_ID);
    const entered = SOTETSEG_PRACTICE_PHASES.find((candidate) => candidate.phase === phase);
    if (!boss?.alive || entered === undefined) return;
    if (this.maze !== null) ctx.releasePlayerMovementBind?.();
    this.breakOffMaze(ctx);
    this.jumpedOn = ctx.tick;
    boss.vitals.hp = Math.floor(boss.vitals.maxHp * entered.share);
    boss.formulaStats = structuredClone(SOTETSEG_STATS);
    this.mazesBegun = entered.mazesBegun;
    this.orbsShot = 0;
    this.orbs = [];
    this.ball = null;
    this.nextAttack = ctx.tick + SOTETSEG_FIRST_ATTACK;
  }

  getSnapshot(): EncounterSnapshot {
    const { maze } = this;
    return {
      kind: SOTETSEG_KIND,
      state: {
        phase: (this.mazesBegun + 1) as 1 | 2 | 3,
        roomOffset: this.roomOffset,
        ...(this.jumpedOn === null ? {} : { jumpedOn: this.jumpedOn }),
        ...(maze === null
          ? {}
          : {
              maze: {
                runnerId: maze.runnerId,
                startedOn: maze.startedOn,
                path: maze.path.map((tile): Coordinate => [...tile]),
                lit: maze.lit === null ? null : [...maze.lit],
                wrong: maze.wrong.map((tile): Coordinate => [...tile]),
                isRunnerOut: maze.isRunnerOut,
              },
              partners: maze.hidden.map((id) => ({ id, hidden: true as const })),
            }),
      },
      visuals: {},
    };
  }

  resolveHazards(ctx: EncounterContext): EnvironmentalDamage[] {
    if (!ctx.world.getNpc(SOTETSEG_ID)?.alive) return [];
    if (this.maze !== null) return this.resolveMaze(this.maze, ctx);
    this.landOrbs(ctx);
    this.landBall(ctx);
    return [];
  }

  processNpcTick(
    actor: NpcActor,
    ctx: EncounterContext,
    mechanics: Readonly<Partial<MechanicsConfig>>,
  ): EncounterTickResult {
    if (actor.id !== SOTETSEG_ID || !actor.alive || this.teleportOn !== null || this.maze !== null) return NO_ACTION;
    if (this.startsMaze(actor)) {
      this.teleportOn = ctx.tick + SOTETSEG_MAZE_TELEPORT;
      this.mazeRole = readSotetsegMazeRole(mechanics[SOTETSEG_MAZE_ROLE_KEY]);
      actor.untargetable = true;
      this.looksAway = true;
      // Nothing already in the air hurts anyone in the maze.
      this.orbs = [];
      this.ball = null;
      for (const { id, actor: player } of ctx.party) {
        if (!player.alive) continue;
        ctx.tickEvents.emit({
          type: 'player_graphic_applied',
          sequenceId: SOTETSEG_TELEPORT_SEQ,
          sequenceCycles: 30 * SOTETSEG_MAZE_TELEPORT,
          ...(id === PLAYER_ACTOR_ID ? {} : { actorId: id }),
        });
      }
      return NO_ACTION;
    }
    if (ctx.tick < this.nextAttack) return NO_ACTION;
    const target = this.pick(ctx.party.filter((member) => member.actor.alive));
    if (target === undefined) return NO_ACTION;
    const [x, y] = target.position;
    const [centerX, centerY] = npcProjectileSource(actor);
    actor.facing = exactBearing(x + 0.5 - centerX, y + 0.5 - centerY);
    actor.combat.targetId = target.id;
    actor.combat.lastAttackTick = ctx.tick;
    this.looksAway = false;
    this.nextAttack = ctx.tick + SOTETSEG_ATTACK_SPEED;
    if (this.orbsShot >= SOTETSEG_ORBS_BEFORE_BALL) {
      this.throwBall(actor, target, ctx);
      return NO_ACTION;
    }
    const isBeside = chebyshevDistanceToRect(x, y, ...actor.position, actor.size) <= 1;
    if (isBeside && this.random() < SOTETSEG_MELEE_CHANCE) return this.melee(actor, target, ctx);
    this.orbsShot += 1;
    this.emitClip(ctx, 'magic');
    this.emitSound(ctx, 'orb', actor.position);
    this.shootOrb(ctx, 'magic', npcProjectileSource(actor), target, {
      ticks: SOTETSEG_ORB_FLIGHT,
      splits: true,
    });
    return NO_ACTION;
  }

  moveNpc(npc: NpcActor): NpcMovementRequest[] {
    if (npc.id !== SOTETSEG_TORNADO_ID || this.maze === null) return [];
    if (this.tornadoAt >= this.maze.path.length - 1) return [];
    this.tornadoAt += 1;
    return [{ npcId: npc.id, path: [this.tornadoTile(this.maze, this.tornadoAt)] }];
  }

  completeNpcBand(ctx: EncounterContext): EnvironmentalDamage[] {
    const stranded = ctx.party.find(({ id }) => id === this.strandedRunner);
    if (stranded?.actor.alive) stranded.teleport([...SOTETSEG_TEAM_START], FACING_NORTH);
    this.strandedRunner = null;
    if (ctx.tick === this.teleportOn) this.beginMaze(ctx);
    this.watchSomeone(ctx);
    return [];
  }

  /**
   * He looks at a player: whoever he last attacked, or the nearest one once they are gone from the arena. From a
   * maze's teleport until he next attacks he stays turned to the entrance.
   */
  private watchSomeone(ctx: EncounterContext): void {
    const boss = ctx.world.getNpc(SOTETSEG_ID);
    if (!boss?.alive) return;
    if (this.looksAway) {
      boss.combat.targetId = null;
      boss.facing = FACING_SOUTH;
      return;
    }
    const present = ctx.party.filter(({ actor }) => actor.alive && !isInShadowRealm(actor.position));
    if (present.some(({ id }) => id === boss.combat.targetId)) return;
    const away = ({ actor }: EncounterPartyMember) =>
      chebyshevDistanceToRect(...actor.position, ...boss.position, boss.size);
    boss.combat.targetId = present.sort((a, b) => away(a) - away(b))[0]?.id ?? null;
  }

  acceptsInput(input: EncounterInput, { player }: EncounterEngineContext): boolean {
    if (input.kind !== 'locInteraction' || input.key !== SOTETSEG_PORTAL_KEY) return false;
    return player.alive && this.maze?.runnerId === player.id && this.maze.leavesOn === null;
  }

  getLocInteractionTargets(): readonly EncounterLocInteractionTarget[] {
    return SOTETSEG_LOC_INTERACTIONS;
  }

  /** The runner stands in front of the portal for a moment, steps in, and is back in the arena a tick later. */
  onLocInteraction({ key: used }: EncounterLocInteraction, ctx: EncounterContext, playerId: ActorId): void {
    const { maze } = this;
    if (used !== SOTETSEG_PORTAL_KEY || maze?.runnerId !== playerId || maze.leavesOn !== null) return;
    const runner = ctx.party.find(({ id }) => id === playerId);
    if (!runner?.actor.alive) return;
    // Policy: someone already standing there goes a tick sooner, as at Olm's barrier.
    const hasArrived = key(runner.actor.previousPosition) !== key(runner.actor.position);
    const leavesOn = ctx.tick + SOTETSEG_PORTAL_DELAY - (hasArrived ? 0 : 1);
    this.maze = { ...maze, leavesOn };
    // Every recorded runner is still where they came back a tick later.
    runner.bindMovementUntil(leavesOn + 3);
  }

  processPostTick(ctx: EncounterContext): EnvironmentalDamage[] {
    if (this.outcome.phase === 'resolving' && ctx.tick >= this.outcome.completionTick) {
      this.outcome = { ...this.outcome, phase: 'victory' };
    }
    if (this.maze === null) return [];
    const { safe, runnerId, leavesOn } = this.maze;
    const leaver = leavesOn === ctx.tick ? ctx.party.find(({ id }) => id === runnerId) : undefined;
    if (leaver?.actor.alive) leaver.walkTo([leaver.position[0], leaver.position[1] + 1]);
    const position = ctx.world.getPlayerById(runnerId)?.position;
    const tile = position && toArenaTile(position);
    this.maze = { ...this.maze, lit: tile && safe.has(key(tile)) ? tile : null };
    return [];
  }

  onNpcDefeated(defeat: EncounterNpcDefeat, ctx: EncounterContext, ownership: EncounterCompletionOwnership): void {
    if (defeat.npcId !== SOTETSEG_ID) return;
    this.orbs = [];
    this.ball = null;
    // Only Practice can kill him during a maze, or once one is on its way.
    this.breakOffMaze(ctx);
    this.emitSound(ctx, 'death', SOTETSEG_TILE);
    if (ownership !== 'encounter-owned') return;
    this.outcome = {
      phase: 'resolving',
      decisiveTick: defeat.tick,
      completionTick: defeat.tick + DEATH_TICKS,
      primaryActorId: SOTETSEG_ID,
      completionActorIds: [SOTETSEG_ID],
    };
  }

  /** Whether his hitpoints have reached the next maze. Set straight below the second, they skip the first. */
  private startsMaze(boss: NpcActor): boolean {
    const due = this.mazesDue(boss);
    if (due <= this.mazesBegun) return false;
    this.mazesBegun = due;
    return true;
  }

  private mazesDue({ vitals: { hp, maxHp } }: NpcActor): number {
    return SOTETSEG_MAZE_SHARES.filter((share) => hp <= maxHp * share).length;
  }

  private melee(boss: NpcActor, target: EncounterPartyMember, ctx: EncounterContext): EncounterTickResult {
    this.emitClip(ctx, 'melee');
    this.emitSound(ctx, 'melee', boss.position);
    const attack = resolveAttackRequest({
      attacker: boss,
      target: target.actor,
      random: target.rollCombat,
      plan: {
        formulaStyle: 'melee_crush',
        damageType: 'melee',
        attackKind: 'melee_crush',
        maxHit: SOTETSEG_MELEE_MAX_HIT,
        impactDelayTicks: 1,
        sourceDeathPolicy: 'cancel-before-impact',
      },
    });
    if (attack === null) return NO_ACTION;
    return { npcAttacks: [{ ...attack, prayerReduction: { type: 'reduce', value: 0.5 } }], environmentalDamages: [] };
  }

  private shootOrb(
    ctx: EncounterContext,
    style: OrbStyle,
    sourcePosition: Coordinate,
    target: EncounterPartyMember,
    flight: { readonly ticks: number; readonly splits: boolean },
  ): void {
    this.orbs.push({ style, targetId: target.id, lands: ctx.tick + flight.ticks, splits: flight.splits });
    emitEncounterVisual(ctx.tickEvents, {
      animations: [],
      projectiles: [
        {
          spotAnimId: style === 'magic' ? SOTETSEG_SPOTS.magicOrb : SOTETSEG_SPOTS.rangedOrb,
          sourcePosition,
          target: actorVisualTarget(target.actor),
          ...(flight.splits
            ? SOTETSEG_ORB_SHOT
            : {
                startDelayCycles: 0,
                endDelayCycles: 30 * flight.ticks,
                startHeight: 120,
                endHeight: 120,
                slope: 10,
                startOffset: 0,
              }),
        },
      ],
      graphics: [],
    });
  }

  private landOrbs(ctx: EncounterContext): void {
    const landing = this.orbs.filter(({ lands }) => lands <= ctx.tick);
    if (landing.length === 0) return;
    this.orbs = this.orbs.filter(({ lands }) => lands > ctx.tick);
    const boss = ctx.world.getNpc(SOTETSEG_ID);
    for (const { style, targetId, splits } of landing) {
      const target = ctx.party.find(({ id }) => id === targetId);
      if (!boss || !target?.actor.alive) continue;
      const attack = resolveAttackRequest({
        attacker: boss,
        target: target.actor,
        random: target.rollCombat,
        plan: {
          formulaStyle: style === 'magic' ? 'magic' : 'ranged',
          damageType: style,
          attackKind: style === 'magic' ? 'magic_shadow' : 'range_shadow',
          maxHit: SOTETSEG_ORB_MAX_HIT,
          impactDelayTicks: 0,
          sourceDeathPolicy: 'persist',
        },
      });
      const blocked = didPrayCorrectly(style, target.actor.activePrayer);
      const isAccurate = attack?.accuracySucceeded === true;
      this.hit(ctx, style === 'magic' ? 'Sotetseg magic orb' : 'Sotetseg ranged orb', {
        targetId,
        attackKind: style === 'magic' ? 'magic_shadow' : 'range_shadow',
        style,
        rolledDamage: isAccurate ? attack.rolledDamage : 0,
        accuracySucceeded: isAccurate,
      });
      if (!blocked && target.actor.alive) {
        target.disableProtectionPrayersUntil(ctx.tick + SOTETSEG_PRAYER_LOCKOUT);
        target.setProtectionPrayer(null);
      }
      this.emitSound(ctx, splits ? 'orbHit' : 'ricochetHit', target.position);
      if (splits) this.splitOrb(target, ctx);
    }
  }

  /** One of his projectiles landing: an NPC's hit, so the Elysian spirit shield and recoil count. */
  private hit(
    ctx: EncounterContext,
    source: string,
    impact: Omit<ImmediateNpcImpact, 'attackerId' | 'sourceDeathPolicy'>,
  ): void {
    if (!ctx.applyNpcImpact) throw new Error('Sotetseg needs NPC impact resolution');
    this.landing = source;
    ctx.applyNpcImpact({ ...impact, attackerId: SOTETSEG_ID, sourceDeathPolicy: 'persist' });
    this.landing = null;
  }

  /** One magic and one ranged orb, at two other players; with one other, one of the two. */
  private splitOrb(from: EncounterPartyMember, ctx: EncounterContext): void {
    const others = ctx.party.filter(({ id, actor }) => id !== from.id && actor.alive);
    const styles: OrbStyle[] = this.random() < 0.5 ? ['magic', 'range'] : ['range', 'magic'];
    for (const style of styles) {
      const target = this.pick(others);
      if (target === undefined) return;
      others.splice(others.indexOf(target), 1);
      const [x, y] = from.position;
      this.shootOrb(ctx, style, [x + 0.5, y + 0.5], target, {
        ticks: SOTETSEG_RICOCHET_FLIGHT[style],
        splits: false,
      });
    }
  }

  private throwBall(boss: NpcActor, target: EncounterPartyMember, ctx: EncounterContext): void {
    this.orbsShot = 0;
    this.nextAttack = ctx.tick + SOTETSEG_BALL_RECOVERY;
    this.ball = { targetId: target.id, lands: ctx.tick + SOTETSEG_BALL_FLIGHT, hpBefore: new Map() };
    this.emitSound(ctx, 'ball', boss.position);
    emitEncounterVisual(ctx.tickEvents, {
      animations: [{ actorId: boss.id, clipId: 'magic', delayCycles: 0 }],
      projectiles: [
        {
          spotAnimId: SOTETSEG_SPOTS.ball,
          sourcePosition: npcProjectileSource(boss),
          target: actorVisualTarget(target.actor),
          ...SOTETSEG_BALL_SHOT,
        },
      ],
      graphics: [],
    });
    if (target.id === PLAYER_ACTOR_ID) {
      this.say(ctx, 'A large ball of energy is shot your way...', SOTETSEG_BALL_MESSAGE_COLOR);
    }
  }

  private landBall(ctx: EncounterContext): void {
    const { ball } = this;
    if (ball === null) return;
    // Policy: the hit is worked out the tick before it lands, so healing in between is a tick eat.
    if (ctx.tick === ball.lands - 1) for (const { id, actor } of ctx.party) ball.hpBefore.set(id, actor.vitals.hp);
    if (ctx.tick < ball.lands) return;
    this.ball = null;
    const living = ctx.party.filter(({ actor }) => actor.alive);
    const target = living.find(({ id }) => id === ball.targetId);
    if (!target) return;
    const sharing = living.filter(({ position }) => chebyshevDistance(position, target.position) <= 1);
    const share = sotetsegBallShare(living.length, sharing.length);
    for (const { id, hpBeforeNecklace } of sharing) {
      // A Phoenix necklace's heal on that tick counts as food would.
      const hp = Math.min(ball.hpBefore.get(id) ?? share, hpBeforeNecklace(ball.lands - 1) ?? share);
      this.hit(ctx, 'Sotetseg death ball', {
        targetId: id,
        attackKind: 'typeless',
        style: 'typeless',
        rolledDamage: Math.min(share, hp),
        accuracySucceeded: true,
        damageCap: 'none',
      });
    }
    this.emitGraphic(ctx, SOTETSEG_SPOTS.ballImpact, target.position);
    this.emitSound(ctx, 'ballHit', target.position);
  }

  private beginMaze(ctx: EncounterContext): void {
    this.teleportOn = null;
    const living = ctx.party.filter(({ actor }) => actor.alive);
    const runner = this.pick(this.mazeRunners(living));
    if (runner === undefined) return;
    const path = drawMazePath(this.random);
    const hidden = ctx.party
      .map(({ id }) => id)
      .filter((id) => id !== PLAYER_ACTOR_ID && (runner.id === PLAYER_ACTOR_ID || id === runner.id));
    this.maze = {
      runnerId: runner.id,
      startedOn: ctx.tick,
      path,
      safe: new Set(path.map(key)),
      lit: null,
      hidden,
      isAlone: living.length === 1,
      isTornadoBelow: false,
      leavesOn: null,
      isRunnerOut: false,
      pending: [],
      wrong: [],
    };
    this.tornadoAt = 0;
    const boss = ctx.world.getNpc(SOTETSEG_ID);
    // Every maze gives him his Defence back.
    if (boss) boss.formulaStats = structuredClone(SOTETSEG_STATS);
    for (const member of ctx.party) {
      if (!member.actor.alive) continue;
      member.teleport(member === runner ? [...SOTETSEG_RUNNER_START] : [...SOTETSEG_TEAM_START], FACING_NORTH);
    }
    this.showChip(ctx, runner.id);
    this.emitSound(ctx, 'teleport', SOTETSEG_RUNNER_START);
    if (runner.id === PLAYER_ACTOR_ID) this.say(ctx, 'Sotetseg chooses you...');
  }

  /** Who may be sent below. A follower the user wants to be needs someone else to run. */
  private mazeRunners(living: readonly EncounterPartyMember[]): readonly EncounterPartyMember[] {
    if (this.mazeRole === 'random') return living;
    const chosen = living.filter(({ id }) => (id === PLAYER_ACTOR_ID) === (this.mazeRole === 'run'));
    return chosen.length > 0 ? chosen : living;
  }

  /** The maze reads where the last tick left everyone, and what they ran across on it. */
  private resolveMaze(maze: Maze, ctx: EncounterContext): EnvironmentalDamage[] {
    const living = ctx.party.filter(({ actor }) => actor.alive);
    const runner = living.find(({ id }) => id === maze.runnerId);
    const elapsed = ctx.tick - maze.startedOn;
    if (elapsed <= 1) {
      if (runner) this.showChip(ctx, runner.id);
      return [];
    }
    if (runner && maze.leavesOn !== null && ctx.tick > maze.leavesOn && !maze.isRunnerOut) {
      runner.teleport([...(maze.isAlone ? SOTETSEG_TEAM_START : SOTETSEG_RUNNER_RETURN)], FACING_EAST);
      // Everyone is in the arena again.
      this.maze = { ...maze, isRunnerOut: true, hidden: [] };
    }
    const isRunnerOut = this.maze?.isRunnerOut || runner === undefined;
    const isCycleEnd = sotetsegRoomTick(ctx.tick, this.roomOffset) === SOTETSEG_ROOM_CYCLE;
    // Wherever the others are by then.
    if (isRunnerOut && isCycleEnd) {
      this.endMaze(ctx);
      return [];
    }
    const damages: EnvironmentalDamage[] = [];
    if (runner && !isRunnerOut) this.showChip(ctx, runner.id);
    if (runner && !isRunnerOut && this.chipTick(ctx.tick) === SOTETSEG_RUNNER_CHIP_DELAY) {
      damages.push({
        targetId: runner.id,
        source: 'Shadow Realm',
        attackType: 'typeless',
        baseDamage: [...SOTETSEG_RUNNER_CHIP_DAMAGE],
      });
    }
    const hurtByMaze = ({ targetId, damage }: WrongTileHit) => {
      const member = living.find(({ id }) => id === targetId);
      if (!member) return;
      const baseDamage = damage(member.actor.vitals.hp);
      damages.push({ targetId, source: 'Sotetseg maze', attackType: 'typeless', baseDamage });
    };
    for (const hit of maze.pending) hurtByMaze(hit);
    const pending: WrongTileHit[] = [];
    const wrongBelow: Coordinate[] = [];
    for (const [turn, member] of living.entries()) {
      const { actor, id, position } = member;
      // The way back from the portal is no walk through the maze.
      if (member === runner && isRunnerOut) continue;
      const wrong = [...actor.movementPath, position].find((tile) => {
        const over = toArenaTile(tile);
        return isOnMaze(over) && !maze.safe.has(key(over));
      });
      if (wrong === undefined) continue;
      this.emitGraphic(ctx, SOTETSEG_SPOTS.wrongTile, wrong);
      const isBelow = isInShadowRealm(wrong);
      if (isBelow) wrongBelow.push([wrong[0], wrong[1]]);
      this.emitSound(ctx, isBelow ? 'wrongTileBelow' : 'wrongTile', wrong);
      // Recorded two ticks after the step on whoever took it, and one or two after on those near, as if by turn order.
      pending.push({ targetId: id, damage: sotetsegWrongTileDamage });
      for (const [otherTurn, other] of living.entries()) {
        if (other === member || chebyshevDistance(other.position, position) > SOTETSEG_WRONG_TILE_REACH) continue;
        const splash = { targetId: other.id, damage: sotetsegWrongTileSplash };
        if (otherTurn > turn) hurtByMaze(splash);
        else pending.push(splash);
      }
    }
    if (this.maze) this.maze = { ...this.maze, pending, wrong: wrongBelow };
    const tornado = ctx.world.getNpc(SOTETSEG_TORNADO_ID);
    const tornadoMiddle = tornado && middleOf(tornado.position);
    if (tornadoMiddle) this.emitSound(ctx, 'tornado', tornadoMiddle);
    const caught = tornadoMiddle
      ? living.filter(({ position }) => chebyshevDistance(position, tornadoMiddle) <= TORNADO_REACH)
      : [];
    for (const { id } of caught) {
      damages.push({
        targetId: id,
        source: 'Sotetseg tornado',
        attackType: 'typeless',
        baseDamage: SOTETSEG_TORNADO_DAMAGE,
      });
    }
    if (tornado && caught.length > 0) {
      this.tornadoAt = 0;
      tornado.position = this.tornadoTile(maze, 0);
      tornado.previousPosition = [...tornado.position];
    }
    // Recorded: below, it is gone once the runner is off the maze.
    const isRunnerPast = runner !== undefined && mazeRow(toArenaTile(runner.position)[1]) >= MAZE.rows;
    if (tornado && maze.isTornadoBelow && isRunnerPast) {
      ctx.despawnNpc(SOTETSEG_TORNADO_ID);
      return damages;
    }
    if (!isCycleEnd || (living.length === 1 && isRunnerPast)) return damages;
    // It comes if anyone but the runner is past the third row then, and goes if they have all stepped back.
    const followers = living.length === 1 ? living : living.filter((member) => member !== runner);
    const isPastThirdRow = followers.some(({ position }) => mazeRow(toArenaTile(position)[1]) >= 3);
    if (isPastThirdRow && !tornado) {
      this.tornadoAt = 0;
      const isTornadoBelow = living.length === 1 && living[0] === runner && !isRunnerOut;
      const chased = { ...(this.maze ?? maze), isTornadoBelow };
      this.maze = chased;
      ctx.spawnNpc({
        ...createNpc({
          id: SOTETSEG_TORNADO_ID,
          npcTypeId: SOTETSEG_TORNADO_NPC_ID,
          position: this.tornadoTile(chased, 0),
          size: SOTETSEG_TORNADO_SIZE,
          hp: 1,
          role: 'npc',
          tick: ctx.tick,
        }),
        untargetable: true,
        blocksNpcMovement: false,
      });
    } else if (!isPastThirdRow && tornado) ctx.despawnNpc(SOTETSEG_TORNADO_ID);
    return damages;
  }

  /** Its south-west tile. It follows the others through the arena, or the only player left, who runs below. */
  private tornadoTile({ path, isTornadoBelow }: Maze, at: number): Coordinate {
    const [x, y] = isTornadoBelow ? toShadowTile(path[at]) : path[at];
    return [x - TORNADO_REACH, y - TORNADO_REACH];
  }

  private drawRoomOffset(): number {
    return Math.floor(this.random() * SOTETSEG_ROOM_CYCLE);
  }

  private drawChipOffset(): number {
    return Math.floor(this.random() * SOTETSEG_RUNNER_CHIP_INTERVAL);
  }

  /** Ticks since the Shadow Realm's clock last went off. */
  private chipTick(tick: number): number {
    return (tick + this.chipOffset) % SOTETSEG_RUNNER_CHIP_INTERVAL;
  }

  /** What comes before each hit of the Shadow Realm, on whoever is there. */
  private showChip(ctx: EncounterContext, runnerId: ActorId): void {
    if (this.chipTick(ctx.tick) !== 0) return;
    ctx.tickEvents.emit({
      type: 'player_graphic_applied',
      spotAnimId: SOTETSEG_SPOTS.runnerChip,
      ...(runnerId === PLAYER_ACTOR_ID ? {} : { actorId: runnerId }),
    });
  }

  private endMaze(ctx: EncounterContext): void {
    this.clearMaze(ctx);
    this.nextAttack = ctx.tick + SOTETSEG_MAZE_RECOVERY;
  }

  /** Practice ends a maze with its runner still below, or before its teleport. */
  private breakOffMaze(ctx: Pick<EncounterContext, 'world' | 'despawnNpc'>): void {
    if (this.maze === null && this.teleportOn === null) return;
    this.teleportOn = null;
    if (this.maze !== null && !this.maze.isRunnerOut) this.strandedRunner = this.maze.runnerId;
    this.clearMaze(ctx);
    this.looksAway = false;
  }

  private clearMaze(ctx: Pick<EncounterContext, 'world' | 'despawnNpc'>): void {
    this.maze = null;
    if (ctx.world.getNpc(SOTETSEG_TORNADO_ID)) ctx.despawnNpc(SOTETSEG_TORNADO_ID);
    const boss = ctx.world.getNpc(SOTETSEG_ID);
    if (boss) delete boss.untargetable;
  }

  private pick<T>(choices: readonly T[]): T | undefined {
    return choices[Math.floor(this.random() * choices.length)];
  }

  private emitClip(ctx: EncounterContext, clipId: 'melee' | 'magic'): void {
    emitEncounterVisual(ctx.tickEvents, {
      animations: [{ actorId: SOTETSEG_ID, clipId, delayCycles: 0 }],
      projectiles: [],
      graphics: [],
    });
  }

  private emitGraphic(ctx: EncounterContext, spotAnimId: number, [x, y]: Coordinate): void {
    emitEncounterVisual(ctx.tickEvents, {
      animations: [],
      projectiles: [],
      graphics: [{ spotAnimId, target: { kind: 'tile', position: [x, y] }, delayCycles: 0, height: 0 }],
    });
  }

  private emitSound(ctx: EncounterContext, sound: SotetsegSound, [x, y]: Coordinate): void {
    ctx.tickEvents.emit({ type: SOTETSEG_SOUND_EVENT, sound, position: [x, y] });
  }

  private say(ctx: EncounterContext, text: string, color?: string): void {
    ctx.tickEvents.emit({ type: 'game_message', kind: 'game', segments: [{ text, ...(color ? { color } : {}) }] });
  }
}
