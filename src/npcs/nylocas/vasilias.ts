import type { NpcActor } from '../../core/actors/NpcActor';
import type { ActorId, NpcFormulaStats } from '../../core/actors/types';
import { isNpcActionReady, scheduleNpcAction } from '../../core/combat/npcActionClock';
import { type AttackPlan, canNpcAttack, resolveAttackRequest } from '../../core/combat/npcAttackRequest';
import { contextAttackDecisions, contextDecisions } from '../../core/decisionRandom';
import type { EncounterTickResult, NpcMovementRequest } from '../../core/encounters/types';
import { emitEncounterVisual } from '../../core/events/encounterVisual';
import { standardNpcCombatMove } from '../../core/npcCombatMovement';
import { canNpcActThisTurn, canReceiveNewAttack } from '../../core/npcDeath';
import { createNpcDefinition, type NpcDefinitionContext, type NpcDefinitionInput } from '../../core/npcs';
import type { Coordinate } from '../../types/simulation';
import { NYLOCAS_SEQS, NYLOCAS_STYLES, type NylocasStyle } from './constants';
import { thrownAt } from './throwAt';

/** Nylocas Vasilias, the room's boss, in Normal Mode. Sources: docs/encounters/nylocas-facts-spec.md. */
export const VASILIAS_ID = 'nylocas-vasilias';
export const VASILIAS_SPAWN: Coordinate = [30, 23];
export const VASILIAS_SIZE = 4;

/** What he drops in as, before he can be attacked. */
export const VASILIAS_ARRIVING_NPC_ID = 8354;
/** His drop from the ceiling, the whole of his arrival long: both recordings of a party of four. */
export const VASILIAS_ARRIVE_SEQ = 8075;
export const VASILIAS_NPC_IDS = { melee: 8355, magic: 8356, range: 8357 } as const satisfies Record<
  NylocasStyle,
  number
>;
export const VASILIAS_SEQS = {
  melee: { idle: NYLOCAS_SEQS.melee.idle, walk: 8003, attack: 8004, death: NYLOCAS_SEQS.melee.death },
  magic: { idle: NYLOCAS_SEQS.magic.idle, walk: 7987, attack: 7989, death: NYLOCAS_SEQS.magic.death },
  range: { idle: NYLOCAS_SEQS.range.idle, walk: 7997, attack: 7999, death: NYLOCAS_SEQS.range.death },
} as const satisfies Record<NylocasStyle, unknown>;

/** By raid scale, from 1. */
export const VASILIAS_HP_BY_SCALE = [1875, 1875, 1875, 2187, 2500] as const;

/** Ticks from his arrival until he can be attacked, and until his first change. */
export const VASILIAS_ARRIVAL_TICKS = 2;
export const VASILIAS_FIRST_CHANGE = 11;
export const VASILIAS_FORM_TICKS = 10;
const FIRST_ATTACK = 3;
const ATTACK_SPEED = 4;
/**
 * The odds that his first attack comes 2 ticks after a change and not 3, by the form he leaves: 13 of 58 changes from the
 * first form, 125 of 167 from the ranged one, and 181 of 337 from the others.
 */
const EARLY_ODDS = { first: 0.25, range: 0.75, other: 0.5 } as const;

export const VASILIAS_MAX_HIT = 70;
/** What gets through the right overhead of a magic or ranged hit: 17 of 70. A melee hit is blocked. */
const PROTECTED_SHARE = 0.25;
/** Ticks from the start of his death to his removal. */
export const VASILIAS_REMOVAL_TICKS = 5;

// https://oldschool.runescape.wiki/w/Nylocas_Vasilias
const VASILIAS_STATS: NpcFormulaStats = {
  levels: { attack: 400, strength: 350, defence: 50, ranged: 350, magic: 50 },
  offensive: { atk: 0, str: 60, ranged: 0, rangedStr: 60, magic: 600, magicStr: 600 },
  defensive: { stab: 0, slash: 0, crush: 0, rangedLight: 0, rangedStandard: 0, rangedHeavy: 0, magic: 0 },
  elementalWeakness: { element: 'fire', percent: 15 },
  poisonResistance: 100,
};

export interface VasiliasState {
  style: NylocasStyle;
  /** The style before the last change, which an attack made before it still counts as. */
  previousStyle: NylocasStyle;
  /** The tick of the last change. */
  changedOn: number;
  nextChange: number;
}

interface VasiliasConfig {
  readonly partnerRolls: (id: ActorId) => (() => number) | undefined;
}

type Input = NpcDefinitionInput<VasiliasState, VasiliasConfig>;
const NO_ACTION: EncounterTickResult = { environmentalDamages: [] };

/** The style an attack made on `launchTick` has to have. */
export const vasiliasStyleAt = (
  { style, previousStyle, changedOn }: VasiliasState,
  launchTick: number,
): NylocasStyle => (launchTick < changedOn ? previousStyle : style);

function wear(actor: NpcActor, style: NylocasStyle): void {
  actor.npcTypeId = VASILIAS_NPC_IDS[style];
  actor.combat.attackStyle = style;
}

