import type { EncounterControls } from '../../core/encounters/types';
import { raidScaleRouteQuery } from '../raidScale';
import { SOTETSEG_MAX_RAID_SCALE } from './constants';

export const SOTETSEG_CONTROLS: EncounterControls = {
  defaultMechanicsConfig: {},
  mechanicsToggles: [],
  debugActions: [],
  maxRaidScale: SOTETSEG_MAX_RAID_SCALE,
  raidScaleHint: 'Boss HP is the same at scales 1–3.',
  routeQuery: raidScaleRouteQuery(SOTETSEG_MAX_RAID_SCALE),
};
