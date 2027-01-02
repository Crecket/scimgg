import type { ActorId } from '../../../core/actors/types';
import { isEncounterVisualEvent } from '../../../core/events/encounterVisual';
import { isCoreEvent } from '../../../core/events/types';
import type { PartnerObservation, PartnerTick } from '../../../core/partners/observation';
import type { PartnerView, Tile } from '../../../core/partners/view';
import {
  SOTETSEG_ATTACK_SPEED,
  SOTETSEG_BALL_RECOVERY,
  SOTETSEG_FIRST_ATTACK,
  SOTETSEG_ID,
  SOTETSEG_KIND,
  SOTETSEG_SPOTS,
  sotetsegFlightTicks,
} from '../constants';
import { readSotetsegStart, SOTETSEG_START_KEY, SOTETSEG_TICK_EAT_KEY } from '../controls';
import { extendKnownPath, finishStraightNorth, isRunnerThrough } from './mazeWalk';

export interface IncomingShot {
  readonly kind: 'magic' | 'ranged' | 'ball';
  readonly targetId: ActorId;
  readonly lands: number;
}

const SHOTS: Readonly<Record<number, IncomingShot['kind']>> = {
  [SOTETSEG_SPOTS.magicOrb]: 'magic',
  [SOTETSEG_SPOTS.rangedOrb]: 'ranged',
  [SOTETSEG_SPOTS.ball]: 'ball',
};

/** What one tick of the fight shows. */
export interface SotetsegFacts {
  /** What left on this tick: each projectile shows whom it is for and when it gets there. */
  readonly shot: readonly IncomingShot[];
  /** Whether he attacked on this tick, as his animation shows. */
  readonly attacked: boolean;
  /** The team's plan for a ball: whoever it is for tick eats it alone, instead of everyone sharing it. */
  readonly tickEats: boolean;
  /** 1 until the first maze, 2 until the second, 3 from then on. */
  readonly phase: number;
  /** Its own special attack went off on this tick. */
  readonly spentSpecial: boolean;
  /** The first tick after the last practice jump, or null. */
  readonly jumpedOn: number | null;
  /** The team opens with melee on, instead of with a bow. */
  readonly startsMelee: boolean;
  /** The team is fading out: a maze starts in a moment, and what was in the air hurts nobody. */
  readonly isTeleporting: boolean;
  readonly maze: {
    readonly runnerId: ActorId;
    readonly startedOn: number;
    /** The whole path, for the runner alone. */
    readonly path: readonly Tile[] | null;
    readonly lit: Tile | null;
    /** The runner stands in the arena again. */
    readonly isRunnerBack: boolean;
  } | null;
}

/** Reads the fight for a partner. Unless it is the runner, it is not told the path, only the tile that glows. */
export function sotetsegFacts({ state, events, self }: PartnerTick): SotetsegFacts {
  const { encounter, currentTick, mechanicsConfig } = state;
  if (encounter.kind !== SOTETSEG_KIND) throw new Error(`a Sotetseg partner cannot read '${encounter.kind}'`);
  const { maze, below, summons, cueCutBeforeTick } = encounter.state;
  return {
    shot: events.filter(isEncounterVisualEvent).flatMap(({ projectiles }) =>
      projectiles.flatMap(({ spotAnimId, target, endDelayCycles }) => {
        const kind = SHOTS[spotAnimId];
        if (kind === undefined || target.kind !== 'actor') return [];
        return [{ kind, targetId: target.actorId, lands: currentTick + sotetsegFlightTicks(endDelayCycles) }];
      }),
    ),
    attacked: events
      .filter(isEncounterVisualEvent)
      .some(({ animations }) => animations.some(({ actorId }) => actorId === SOTETSEG_ID)),
    tickEats: mechanicsConfig[SOTETSEG_TICK_EAT_KEY] === true,
    phase: encounter.state.phase,
    spentSpecial: events.some(
      (event) =>
        isCoreEvent(event, 'attack_started') && event.sourceId === self.actor.id && event.usingSpecialAttack === true,
    ),
    jumpedOn: cueCutBeforeTick ?? null,
    startsMelee: readSotetsegStart(mechanicsConfig[SOTETSEG_START_KEY]) !== 'range',
    isTeleporting: summons !== undefined,
    maze: maze
      ? {
          runnerId: maze.runnerId,
          startedOn: maze.startedOn,
          path: maze.runnerId === self.actor.id ? maze.path.map(([x, y]): Tile => [x, y]) : null,
          lit: maze.lit === null ? null : [maze.lit[0], maze.lit[1]],
          isRunnerBack: below === undefined,
        }
      : null,
  };
}

