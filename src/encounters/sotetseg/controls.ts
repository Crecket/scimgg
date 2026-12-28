import type { EncounterControls } from '../../core/encounters/types';
import { raidScaleRouteQuery } from '../raidScale';
import { SOTETSEG_MAX_RAID_SCALE } from './constants';

export const SOTETSEG_TICK_EAT_KEY = 'sotetsegTickEat';

export const SOTETSEG_CONTROLS: EncounterControls = {
  defaultMechanicsConfig: { [SOTETSEG_TICK_EAT_KEY]: false },
  mechanicsToggles: [
    {
      key: SOTETSEG_TICK_EAT_KEY,
      label: 'Tick Eat Death Balls',
      info: 'Teammates stay on their corners and do not share the ball. Eat as his head bobs, the tick before it lands. A Guthix rest is enough, and a Phoenix necklace then heals you.',
      group: 'party',
      setup: true,
    },
  ],
  debugActions: [],
  maxRaidScale: SOTETSEG_MAX_RAID_SCALE,
  raidScaleHint: 'Boss HP is the same at scales 1–3.',
  routeQuery: raidScaleRouteQuery(SOTETSEG_MAX_RAID_SCALE),
};
