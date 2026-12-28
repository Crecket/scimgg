import type { PartnerCertification } from '../../../core/partners/judge';
import { SOTETSEG_PLAYER_START } from '../constants';
import { sotetsegPartners } from './index';
import { sotetsegMelee } from './melee';

/** Numbered fights and judgment for Sotetseg's partners, played without a screen. */
export const sotetsegCertification: PartnerCertification = {
  support: sotetsegPartners,
  fight: (seed) => ({ seeds: { encounterSeed: seed }, start: SOTETSEG_PLAYER_START }),
  failures: { [sotetsegMelee.id]: ['hazard hit', 'input without effect'] },
  // The ball is shared on purpose, the Shadow Realm hurts any runner, and a divine potion takes its 10.
  excused: ({ kind, source }) =>
    kind === 'hazard hit' &&
    ['Sotetseg death ball', 'Shadow Realm', 'Sotetseg ranged orb', 'Sotetseg magic orb', 'SelfDamage'].includes(
      source ?? '',
    ),
};
