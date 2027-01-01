import { isNpcBound, type NpcActor } from '../../core/actors/NpcActor';
import type { ActorId } from '../../core/actors/types';
import { isNpcActionReady, scheduleNpcAction } from '../../core/combat/npcActionClock';
import { type AttackPlan, canNpcAttack, resolveAttackRequest } from '../../core/combat/npcAttackRequest';
import { contextAttackDecisions, contextDecisions } from '../../core/decisionRandom';
import type { EncounterTickResult, NpcMovementRequest } from '../../core/encounters/types';
import { emitEncounterVisual, type NpcProjectileCue } from '../../core/events/encounterVisual';
import { standardNpcCombatMove } from '../../core/npcCombatMovement';
import { canNpcActThisTurn, canReceiveNewAttack } from '../../core/npcDeath';
import { createNpcDefinition, type NpcDefinitionContext, type NpcDefinitionInput } from '../../core/npcs';
import type { Coordinate } from '../../types/simulation';
import {
  NYLOCAS_ATTACK_SPEED,
  NYLOCAS_BURST_AGE,
  NYLOCAS_HP_BY_SCALE,
  NYLOCAS_MAX_HIT,
  NYLOCAS_ROOM_FLOOR,
  NYLOCAS_STATS,
  NYLOCAS_STYLE_AGES,
  NYLOCAS_THROW_REACH,
  type NylocasPillar,
  type NylocasStyle,
  nylocasLook,
  nylocasNpcId,
} from './constants';
import { nylocasDeathForeseen } from './foreseenDeath';
import { bearingToPillar, nextTileInLane, nextTileToPillar, nylocasLaneAt, spawnBearing, touchesPillar } from './route';
import { thrownAt } from './throwAt';

export interface NylocasState {
  /** The number Nyloer shows: its wave, or for a split the wave that comes next. */
  readonly wave: number;
  readonly split: boolean;
  readonly big: boolean;
  /** From each of `NYLOCAS_STYLE_AGES` on. */
  readonly styles: readonly NylocasStyle[];
  /** Null for one that goes for a player, from the start or because its pillar fell. */
  pillar: NylocasPillar | null;
  /** The lane and row or column it came along, as `west-24`. */
  readonly cameAlong?: string;
  inLane: boolean;
  /** It has reached its pillar. */
  atPillar: boolean;
  aggressive: boolean;
  /** Players who attacked it in the wrong style, and can no longer hurt it. */
  readonly nulledBy: ActorId[];
}

export interface NylocasConfig {
  /** A partner's own stream for rolls at it, so that none moves the user's fight; undefined for the user. */
  readonly partnerRolls: (id: ActorId) => (() => number) | undefined;
  readonly swingAtPillar: (pillar: NylocasPillar, tick: number) => void;
}

type Input = NpcDefinitionInput<NylocasState, NylocasConfig>;
const NO_ACTION: EncounterTickResult = { environmentalDamages: [] };

export function nylocasAge(actor: Pick<NpcActor, 'spawnTick'>, tick: number): number {
  return tick - (actor.spawnTick ?? tick);
}

export function nylocasStyleAt(state: Pick<NylocasState, 'styles'>, age: number): NylocasStyle {
  let style = state.styles[0];
  NYLOCAS_STYLE_AGES.forEach((from, i) => {
    if (age >= from) style = state.styles[i];
  });
  return style;
}

function wear(actor: NpcActor, state: NylocasState, age: number): void {
  const style = nylocasStyleAt(state, age);
  actor.npcTypeId = nylocasNpcId(style, state.big, state.aggressive);
  actor.combat.attackStyle = style;
  actor.combat.attackRange = state.aggressive && style !== 'melee' ? NYLOCAS_THROW_REACH : 1;
}

/** Its pillar fell: it goes for a player instead, at once if it is in the room. */
export function losePillar(actor: NpcActor, state: NylocasState, tick: number): void {
  state.pillar = null;
  if (state.inLane) return;
  state.aggressive = true;
  wear(actor, state, nylocasAge(actor, tick));
}

