import type { EncounterControls } from '../../core/encounters/types';
import type { XarpusPhase } from './commands';

export const XARPUS_START_KEY = 'xarpusStart';
export const XARPUS_BOUNCES_KEY = 'xarpusBounces';
/** Policy: a run skips the exhumed unless asked, as they are mostly a team mechanic. */
const DEFAULT_START = 'base' satisfies XarpusPhase;

export const XARPUS_PHASES: readonly {
  readonly phase: XarpusPhase;
  readonly label: string;
  readonly opening: string;
}[] = [
  { phase: 'exhumed', label: 'Exhumed', opening: 'Phase 1 · Exhumed' },
  { phase: 'base', label: 'Base', opening: 'Phase 2' },
  { phase: 'enrage', label: 'Enrage', opening: 'Phase 3 · Enrage' },
];

/** A run's start; an absent or unknown value is the default. */
export function readXarpusStart(value: unknown): XarpusPhase {
  return XARPUS_PHASES.find(({ phase }) => phase === value)?.phase ?? DEFAULT_START;
}

export function xarpusPhaseInfo(phase: XarpusPhase) {
  return XARPUS_PHASES.find((info) => info.phase === phase) ?? XARPUS_PHASES[1];
}

export const XARPUS_CONTROLS: EncounterControls = {
  defaultMechanicsConfig: { [XARPUS_START_KEY]: DEFAULT_START, [XARPUS_BOUNCES_KEY]: true },
  mechanicsToggles: [
    {
      key: XARPUS_START_KEY,
      label: 'Start',
      info: 'Exhumed plays the whole fight. Base opens just before he gets up. Enrage opens just before the screech.',
      choices: XARPUS_PHASES.map(({ phase, label }) => ({ value: phase, label })),
      setup: true,
    },
    {
      key: XARPUS_BOUNCES_KEY,
      label: 'Random Poison Bounces',
      info: 'Turn this off and his spit only leaves poison where it lands.',
    },
  ],
  debugActions: [],
  routeQuery: {
    params: ['phase'],
    read: (search) => ({ [XARPUS_START_KEY]: readXarpusStart(search.get('phase')) }),
    write: (mechanics) => {
      const phase = readXarpusStart(mechanics[XARPUS_START_KEY]);
      return phase === DEFAULT_START ? '' : new URLSearchParams({ phase }).toString();
    },
  },
};
