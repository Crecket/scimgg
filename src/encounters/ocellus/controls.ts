import type { EncounterControls } from '../../core/encounters/types';
import type { OcellusPhase } from './commands';

export const OCELLUS_START_KEY = 'ocellusStart';
const DEFAULT_START = 'p1' satisfies OcellusPhase;

export const OCELLUS_PHASES: readonly { readonly phase: OcellusPhase; readonly label: string }[] = [
  { phase: 'p1', label: 'P1' },
  { phase: 'p2', label: 'P2' },
  { phase: 'p3', label: 'P3' },
  { phase: 'p4', label: 'P4' },
];

/** A run's start; an absent or unknown value is the default. */
export function readOcellusStart(value: unknown): OcellusPhase {
  return OCELLUS_PHASES.find(({ phase }) => phase === value)?.phase ?? DEFAULT_START;
}

export const OCELLUS_CONTROLS: EncounterControls = {
  defaultMechanicsConfig: { [OCELLUS_START_KEY]: DEFAULT_START },
  mechanicsToggles: [
    {
      key: OCELLUS_START_KEY,
      label: 'Start',
      info: 'P1 is the shield, P2 the portals, P3 the quadrants and P4 the enrage.',
      choices: OCELLUS_PHASES.map(({ phase, label }) => ({ value: phase, label })),
      setup: true,
    },
  ],
  debugActions: OCELLUS_PHASES.map(({ phase, label }) => ({
    command: { encounter: 'ocellus', type: 'jump-to-phase', phase },
    label: `Jump to ${label}`,
  })),
  routeQuery: {
    params: ['phase'],
    read: (search) => ({ [OCELLUS_START_KEY]: readOcellusStart(search.get('phase')) }),
    write: (mechanics) => {
      const phase = readOcellusStart(mechanics[OCELLUS_START_KEY]);
      return phase === DEFAULT_START ? '' : `phase=${phase}`;
    },
  },
};
