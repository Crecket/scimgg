import type { ActorId } from '../../core/actors/types';
import { partnerActorId } from '../../core/players/playerIds';
import type { Coordinate } from '../../types/simulation';

/** The most simulated partners the fight holds beside the user: a full raid party. */
export const SOTETSEG_MAX_PARTNERS = 4;

const PARTNER_STARTS: readonly Coordinate[] = [
  [14, 20],
  [17, 20],
  [16, 20],
  [13, 20],
];
/** Where the partner in `slot` stands when a run opens. */
export function sotetsegPartnerStart(slot: number): Coordinate {
  return [...PARTNER_STARTS[slot - 1]];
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

/**
 * Where the partner `id` fights from in a team of `players`. A user who stands on or beside its tile has taken it, and
 * it takes the one left for them instead.
 */
export function sotetsegPartnerStand(id: ActorId, players: number, user: readonly [number, number] | null): Coordinate {
  const own = PARTNER_STANDS.find((_, index) => partnerActorId(index + 1) === id) ?? PARTNER_STANDS[0];
  const isTaken = user !== null && Math.max(Math.abs(own[0] - user[0]), Math.abs(own[1] - user[1])) <= 1;
  if (!isTaken) return own;
  return players >= 5 ? SOUTH_EAST_OF_FIVE : SOUTH_EAST;
}