function stepTo(actor: NpcActor, tile: Coordinate | null): NpcMovementRequest[] {
  return tile === null ? [] : [{ npcId: actor.id, path: [tile] }];
}

/** An aggressive one goes for any living player, picked anew every tick. */
function chooseTarget(actor: NpcActor, context: NpcDefinitionContext) {
  const alive = context.world.getPlayers().filter((player) => player.alive);
  const inside = alive.filter(({ position }) => NYLOCAS_ROOM_FLOOR.has(`${position[0]},${position[1]}`));
  // Policy: whoever is still outside is out of its reach.
  const living = inside.length > 0 ? inside : alive;
  const pick =
    living.length < 2
      ? 0
      : contextDecisions(context).int(
          { site: 'nylocas.target', tick: context.tick, actorId: actor.id },
          0,
          living.length - 1,
        );
  actor.combat.targetId = living[pick]?.id ?? null;
  return living[pick];
}

const othersInRoom = (actor: NpcActor, { world }: NpcDefinitionContext): NpcActor[] =>
  world
    .getAllNpcs()
    .filter((other) => other.id !== actor.id && other.alive && nylocasLook(other.npcTypeId) !== undefined);

function move({ actor, context }: Input): NpcMovementRequest[] {
  const { state } = actor;
  const age = nylocasAge(actor, context.tick);
  if (canNpcActThisTurn(actor, context.tick)) wear(actor, state, age);
  if (age >= NYLOCAS_BURST_AGE) return [];
  if (state.inLane) {
    const lane = nylocasLaneAt(actor.position);
    if (lane) return stepTo(actor, nextTileInLane(actor.position, lane));
    state.inLane = false;
  }
  if (state.pillar === null) {
    if (!state.aggressive) {
      // It stands still for the tick it turns.
      state.aggressive = true;
      wear(actor, state, age);
      return [];
    }
    if (!chooseTarget(actor, context)) return [];
    return standardNpcCombatMove(actor, context);
  }
  const { pillar, cameAlong } = state;
  return stepTo(
    actor,
    nextTileToPillar({
      position: actor.position,
      size: actor.size,
      pillar,
      others: othersInRoom(actor, context),
      random: context.random,
      ...(cameAlong === undefined ? {} : { cameAlong }),
    }),
  );
}

function attackPlan(style: NylocasStyle, big: boolean): AttackPlan {
  const maxHit = NYLOCAS_MAX_HIT[big ? 'big' : 'small'];
  if (style !== 'melee') {
    return {
      formulaStyle: style === 'range' ? 'ranged' : 'magic',
      damageType: style,
      attackKind: style === 'range' ? 'range_arrow' : 'magic_fire',
      impactDelayTicks: 1,
      maxHit,
      sourceDeathPolicy: 'persist',
    };
  }
  return {
    formulaStyle: 'melee_stab',
    damageType: 'melee',
    attackKind: 'melee_stab',
    impactDelayTicks: 0,
    maxHit,
    sourceDeathPolicy: 'cancel-before-impact',
  };
}

