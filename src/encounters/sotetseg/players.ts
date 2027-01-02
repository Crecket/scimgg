import type { ActorId } from '../../core/actors/types';
import { partnerActorId } from '../../core/players/playerIds';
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

const ownCorner = (id: ActorId): Coordinate =>
  PARTNER_STANDS.find((_, index) => partnerActorId(index + 1) === id) ?? PARTNER_STANDS[0];

interface TeamMember {
  readonly id: ActorId;
  readonly tile: readonly [number, number];
}

/**
 * Where each of the `partners` fights from: the corner it `held` so far, or its own at first. The user overrules one by
 * standing on its tile, or by stopping beside it before the partner gets there. That partner then takes the corner
 * nobody has, and keeps it in turn. Every partner works out the whole team's, so no two head for the same one.
 */
export function sotetsegPartnerStands(
  partners: readonly TeamMember[],
  user: { readonly tile: readonly [number, number]; readonly isStill: boolean } | null,
  held: ReadonlyMap<ActorId, Coordinate>,
): ReadonlyMap<ActorId, Coordinate> {
  const stands = new Map(partners.map(({ id }) => [id, held.get(id) ?? ownCorner(id)]));
  if (user === null) return stands;
  const southEast = partners.length + 1 >= FULL_TEAM ? SOUTH_EAST_OF_FIVE : SOUTH_EAST;
  const corners = [...partners.map(({ id }) => ownCorner(id)), southEast];
  for (const { id, tile } of partners) {
    const stand = stands.get(id)!;
    if (away(user.tile, stand) > (user.isStill && away(tile, stand) > 1 ? 1 : 0)) continue;
    const taken = [...stands.values(), user.tile];
    const free = corners.find((corner) => taken.every((other) => away(corner, other) > 1));
    if (free) stands.set(id, free);
  }
  return stands;
}
