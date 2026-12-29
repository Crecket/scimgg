/**
 * Nyloer: the Nylocas room's wave numbers, after the plugin-hub plugin of that name (EIKOOT/nyloer, BSD-2-Clause, at
 * 9b400ec733fb7d83c261affee4b8edf4feb3fb5f), drawn only. What it draws is `encounters/nylocas/nyloer.ts`.
 *
 * Its role comes from the room's own role setting. Its fonts, symbols, color codes and menu rules typed in as text are left out.
 */
export interface NyloerOptions {
  readonly waveNumbers: boolean;
  /** A `NYLOER_BOSS_SPAWNS` value, `custom` for the two numbers below it, or `off`. */
  readonly darkenFor: NyloerDarkenChoice;
  readonly darkenWave: number;
  /** Ticks after that wave. */
  readonly darkenOffset: number;
  readonly outline: NyloerOutline;
  readonly outlineAggressive: boolean;
  /** A left click on a pile takes the role's own style first. */
  readonly roleFirst: boolean;
}

export type NyloerOutline = 'role' | 'big' | 'off';

/**
 * The boss spawn a team aims for, and the wave and ticks after it up to which every Nylocas goes dark:
 * https://blert.io/guides/tob/plugins#nyloer-dimming.
 */
export const NYLOER_BOSS_SPAWNS = [
  { value: '2:48.0', wave: 26, offset: 0 },
  { value: '2:50.4', wave: 27, offset: 0 },
  { value: '2:52.8', wave: 27, offset: 4 },
  { value: '2:55.2', wave: 28, offset: 0 },
] as const;

export type NyloerDarkenChoice = (typeof NYLOER_BOSS_SPAWNS)[number]['value'] | 'custom' | 'off';

export const NYLOER_DARKEN_CHOICES: ReadonlyArray<{ readonly value: NyloerDarkenChoice; readonly label: string }> = [
  { value: 'off', label: 'Off' },
  ...NYLOER_BOSS_SPAWNS.map(({ value, wave, offset }) => ({
    value,
    label: `Boss at ${value} (wave ${wave}${offset > 0 ? ` + ${offset} ticks` : ''})`,
  })),
  { value: 'custom', label: 'Custom wave' },
];

export const NYLOER_OUTLINES: ReadonlyArray<{ readonly value: NyloerOutline; readonly label: string }> = [
  { value: 'off', label: 'Off' },
  { value: 'role', label: "Your role's" },
  { value: 'big', label: 'Big ones' },
];

export const NYLOER_DARKEN_WAVE_RANGE = { min: 1, max: 31 } as const;
export const NYLOER_DARKEN_OFFSET_RANGE = { min: 0, max: 40 } as const;

/** Wave 28 is what the trio guide sets: https://blert.io/guides/tob/nylocas/trio#plugins. */
export const DEFAULT_NYLOER_OPTIONS: NyloerOptions = {
  waveNumbers: true,
  darkenFor: '2:55.2',
  darkenWave: 28,
  darkenOffset: 0,
  outline: 'role',
  outlineAggressive: true,
  roleFirst: true,
};

/** Null while nothing darkens by itself. */
export function nyloerDarkenPoint(options: NyloerOptions): { readonly wave: number; readonly offset: number } | null {
  if (options.darkenFor === 'custom') return { wave: options.darkenWave, offset: options.darkenOffset };
  return NYLOER_BOSS_SPAWNS.find(({ value }) => value === options.darkenFor) ?? null;
}

export function parseNyloerOptions(value: unknown): NyloerOptions {
  const source = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  const defaults = DEFAULT_NYLOER_OPTIONS;
  const flag = (key: 'waveNumbers' | 'outlineAggressive' | 'roleFirst') =>
    typeof source[key] === 'boolean' ? source[key] : defaults[key];
  const number = (key: 'darkenWave' | 'darkenOffset', { min, max }: { readonly min: number; readonly max: number }) => {
    const saved = source[key];
    return typeof saved === 'number' && Number.isInteger(saved) && saved >= min && saved <= max ? saved : defaults[key];
  };
  return {
    waveNumbers: flag('waveNumbers'),
    darkenFor: NYLOER_DARKEN_CHOICES.find((choice) => choice.value === source.darkenFor)?.value ?? defaults.darkenFor,
    darkenWave: number('darkenWave', NYLOER_DARKEN_WAVE_RANGE),
    darkenOffset: number('darkenOffset', NYLOER_DARKEN_OFFSET_RANGE),
    outline: NYLOER_OUTLINES.find((choice) => choice.value === source.outline)?.value ?? defaults.outline,
    outlineAggressive: flag('outlineAggressive'),
    roleFirst: flag('roleFirst'),
  };
}