export interface SotetsegPartnerView extends PartnerView {
  /** Orbs and the ball in the air, soonest first. */
  readonly shots: readonly IncomingShot[];
  /**
   * The first tick his next attack can come on, counted from his last; null until he attacks again after a maze. It
   * comes later if he picks someone out of his reach, so once it is overdue it is the next tick.
   */
  readonly hisNextAttack: number | null;
  readonly tickEats: boolean;
  readonly startsMelee: boolean;
  /** 1 until the first maze, 2 until the second, 3 from then on. */
  readonly phase: number;
  readonly spentSpecial: boolean;
  readonly isTeleporting: boolean;
  readonly maze: {
    readonly runnerId: ActorId;
    readonly startedOn: number;
    /**
     * The way through as far as it knows it, in walking order: the whole path for the runner, and for the others what
     * has glowed. Once nothing more will, it goes straight on from there.
     */
    readonly known: readonly Tile[];
  } | null;
}

export function createSotetsegObserver(): (seen: PartnerObservation<SotetsegFacts>) => SotetsegPartnerView {
  let shots: readonly IncomingShot[] = [];
  let known: readonly Tile[] = [];
  let startedOn: number | null = null;
  /** No more tiles will glow in this maze. */
  let isAllShown = false;
  let hisNextAttack: number | null = SOTETSEG_FIRST_ATTACK;
  let jumpedOn: number | null = null;
  return ({ facts, attacks: _attacks, ...view }) => {
    const { maze } = facts;
    // A practice jump takes what was in the air with it, and starts his attacks over.
    if (facts.jumpedOn !== null && facts.jumpedOn !== jumpedOn) {
      shots = [];
      hisNextAttack = facts.jumpedOn - 1 + SOTETSEG_FIRST_ATTACK;
    }
    jumpedOn = facts.jumpedOn;
    // A maze ends whatever was in the air.
    const isInMaze = maze !== null || facts.isTeleporting;
    shots = isInMaze
      ? []
      : [...shots, ...facts.shot].filter(({ lands }) => lands > view.tick).sort((a, b) => a.lands - b.lands);
    if (isInMaze) hisNextAttack = null;
    else if (facts.attacked) {
      const threwBall = facts.shot.some(({ kind }) => kind === 'ball');
      hisNextAttack = view.tick + (threwBall ? SOTETSEG_BALL_RECOVERY : SOTETSEG_ATTACK_SPEED);
    } else if (hisNextAttack !== null && hisNextAttack <= view.tick) hisNextAttack = view.tick + 1;
    if ((maze?.startedOn ?? null) !== startedOn) [known, isAllShown] = [[], false];
    startedOn = maze?.startedOn ?? null;
    if (maze?.path) known = maze.path;
    else if (maze && !isAllShown) {
      const isDead = view.party.some(({ id, alive }) => id === maze.runnerId && !alive);
      if (maze.lit) known = extendKnownPath(known, maze.lit);
      else if (isDead || maze.isRunnerBack || isRunnerThrough(known)) {
        known = finishStraightNorth(known);
        isAllShown = true;
      }
    }
    return {
      ...view,
      shots,
      hisNextAttack,
      phase: facts.phase,
      tickEats: facts.tickEats,
      startsMelee: facts.startsMelee,
      spentSpecial: facts.spentSpecial,
      isTeleporting: facts.isTeleporting,
      maze: maze && { runnerId: maze.runnerId, startedOn: maze.startedOn, known },
    };
  };
}