function change(actor: Input['actor'], context: NpcDefinitionContext): void {
  const { state } = actor;
  const { tick } = context;
  const decisions = contextDecisions(context);
  const others = NYLOCAS_STYLES.filter((style) => style !== state.style);
  const next = decisions.int({ site: 'vasilias.style', tick, actorId: actor.id }, 0, others.length - 1);
  const first = tick === (actor.spawnTick ?? 0) + VASILIAS_FIRST_CHANGE;
  const odds = first ? EARLY_ODDS.first : state.style === 'range' ? EARLY_ODDS.range : EARLY_ODDS.other;
  const early = decisions.chance({ site: 'vasilias.early', tick, actorId: actor.id }, odds);
  state.previousStyle = state.style;
  state.style = others[next];
  state.changedOn = tick;
  state.nextChange = tick + VASILIAS_FORM_TICKS;
  wear(actor, state.style);
  // Everyone stops attacking him and has to click him again.
  actor.attackBlockedUntilTick = tick + 1;
  actor.combat.targetId = null;
  actor.combat.nextActionTick = tick + (early ? 2 : 3);
}

/** Anyone alive, drawn anew for each attack. */
function chooseTarget(actor: NpcActor, context: NpcDefinitionContext) {
  const current = actor.combat.targetId === null ? undefined : context.world.getPlayerById(actor.combat.targetId);
  if (current?.alive) return current;
  const alive = context.world.getPlayers().filter((player) => player.alive);
  const pick =
    alive.length < 2
      ? 0
      : contextDecisions(context).int(
          { site: 'vasilias.target', tick: context.tick, actorId: actor.id },
          0,
          alive.length - 1,
        );
  actor.combat.targetId = alive[pick]?.id ?? null;
  return alive[pick];
}

function move({ actor, context }: Input): NpcMovementRequest[] {
  const { tick } = context;
  if (!canNpcActThisTurn(actor, tick)) return [];
  const age = tick - (actor.spawnTick ?? tick);
  if (age < VASILIAS_ARRIVAL_TICKS) return [];
  if (age === VASILIAS_ARRIVAL_TICKS) wear(actor, actor.state.style);
  if (tick === actor.state.nextChange && actor.alive) change(actor, context);
  if (!isNpcActionReady(actor.combat, tick) || !chooseTarget(actor, context)) return [];
  return standardNpcCombatMove(actor, context);
}

function attackPlan(style: NylocasStyle): AttackPlan {
  if (style === 'melee') {
    return {
      formulaStyle: 'melee_stab',
      damageType: 'melee',
      attackKind: 'melee_stab',
      impactDelayTicks: 0,
      maxHit: VASILIAS_MAX_HIT,
      sourceDeathPolicy: 'cancel-before-impact',
    };
  }
  return {
    formulaStyle: style === 'range' ? 'ranged' : 'magic',
    damageType: style,
    attackKind: style === 'range' ? 'range_arrow' : 'magic_fire',
    impactDelayTicks: 1,
    maxHit: VASILIAS_MAX_HIT,
    sourceDeathPolicy: 'persist',
  };
}

function tick({ actor, config, context }: Input): EncounterTickResult {
  if (!canNpcActThisTurn(actor, context.tick) || !isNpcActionReady(actor.combat, context.tick)) return NO_ACTION;
  const target = chooseTarget(actor, context);
  if (!target || !canReceiveNewAttack(target)) return NO_ACTION;
  const { style } = actor.state;
  const plan = attackPlan(style);
  if (!canNpcAttack(actor, target, plan)) return NO_ACTION;
  const rolls = config.partnerRolls(target.id);
  const attack = resolveAttackRequest({
    attacker: actor,
    target,
    plan,
    ...(rolls ? { random: rolls } : { random: context.random, labelled: contextAttackDecisions(context) }),
  });
  if (!attack) return NO_ACTION;
  emitEncounterVisual(context.tickEvents, {
    animations: [{ actorId: actor.id, clipId: 'attack', delayCycles: 0 }],
    projectiles: thrownAt('boss', style, actor, target),
    graphics: [],
  });
  actor.combat.lastAttackTick = context.tick;
  actor.combat.targetId = null;
  scheduleNpcAction(actor.combat, context.tick, ATTACK_SPEED);
  return {
    environmentalDamages: [],
    npcAttacks: [
      style === 'melee' ? attack : { ...attack, prayerReduction: { type: 'reduce', value: PROTECTED_SHARE } },
    ],
  };
}

export const vasiliasDefinition = createNpcDefinition<VasiliasState, VasiliasConfig>({
  id: 'nylocas-vasilias',
  spawnUntargetableTicks: VASILIAS_ARRIVAL_TICKS,
  deathPolicy: 'queued',
  deathAnimationAfterStepTicks: 0,
  move,
  tick,
});

export function createVasilias(spawnTick: number, raidScale: number) {
  const hp = VASILIAS_HP_BY_SCALE[raidScale - 1];
  const actor: NpcActor = {
    id: VASILIAS_ID,
    archetypeId: 'Nylocas Vasilias',
    npcTypeId: VASILIAS_ARRIVING_NPC_ID,
    kind: 'npc',
    role: 'boss',
    size: VASILIAS_SIZE,
    alive: true,
    position: [...VASILIAS_SPAWN],
    previousPosition: [...VASILIAS_SPAWN],
    facing: 0,
    history: new Map(),
    spawnTick,
    vitals: { hp, maxHp: hp },
    formulaStats: structuredClone(VASILIAS_STATS),
    alwaysShowHealthBar: true,
    combat: {
      attackSpeed: ATTACK_SPEED,
      attackRange: 1,
      attackStyle: 'melee',
      targetId: null,
      nextActionTick: spawnTick + FIRST_ATTACK,
      lastAttackTick: null,
      animations: { idle: null, walk: null, run: null, attack: null, death: null },
    },
  };
  return vasiliasDefinition.createActor(actor, {
    style: 'melee',
    previousStyle: 'melee',
    changedOn: spawnTick,
    nextChange: spawnTick + VASILIAS_FIRST_CHANGE,
  });
}
