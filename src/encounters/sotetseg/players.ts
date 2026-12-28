import type { ActorId } from '../../core/actors/types';
import { PLAYER_ACTOR_ID, partnerActorId } from '../../core/players/playerIds';
import type { Coordinate, MechanicsConfig } from '../../types/simulation';
import { SOTETSEG_PLAYER_START } from './constants';
import { readSotetsegStart, SOTETSEG_START_KEY } from './controls';

/** The most simulated partners the fight holds beside the user: a full raid party. */
export const SOTETSEG_MAX_PARTNERS = 4;
const FULL_TEAM = SOTETSEG_MAX_PARTNERS + 1;

const PARTNER_STARTS: readonly Coordinate[] = [
  [14, 20],
  [17, 20],
  [16, 20],
  [13, 20],
];
const opensOnMaze = (mechanics: Readonly<Partial<MechanicsConfig>>): boolean =>
  readSotetsegStart(mechanics[SOTETSEG_START_KEY]) === 'maze';

/** Where the partner in `slot` stands when a run opens: at the entrance, or around him for a maze start. */
export function sotetsegPartnerStart(slot: number, mechanics: Readonly<Partial<MechanicsConfig>>): Coordinate {
  return [...(opensOnMaze(mechanics) ? PARTNER_STANDS : PARTNER_STARTS)[slot - 1]];
}

/** Where the user stands when a run opens. */
export function sotetsegPlayerStart(mechanics: Readonly<Partial<MechanicsConfig>>): Coordinate {
  return [...(opensOnMaze(mechanics) ? SOUTH_EAST : SOTETSEG_PLAYER_START)];
}

/** The corner left for the user, and where it moves to with five: around the corner, further from the red tile. */
const SOUTH_EAST: Coordinate = [17, 37];
const SOUTH_EAST_OF_FIVE: Coordinate = [18, 38];
/** The other corners, clockwise from the south-west, and the red tile for a fifth player: a partner's by slot. */
const PARTNER_STANDS: readonly Coordinate[] = [
  [12, 38],
  [13, 43],
  [18, 42],
  [15, 37],
];

const away = ([x, y]: readonly [number, number], [toX, toY]: readonly [number, number]): number =>
  Math.max(Math.abs(x - toX), Math.abs(y - toY));

const ownCorner = (id: ActorId): Coordinate | undefined =>
  PARTNER_STANDS.find((_, index) => partnerActorId(index + 1) === id);

interface TeamMember {
  readonly id: ActorId;
  readonly tile: readonly [number, number];
  /** Not on a run somewhere. */
  readonly settled: boolean;
}

/**
 * Where the partner `id` fights from, in a team with `others`: the corner it `held` so far, or its own at first. The
 * user overrules it by standing on that tile, or by being beside it before the partner gets there. It then takes a
 * free corner, and keeps that one in turn.
 */
export function sotetsegPartnerStand(
  { id, tile }: Pick<TeamMember, 'id' | 'tile'>,
  others: readonly TeamMember[],
  held: Coordinate | null,
): Coordinate {
  const own = ownCorner(id) ?? PARTNER_STANDS[0];
  const stand = held ?? own;
  const user = others.find((other) => other.id === PLAYER_ACTOR_ID)?.tile;
  if (user === undefined || away(user, stand) > (away(tile, stand) > 1 ? 1 : 0)) return stand;
  const isFull = others.length + 1 >= FULL_TEAM;
  const corners = [own, isFull ? SOUTH_EAST_OF_FIVE : SOUTH_EAST, ...PARTNER_STANDS.slice(0, isFull ? 4 : 3)];
  const isAt = (other: TeamMember, corner: Coordinate) => other.settled && away(other.tile, corner) <= 1;
  const isFree = (corner: Coordinate) =>
    others.every(
      (other) =>
        !isAt(other, corner) &&
        // Another partner's own corner is only given up by one who fights from elsewhere.
        (ownCorner(other.id) !== corner || corners.some((elsewhere) => elsewhere !== corner && isAt(other, elsewhere))),
    );
  return corners.find((corner) => away(user, corner) > 1 && isFree(corner)) ?? stand;
}
