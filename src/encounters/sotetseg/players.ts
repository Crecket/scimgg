import type { ActorId } from '../../core/actors/types';
import { partnerActorId } from '../../core/players/playerIds';
import type { Coordinate } from '../../types/simulation';

/** The most simulated partners the fight holds beside the user: a full raid party. */
export const SOTETSEG_MAX_PARTNERS = 4;

const PARTNER_STARTS: readonly Coordinate[] = [
  [14, 34],
  [16, 34],
  [14, 33],
  [16, 33],
];
/** Where each fights from: around him, apart from each other, and off the south side. */
const PARTNER_STANDS: readonly Coordinate[] = [
  [12, 38],
  [18, 38],
  [12, 42],
  [18, 42],
];

/** Where the partner in `slot` stands when a run opens. */
export function sotetsegPartnerStart(slot: number): Coordinate {
  return [...PARTNER_STARTS[slot - 1]];
}

export function sotetsegPartnerStand(id: ActorId): Coordinate {
  return PARTNER_STANDS.find((_, index) => partnerActorId(index + 1) === id) ?? PARTNER_STANDS[0];
}
