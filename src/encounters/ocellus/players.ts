import type { Coordinate } from '../../types/simulation';

/** A duo. The wiki gives him the same hitpoints for one player and two. */
export const OCELLUS_MAX_PARTNERS = 1;

export function ocellusPartnerStart(_slot: number): Coordinate {
  return [32, 33];
}
