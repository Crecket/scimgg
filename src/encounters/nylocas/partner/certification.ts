import type { PartnerCertification } from '../../../core/partners/judge';
import { NYLOCAS_PLAYER_START } from '../constants';
import { nylocasPartners } from './index';

/** Numbered rooms and judgment for the Nylocas partners, played without a screen. */
export const nylocasCertification: PartnerCertification = {
  support: nylocasPartners,
  fight: (seed) => ({ seeds: { encounterSeed: seed }, start: NYLOCAS_PLAYER_START }),
  failures: Object.fromEntries(nylocasPartners.roles.map(({ id }) => [id, []])),
};
