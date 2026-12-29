import type { EncounterControls } from '../../core/encounters/types';
import { raidScaleRouteQuery } from '../raidScale';
import { NYLOCAS_MAX_RAID_SCALE } from './constants';

export const NYLOCAS_CONTROLS: EncounterControls = {
  defaultMechanicsConfig: {},
  mechanicsToggles: [],
  debugActions: [],
  maxRaidScale: NYLOCAS_MAX_RAID_SCALE,
  raidScaleHint: 'Nylocas have the same HP at scales 1–3.',
  routeQuery: raidScaleRouteQuery(NYLOCAS_MAX_RAID_SCALE),
};
