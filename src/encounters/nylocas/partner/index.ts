import { definePartnerSupport } from '../../../core/partners/partner';
import { NYLOCAS_KIND } from '../constants';
import { NYLOCAS_MAX_PARTNERS } from '../players';
import { type NylocasRole, nylocasRole } from '../roles';
import { nylocasPartnerId, nylocasPartnerRoles } from './roles';
import { createNylocasObserver, nylocasFacts } from './view';

/** Who makes up a trio around the user's role. */
const TRIO: Readonly<Record<NylocasRole, readonly NylocasRole[]>> = {
  mage: ['ranger', 'melee'],
  ranger: ['mage', 'melee'],
  melee: ['mage', 'ranger'],
  freezer: ['mage', 'ranger'],
};

/** The simulated partners for the Nylocas room, a raid party of five at most. */
export const nylocasPartners = definePartnerSupport({
  kind: NYLOCAS_KIND,
  maxPartners: NYLOCAS_MAX_PARTNERS,
  defaultPartners: (mechanics) =>
    TRIO[nylocasRole(mechanics)].map((role, index) => ({ slot: index + 1, roleId: nylocasPartnerId(role) })),
  facts: nylocasFacts,
  createObserver: createNylocasObserver,
  roles: nylocasPartnerRoles,
});
