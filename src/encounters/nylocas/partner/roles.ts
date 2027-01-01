import { partnerStrategy } from '../../../core/partners/partner';
import { EQUIPMENT_PRESETS } from '../../../data/playerPresets';
import { NYLOCAS_ROLE_PRESETS, NYLOCAS_ROLES, type NylocasRole, nylocasPartnerId } from '../roles';
import { SECOND_MAGE_FROM } from './duties';
import { nylocasLoadout } from './gear';
import { NYLOCAS_PARAMS, type NylocasRolePlan, nylocasFighter } from './tactics';
import type { NylocasPartnerView } from './view';

/**
 * The parts of the room. Two may play the same one, as the second Melee of five does. None lists what it switches to
 * (`switchesTo`): it plays with whatever its loadout, or a recorded one, holds.
 */

/** Whether one is on Ancients is said here, not read from its preset: that is not what a recording was made with. */
const PLANS: Readonly<Record<NylocasRole, NylocasRolePlan & { readonly about: string }>> = {
  mage: {
    about: 'Kills the magic ones, and freezes them where several stand together.',
    styles: (_players, duo) => (duo ? ['melee', 'magic'] : ['magic']),
    casts: true,
  },
  freezer: {
    about: "Shares the melee and the magic ones. In a party of five it is a second Mage, in a Mage's gear.",
    styles: (players) => (players >= SECOND_MAGE_FROM ? ['magic'] : ['melee', 'magic']),
    casts: true,
  },
  ranger: {
    about: 'Kills the ranged ones, with chinchompas where several stand together.',
    styles: () => ['range'],
    casts: false,
  },
  melee: {
    about: 'Kills the melee ones, and helps with the others.',
    styles: (_players, duo) => (duo ? ['melee', 'magic'] : ['melee']),
    casts: false,
  },
};

export const nylocasPartnerRoles = NYLOCAS_ROLES.map(({ role, label }) => {
  const loadoutOf = (played: NylocasRole) => nylocasLoadout(EQUIPMENT_PRESETS.nylocas[NYLOCAS_ROLE_PRESETS[played]]);
  const { about, ...plan } = PLANS[role];
  return partnerStrategy<NylocasPartnerView, typeof NYLOCAS_PARAMS, Record<never, never>>({
    ...{ id: nylocasPartnerId(role), label, about, loadout: loadoutOf(role) },
    ...(role === 'freezer' && {
      loadoutFor: (players: number) => loadoutOf(players >= SECOND_MAGE_FROM ? 'mage' : role),
    }),
    params: NYLOCAS_PARAMS,
    create: (params) => nylocasFighter(plan, params),
  });
});
