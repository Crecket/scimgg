import type { ActorId } from '../../../core/actors/types';
import { isEncounterVisualEvent } from '../../../core/events/encounterVisual';
import type { PartnerObservation, PartnerTick } from '../../../core/partners/observation';
import type { PartnerView, Tile } from '../../../core/partners/view';
import { SOTETSEG_KIND, SOTETSEG_SPOTS } from '../constants';
import { sotetsegRoomTick } from '../snapshot';
import { extendKnownPath } from './mazeWalk';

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
  /** The room's clock, 1 to 4. */
  readonly roomTick: number;
  readonly maze: {
    readonly runnerId: ActorId;
    readonly startedOn: number;
    /** The whole path, for the runner alone. */
    readonly path: readonly Tile[] | null;
    readonly lit: Tile | null;
  } | null;
}

/** Reads the fight for a partner. Unless it is the runner, it is not told the path, only the tile that glows. */
export function sotetsegFacts({ state, events, self }: PartnerTick): SotetsegFacts {
  const { encounter, currentTick } = state;
  if (encounter.kind !== SOTETSEG_KIND) throw new Error(`a Sotetseg partner cannot read '${encounter.kind}'`);
  const { maze, roomOffset } = encounter.state;
  return {
    roomTick: sotetsegRoomTick(currentTick, roomOffset),
    shot: events.filter(isEncounterVisualEvent).flatMap(({ projectiles }) =>
      projectiles.flatMap(({ spotAnimId, target, endDelayCycles }) => {
        const kind = SHOTS[spotAnimId];
        if (kind === undefined || target.kind !== 'actor') return [];
        return [{ kind, targetId: target.actorId, lands: currentTick + endDelayCycles / 30 }];
      }),
    ),
    maze: maze
      ? {
          runnerId: maze.runnerId,
          startedOn: maze.startedOn,
          path: maze.runnerId === self.actor.id ? maze.path.map(([x, y]): Tile => [x, y]) : null,
          lit: maze.lit === null ? null : [maze.lit[0], maze.lit[1]],
        }
      : null,
  };
}

export interface SotetsegPartnerView extends PartnerView {
  /** Orbs and the ball in the air, soonest first. */
  readonly shots: readonly IncomingShot[];
  readonly roomTick: number;
  readonly maze: {
    readonly runnerId: ActorId;
    readonly startedOn: number;
    /** The safe tiles it knows, in walking order: all of them for the runner. */
    readonly known: readonly Tile[];
  } | null;
}

export function createSotetsegObserver(): (seen: PartnerObservation<SotetsegFacts>) => SotetsegPartnerView {
  let shots: readonly IncomingShot[] = [];
  let known: readonly Tile[] = [];
  let startedOn: number | null = null;
  return ({ facts, attacks: _attacks, ...view }) => {
    const { maze } = facts;
    // A maze ends whatever was in the air.
    shots = maze
      ? []
      : [...shots, ...facts.shot].filter(({ lands }) => lands > view.tick).sort((a, b) => a.lands - b.lands);
    if ((maze?.startedOn ?? null) !== startedOn) known = [];
    startedOn = maze?.startedOn ?? null;
    if (maze?.path) known = maze.path;
    else if (maze?.lit) known = extendKnownPath(known, maze.lit);
    return {
      ...view,
      shots,
      roomTick: facts.roomTick,
      maze: maze && { runnerId: maze.runnerId, startedOn: maze.startedOn, known },
    };
  };
}
