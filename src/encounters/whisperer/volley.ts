export type ShotStyle = 'range' | 'magic';
export type VolleyPattern = 'grouped' | 'sandwiched' | 'alternating';

/**
 * How her five shots mix, by the specials she has used (Wiki, Awakened mode): R-R-R-M-M at first, R-M-M-R-R from the
 * second and R-M-R-M-R from the seventh.
 */
export function volleyPattern(specialsUsed: number): VolleyPattern {
  if (specialsUsed >= 7) return 'alternating';
  return specialsUsed >= 2 ? 'sandwiched' : 'grouped';
}

const SWAPPED: Readonly<Record<VolleyPattern, readonly boolean[]>> = {
  grouped: [false, false, false, true, true],
  sandwiched: [false, true, true, false, false],
  alternating: [false, true, false, true, false],
};

/** The volley's styles in firing order, opening with `first`. */
export function volleyStyles(pattern: VolleyPattern, first: ShotStyle): ShotStyle[] {
  const other = first === 'range' ? 'magic' : 'range';
  return SWAPPED[pattern].map((swapped) => (swapped ? other : first));
}
