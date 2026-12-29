import type { Coordinate } from '../../types/simulation';

/** The most simulated partners the room holds beside the user: a full raid party. */
export const NYLOCAS_MAX_PARTNERS = 4;

/** The rest of the corridor's first two rows, the user having the west tile before the barrier. */
const PARTNER_STARTS: readonly Coordinate[] = [
  [32, 32],
  [31, 33],
  [32, 33],
  [30, 32],
];

/** Where the partner in `slot` stands when a run opens. */
export function nylocasPartnerStart(slot: number): Coordinate {
  return [...PARTNER_STARTS[slot - 1]];
}
