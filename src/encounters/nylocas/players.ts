import type { Coordinate } from '../../types/simulation';

/** The most simulated partners the room holds beside the user: a full raid party. */
export const NYLOCAS_MAX_PARTNERS = 4;

/** On the two tiles before the barrier, as a team waits there. The user has the west one, shared only by a third partner. */
const PARTNER_STARTS: readonly Coordinate[] = [
  [32, 32],
  [32, 32],
  [31, 32],
  [32, 32],
];

/** Where the partner in `slot` stands when a run opens. */
export function nylocasPartnerStart(slot: number): Coordinate {
  return [...PARTNER_STARTS[slot - 1]];
}
