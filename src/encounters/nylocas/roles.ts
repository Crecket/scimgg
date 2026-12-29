import type { MechanicsConfig } from '../../types/simulation';

/** The part of the room a player takes: Mage, Ranger and Melee in a trio, and Melee Freeze beside them in a larger party. */
export const NYLOCAS_ROLE_KEY = 'nylocasRole';

export const NYLOCAS_ROLES = [
  { role: 'mage', label: 'Mage' },
  { role: 'freezer', label: 'Melee Freeze' },
  { role: 'ranger', label: 'Ranger' },
  { role: 'melee', label: 'Melee' },
] as const;

export type NylocasRole = (typeof NYLOCAS_ROLES)[number]['role'];

export const NYLOCAS_DEFAULT_ROLE = 'ranger' satisfies NylocasRole;

/** The preset in `EQUIPMENT_PRESETS.nylocas` each role plays in. */
export const NYLOCAS_ROLE_PRESETS = {
  mage: 'mage',
  freezer: 'melee_freeze',
  ranger: 'ranger',
  melee: 'melee',
} as const satisfies Record<NylocasRole, string>;

/** The partner that plays a role. */
export const nylocasPartnerId = (role: NylocasRole): string => `nylocas-${role}`;
export const nylocasRoleOfPartner = (partnerId: string): NylocasRole | null =>
  NYLOCAS_ROLES.find(({ role }) => nylocasPartnerId(role) === partnerId)?.role ?? null;

const roleOf = (value: unknown): NylocasRole | null => NYLOCAS_ROLES.find(({ role }) => role === value)?.role ?? null;

/** The user's role in a run; an absent or unknown one is the default. */
export function nylocasRole(mechanics: Readonly<Partial<MechanicsConfig>>): NylocasRole {
  return roleOf(mechanics[NYLOCAS_ROLE_KEY]) ?? NYLOCAS_DEFAULT_ROLE;
}