function tick({ actor, config, context }: Input): EncounterTickResult {
  const { state } = actor;
  const age = nylocasAge(actor, context.tick);
  if (state.inLane || age >= NYLOCAS_BURST_AGE - 1 || !canNpcActThisTurn(actor, context.tick)) return NO_ACTION;
  if (!isNpcActionReady(actor.combat, context.tick)) return NO_ACTION;
  const swing = (projectiles: NpcProjectileCue[] = []) => {
    emitEncounterVisual(context.tickEvents, {
      animations: [{ actorId: actor.id, clipId: 'attack', delayCycles: 0 }],
      projectiles,
      graphics: [],
    });
    actor.combat.lastAttackTick = context.tick;
    scheduleNpcAction(actor.combat, context.tick, NYLOCAS_ATTACK_SPEED);
  };
  if (state.pillar !== null) {
    if (!touchesPillar(actor.position, actor.size, state.pillar)) return NO_ACTION;
    actor.facing = bearingToPillar(actor.position, actor.size, state.pillar);
    // Its first swing comes a full swing after it arrives, and one that falls while it is frozen is lost.
    if (!state.atPillar || isNpcBound(actor, context.tick)) {
      state.atPillar = true;
      scheduleNpcAction(actor.combat, context.tick, NYLOCAS_ATTACK_SPEED);
      return NO_ACTION;
    }
    swing();
    config.swingAtPillar(state.pillar, context.tick);
    return NO_ACTION;
  }
  const { targetId } = actor.combat;
  const target = state.aggressive && targetId !== null ? context.world.getPlayerById(targetId) : undefined;
  if (!target?.alive || !canReceiveNewAttack(target)) return NO_ACTION;
  const style = nylocasStyleAt(state, age);
  const plan = attackPlan(style, state.big);
  if (!canNpcAttack(actor, target, plan)) return NO_ACTION;
  const rolls = config.partnerRolls(target.id);
  const attack = resolveAttackRequest({
    attacker: actor,
    target,
    plan,
    ...(rolls ? { random: rolls } : { random: context.random, labelled: contextAttackDecisions(context) }),
  });
  if (!attack) return NO_ACTION;
  swing(thrownAt('nylocas', style, actor, target));
  return { environmentalDamages: [], npcAttacks: [attack] };
}

export const nylocasDefinition = createNpcDefinition<NylocasState, NylocasConfig>({
  id: 'nylocas',
  deathPolicy: 'queued',
  deathAnimationAfterStepTicks: 0,
  move,
  tick,
  foreseesDeath: ({ actor, context }) => nylocasDeathForeseen(actor, context),
});

export interface NylocasOptions
  extends Pick<NylocasState, 'wave' | 'split' | 'big' | 'styles' | 'pillar' | 'cameAlong'> {
  readonly id: ActorId;
  readonly position: Coordinate;
  readonly spawnTick: number;
  readonly raidScale: number;
}

export function createNylocas({ id, position, spawnTick, raidScale, ...identity }: NylocasOptions) {
  const size = identity.big ? 'big' : 'small';
  const hp = NYLOCAS_HP_BY_SCALE[raidScale - 1][size];
  const state: NylocasState = {
    ...identity,
    inLane: nylocasLaneAt(position) !== null,
    atPillar: false,
    aggressive: false,
    nulledBy: [],
  };
  const actor: NpcActor = {
    id,
    archetypeId: 'Nylocas',
    npcTypeId: nylocasNpcId(identity.styles[0], identity.big, false),
    kind: 'npc',
    role: 'minion',
    size: identity.big ? 2 : 1,
    alive: true,
    position: [...position],
    previousPosition: [...position],
    facing: spawnBearing(position, identity.big ? 2 : 1, identity.pillar),
    history: new Map(),
    spawnTick,
    spawnWave: { number: identity.wave, ...(identity.split ? { split: true as const } : {}) },
    vitals: { hp, maxHp: hp },
    formulaStats: structuredClone(NYLOCAS_STATS[size]),
    // Policy: they walk through each other. Recorded ones sometimes wait for one another beside a pillar.
    passThruNpcs: true,
    blocksNpcMovement: false,
    stepsIntoDeath: true,
    combat: {
      attackSpeed: NYLOCAS_ATTACK_SPEED,
      attackRange: 1,
      attackStyle: identity.styles[0],
      targetId: null,
      nextActionTick: 0,
      lastAttackTick: null,
      animations: { idle: null, walk: null, run: null, attack: null, death: null },
    },
  };
  return nylocasDefinition.createActor(actor, state);
}

/** Where the two splits of a big one appear, from the last tile it stood on. */
export function nylocasSplitTiles([x, y]: Coordinate): readonly [Coordinate, Coordinate] {
  if (x < 25)
    return [
      [x + 1, y],
      [x + 2, y + 1],
    ];
  if (x === 25)
    return [
      [x + 1, y],
      [x + 1, y + 1],
    ];
  if (x > 37)
    return [
      [x - 1, y],
      [x, y + 1],
    ];
  if (x === 37)
    return [
      [x, y],
      [x, y + 1],
    ];
  return [
    [x, y],
    [x + 1, y + 1],
  ];
}
