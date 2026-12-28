import type { PartnerCertification } from '../../../core/partners/judge';
import { OCELLUS_PLAYER_START } from '../constants';
import { ocellusPartners } from './index';

/** Numbered fights for his partner, played without a screen. */
export const ocellusCertification: PartnerCertification = {
  support: ocellusPartners,
  fight: (seed) => ({ seeds: { encounterSeed: seed }, start: OCELLUS_PLAYER_START }),
  failures: { 'ocellus-duo': [] },
};
