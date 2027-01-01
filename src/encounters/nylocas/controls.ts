import type { EncounterControls } from '../../core/encounters/types';
import { raidScaleRouteQuery } from '../raidScale';
import { NYLOCAS_MAX_RAID_SCALE } from './constants';
import { NYLOCAS_DEFAULT_ROLE, NYLOCAS_ROLE_KEY, NYLOCAS_ROLES, nylocasRole } from './roles';

export const NYLOCAS_START_KEY = 'nylocasStart';
export const NYLOCAS_STARTS = [
  { start: 'waves', label: 'Waves' },
  { start: 'boss', label: 'Boss' },
] as const;
export type NylocasStart = (typeof NYLOCAS_STARTS)[number]['start'];
const DEFAULT_START = 'waves' satisfies NylocasStart;

/** Where a run opens; an absent or unknown value is the default. */
export function readNylocasStart(value: unknown): NylocasStart {
  return NYLOCAS_STARTS.find(({ start }) => start === value)?.start ?? DEFAULT_START;
}

const ROLE_PARAM = 'role';
const START_PARAM = 'start';
const SCALE_QUERY = raidScaleRouteQuery(NYLOCAS_MAX_RAID_SCALE);

export const NYLOCAS_CONTROLS: EncounterControls = {
  defaultMechanicsConfig: { [NYLOCAS_ROLE_KEY]: NYLOCAS_DEFAULT_ROLE, [NYLOCAS_START_KEY]: DEFAULT_START },
  mechanicsToggles: [
    {
      key: NYLOCAS_ROLE_KEY,
      label: 'Your role',
      info: "Loads the role's gear, unless you have changed your own.",
      choices: NYLOCAS_ROLES.map(({ role, label }) => ({ value: role, label })),
      setup: true,
      visibleInPractice: () => false,
    },
    {
      key: NYLOCAS_START_KEY,
      label: 'Start',
      info: 'Boss skips the waves: he drops in 16 to 19 ticks after you enter.',
      choices: NYLOCAS_STARTS.map(({ start, label }) => ({ value: start, label })),
      setup: true,
      visibleInPractice: () => false,
    },
  ],
  debugActions: [],
  maxRaidScale: NYLOCAS_MAX_RAID_SCALE,
  raidScaleHint: 'Nylocas and the boss have the same HP at scales 1–3. Pillars get weaker with each player.',
  routeQuery: {
    params: [ROLE_PARAM, START_PARAM, ...SCALE_QUERY.params],
    read: (search) => {
      const role = search.get(ROLE_PARAM);
      const rest = { [NYLOCAS_START_KEY]: readNylocasStart(search.get(START_PARAM)), ...SCALE_QUERY.read(search) };
      if (role === null) return rest;
      return { [NYLOCAS_ROLE_KEY]: nylocasRole({ [NYLOCAS_ROLE_KEY]: role }), ...rest };
    },
    // The default role is written too: a link without one opens on the role whoever follows it had saved.
    write: (mechanics) => {
      const start = readNylocasStart(mechanics[NYLOCAS_START_KEY]);
      return [
        `${ROLE_PARAM}=${nylocasRole(mechanics)}`,
        start === DEFAULT_START ? '' : `${START_PARAM}=${start}`,
        SCALE_QUERY.write(mechanics),
      ]
        .filter(Boolean)
        .join('&');
    },
  },
};
