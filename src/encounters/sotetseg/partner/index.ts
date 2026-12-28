import { definePartnerSupport } from '../../../core/partners/partner';
import { SOTETSEG_KIND } from '../constants';
import { SOTETSEG_MAX_PARTNERS } from '../players';
import { sotetsegMelee } from './melee';
import { createSotetsegObserver, sotetsegFacts } from './view';

/** The simulated partners for Sotetseg, a raid party of five at most. */
export const sotetsegPartners = definePartnerSupport({
  kind: SOTETSEG_KIND,
  maxPartners: SOTETSEG_MAX_PARTNERS,
  facts: sotetsegFacts,
  createObserver: createSotetsegObserver,
  roles: [sotetsegMelee],
});
