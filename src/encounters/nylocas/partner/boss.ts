import type { ActorId } from '../../../core/actors/types';
import type { MovementPlan } from '../../../core/partners/movement';
import type { Tile } from '../../../core/partners/view';
import type { NylocasStyle } from '../../../npcs/nylocas/constants';
import { VASILIAS_FIRST_CHANGE, VASILIAS_FORM_TICKS, VASILIAS_ID } from '../../../npcs/nylocas/vasilias';
import type { NylocasWeapon } from './gear';
import type { Aim } from './targets';
import type { NylocasPartnerView } from './view';

/** The part of the room after the waves: waiting for Nylocas Vasilias, and fighting him in whatever form he has. */

/** The boss as he looks, and what anyone who knows him can count. */
export interface SeenVasilias {
  readonly style: NylocasStyle;
  readonly clickable: boolean;
  /** The first tick he can have another form. Everyone's attack on him is dropped on it. */
  readonly nextChange: number;
}

export const nextChangeAfter = (tick: number, appearedOn: number): number => {
  const age = tick - appearedOn - VASILIAS_FIRST_CHANGE;
  return (
    appearedOn +
    VASILIAS_FIRST_CHANGE +
    (age < 0 ? 0 : (Math.floor(age / VASILIAS_FORM_TICKS) + 1) * VASILIAS_FORM_TICKS)
  );
};

/**
 * What 40 fast trios hit each form with, the first of them it carries: 90% of the hits on the melee one were a Scythe's and
 * 78% of those on the ranged one a Twisted bow's.
 */
const WEAPONS: Readonly<Record<NylocasStyle, readonly number[]>> = {
  melee: [22325, 29084], // Scythe of Vitur, Sulphur blades
  range: [20997, 12926], // Twisted bow, toxic blowpipe
  magic: [31113], // Eye of Ayak
};

/** The attack for the form he has. Without a weapon for it a partner leaves him alone: a wrong hit heals him. */
export function aimAtBoss({ boss }: NylocasPartnerView, weapons: readonly NylocasWeapon[]): Aim | null {
  if (!boss?.clickable) return null;
  const weapon = WEAPONS[boss.style].map((id) => weapons.find((carried) => carried.id === id)).find(Boolean);
  return weapon ? { targetId: VASILIAS_ID, weapon } : null;
}

/** Around him, where the same teams stood most: north, east, west and south, so that nobody has to walk for a Scythe. */
const PLACES: readonly Tile[] = [
  [32, 27],
  [34, 25],
  [29, 24],
  [31, 27],
  [31, 22],
];

export function bossGround({ boss, roles, self }: NylocasPartnerView): MovementPlan {
  const order: readonly ActorId[] = Object.keys(roles).sort();
  const place = PLACES[Math.max(0, order.indexOf(self.id)) % PLACES.length];
  return {
    outcome: () => null,
    npcAt: ({ tile }) => tile,
    mayAttack: (tick) => tick !== boss?.nextChange,
    distaste: (tile) => Math.max(Math.abs(tile[0] - place[0]), Math.abs(tile[1] - place[1])),
  };
}
