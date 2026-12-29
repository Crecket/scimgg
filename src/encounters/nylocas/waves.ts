import type { NylocasLane, NylocasPillar, NylocasStyle } from '../../npcs/nylocas/constants';
import type { Coordinate } from '../../types/simulation';

const STYLES = { m: 'melee', r: 'range', g: 'magic' } as const satisfies Record<string, NylocasStyle>;

export interface NylocasSpawn {
  readonly lane: NylocasLane;
  readonly tile: Coordinate;
  readonly big: boolean;
  /** Its style from each of `NYLOCAS_STYLE_AGES` on. */
  readonly styles: readonly NylocasStyle[];
  /** Null for one that goes for a player instead. */
  readonly pillar: NylocasPillar | null;
}

/** Lane, south-west tile, size, styles (melee, ranged, magic) and what it goes for. The same in every recorded room. */
type Row = readonly [NylocasLane, Coordinate, 'small' | 'big', string, NylocasPillar | 'player'];

// prettier-ignore
const ROWS: readonly (readonly Row[])[] = [
  [
    // 1
    ['east', [46, 25], 'small', 'm>m>m>m', 'NW'],
    ['south', [32, 9], 'small', 'g>g>g>g', 'NE'],
    ['west', [17, 24], 'small', 'r>r>r>r', 'player'],
  ],
  [
    // 2
    ['east', [46, 24], 'small', 'r>r>r>r', 'SE'],
    ['south', [31, 9], 'small', 'm>m>m>m', 'player'],
    ['west', [17, 25], 'small', 'g>g>g>g', 'NE'],
  ],
  [
    // 3
    ['east', [46, 25], 'small', 'g>g>g>g', 'player'],
    ['south', [32, 9], 'small', 'r>r>r>r', 'SE'],
    ['west', [17, 24], 'small', 'm>m>m>m', 'NE'],
  ],
  [
    // 4
    ['east', [46, 24], 'small', 'm>m>m>m', 'NE'],
    ['south', [31, 9], 'big', 'g>g>g>g', 'SW'],
    ['west', [17, 25], 'small', 'r>r>r>r', 'NW'],
  ],
  [
    // 5
    ['east', [46, 25], 'small', 'g>g>g>g', 'NE'],
    ['south', [32, 9], 'small', 'm>m>m>m', 'SE'],
    ['west', [17, 24], 'big', 'r>r>r>r', 'SW'],
  ],
  [
    // 6
    ['east', [45, 24], 'big', 'm>m>m>m', 'SE'],
    ['south', [31, 9], 'small', 'r>r>r>r', 'NW'],
    ['west', [17, 25], 'small', 'g>g>g>g', 'NE'],
  ],
  [
    // 7
    ['east', [46, 25], 'small', 'm>m>m>m', 'NW'],
    ['south', [32, 9], 'small', 'g>g>g>g', 'NE'],
    ['south', [31, 9], 'big', 'r>r>r>r', 'player'],
  ],
  [
    // 8
    ['east', [46, 24], 'small', 'r>r>r>r', 'SE'],
    ['south', [31, 9], 'small', 'm>m>m>m', 'NW'],
    ['west', [17, 24], 'big', 'g>g>g>g', 'player'],
  ],
  [
    // 9
    ['east', [46, 25], 'small', 'g>g>g>g', 'NW'],
    ['west', [17, 24], 'big', 'r>r>r>r', 'player'],
    ['west', [17, 24], 'small', 'm>m>m>m', 'NE'],
  ],
  [
    // 10
    ['east', [46, 25], 'small', 'r>r>r>r', 'player'],
    ['east', [45, 24], 'big', 'r>r>r>r', 'NE'],
    ['south', [32, 9], 'small', 'r>r>r>r', 'SE'],
    ['south', [31, 9], 'small', 'r>r>r>r', 'SW'],
    ['west', [17, 25], 'small', 'r>r>r>r', 'NW'],
    ['west', [17, 24], 'small', 'r>r>r>r', 'player'],
  ],
  [
    // 11
    ['east', [46, 25], 'small', 'g>g>g>g', 'player'],
    ['east', [46, 24], 'small', 'g>g>g>g', 'NE'],
    ['south', [32, 9], 'small', 'g>g>g>g', 'SE'],
    ['south', [31, 9], 'small', 'g>g>g>g', 'SW'],
    ['west', [17, 24], 'big', 'g>g>g>g', 'player'],
  ],
  [
    // 12
    ['east', [46, 25], 'small', 'm>m>m>m', 'player'],
    ['east', [46, 24], 'small', 'm>m>m>m', 'NE'],
    ['south', [31, 9], 'big', 'm>m>m>m', 'SW'],
    ['west', [17, 25], 'small', 'm>m>m>m', 'NW'],
    ['west', [17, 24], 'small', 'm>m>m>m', 'player'],
  ],
  [
    // 13
    ['east', [45, 24], 'big', 'm>m>m>m', 'player'],
    ['south', [32, 9], 'small', 'r>r>r>r', 'SE'],
    ['south', [31, 9], 'small', 'm>m>m>m', 'SW'],
    ['west', [17, 25], 'small', 'r>r>r>r', 'NW'],
    ['west', [17, 24], 'small', 'g>g>g>g', 'player'],
  ],
  [
    // 14
    ['east', [45, 24], 'big', 'r>r>r>r', 'player'],
    ['south', [32, 9], 'small', 'g>g>g>g', 'SE'],
    ['south', [31, 9], 'small', 'r>r>r>r', 'SW'],
    ['west', [17, 25], 'small', 'g>g>g>g', 'NW'],
    ['west', [17, 24], 'small', 'm>m>m>m', 'player'],
  ],
  [
    // 15
    ['east', [46, 25], 'small', 'g>g>g>g', 'player'],
    ['east', [46, 24], 'small', 'r>r>r>r', 'NE'],
    ['south', [31, 9], 'big', 'g>g>g>g', 'SW'],
    ['west', [17, 25], 'small', 'm>m>m>m', 'NW'],
    ['west', [17, 24], 'small', 'r>r>r>r', 'player'],
  ],
  [
    // 16
    ['east', [46, 24], 'small', 'g>m>r>g', 'NE'],
    ['south', [31, 9], 'small', 'm>g>r>g', 'SW'],
    ['west', [17, 25], 'small', 'r>g>r>g', 'NW'],
  ],
  [
    // 17
    ['east', [45, 24], 'big', 'g>m>g>m', 'NE'],
    ['south', [31, 9], 'big', 'g>m>g>m', 'SE'],
    ['west', [17, 24], 'big', 'g>m>g>m', 'SW'],
  ],
  [
    // 18
    ['east', [45, 24], 'big', 'r>g>r>g', 'NW'],
    ['south', [31, 9], 'big', 'r>g>r>g', 'SW'],
    ['west', [17, 24], 'big', 'r>g>r>r', 'player'],
  ],
  [
    // 19
    ['east', [45, 24], 'big', 'g>m>g>m', 'player'],
    ['south', [31, 9], 'big', 'g>m>g>m', 'SE'],
    ['west', [17, 24], 'big', 'g>m>g>m', 'NE'],
  ],
  [
    // 20
    ['east', [45, 24], 'big', 'm>r>m>r', 'NE'],
    ['south', [31, 9], 'big', 'g>r>m>m', 'player'],
    ['west', [17, 24], 'big', 'm>r>m>r', 'NW'],
  ],
  [
    // 21
    ['east', [46, 25], 'small', 'r>m>r>m', 'NE'],
    ['east', [46, 24], 'small', 'r>m>r>g', 'player'],
    ['south', [32, 9], 'small', 'm>g>m>r', 'SE'],
    ['south', [31, 9], 'small', 'm>r>m>r', 'player'],
    ['west', [17, 25], 'small', 'g>r>g>m', 'NW'],
    ['west', [17, 24], 'small', 'g>m>r>g', 'SW'],
  ],
  [
    // 22
    ['east', [45, 24], 'big', 'g>r>m>r', 'player'],
    ['south', [32, 9], 'small', 'r>g>m>g', 'SE'],
    ['south', [31, 9], 'small', 'g>r>m>g', 'SW'],
    ['west', [17, 24], 'big', 'm>r>m>r', 'SW'],
  ],
  [
    // 23
    ['east', [45, 24], 'big', 'g>r>m>r', 'NE'],
    ['south', [31, 9], 'big', 'r>g>m>g', 'player'],
    ['west', [17, 25], 'small', 'g>r>m>r', 'NW'],
    ['west', [17, 24], 'small', 'r>g>r>m', 'SW'],
  ],
  [
    // 24
    ['east', [45, 24], 'big', 'm>m>m>m', 'player'],
    ['south', [31, 9], 'big', 'g>g>g>g', 'player'],
    ['west', [17, 24], 'big', 'r>g>m>g', 'player'],
  ],
  [
    // 25
    ['east', [45, 24], 'big', 'g>m>g>m', 'SE'],
    ['south', [31, 9], 'big', 'r>r>r>r', 'SW'],
    ['west', [17, 24], 'big', 'm>m>m>m', 'player'],
  ],
  [
    // 26
    ['east', [45, 24], 'big', 'g>g>g>g', 'NE'],
    ['south', [31, 9], 'big', 'm>g>m>r', 'SW'],
    ['west', [17, 24], 'big', 'g>g>g>g', 'player'],
  ],
  [
    // 27
    ['east', [45, 24], 'big', 'g>m>g>m', 'SE'],
    ['south', [31, 9], 'big', 'm>g>r>g', 'player'],
    ['west', [17, 24], 'big', 'g>g>g>g', 'NW'],
  ],
  [
    // 28
    ['east', [46, 25], 'small', 'g>m>g>m', 'NE'],
    ['east', [46, 24], 'small', 'r>g>m>r', 'SE'],
    ['south', [32, 9], 'small', 'm>r>m>g', 'SE'],
    ['south', [31, 9], 'small', 'g>m>r>g', 'SW'],
    ['west', [17, 25], 'small', 'm>g>m>r', 'NW'],
    ['west', [17, 24], 'small', 'r>m>g>m', 'player'],
  ],
  [
    // 29
    ['east', [46, 25], 'small', 'g>r>m>g', 'NE'],
    ['east', [46, 24], 'small', 'r>m>g>m', 'player'],
    ['south', [31, 9], 'big', 'm>m>m>m', 'SE'],
    ['west', [17, 25], 'small', 'm>r>g>r', 'player'],
    ['west', [17, 24], 'small', 'r>m>r>m', 'SW'],
  ],
  [
    // 30
    ['east', [46, 24], 'big', 'g>g>g>g', 'player'],
    ['south', [32, 9], 'small', 'm>r>m>g', 'SE'],
    ['south', [31, 9], 'small', 'g>r>m>g', 'SW'],
    ['west', [17, 24], 'big', 'r>m>r>m', 'SW'],
  ],
  [
    // 31
    ['east', [46, 25], 'small', 'g>r>g>r', 'NE'],
    ['east', [46, 24], 'small', 'r>m>r>m', 'SE'],
    ['south', [32, 9], 'small', 'm>g>r>m', 'SE'],
    ['south', [31, 9], 'small', 'g>m>r>m', 'SW'],
    ['west', [17, 25], 'small', 'm>r>g>r', 'NW'],
    ['west', [17, 24], 'small', 'r>m>r>g', 'SW'],
  ],
];

export const NYLOCAS_WAVES: readonly (readonly NylocasSpawn[])[] = ROWS.map((wave) =>
  wave.map(([lane, tile, size, styles, goal]) => ({
    lane,
    tile,
    big: size === 'big',
    styles: styles.split('>').map((letter) => STYLES[letter as keyof typeof STYLES]),
    pillar: goal === 'player' ? null : goal,
  })),
);

/** Ticks from each wave to the next, when nothing holds it back. */
export const NYLOCAS_WAVE_DELAYS: readonly number[] = [
  4, 4, 4, 4, 16, 4, 12, 4, 12, 8, 8, 8, 8, 8, 8, 4, 12, 8, 12, 16, 8, 12, 8, 8, 8, 4, 8, 4, 4, 4,
];

/** Everything in the room runs on this cycle: a wave that cannot spawn tries again one cycle later. */
export const NYLOCAS_CYCLE = 4;

/** A wave waits while this many Nylocas are left, `wave` being the last one that spawned. */
export function nylocasCap(wave: number): number {
  return wave < 20 ? 12 : 24;
}
