import type { EncounterControls } from '../../core/encounters/types';
import { raidScaleRouteQuery } from '../raidScale';
import { NYLOCAS_MAX_RAID_SCALE } from './constants';
import { NYLOCAS_DEFAULT_ROLE, NYLOCAS_ROLE_KEY, NYLOCAS_ROLES, nylocasRole } from './roles';

const ROLE_PARAM = 'role';
const SCALE_QUERY = raidScaleRouteQuery(NYLOCAS_MAX_RAID_SCALE);

export const NYLOCAS_CONTROLS: EncounterControls = {
  defaultMechanicsConfig: { [NYLOCAS_ROLE_KEY]: NYLOCAS_DEFAULT_ROLE },
  mechanicsToggles: [
    {
      key: NYLOCAS_ROLE_KEY,
      label: 'Your role',
      info: "Loads the role's gear, unless you have changed your own.",
      choices: NYLOCAS_ROLES.map(({ role, label }) => ({ value: role, label })),
      setup: true,
      visibleInPractice: () => false,
    },
  ],
  debugActions: [],
  maxRaidScale: NYLOCAS_MAX_RAID_SCALE,
  raidScaleHint: 'Nylocas have the same HP at scales 1–3.',
  routeQuery: {
    params: [ROLE_PARAM, ...SCALE_QUERY.params],
    read: (search) => {
      const role = search.get(ROLE_PARAM);
      const scale = SCALE_QUERY.read(search);
      if (role === null) return scale;
      return { [NYLOCAS_ROLE_KEY]: nylocasRole({ [NYLOCAS_ROLE_KEY]: role }), ...scale };
    },
    // The default role is written too: a link without one opens on the role whoever follows it had saved.
    write: (mechanics) =>
      [`${ROLE_PARAM}=${nylocasRole(mechanics)}`, SCALE_QUERY.write(mechanics)].filter(Boolean).join('&'),
  },
};
